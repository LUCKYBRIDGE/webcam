'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const fit = (w, h, width, height) => w && h ? Math.min(width / w, height / h) : 0;
  const source = (scene, view, stream) => scene === 'camera' && view === 'live' ? stream : null;

  function bindFocus(dialog) {
    const exit = byId('exitFocus');
    const root = document.documentElement;
    let ownsFullscreen = false;
    function restore() {
      if (exit.hidden) return;
      document.body.removeAttribute('data-focus');
      exit.hidden = true;
      byId('mirrorBtn').focus();
      if (ownsFullscreen && document.fullscreenElement === root)
        document.exitFullscreen().catch(() => window.knolcamWorkspaceUi.notify('Esc로 전체화면을 닫으세요'));
      ownsFullscreen = false;
    }
    byId('focusView').onclick = () => {
      dialog.close();
      document.body.setAttribute('data-focus', '');
      exit.hidden = false;
      exit.focus();
      if (!document.fullscreenElement && root.requestFullscreen) {
        ownsFullscreen = true;
        root.requestFullscreen().catch(() => { ownsFullscreen = false; });
      }
    };
    exit.onclick = restore;
    document.addEventListener('fullscreenchange', () => {
      if (!document.fullscreenElement) restore();
    });
    document.addEventListener('keydown', event => {
      if (exit.hidden || event.target.closest?.('dialog,input,textarea,select,[contenteditable]') || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Escape') restore();
      if (event.key !== 'Tab' && event.key !== 'Enter' && event.code !== 'Space') event.preventDefault();
    });
  }

  function createDisplay(popup, onClose) {
    const doc = popup.document;
    doc.title = '놀화상기 · 수업 화면';
    doc.documentElement.lang = 'ko';
    const css = doc.createElement('link');
    css.rel = 'stylesheet';
    css.href = document.querySelector('link[rel="stylesheet"]').href;
    doc.head.append(css);
    doc.body.className = 'student-display';
    const stage = doc.createElement('main');
    stage.id = 'stage';
    const layers = ['video', 'still', 'ink'].map(id => {
      const layer = byId(id).cloneNode(false);
      layer.hidden = true;
      stage.append(layer);
      return layer;
    });
    const [live, frozen, overlay] = layers;
    live.muted = true;
    doc.body.append(stage);
    doc.ondblclick = async () => {
      try {
        if (doc.fullscreenElement) await doc.exitFullscreen();
        else await doc.documentElement.requestFullscreen();
      } catch {
        window.knolcamWorkspaceUi.notify('새 창을 직접 최대화해 주세요');
      }
    };
    popup.addEventListener('pagehide', () => {
      live.srcObject = null;
      onClose();
    }, {once:true});
    return { popup, stage, live, frozen, overlay, body:doc.body };
  }

  function drawOverlay(canvas, camera) {
    const ink = camera ? byId('ink') : window.classroomBoard.ink;
    const text = byId('boardText');
    const stroke = byId('stroke');
    if (canvas.width !== ink.width) canvas.width = ink.width;
    if (canvas.height !== ink.height) canvas.height = ink.height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(ink, 0, 0);
    if (!camera && !text.hidden) ctx.drawImage(text, 0, 0);
    if (stroke.width > 1) {
      ctx.globalAlpha = document.body.dataset.tool === 'marker' ? .36 : 1;
      ctx.drawImage(stroke, 0, 0);
      ctx.globalAlpha = 1;
    }
    canvas.hidden = false;
  }

  function render(display, dirty, refresh) {
    const {popup, body, stage, live, frozen, overlay} = display;
    const {scene, view} = document.body.dataset;
    const original = byId('stage');
    const w = original.clientWidth;
    const h = original.clientHeight;
    const scale = fit(w, h, popup.innerWidth, popup.innerHeight);
    body.dataset.scene = scene;
    stage.style.cssText = original.style.cssText;
    stage.style.width = w + 'px';
    stage.style.height = h + 'px';
    stage.style.transform = 'scale(' + scale + ')';
    const stream = source(scene, view, byId('video').srcObject);
    if (live.srcObject !== stream) live.srcObject = stream;
    live.hidden = !stream;
    frozen.hidden = scene !== 'camera' || view !== 'frozen';
    if (frozen.hidden && frozen.width > 1) frozen.width = frozen.height = 1;
    if (!frozen.hidden && refresh) {
      const frame = byId('still').hidden ? byId('pausedView') : byId('still');
      frozen.width = frame.width;
      frozen.height = frame.height;
      frozen.getContext('2d').drawImage(frame, 0, 0);
    }
    if (dirty) drawOverlay(overlay, scene === 'camera');
  }

  function bind({isIos, isAndroid, isMobile, dismissPopovers}) {
    const dialog = byId('mirrorDialog');
    const button = byId('mirrorBtn');
    const open = byId('openDisplay');
    const close = byId('closeDisplay');
    let display = null;
    let pending = false;
    let dirty = false;
    let refresh = false;

    function sync() {
      if (!display || pending || display.popup.closed) return;
      pending = true;
      const current = display;
      current.popup.requestAnimationFrame(() => {
        if (display !== current) return;
        pending = false;
        render(current, dirty, refresh);
        dirty = refresh = false;
      });
    }
    function redraw(copyFrame = false) {
      if (!display) return;
      dirty = true;
      refresh ||= copyFrame;
      sync();
    }
    function reset() {
      display = null;
      pending = false;
      close.hidden = true;
      open.textContent = '수업 화면 새 창 열기';
      button.removeAttribute('data-active');
    }
    function stop() {
      display?.popup.close();
      reset();
    }
    open.onclick = () => {
      if (display && !display.popup.closed) {
        display.popup.focus();
      } else {
        const popup = window.open('about:blank', 'classroom-display', 'popup,width=1024,height=640');
        if (!popup) {
          byId('displayNotice').textContent = '팝업을 허용하거나 아래의 크게 보기를 이용하세요.';
          return;
        }
        popup.opener = null;
        display = createDisplay(popup, () => {
          if (display?.popup === popup) reset();
        });
        popup.addEventListener('resize', sync);
        close.hidden = false;
        open.textContent = '수업 화면 앞으로 가져오기';
        button.setAttribute('data-active', '');
        redraw(true);
      }
      dialog.close();
      byId('stage').focus();
    };
    close.onclick = stop;
    window.addEventListener('pagehide', stop);
    byId('boardTextDialog').addEventListener('close', () => redraw());
    byId('secondDisplay').hidden = isMobile;
    byId('mirrorIos').hidden = !isMobile || isAndroid;
    byId('mirrorAndroid').hidden = !isMobile || isIos;
    byId('mirrorWindows').hidden = isMobile || /Mac/.test(navigator.platform);
    byId('mirrorMac').hidden = isMobile || /Win/.test(navigator.platform);
    button.hidden = false;
    button.onclick = () => {
      dismissPopovers();
      window.classroomBoard?.cancelTextPlacement();
      if (display?.popup.closed) reset();
      byId('displayNotice').textContent = '';
      dialog.showModal();
    };
    bindFocus(dialog);
    return {sync, redraw};
  }

  window.classroomMirror = {bind, fit, source};
})();
