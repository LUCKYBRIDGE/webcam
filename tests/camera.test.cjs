const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const path = require('node:path');
const vm = require('node:vm');

const appFile = path.resolve(__dirname, '../production/app.js');
const script = fs.readFileSync(appFile, 'utf8');
const workspaceFile = path.resolve(__dirname, '../production/workspace-ui.js');
const workspaceScript = fs.readFileSync(workspaceFile, 'utf8');

function setup({
  board,
  enumerateDevices,
  getUserMedia,
  hidden = false,
  play,
  savedDevices = new Map(),
  supported = true,
} = {}) {
  const elements = new Map();
  const mediaEvents = new Map();
  const documentEvents = new Map();
  const windowEvents = new Map();
  const timers = new Map();
  const requests = [];
  const downloads = [];
  const transforms = [];
  const canvasContext = {
    clearRect() {},
    drawImage() {},
    scale(...values) {
      transforms.push(['scale', ...values]);
    },
    fillRect() {},
    save() {},
    translate() {},
    rotate(...values) {
      transforms.push(['rotate', ...values]);
    },
    restore() {},
  };
  let nextTimer = 0;
  let stopped = 0;
  let disconnected;
  function createStream(deviceId) {
    const track = {
      label: deviceId === 'camera-1' ? 'Built-in Camera' : 'Document Camera',
      stop: () => stopped++,
      getSettings: () => ({ deviceId, width: 1920, height: 1080 }),
      addEventListener: (type, handler) => {
        if (type === 'ended') disconnected = handler;
      },
    };
    return { getTracks: () => [track], getVideoTracks: () => [track] };
  }
  function element(id) {
    if (!elements.has(id)) {
      const attributes = new Map();
      const styles = new Map();
      const events = new Map();
      elements.set(id, {
        value: id === 'quality' ? 'auto' : '',
        hidden: id === 'still',
        dataset:{}, options:[], toggleAttribute(name,flag) {if(flag) attributes.set(name,'');else attributes.delete(name);},
        contains:()=>false, focus(){},
        width: 300,
        height: 150,
        clientWidth: 800,
        clientHeight: 600,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
        getContext: () => canvasContext,
        style: {
          setProperty: (name, value) => styles.set(name, String(value)),
          getPropertyValue: (name) => styles.get(name),
        },
        classList: { add() {}, remove() {}, toggle() {} },
        getAttribute: (name) => attributes.get(name),
        setAttribute: (name, value) => attributes.set(name, String(value)),
        removeAttribute: (name) => attributes.delete(name),
        replaceChildren(...options) {
          this.options = options;
          this.value = options[0]?.value;
        },
        click() {
          this.onclick?.({ detail: 0 });
        },
        addEventListener(type, listener) { events.set(type, listener); },
        dispatch(type, event) { events.get(type)?.(event); },
        showModal() { this.open = true; },
        querySelector: () => ({ offsetHeight: 0 }),
        pause() {},
        play: play ?? (async () => {}),
      });
    }
    return elements.get(id);
  }
  const mediaDevices = {
    enumerateDevices:
      enumerateDevices ??
      (async () => [
        { kind: 'videoinput', label: 'Built-in Camera', deviceId: 'camera-1' },
        { kind: 'videoinput', label: 'Another Camera', deviceId: 'camera-2' },
      ]),
    addEventListener: (type, handler) => mediaEvents.set(type, handler),
    getUserMedia: async (constraints) => {
      requests.push(constraints);
      const stream = createStream(
        constraints.video.deviceId?.exact ?? 'camera-1',
      );
      return getUserMedia ? getUserMedia(constraints, stream) : stream;
    },
  };
  const context = vm.createContext({
      navigator: { mediaDevices: supported ? mediaDevices : undefined },
      localStorage: {
        getItem: (key) => savedDevices.get(key) ?? null,
        setItem: (key, value) => savedDevices.set(key, value),
        removeItem: (key) => savedDevices.delete(key),
      },
      document: {
        get hidden() {
          return hidden;
        },
        querySelectorAll:()=>[],
        getElementById: element,
        createElement(tag) {
          if (tag === 'a')
            return {
              click() {
                downloads.push(this.download);
              },
            };
          assert.equal(tag, 'canvas');
          return {
            getContext: () => canvasContext,
            toBlob(callback, type) {
              assert.equal(type, 'image/png');
              callback({ type });
            },
          };
        },
        addEventListener: (type, handler) => documentEvents.set(type, handler),
        body: element('body'),
      },
      window: {
        classroomBoard: board,
        classroomMaterials: {bind(){}}, classroomHub: {bind(){}},
        classroomMirror: {bind:()=>({sync(){},redraw(){}})},
        addEventListener: (type, handler) => windowEvents.set(type, handler),
      },
      devicePixelRatio: 2,
      URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
      Option: class {
        constructor(label, value) {
          this.dataset = {};
          this.cloneNode = () => new this.constructor(label,value);
          this.label = label;
          this.value = value;
        }
      },
      ResizeObserver: class {
        observe() {}
      },
      setTimeout: (callback) => {
        const id = ++nextTimer;
        timers.set(id, () => {
          timers.delete(id);
          return callback();
        });
        return id;
      },
      clearTimeout: (id) => timers.delete(id),
  });
  vm.runInContext(workspaceScript, context, { filename: workspaceFile });
  vm.runInContext(script, context, { filename: appFile });
  return {
    element,
    requests,
    downloads,
    transforms,
    timers,
    leave: (persisted = false) => windowEvents.get('pagehide')({ persisted }),
    restore: () => windowEvents.get('pageshow')?.({ persisted: true }),
    settle: () => new Promise((resolve) => setImmediate(resolve)),
    hide: () => {
      hidden = true;
      documentEvents.get('visibilitychange')?.();
    },
    show: () => {
      hidden = false;
      documentEvents.get('visibilitychange')?.();
    },
    pressKey(code, key, overrides = {}) {
      documentEvents.get('keydown')({
        code,
        key,
        target: { matches: () => false },
        preventDefault() {},
        ...overrides,
      });
    },
    stopped: () => stopped,
    changeDevices: () => mediaEvents.get('devicechange')(),
    disconnect: () => disconnected(),
  };
}

