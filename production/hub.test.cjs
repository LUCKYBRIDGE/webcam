const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const html = fs.readFileSync(__dirname + '/index.html','utf8');

test('hub destinations open isolated tabs without sharing camera data', () => {
  const links = [...html.matchAll(/<a class="hub-link" href="([^"]+)" target="_blank" rel="noopener noreferrer">/g)];
  assert.deepEqual(links.map(match => match[1]), ['https://knolquiz.com/', 'https://story.knolquiz.com/',
    'https://art.knolquiz.com/', 'https://print.knolquiz.com/', 'https://discuss.knolquiz.com/', 'https://name.knolquiz.com/']);
  assert.doesNotMatch(html,/storyNotice/);
});

function setup() {
  const elements = new Map();
  function get(id) {
    if (!elements.has(id)) elements.set(id, {
      hidden:false, dataset:{}, clicks:0, children:[],
      addEventListener(name, fn) { this['on'+name]=fn; },
      append(child) { this.children.push(child); },
      setAttribute(key,value) { this[key] = value; },
      focus() {this.focused=true;},
      click() { this.clicks++; this.onclick?.(); },
      close() { this.open=false; },
      showModal() { this.open=true; },
    });
    return elements.get(id);
  }
  const window = {};
  const document = {getElementById:get, body:get('body'),createElement:()=>get(Symbol())};
  vm.runInNewContext(fs.readFileSync(__dirname + '/hub.js','utf8'),{window,document},{filename:__dirname+'/hub.js'});
  window.classroomHub.bind({dismissPopovers(){}, cancelTextPlacement(){}});
  get('servicesBtn').click();
  return {get,action:key=>get('hubActions').children.find(button=>button.dataset.action===key)};
}

test('camera shortcut cannot turn off a live camera or discard a frozen frame', () => {
  const {get,action} = setup();
  for (const view of ['live','frozen','empty']) {
    get('body').dataset.view=view;
    get('servicesBtn').click();
    action('camera').click();
    assert.equal(get('servicesPanel').open,false);
    assert.equal(get('start').clicks,0);
  }
  assert.equal(get('sceneCamera').clicks,3);
});
test('timer shortcut opens or focuses without stopping the countdown', () => {
  const {get,action}=setup();
  get('timerPanel').hidden=true;
  action('timer').click();
  assert.equal(get('timerBtn').clicks,1);
  get('timerPanel').hidden=false;
  get('servicesBtn').click();
  action('timer').click();
  assert.equal(get('timerBtn').clicks,1);
  assert.ok(get('timerToggle').focused);
});
test('actions use the existing local handlers and never dispatch arbitrary ids', () => {
  const {get,action}=setup();
  for (const [name,id] of Object.entries({chalk:'sceneChalk',white:'sceneWhite',focus:'focusView',mirror:'mirrorBtn'})) {
    get('servicesBtn').click();
    const item=action(name); item.dataset.action='clear';
    item.click(); assert.equal(get(id).clicks,1);
    assert.equal(get('clear').clicks,0);
    assert.ok(html.includes('id="'+id+'"'));
  }
});

test('selected board, active timer and mirror window are reflected on reopening', () => {
  const {get,action}=setup();
  get('body').dataset.scene='white';
  get('timerPanel').dataset.state='running';
  get('servicesBtn').click();
  assert.equal(action('white')['aria-current'],'true');
  assert.equal(action('chalk')['aria-current'],'false');
  assert.equal(action('timer').children[1].textContent,'진행 중');
  assert.equal(action('mirror').children[1].textContent,'수업 창 관리');
  get('secondDisplay').hidden=true;
  get('servicesBtn').click();
  assert.equal(action('mirror').children[1].textContent,'화면 연결 안내');
});
