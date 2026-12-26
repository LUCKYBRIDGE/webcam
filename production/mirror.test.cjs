const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const vm = require('node:vm');
const fs = require('node:fs');

test('release includes all versioned resources and preserves fallback', async () => {
  const code = execFileSync(process.execPath, [__dirname + '/build-worker.mjs'], {encoding:'utf8'});
  const {default: worker} = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
  const get = path => worker.fetch(new Request('https://example.org/' + path), {KNOLCAM:{fetch:()=>null}});
  const html = await get('').text();
  assert.doesNotMatch(html, /workspace-20261128/);
  assert.match(html, /mirror.js/);
  for (const [,path] of html.matchAll(/(?:src|href)="\.\/(workspace-[^"]+)"/g)) {
    assert.ok(get(path)?.ok, path);
  }
  assert.equal(get('downloads/file.exe'), null);
});

test('student view reuses stream and scales without distortion', () => {
  const context = {window:{}};
  vm.runInNewContext(fs.readFileSync(__dirname + '/mirror.js','utf8'),context, {filename: __dirname + '/mirror.js'});
  const {fit, source} = context.window.classroomMirror;
  assert.equal(fit(800,600,1920,1080), 1.8);
  assert.equal(fit(800,600,400,900), .5);
  assert.equal(fit(0,0,400,900), 0);
  const stream = {};
  assert.equal(source('camera','live',stream),stream);
  for (const scene of ['chalk','white']) assert.equal(source(scene,'live',stream),null);
  for (const view of ['empty','frozen']) assert.equal(source('camera',view,stream),null);
});

function setup({mobile = false, blocked = false} = {}) {
  const frames = [];
  const ids = new Map();
  function element() {
    const children = [];
    return {
      style: {}, dataset: {}, children, width: 100, height: 80,
      clientWidth: 600, clientHeight: 400,
      append(child) { children.push(child); },
      focus() { this.focused = true; },
      setAttribute(key) { this[key] = true; },
      removeAttribute(key) { delete this[key]; },
      addEventListener(name, fn) { this['on' + name] = fn; },
      cloneNode: element,
      getContext: () => ({clearRect() {}, drawImage() {}}),
      showModal() { this.open = true; },
      close() { this.open = false; },
    };
  }
  function get(id) {
    if (!ids.has(id)) ids.set(id,element());
    return ids.get(id);
  }
  const document = {
    ...element(), body: element(), documentElement: element(),
    querySelector: () => ({href:'https://example.org/style.css'}), getElementById:get,
  };
  const popup = {
    ...element(), innerWidth:1200, innerHeight:800,
    document: {body:element(),head:element(),documentElement:element(),createElement:element},
    requestAnimationFrame(fn) { frames.push(fn); },
    close() { this.closed = true; this.onpagehide(); },
  };
  const window = {...element(),open: () => blocked ? null : popup, classroomBoard:{ink:element(),cancelTextPlacement() {}}};
  document.body.dataset = {scene:'camera',view:'live'};
  get('video').srcObject = {};
  get('exitFocus').hidden = true;
  vm.runInNewContext(fs.readFileSync(__dirname + '/mirror.js','utf8'),
    {window,document,navigator:{platform:'Win32'}}, {filename:__dirname + '/mirror.js'});
  const controller = window.classroomMirror.bind({
    isMobile:mobile, isAndroid:mobile, isIos:false, dismissPopovers() {},
  });
  get('mirrorBtn').onclick();
  return {get, popup, window, document, controller, frames};
}

test('popup coalesces changes, isolates boards and releases the camera on close', () => {
  const {get,popup,document,controller,frames,window} = setup();
  get('openDisplay').onclick();
  controller.sync();
  controller.redraw();
  assert.equal(frames.length,1);
  frames.shift()();
  const [stage] = popup.document.body.children;
  const [video,still,ink] = stage.children;
  assert.equal(stage.style.transform,'scale(2)');
  assert.equal(video.srcObject,get('video').srcObject);
  assert.equal(ink.hidden,false);
  get('openDisplay').onclick();
  assert.ok(popup.focused);
  document.body.dataset.view = 'frozen';
  controller.redraw(true);
  frames.shift()();
  assert.equal(video.srcObject,null);
  assert.equal(still.hidden,false);
  document.body.dataset.scene = 'chalk';
  controller.redraw(true);
  frames.shift()();
  assert.equal(still.width,1);
  assert.equal(still.hidden,true);
  assert.equal(popup.document.body.dataset.scene,'chalk');
  window.onpagehide();
  assert.ok(popup.closed);
  assert.ok(get('closeDisplay').hidden);
  controller.redraw();
  assert.equal(frames.length,0);
});

test('popup blocker keeps dialog open and focus mode can exit without fullscreen', () => {
  const {get,document} = setup({blocked:true});
  get('openDisplay').onclick();
  assert.ok(get('mirrorDialog').open);
  assert.match(get('displayNotice').textContent,/팝업/);
  get('focusView').onclick();
  assert.equal(get('exitFocus').hidden,false);
  document.onkeydown({target:{},key:'Escape',preventDefault() {}});
  assert.ok(get('exitFocus').hidden);
  assert.ok(get('mirrorBtn').focused);
  assert.equal(document.body['data-focus'],undefined);
});

test('mobile hides popup controls, keeps Android instructions and restores after fullscreen', () => {
  const {get,document} = setup({mobile:true});
  assert.ok(get('secondDisplay').hidden);
  assert.ok(get('mirrorIos').hidden);
  assert.equal(get('mirrorAndroid').hidden,false);
  document.documentElement.requestFullscreen = async () => {};
  get('focusView').onclick();
  document.onfullscreenchange();
  assert.ok(get('exitFocus').hidden);
});