function cameraError(name) {
  return Object.assign(new Error('browser-specific text'), { name });
}

test('visible startup opens the built-in camera without waiting for label enumeration', async () => {
  const app = setup({ enumerateDevices: () => new Promise(() => {}) });
  await app.settle();
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].video.deviceId, undefined);
  assert.match(app.element('status').textContent, /Built-in Camera/);
});

test('a hidden tab waits until visible before asking for the camera', async () => {
  const app = setup({ hidden: true });
  await app.changeDevices();
  assert.equal(app.requests.length, 0);
  app.show();
  await app.settle();
  assert.equal(app.requests.length, 1);
});

test('explicit camera start and stop controls the stream and reconnect intent', async () => {
  const app = setup();
  await app.settle();
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].audio, false);
  assert.equal(app.requests[0].video.width.exact, 2560);
  assert.match(app.element('status').textContent, /연결됨/);
  assert.match(app.element('start').textContent, /끄기/);
  await app.element('start').onclick();
  assert.equal(app.stopped(), 1);
  assert.equal(app.element('video').srcObject, null);
  assert.equal(app.element('hint').hidden, false);
  assert.match(app.element('start').textContent, /시작/);
  await app.changeDevices();
  assert.equal(app.timers.size, 0);
});

test('camera unplug reconnects only while camera remains enabled', async () => {
  const app = setup();
  await app.settle();
  app.disconnect();
  assert.equal(app.timers.size, 1);
  const [timerId, retry] = [...app.timers][0];
  app.timers.delete(timerId);
  await retry();
  assert.equal(app.requests.length, 2);
  assert.match(app.element('status').textContent, /연결됨/);
  await app.element('start').onclick();
  assert.equal(app.timers.size, 0);
});

