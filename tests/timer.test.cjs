const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const timerFile = path.join(__dirname, '../timer.js');

function memoryStorage() {
  const entries = new Map();
  return {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
}

function setupTimer({ storage = memoryStorage(), storageDenied = false, clock = { now: 100_000 } } = {}) {
  const elements = new Map();
  const documentEvents = new Map();
  const windowEvents = new Map();
  const callbacks = new Map();
  let nextTimeout = 0;
  let focused;
  let dialogOpen = false;
  let hidden = false;

  function element(id) {
    const listeners = new Map();
    const attributes = new Map();
    return {
      id,
      hidden: id === 'timerPanel',
      value: id === 'timerMinutes' ? '5' : '',
      disabled: false,
      dataset: {},
      addEventListener(event, handler) { listeners.set(event, handler); },
      setAttribute(name, value) { attributes.set(name, value); },
      removeAttribute(name) { attributes.delete(name); },
      getAttribute(name) { return attributes.get(name); },
      focus() { focused = this; },
      dispatch(event, data) { listeners.get(event)?.(data); },
      click() { if (!this.disabled) this.dispatch('click'); },
    };
  }

  const ids = [
    'timerPanel', 'timerBtn', 'timerButtonText', 'timerMinutes', 'timerDisplay',
    'timerToggle', 'timerReset', 'timerClose', 'timerMessage', 'timerAnnouncement',
  ];
  for (const id of ids) elements.set(id, element(id));
  const presets = [1, 3, 5, 10].map((minutes) => Object.assign(
    element(`preset${minutes}`), { dataset: { minutes: String(minutes) } },
  ));
  const panel = elements.get('timerPanel');
  const button = elements.get('timerBtn');
  panel.querySelectorAll = () => presets;
  panel.contains = (target) => target && target.id !== 'timerBtn' && elements.has(target.id);
  button.title = '수업 타이머 (R)';
  button.setAttribute('aria-keyshortcuts', 'R');

  vm.runInNewContext(fs.readFileSync(timerFile, 'utf8'), {
    document: {
      getElementById: (id) => elements.get(id),
      addEventListener: (event, handler) => documentEvents.set(event, handler),
      querySelector: () => dialogOpen ? {} : null,
      get hidden() { return hidden; },
    },
    window: {
      addEventListener: (event, handler) => windowEvents.set(event, handler),
      get sessionStorage() {
        if (storageDenied) throw new Error('storage denied');
        return storage;
      },
    },
    Date: { now: () => clock.now },
    setTimeout: (fn, delay) => {
      const id = ++nextTimeout;
      callbacks.set(id, { runAt: clock.now + delay, fn });
      return id;
    },
    clearTimeout: (id) => callbacks.delete(id),
  }, { filename: timerFile });

  function advance(milliseconds, { dispatch = true } = {}) {
    clock.now += milliseconds;
    if (!dispatch) return;
    for (const [id, timer] of [...callbacks]) {
      if (timer.runAt > clock.now) continue;
      callbacks.delete(id);
      timer.fn();
    }
  }

  return {
    get: (id) => elements.get(id),
    preset: (minutes) => presets.find((button) => Number(button.dataset.minutes) === minutes),
    focused: () => focused?.id,
    dispatch: (event, data) => documentEvents.get(event)?.(data),
    windowEvent: (event, data) => windowEvents.get(event)?.(data),
    setDialogOpen: (open) => { dialogOpen = open; },
    setHidden(value) {
      hidden = value;
      documentEvents.get('visibilitychange')?.();
    },
    callbacks,
    advance,
  };
}

test('timer opens and closes without affecting the camera workspace', () => {
  const { get, focused, setDialogOpen } = setupTimer();
  assert.equal(get('timerPanel').hidden, true);
  get('timerBtn').click();
  assert.equal(get('timerPanel').hidden, false);
  assert.equal(get('timerBtn').getAttribute('aria-expanded'), 'true');
  assert.equal(focused(), 'timerToggle');
  let prevented = false;
  const escape = { key: 'Escape', preventDefault: () => { prevented = true; } };
  const panel = get('timerPanel');
  panel.dispatch('keydown', { ...escape, defaultPrevented: true });
  panel.dispatch('keydown', { ...escape, isComposing: true });
  panel.dispatch('keydown', { ...escape, altKey: true });
  setDialogOpen(true);
  panel.dispatch('keydown', escape);
  assert.equal(prevented, false);
  assert.equal(panel.hidden, false);
  setDialogOpen(false);
  panel.dispatch('keydown', escape);
  assert.equal(prevented, true);
  assert.equal(get('timerPanel').hidden, true);
  assert.equal(get('timerBtn').getAttribute('aria-expanded'), 'false');
  assert.equal(focused(), 'timerBtn');
});

test('timer counts down from presets while the panel is closed', () => {
  const { get, preset, advance } = setupTimer();
  get('timerBtn').click();
  assert.equal(preset(5).getAttribute('aria-pressed'), 'true');
  preset(3).click();
  assert.equal(get('timerMinutes').value, '3');
  assert.equal(get('timerDisplay').textContent, '03:00');
  assert.equal(preset(3).getAttribute('aria-pressed'), 'true');
  get('timerToggle').click();
  assert.equal(get('timerBtn').dataset.state, 'running');
  assert.equal(get('timerMinutes').disabled, true);
  get('timerClose').click();
  advance(5200);
  assert.equal(get('timerPanel').hidden, true);
  assert.equal(get('timerButtonText').textContent, '타이머 02:55');
  assert.match(get('timerBtn').getAttribute('aria-label'), /타이머 02:55/);
  assert.match(get('timerBtn').title, /\(R\)/);
  get('timerBtn').click();
  assert.equal(get('timerDisplay').textContent, '02:55');
});

test('timer supports a custom duration, fractional pause time, resume and reset', () => {
  const { get, advance, callbacks } = setupTimer();
  const input = get('timerMinutes');
  const toggle = get('timerToggle');
  input.value = '7';
  input.dispatch('input');
  assert.equal(get('timerDisplay').textContent, '07:00');
  toggle.click();
  advance(1500);
  toggle.click();
  assert.equal(get('timerBtn').dataset.state, 'paused');
  assert.equal(get('timerDisplay').textContent, '06:59');
  assert.equal(callbacks.size, 0);
  advance(40000);
  assert.equal(get('timerDisplay').textContent, '06:59');
  toggle.click();
  advance(500);
  assert.equal(get('timerDisplay').textContent, '06:58');
  get('timerReset').click();
  assert.equal(get('timerBtn').dataset.state, 'idle');
  assert.equal(get('timerDisplay').textContent, '07:00');
  assert.equal(input.disabled, false);
  assert.equal(callbacks.size, 0);
});

test('timer catches up after a throttled tab and exposes a completed state', () => {
  const { get, preset, advance, dispatch, callbacks } = setupTimer();
  preset(1).click();
  get('timerToggle').click();
  advance(65000, { dispatch: false });
  dispatch('visibilitychange');
  assert.equal(get('timerBtn').dataset.state, 'finished');
  assert.equal(get('timerDisplay').textContent, '00:00');
  assert.equal(get('timerButtonText').textContent, '타이머 종료');
  assert.match(get('timerMessage').textContent, /끝났습니다/);
  assert.match(get('timerAnnouncement').textContent, /타이머.*끝났습니다/);
  assert.equal(callbacks.size, 0);
  get('timerToggle').click();
  assert.equal(get('timerDisplay').textContent, '01:00');
  assert.equal(get('timerBtn').dataset.state, 'running');
  assert.equal(get('timerAnnouncement').textContent, '');
});

test('timer rejects out-of-range or non-integer custom minutes and updates the error', () => {
  const { get, focused, callbacks } = setupTimer();
  const input = get('timerMinutes');
  for (const value of ['', '0', '181', '1.5']) {
    input.value = value;
    input.dispatch('input');
    get('timerToggle').click();
    assert.equal(get('timerBtn').dataset.state, 'idle');
    assert.equal(input.getAttribute('aria-invalid'), 'true');
    assert.equal(focused(), 'timerMinutes');
    assert.equal(callbacks.size, 0);
  }
  input.value = '9';
  input.dispatch('input');
  assert.equal(input.getAttribute('aria-invalid'), undefined);
  assert.equal(get('timerMessage').textContent, '');
  get('timerToggle').click();
  assert.equal(get('timerDisplay').textContent, '09:00');
  assert.equal(get('timerBtn').dataset.state, 'running');
});

test('Enter commits the minute input unless the user is composing text', () => {
  const { get, advance, focused } = setupTimer();
  const input = get('timerMinutes');
  let prevented = false;
  const enter = { key: 'Enter', preventDefault: () => { prevented = true; } };
  input.value = '1';
  input.dispatch('input');
  input.dispatch('keydown', { ...enter, isComposing: true });
  assert.equal(prevented, false);
  assert.equal(get('timerBtn').dataset.state, 'idle');

  input.dispatch('keydown', enter);
  assert.equal(prevented, true);
  assert.equal(get('timerBtn').dataset.state, 'running');
  assert.equal(focused(), 'timerToggle');
  advance(60000);
  assert.equal(get('timerBtn').dataset.state, 'finished');
});

test('same-tab page navigation restores a running deadline and paused time until reset', () => {
  const clock = { now: 100_000 };
  const storage = memoryStorage();
  const original = setupTimer({ clock, storage });
  original.preset(3).click();
  original.get('timerToggle').click();
  original.advance(7000, { dispatch: false });

  const fresh = setupTimer({ clock, storage });
  assert.equal(fresh.get('timerBtn').dataset.state, 'running');
  assert.equal(fresh.get('timerDisplay').textContent, '02:53');
  assert.equal(fresh.get('timerMinutes').value, '3');
  fresh.get('timerToggle').click();
  fresh.advance(6000);

  const restored = setupTimer({ clock, storage });
  assert.equal(restored.get('timerBtn').dataset.state, 'paused');
  assert.equal(restored.get('timerDisplay').textContent, '02:53');
  assert.equal(restored.callbacks.size, 0);
  restored.get('timerReset').click();
  assert.equal(restored.get('timerDisplay').textContent, '03:00');

  original.windowEvent('pageshow', { persisted: true });
  assert.equal(original.get('timerBtn').dataset.state, 'idle');
  assert.equal(original.callbacks.size, 0);
  const reset = setupTimer({ clock, storage });
  assert.equal(reset.get('timerBtn').dataset.state, 'idle');
  assert.equal(reset.get('timerDisplay').textContent, '05:00');
});

test('timer still counts down when session storage is unavailable', () => {
  const harness = setupTimer({ storageDenied: true });
  harness.preset(1).click();
  harness.get('timerToggle').click();
  harness.advance(2000, { dispatch: false });
  harness.windowEvent('pageshow', { persisted: true });
  assert.equal(harness.get('timerDisplay').textContent, '00:58');
  harness.advance(58000);
  assert.equal(harness.get('timerBtn').dataset.state, 'finished');
});

test('a timer that finishes in a hidden tab announces completion when visible again', () => {
  const { get, preset, advance, setHidden } = setupTimer();
  get('timerBtn').click();
  preset(1).click();
  get('timerToggle').click();
  setHidden(true);
  advance(60000);
  assert.equal(get('timerBtn').dataset.state, 'finished');
  assert.equal(get('timerAnnouncement').textContent, '');
  setHidden(false);
  assert.match(get('timerAnnouncement').textContent, /타이머.*끝났습니다/);
});

test('browser-restored form values reflect the correct running and idle clocks', () => {
  const { get, windowEvent } = setupTimer();
  const input = get('timerMinutes');
  input.value = '7';
  windowEvent('pageshow', { persisted: false });
  assert.equal(get('timerDisplay').textContent, '07:00');

  get('timerToggle').click();
  input.value = '5';
  windowEvent('pageshow', { persisted: false });
  assert.equal(input.value, '7');
  assert.equal(get('timerDisplay').textContent, '07:00');
});
