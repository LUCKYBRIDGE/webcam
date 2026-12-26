const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const { pathToFileURL } = require('node:url');
const vm = require('node:vm');

const appDirectory = path.resolve(__dirname, '..');
const appPage = pathToFileURL(path.join(appDirectory, 'index.html')).href;

async function startDesktop() {
  const permissions = {
    setPermissionCheckHandler(handler) { this.check = handler; },
    setPermissionRequestHandler(handler) { this.request = handler; },
  };
  const app = Object.assign(new EventEmitter(), {
    whenReady: () => Promise.resolve(),
    quit() {},
  });
  let window;

  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super();
      this.options = options;
      this.actions = [];
      this.webContents = Object.assign(new EventEmitter(), {
        session: permissions,
        getURL: () => appPage,
        setWindowOpenHandler(handler) { this.handleWindowOpen = handler; },
      });
      window = this;
    }

    async loadFile(file) { this.loadedFile = file; }
    maximize() { this.actions.push('maximize'); }
    show() { this.actions.push('show'); }
  }

  const electron = { app, BrowserWindow, session: { defaultSession: permissions } };
  const source = fs.readFileSync(path.join(appDirectory, 'main.cjs'), 'utf8');
  await vm.runInNewContext(source, {
    __dirname: appDirectory,
    require: (name) => name === 'electron' ? electron : require(name),
  });

  return { window, permissions };
}

test('desktop loads the bundled page and shows its first frame maximized', async () => {
  const { window } = await startDesktop();
  assert.equal(window.loadedFile, path.join(appDirectory, 'index.html'));
  assert.equal(window.options.show, false);
  assert.equal(window.options.webPreferences.sandbox, true);
  assert.equal(window.options.webPreferences.contextIsolation, true);
  assert.equal(window.options.webPreferences.nodeIntegration, false);

  window.emit('ready-to-show');
  assert.deepEqual(window.actions, ['maximize', 'show']);
});

test('desktop grants camera access only to the bundled main frame of its own window', async () => {
  const { window: { webContents }, permissions } = await startDesktop();
  const mainFrame = { isMainFrame: true, requestingUrl: appPage };
  const check = (contents, name, details) => permissions.check(contents, name, 'file://', details);
  const request = (contents, name, details) => {
    let allowed;
    permissions.request(contents, name, (result) => { allowed = result; }, details);
    return allowed;
  };

  assert.equal(check(webContents, 'media', { ...mainFrame, mediaType: 'video' }), true);
  assert.equal(request(webContents, 'media', { ...mainFrame, mediaTypes: ['video'] }), true);
  assert.equal(check(webContents, 'media', { ...mainFrame, mediaType: 'audio' }), false);
  assert.equal(request(webContents, 'media', { ...mainFrame, mediaTypes: ['video', 'audio'] }), false);
  assert.equal(request(webContents, 'media', mainFrame), false);
  assert.equal(request(webContents, 'display-capture', { ...mainFrame, mediaTypes: ['video'] }), false);
  assert.equal(request(webContents, 'media', { ...mainFrame, mediaTypes: ['video'], isMainFrame: false }), false);
  assert.equal(request(webContents, 'media', { ...mainFrame, mediaTypes: ['video'], requestingUrl: 'https://example.com/' }), false);
  assert.equal(check(null, 'media', { ...mainFrame, mediaType: 'video' }), false);
});

test('desktop denies renderer navigation, redirects, and new windows', async () => {
  const { window: { webContents } } = await startDesktop();
  for (const name of ['will-frame-navigate', 'will-redirect']) {
    let prevented = false;
    webContents.emit(name, { preventDefault() { prevented = true; } });
    assert.equal(prevented, true, name);
  }
  assert.equal(webContents.handleWindowOpen().action, 'deny');
});

test('desktop permits interactive fullscreen only from the bundled main frame', async () => {
  const { window: { webContents }, permissions } = await startDesktop();
  const mainFrame = { isMainFrame: true, requestingUrl: appPage };
  const request = (permission, details) => {
    let allowed;
    permissions.request(webContents, permission, (result) => { allowed = result; }, details);
    return allowed;
  };

  assert.equal(permissions.check(webContents, 'fullscreen', 'file://', mainFrame), true);
  assert.equal(request('fullscreen', mainFrame), true);
  assert.equal(request('automatic-fullscreen', mainFrame), false);
  assert.equal(request('fullscreen', { ...mainFrame, isMainFrame: false }), false);
  assert.equal(request('fullscreen', { ...mainFrame, requestingUrl: 'https://example.com/' }), false);
});

test('only a sandboxed classroom display may open inside the app', async () => {
  const {window:{webContents}} = await startDesktop();
  for (const url of ['file:///other.html','https://example.com','about:blank#link','javascript:void(0)'])
    assert.equal(webContents.handleWindowOpen({url,frameName:'classroom-display'}).action,'deny');
  assert.equal(webContents.handleWindowOpen({url:'about:blank',frameName:'other'}).action,'deny');
  const allowed = webContents.handleWindowOpen({url:'about:blank',frameName:'classroom-display'});
  assert.equal(allowed.action,'allow');
  assert.equal(allowed.overrideBrowserWindowOptions.webPreferences.sandbox,true);
  assert.equal(allowed.overrideBrowserWindowOptions.webPreferences.nodeIntegration,false);
});