test('blocked permission tells the user how to retry and does not fall back', async () => {
  const app = setup({
    getUserMedia: async () => {
      throw cameraError('NotAllowedError');
    },
  });
  await app.settle();
  assert.equal(app.requests.length, 1);
  assert.match(app.element('status').textContent, /사이트 설정/);
  assert.match(app.element('start').textContent, /시작/);
  await app.changeDevices();
  assert.equal(app.requests.length, 1);
  assert.equal(app.timers.size, 0);
});

test('failed video playback releases the newly opened camera', async () => {
  const app = setup({
    play: async () => {
      throw cameraError('AbortError');
    },
  });
  await app.settle();
  assert.equal(app.stopped(), 1);
  assert.equal(app.element('video').srcObject, null);
  assert.match(app.element('start').textContent, /시작/);
});

test('blocked playback gives playback guidance after camera permission succeeded', async () => {
  const app = setup({
    play: async () => {
      throw cameraError('NotAllowedError');
    },
  });
  await app.settle();
  assert.equal(app.stopped(), 1);
  assert.match(app.element('status').textContent, /자동 재생.*카메라 시작/);
  assert.match(app.element('start').textContent, /시작/);
  assert.equal(app.timers.size, 0);
});

test('browsers without a camera API display actionable guidance', async () => {
  const app = setup({ supported: false });
  await app.settle();
  assert.match(app.element('status').textContent, /HTTPS/);
  assert.equal(app.requests.length, 0);
});

test('automatic quality falls back from exact QHD to ideal Full HD', async () => {
  const app = setup({
    getUserMedia: async (constraints, stream) => {
      if (constraints.video.width.exact)
        throw cameraError('OverconstrainedError');
      return stream;
    },
  });
  await app.settle();
  assert.equal(app.requests.length, 2);
  assert.equal(app.requests[1].video.width.ideal, 1920);
  assert.match(app.element('status').textContent, /1920×1080/);
});

test('late startup enumeration does not overwrite a permission error', async () => {
  let respondWithDevices;
  const app = setup({
    enumerateDevices: () =>
      new Promise((resolve) => {
        respondWithDevices = resolve;
      }),
    getUserMedia: async () => {
      throw cameraError('NotAllowedError');
    },
  });
  await app.settle();
  respondWithDevices([]);
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(app.element('status').textContent, /사이트 설정/);
});

test('leaving the app releases a camera that finishes opening afterward', async () => {
  let openCamera;
  const app = setup({
    getUserMedia: (_constraints, stream) =>
      new Promise((resolve) => {
        openCamera = () => resolve(stream);
      }),
  });
  assert.equal(app.element('devices').disabled, true);
  assert.equal(app.element('quality').disabled, true);
  app.leave();
  openCamera();
  await app.settle();
  assert.equal(app.element('devices').disabled, false);
  assert.equal(app.element('quality').disabled, false);
  assert.equal(app.stopped(), 1);
  assert.equal(app.element('video').srcObject, null);
  assert.match(app.element('status').textContent, /종료/);
});

test('restoring a cached page reconnects an active camera and keeps the captured view', async () => {
  const app = setup();
  await app.settle();
  app.element('shot').onclick();
  app.leave(true);
  assert.equal(app.stopped(), 1);
  assert.equal(app.element('video').srcObject, null);
  assert.equal(app.element('still').hidden, false);
  app.element('save').onclick();
  assert.match(app.downloads[0], /\.png$/);

  app.hide();
  app.restore();
  await app.settle();
  assert.equal(app.requests.length, 1);
  app.show();
  await app.settle();
  assert.equal(app.requests.length, 2);
  assert.equal(app.element('still').hidden, false);
  assert.ok(app.element('video').srcObject);

  app.element('start').onclick();
  app.leave(true);
  app.restore();
  await app.settle();
  assert.equal(app.requests.length, 2);
  assert.equal(app.element('still').hidden, true);
});

