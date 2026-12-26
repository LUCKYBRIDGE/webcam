(() => {
  const panel = document.getElementById('timerPanel');
  const button = document.getElementById('timerBtn');
  const buttonText = document.getElementById('timerButtonText') ?? button;
  const input = document.getElementById('timerMinutes');
  const display = document.getElementById('timerDisplay');
  const toggle = document.getElementById('timerToggle');
  const reset = document.getElementById('timerReset');
  const close = document.getElementById('timerClose');
  const message = document.getElementById('timerMessage');
  const announcement = document.getElementById('timerAnnouncement');
  const presets = [...panel.querySelectorAll('button[data-minutes]')];
  const defaultTitle = button.title;
  const shortcut = button.getAttribute('aria-keyshortcuts');

  const minuteMs = 60_000;
  const defaultMinutes = 5;
  const maxMinutes = 180;
  const storageKey = 'knolcam-timer-v1';
  const copy = {
    idle: { action: '시작', message: '' },
    running: { action: '일시정지', message: '타이머 실행 중' },
    paused: { action: '계속', message: '일시정지됨' },
    finished: { action: '다시 시작', message: '시간이 끝났습니다.' },
  };

  let duration = readMinutes() ?? defaultMinutes;
  let state = { name: 'idle', remaining: duration * minuteMs };
  let timeout;
  let invalid = false;
  let announceOnReturn = false;
  let storage = getStorage();

  function validMinutes(minutes) {
    return Number.isInteger(minutes) && minutes >= 1 && minutes <= maxMinutes;
  }

  function readMinutes() {
    const minutes = Number(input.value);
    return validMinutes(minutes) ? minutes : null;
  }

  function getStorage() {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  }

  function isActive() {
    return state.name === 'running' || state.name === 'paused';
  }

  function saveTimer() {
    try {
      if (isActive()) storage?.setItem(storageKey, JSON.stringify({ duration, ...state }));
      else storage?.removeItem(storageKey);
    } catch {
      storage = null;
    }
  }

  function readSavedTimer() {
    if (!storage) return;
    try {
      const saved = JSON.parse(storage.getItem(storageKey));
      if (!validMinutes(saved?.duration)) return null;
      const limit = saved.duration * minuteMs;
      if (saved.name === 'running' && Number.isSafeInteger(saved.deadline) &&
          saved.deadline > 0 && saved.deadline <= Date.now() + limit) {
        return { duration: saved.duration, state: { name: 'running', deadline: saved.deadline } };
      }
      if (saved.name === 'paused' && Number.isSafeInteger(saved.remaining) &&
          saved.remaining > 0 && saved.remaining <= limit) {
        return { duration: saved.duration, state: { name: 'paused', remaining: saved.remaining } };
      }
      return null;
    } catch {
      return;
    }
  }

  function restoreSavedTimer() {
    const saved = readSavedTimer();
    if (saved) {
      duration = saved.duration;
      state = saved.state;
      invalid = false;
      input.value = String(duration);
      clearCompletionAnnouncement();
    } else if (saved === null && isActive()) {
      state = { name: 'idle', remaining: duration * minuteMs };
    }
  }

  function remainingTime() {
    return state.name === 'running' ? Math.max(0, state.deadline - Date.now()) : state.remaining;
  }

  function formatTime(milliseconds) {
    const seconds = Math.ceil(milliseconds / 1000);
    const minutesText = String(Math.floor(seconds / 60)).padStart(2, '0');
    const secondsText = String(seconds % 60).padStart(2, '0');
    return `${minutesText}:${secondsText}`;
  }

  function render(milliseconds) {
    const { name } = state;
    const minutes = readMinutes();
    const clock = name === 'idle' && minutes === null ? '--:--' : formatTime(milliseconds);
    const counting = isActive();
    const caption = counting ? `타이머 ${clock}` : name === 'finished' ? '타이머 종료' : '타이머';
    const description = invalid ? `1~${maxMinutes} 사이의 정수로 분을 입력해 주세요.` : copy[name].message;

    // Keep the live status quiet on each tick. Only changes of state are announced.
    if (message.textContent !== description) message.textContent = description;
    if (display.textContent !== clock) display.textContent = clock;
    if (buttonText.textContent !== caption) buttonText.textContent = caption;
    const accessibleLabel = name === 'paused' ? `${caption} · 일시정지` : caption;
    if (button.getAttribute('aria-label') !== accessibleLabel) {
      button.setAttribute('aria-label', accessibleLabel);
      button.title = name === 'idle' ? defaultTitle : `${accessibleLabel}${shortcut ? ` (${shortcut})` : ''}`;
    }
    button.dataset.state = name;
    panel.dataset.state = name;
    toggle.textContent = copy[name].action;
    input.disabled = counting;
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    for (const preset of presets) {
      preset.disabled = counting;
      preset.setAttribute('aria-pressed', String(Number(preset.dataset.minutes) === minutes));
    }
  }

  function refreshClock() {
    clearTimeout(timeout);
    const remaining = remainingTime();
    if (state.name === 'running' && remaining === 0) finishClock();
    render(remaining);
    if (announceOnReturn && !document.hidden) announceCompletion();
    if (state.name === 'running') timeout = setTimeout(refreshClock, remaining % 1000 || 1000);
  }

  function setDuration(minutes) {
    if (minutes !== null) duration = minutes;
    const hadActiveTimer = isActive();
    invalid = false;
    state = { name: 'idle', remaining: duration * minuteMs };
    clearCompletionAnnouncement();
    if (hadActiveTimer) saveTimer();
    refreshClock();
  }

  function startClock(milliseconds) {
    state = { name: 'running', deadline: Date.now() + milliseconds };
    invalid = false;
    clearCompletionAnnouncement();
    saveTimer();
  }

  function clearCompletionAnnouncement() {
    announcement.textContent = '';
    announceOnReturn = false;
  }

  function announceCompletion() {
    announcement.textContent = `수업 타이머: ${copy.finished.message}`;
    announceOnReturn = false;
  }

  function finishClock() {
    state = { name: 'finished', remaining: 0 };
    saveTimer();
    if (document.hidden) announceOnReturn = true;
    else if (panel.hidden) announceCompletion();
  }

  function toggleClock() {
    if (state.name === 'running') {
      const remaining = remainingTime();
      if (remaining === 0) finishClock();
      else {
        state = { name: 'paused', remaining };
        saveTimer();
      }
    } else if (state.name === 'paused') {
      startClock(state.remaining);
    } else {
      const minutes = readMinutes();
      if (minutes === null) {
        invalid = true;
        refreshClock();
        input.focus();
        return;
      }
      duration = minutes;
      startClock(duration * minuteMs);
    }
    refreshClock();
  }

  function setPanelOpen(open) {
    panel.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) {
      refreshClock();
      toggle.focus();
    } else {
      button.focus();
    }
  }

  button.addEventListener('click', () => setPanelOpen(panel.hidden));
  close.addEventListener('click', () => setPanelOpen(false));
  toggle.addEventListener('click', toggleClock);
  reset.addEventListener('click', () => {
    input.value = String(duration);
    setDuration(duration);
  });
  input.addEventListener('input', () => setDuration(readMinutes()));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    toggleClock();
    if (state.name === 'running') toggle.focus();
  });
  for (const preset of presets) {
    preset.addEventListener('click', () => {
      input.value = preset.dataset.minutes;
      setDuration(readMinutes());
    });
  }
  function handleEscape(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey || panel.hidden ||
        document.querySelector('dialog[open]')) return;
    event.preventDefault();
    setPanelOpen(false);
  }

  panel.addEventListener('keydown', handleEscape);
  button.addEventListener('keydown', handleEscape);
  document.addEventListener('visibilitychange', refreshClock);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) restoreSavedTimer();
    if (isActive()) input.value = String(duration);
    else if (state.name === 'idle') {
      const minutes = readMinutes();
      if (minutes !== null && minutes !== duration) return setDuration(minutes);
    }
    refreshClock();
  });
  restoreSavedTimer();
  refreshClock();
})();
