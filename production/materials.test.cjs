const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
function load(navigator={}) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(__dirname+'/materials.js','utf8'),{window,navigator,File,Blob},{filename:__dirname+'/materials.js'});
  return window.classroomMaterials;
}
test('only bounded raster files accepted',()=>{
  const api=load();
  for(const type of ['image/jpeg','image/png','image/webp']) assert.ok(api.accepts({type,size:42}));
  for(const size of [0,32*1024*1024]) assert.ok(!api.accepts({type:'image/png',size}));
  assert.ok(!api.accepts({type:'image/svg+xml',size:10}));
});
test('native sharing hands over only the rendered PNG',async()=>{
  let shared;
  const api=load({share:async data=>{shared=data},canShare:data=>data.files.length===1});
  assert.equal(await api.share(new Blob(['x'])),'shared');
  assert.equal(shared.files[0].type,'image/png');
  assert.deepEqual(Object.keys(shared),['files']);
});
test('cancel stays private and unsupported devices provide a fallback',async()=>{
  assert.equal(await load().share(new Blob()),'fallback');
  assert.equal(await load({canShare:()=>false,share:()=>{throw Error()}}).share(new Blob()),'fallback');
  for(const [name,result] of [['AbortError','cancel'],['NotAllowedError','fallback']])
    assert.equal(await load({canShare:()=>true,share:async()=>{throw {name}}}).share(new Blob()),result);
});

function fixture() {
  const ids = new Map();
  const get = id => {
    if (!ids.has(id)) ids.set(id,{
      click(){this.clicked=true;}, showModal(){this.open=true;},
      close(){this.open=false;this.onclose?.();},
    });
    return ids.get(id);
  };
  const png = new Blob(['pixels'],{type:'image/png'});
  const canvas = {toBlob(fn){fn(png);},getContext:()=>({drawImage(){}}),remove(){this.removed=true;}};
  const window = {addEventListener(name,fn){this[name]=fn;},print(){this.printed=true;}};
  const document = {getElementById:get, createElement:()=>canvas,body:{
    append(node){this.rendered=node;},setAttribute(){},removeAttribute(){},
  }};
  const navigator = {clipboard:{write:async()=>{throw Error('denied')}}};
  const bitmap = {width:8192,height:4096,close(){this.closed=true;}};
  const context = {window,document,navigator,File,Blob,createImageBitmap:async()=>bitmap,ClipboardItem:class {}};
  vm.runInNewContext(fs.readFileSync(__dirname+'/materials.js','utf8'),context,{filename:__dirname+'/materials.js'});
  const events = [];
  window.classroomMaterials.bind({
    snapshot:()=>canvas,download:data=>events.push(data),notify:msg=>events.push(msg),loadPhoto:img=>events.push(img),
  });
  return {get,events,window,canvas,bitmap,png,navigator};
}
test('photo picker handles cancellation, bad input and bounded decoding',async()=>{
  const {get,bitmap,events,canvas}=fixture();
  get('photoOpen').onclick();
  const input=get('photoFile');
  assert.ok(input.clicked);
  input.files=[];
  await input.onchange();
  assert.equal(events.length,0);
  input.files=[{type:'image/svg+xml',size:12}];
  await input.onchange();
  assert.match(events.pop(),/JPG/);
  input.files=[{type:'image/jpeg',size:400}];
  await input.onchange();
  assert.equal(events.pop(),canvas);
  assert.equal(canvas.width,4096);
  assert.equal(canvas.height,2048);
  assert.ok(bitmap.closed);
  assert.equal(input.disabled,false);
  assert.equal(input.value,'');
});
test('share fallback saves the same frame after clipboard denial',async()=>{
  const {get,events,png,navigator}=fixture();
  await get('shareScreen').onclick();
  assert.ok(get('shareOptions').open);
  await get('copyScreen').onclick();
  assert.equal(get('copyError').hidden,false);
  get('shareSave').onclick();
  assert.equal(events.pop(),png);
  assert.equal(get('shareOptions').open,false);
  navigator.clipboard.write=async()=>{};
  await get('shareScreen').onclick();
  await get('copyScreen').onclick();
  assert.match(events.pop(),/복사/);
});
test('print snapshot is removed after print or failure',()=>{
  const {window,get,canvas,events}=fixture();
  get('printScreen').onclick();
  assert.ok(window.printed);
  window.beforeprint();
  assert.equal(canvas.id,'printFrame');
  window.afterprint();
  assert.ok(canvas.removed);
  window.print=()=>{throw Error('printer')};
  get('printScreen').onclick();
  assert.match(events.pop(),/인쇄창/);
});