test('a cached page waits for one pending request to settle before opening another', async () => {
  const allowCamera = [];
  const app = setup({
    getUserMedia: (_constraints, nextStream) =>
      new Promise((resolve) => {
        allowCamera.push(() => resolve(nextStream));
      }),
  });
  app.leave(true);
  app.restore();
  assert.equal(app.requests.length, 1);
  allowCamera[0]();
  await app.settle();
  assert.equal(app.stopped(), 1);
  assert.equal(app.requests.length, 2);
  assert.equal(app.element('video').srcObject, null);
  allowCamera[1]();
  await app.settle();
  assert.match(app.element('status').textContent, /연결됨/);
});

test('permission denial while a page is cached cancels its pending restore', async () => {
  let denyCamera;
  const app = setup({
    getUserMedia: () =>
      new Promise((_resolve, reject) => {
        denyCamera = () => reject(cameraError('NotAllowedError'));
      }),
  });
  app.leave(true);
  app.restore();
  denyCamera();
  await app.settle();
  assert.equal(app.requests.length, 1);
  assert.match(app.element('status').textContent, /사이트 설정/);
  assert.match(app.element('start').textContent, /시작/);
});

test('camera capture and PNG save keep the preview dimensions and app name', async () => {
  const app = setup();
  await app.settle();
  app.element('plus').onclick();
  assert.equal(app.element('zoomText').textContent, '125%');
  app.element('shot').onclick();
  assert.equal(app.element('still').hidden, false);
  assert.equal(app.element('video').hidden, true);
  assert.equal(app.element('still').width, 1600);
  assert.equal(app.element('still').height, 1200);
  assert.equal(app.element('zoomText').textContent, '100%');
  app.element('save').onclick();
  assert.match(app.downloads[0], /^놀캠-.*\.png$/);
  await app.element('pause').onclick();
  assert.equal(app.element('still').hidden, true);
  assert.equal(app.element('video').hidden, false);
});

test('selected camera and full HD are used when settings change after startup', async () => {
  const app = setup();
  await app.settle();
  app.element('devices').value = 'camera-2';
  await app.element('devices').onchange();
  assert.equal(app.requests[1].video.deviceId.exact, 'camera-2');
  app.element('quality').value = '1920';
  await app.element('quality').onchange();
  assert.equal(app.requests[2].video.width.ideal, 1920);
  assert.equal(app.requests[2].video.height.ideal, 1080);
  assert.equal(app.stopped(), 2);
});

test('automatic camera selection stays selected while showing the active camera', async () => {
  const app = setup();
  await app.settle();
  await app.changeDevices();
  assert.equal(app.element('devices').value, '');
  app.element('devices').value = 'camera-2';
  await app.element('devices').onchange();
  await app.changeDevices();
  assert.equal(app.element('devices').value, 'camera-2');
  app.element('devices').value = '';
  await app.element('devices').onchange();
  await app.changeDevices();
  assert.equal(app.requests.at(-1).video.deviceId, undefined);
  assert.equal(app.element('devices').value, '');
});

test('capture matches the preview by rotating before applying horizontal reflection', async () => {
  const app = setup();
  await app.settle();
  app.element('plus').onclick();
  app.element('rotate').onclick();
  app.element('flip').onclick();
  app.element('shot').onclick();
  assert.deepEqual(app.transforms, [
    ['scale', 2, 2],
    ['scale', 1.25, 1.25],
    ['rotate', Math.PI / 2],
    ['scale', -1, 1],
  ]);
});

test('preview and export use independent flip axes and capture clears both pressed states', async () => {
  const app = setup();
  await app.settle();
  const xButton = app.element('flip');
  const yButton = app.element('flipY');
  const stage = app.element('stage');
  const expectFlips = (x, y) => {
    assert.equal(stage.style.getPropertyValue('--fx'), String(x));
    assert.equal(stage.style.getPropertyValue('--fy'), String(y));
    assert.equal(xButton.getAttribute('aria-pressed'), String(x === -1));
    assert.equal(yButton.getAttribute('aria-pressed'), String(y === -1));
  };

  expectFlips(1, 1);
  xButton.onclick();
  expectFlips(-1, 1);
  app.pressKey('KeyY', 'y');
  expectFlips(-1, -1);
  app.pressKey('KeyX', 'x');
  expectFlips(1, -1);
  app.element('save').onclick();
  assert.deepEqual(app.transforms.at(-1), ['scale', 1, -1]);

  xButton.onclick();
  app.element('rotate').onclick();
  app.element('shot').onclick();
  assert.deepEqual(app.transforms.slice(-2), [
    ['rotate', Math.PI / 2],
    ['scale', -1, -1],
  ]);
  expectFlips(1, 1);
});

