const { app, BrowserWindow, dialog, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const appPagePath = path.join(__dirname, app.isPackaged === false ? '.web-build' : '.', 'index.html');
const appPageUrl = pathToFileURL(appPagePath).href;

function configurePermissions(contents) {
  function isAppMainFrame(requester, details) {
    return requester === contents &&
      details?.isMainFrame === true &&
      details.requestingUrl === appPageUrl &&
      contents.getURL() === appPageUrl;
  }

  contents.session.setPermissionCheckHandler((requester, permission, _origin, details) =>
    isAppMainFrame(requester, details) &&
    (permission === 'fullscreen' || (permission === 'media' && details.mediaType === 'video')),
  );
  contents.session.setPermissionRequestHandler((requester, permission, reply, details) => {
    const videoOnly = details?.mediaTypes?.length === 1 && details.mediaTypes[0] === 'video';
    const allowed = isAppMainFrame(requester, details) &&
      (permission === 'fullscreen' || (permission === 'media' && videoOnly));
    reply(allowed);
  });
}

async function openAppWindow() {
  const window = new BrowserWindow({
    title: '놀화상기',
    width: 1280,
    height: 850,
    minWidth: 720,
    minHeight: 480,
    backgroundColor: '#11151b',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'assets', 'knolcam-icon.png'),
    show: false,
    webPreferences: {
      partition: 'persist:knolcam',
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  const contents = window.webContents;
  configurePermissions(contents);
  const links = new Set([
    'https://knolquiz.com/', 'https://story.knolquiz.com/', 'https://art.knolquiz.com/',
    'https://print.knolquiz.com/', 'https://discuss.knolquiz.com/', 'https://name.knolquiz.com/',
  ]);
  contents.setWindowOpenHandler(({ url, frameName } = {}) => {
    if (contents.getURL() === appPageUrl) {
      if (url === 'about:blank' && frameName === 'classroom-display')
        return { action:'allow', overrideBrowserWindowOptions: {
          autoHideMenuBar:true, webPreferences:{sandbox:true, contextIsolation:true, nodeIntegration:false},
        }};
      if (links.has(url)) shell.openExternal(url).catch(() =>
        dialog.showErrorBox('놀화상기', '브라우저에서 서비스를 열 수 없습니다.'));
    }
    return {action:'deny'};
  });
  contents.on('did-create-window', child => {
    child.webContents.setWindowOpenHandler(() => ({action:'deny'}));
    child.webContents.on('will-frame-navigate', event => event.preventDefault());
    child.webContents.on('will-redirect', event => event.preventDefault());
  });
  contents.on('will-frame-navigate', (event) => event.preventDefault());
  contents.on('will-redirect', (event) => event.preventDefault());

  window.once('ready-to-show', () => {
    window.maximize();
    window.show();
  });
  await window.loadFile(appPagePath);
}

app.whenReady().then(openAppWindow).catch((error) => {
  console.error('Failed to open KnolCam', error);
  dialog.showErrorBox('놀캠', '놀캠 화면을 열 수 없습니다. 앱을 다시 실행해 주세요.');
  app.quit();
});
app.on('window-all-closed', () => app.quit());