test('returning from a paused capture resumes the live camera', async () => {
  let starts = 0;
  const app = setup({
    play: async () => {
      starts += 1;
    },
  });
  await app.settle();
  await app.element('pause').onclick();
  assert.match(app.element('status').textContent, /일시정지/);
  app.element('shot').onclick();
  await app.element('pause').onclick();
  assert.equal(starts, 2);
  assert.equal(app.element('still').hidden, true);
  assert.equal(app.element('video').hidden, false);
  assert.match(
    app.element('status').textContent,
    /실시간.*Built-in Camera.*1920×1080/,
  );
});

test('a camera plugged in after startup becomes available without pressing Start', async () => {
  let pluggedIn = false;
  const app = setup({
    enumerateDevices: async () =>
      pluggedIn ? [{ kind: 'videoinput', deviceId: 'camera-1' }] : [],
    getUserMedia: async (_constraints, stream) => {
      if (!pluggedIn) throw cameraError('NotFoundError');
      return stream;
    },
  });
  await app.settle();
  assert.match(app.element('status').textContent, /카메라.*연결/);
  pluggedIn = true;
  await app.changeDevices();
  await app.settle();
  assert.match(app.element('status').textContent, /연결됨/);
});

test('cancelling an automatic retry prevents reconnection on device changes and back navigation', async () => {
  const app = setup({
    getUserMedia: async () => {
      throw cameraError('NotFoundError');
    },
  });
  await app.settle();
  assert.match(app.element('start').textContent, /연결 취소/);
  assert.equal(app.timers.size, 1);
  app.element('start').onclick();
  await app.changeDevices();
  app.leave(true);
  app.restore();
  await app.settle();
  assert.equal(app.requests.length, 1);
  assert.equal(app.timers.size, 0);
  assert.match(app.element('start').textContent, /시작/);
});

test('a USB device change can recover after the timed retries are exhausted', async () => {
  let pluggedIn = false;
  const app = setup({
    enumerateDevices: async () =>
      pluggedIn ? [{ kind: 'videoinput', deviceId: 'camera-1' }] : [],
    getUserMedia: async (_constraints, nextStream) => {
      if (!pluggedIn) throw cameraError('NotFoundError');
      return nextStream;
    },
  });
  await app.settle();
  for (let retry = 0; retry < 5; retry++) {
    const [run] = app.timers.values();
    await run();
  }
  assert.equal(app.requests.length, 6);
  assert.equal(app.timers.size, 0);
  assert.match(app.element('status').textContent, /재연결 대기/);
  pluggedIn = true;
  await app.changeDevices();
  assert.equal(app.requests.length, 7);
  assert.match(app.element('status').textContent, /연결됨/);
});

test('overlapping devicechange notifications start at most one replacement attempt', async () => {
  const updates = [];
  let waitForDeviceList = false;
  const app = setup({
    enumerateDevices: () =>
      waitForDeviceList
        ? new Promise((resolve) => updates.push(resolve))
        : Promise.resolve([]),
    getUserMedia: async () => {
      throw cameraError('NotFoundError');
    },
  });
  await app.settle();
  waitForDeviceList = true;
  const first = app.changeDevices();
  const second = app.changeDevices();
  updates[0]([]);
  await first;
  updates[1]([]);
  await second;
  assert.equal(app.requests.length, 2);
  assert.equal(app.timers.size, 1);
});

test('remembered camera stays exact across reload and a USB disconnect with no ended event', async () => {
  const savedDevices = new Map();
  const first = setup({ savedDevices });
  await first.settle();
  first.element('devices').value = 'camera-2';
  await first.element('devices').onchange();
  assert.match(first.element('status').textContent, /Document Camera/);

  let pluggedIn = true;
  const second = setup({
    savedDevices,
    enumerateDevices: async () => [
      { kind: 'videoinput', deviceId: 'camera-1' },
      ...(pluggedIn ? [{ kind: 'videoinput', deviceId: 'camera-2' }] : []),
    ],
    getUserMedia: async (constraints, stream) => {
      if (!pluggedIn && constraints.video.deviceId?.exact === 'camera-2')
        throw cameraError('NotFoundError');
      return stream;
    },
  });
  await second.settle();
  assert.equal(second.requests[0].video.deviceId.exact, 'camera-2');
  second.element('shot').onclick();
  pluggedIn = false;
  await second.changeDevices();
  assert.equal(second.element('video').srcObject, null);
  assert.equal(second.element('still').hidden, false);
  await [...second.timers.values()][0]();
  assert.ok(
    second.requests.every(
      (request) => request.video.deviceId.exact === 'camera-2',
    ),
  );
  pluggedIn = true;
  await second.changeDevices();
  await second.settle();
  assert.match(second.element('status').textContent, /Document Camera/);
  assert.equal(second.element('still').hidden, false);
});

test('switching the camera off during a permission request releases a late stream', async () => {
  let permitCamera;
  const app = setup({
    getUserMedia: (_constraints, stream) =>
      new Promise((resolve) => {
        permitCamera = () => resolve(stream);
      }),
  });
  assert.equal(app.element('start').disabled, false);
  app.element('start').onclick();
  permitCamera();
  await app.settle();
  await app.changeDevices();
  assert.equal(app.requests.length, 1);
  assert.equal(app.stopped(), 1);
  assert.equal(app.element('video').srcObject, null);
  assert.match(app.element('start').textContent, /시작/);
});

test('startup can use the built-in camera if the saved USB camera is absent', async () => {
  const savedDevices = new Map([['knolcam.camera-device.v1', 'camera-2']]);
  const app = setup({
    savedDevices,
    enumerateDevices: async () => [
      { kind: 'videoinput', deviceId: 'camera-1' },
    ],
    getUserMedia: async (constraints, stream) => {
      if (constraints.video.deviceId?.exact === 'camera-2')
        throw cameraError('NotFoundError');
      return stream;
    },
  });
  await app.settle();
  assert.equal(app.requests[0].video.deviceId.exact, 'camera-2');
  assert.equal(app.requests[1].video.deviceId, undefined);
  assert.equal(app.element('devices').value, '');
  assert.equal(savedDevices.get('knolcam.camera-device.v1'), 'camera-2');
  assert.match(
    app.element('status').textContent,
    /저장한 카메라.*Built-in Camera/,
  );
});

test('a saved device does not fall back after a permission denial', async () => {
  const app = setup({
    savedDevices: new Map([['knolcam.camera-device.v1', 'camera-2']]),
    getUserMedia: async () => {
      throw cameraError('NotAllowedError');
    },
  });
  await app.settle();
  await app.changeDevices();
  assert.equal(app.requests.length, 1);
  assert.equal(app.requests[0].video.deviceId.exact, 'camera-2');
  assert.match(app.element('status').textContent, /사이트 설정/);
});

test('the board shortcuts and PNG export work even with no video input', () => {
  const calls = [];
  const board = {
    mode: 'camera',
    get ink() {
      return this.mode === 'camera' ? null : {};
    },
    setMode(next) {
      this.mode = next;
    },
    cancelTextPlacement() {},
    openText(fromKeyboard) {
      calls.push(['editor', fromKeyboard]);
    },
    drawText(_context, width, height) {
      calls.push(['png', width, height]);
    },
  };
  const app = setup({ board, supported: false });
  app.pressKey('Digit2', '2');
  assert.equal(board.mode, 'chalk');
  assert.equal(app.element('cameraTools').hidden, true);
  assert.equal(app.element('textBtn').hidden, false);
  app.pressKey('KeyN', 'n');
  app.pressKey('KeyS', 's');
  assert.match(app.downloads[0], /^놀캠-.*\.png$/);
  assert.deepEqual(calls, [
    ['editor', true],
    ['png', 800, 600],
  ]);
  app.pressKey('Digit3', '3');
  assert.equal(app.element('color').value, '#182430');
  app.pressKey('Digit1', '1');
  assert.equal(board.mode, 'camera');
  assert.equal(app.element('cameraTools').hidden, false);
  assert.equal(app.element('textBtn').hidden, true);
});


test('scene shortcuts respect modal editing, Num Lock and a prior widget handler', () => {
  const board = {
    mode: 'camera',
    get ink() { return this.mode === 'camera' ? null : {}; },
    setMode(next) { this.mode = next; },
    cancelTextPlacement() {},
  };
  const app = setup({ board, supported: false });
  app.element('boardTextDialog').open = true;
  app.pressKey('Digit2', '2');
  assert.equal(board.mode, 'camera');
  app.element('boardTextDialog').open = false;
  app.pressKey('Numpad2', 'ArrowDown');
  app.pressKey('Digit2', '2', { defaultPrevented: true });
  assert.equal(board.mode, 'camera');
  app.pressKey('Numpad2', '2');
  assert.equal(board.mode, 'chalk');
});


test('clearing a board runs on explicit confirmation before shortcut focus returns', () => {
  const cleared = [];
  const board = {
    mode: 'camera',
    get ink() { return this.mode === 'camera' ? null : {}; },
    setMode(next) { this.mode = next; },
    cancelTextPlacement() {},
    clear() { cleared.push(this.mode); },
  };
  const app = setup({ board, supported: false });
  app.pressKey('Digit2', '2');
  app.element('clear').onclick();
  const dialog = app.element('clearDialog');
  assert.equal(dialog.open, true);
  dialog.dispatch('submit', { submitter: { value: 'cancel' } });
  assert.deepEqual(cleared, []);
  dialog.dispatch('submit', { submitter: { value: 'clear' } });
  dialog.open = false;
  app.pressKey('Digit3', '3');
  assert.deepEqual(cleared, ['chalk']);
  assert.equal(board.mode, 'white');
});


test('camera zoom buttons and range share the same limits and reset', async () => {
  const app = setup();
  await app.settle();
  for (let i = 0; i < 25; i++) app.element('plus').onclick();
  assert.equal(app.element('zoomText').textContent, '600%');
  assert.equal(app.element('plus').disabled, true);
  const range = app.element('zoomSlider');
  assert.equal(String(range.value), '600');
  range.value = '325';
  range.oninput();
  assert.equal(app.element('zoomText').textContent, '325%');
  app.element('zero').onclick();
  assert.equal(app.element('zoomText').textContent, '100%');
  assert.equal(app.element('minus').disabled, true);
});

test('wheel zoom keeps the cursor area in view and skips browser zoom gestures', async () => {
  const app = setup();
  await app.settle();
  const stage = app.element('stage');
  let prevented = false;
  const wheel = {
    clientX: 650, clientY: 300, deltaY: -200, deltaMode: 0,
    preventDefault() { prevented = true; },
  };
  stage.dispatch('wheel', { ...wheel, ctrlKey: true });
  assert.equal(prevented, false);
  assert.equal(app.element('zoomText').textContent, '100%');
  stage.dispatch('wheel', wheel);
  assert.equal(prevented, true);
  assert.ok(parseFloat(stage.style.getPropertyValue('--x')) < 0);
  app.element('zero').onclick();
  assert.equal(stage.style.getPropertyValue('--x'), '0px');
  assert.equal(stage.style.getPropertyValue('--y'), '0px');
});

test('capture releases the paused bitmap and playback releases the capture bitmap', async () => {
  const app = setup();
  await app.settle();
  Object.assign(app.element('video'), { videoWidth: 1280, videoHeight: 720 });
  await app.element('pause').onclick();
  assert.equal(app.element('pausedView').width, 1280);
  app.element('shot').onclick();
  assert.equal(app.element('pausedView').width, 1);
  assert.equal(app.element('still').width, 1600);
  await app.element('pause').onclick();
  assert.equal(app.element('still').width, 1);
});
