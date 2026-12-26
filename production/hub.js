'use strict';

(() => {
  const byId = id => document.getElementById(id);
  const actions = [
    ['camera', '카메라', '영상 보기', 'sceneCamera'],
    ['chalk', '칠판', '어두운 배경', 'sceneChalk'],
    ['white', '화이트보드', '밝은 배경', 'sceneWhite'],
    ['timer', '타이머', '시간 설정', 'timerBtn'],
    ['focus', '크게 보기', '도구 숨기기', 'focusView'],
    ['mirror', '미러링', '화면 연결 안내', 'mirrorBtn'],
  ];

  function bind({dismissPopovers, cancelTextPlacement}) {
    const panel = byId('servicesPanel');
    const opener = byId('servicesBtn');
    const buttons = actions.map(([key, label, description, target]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.action = key;
      const title = document.createElement('strong');
      title.textContent = label;
      const hint = document.createElement('small');
      button.append(title);
      button.append(hint);
      byId('hubActions').append(button);
      button.onclick = () => {
        panel.close();
        if (key === 'timer' && !byId('timerPanel').hidden) {
          byId('timerToggle').focus();
          return;
        }
        byId(target).click();
        if (target.startsWith('scene')) byId('stage').focus();
      };
      return {key, button, hint, description};
    });

    for (const id of ['photoOpen', 'shareScreen', 'printScreen']) {
      byId(id).addEventListener('click', () => panel.close(), {capture:true});
    }
    opener.onclick = () => {
      dismissPopovers();
      cancelTextPlacement();
      const {scene, view} = document.body.dataset;
      for (const {key, button, hint, description} of buttons) {
        const active = key === scene;
        if (key === 'camera') {
          const name = document.body.dataset.photo !== undefined ? '사진' : {live:'실시간', frozen:'정지 화면', empty:'연결 화면'}[view];
          hint.textContent = (active ? '현재 · ' : '') + (name || description);
        } else if (key === 'timer') {
          const state = byId('timerPanel').dataset.state;
          hint.textContent = {running:'진행 중', paused:'일시정지', finished:'종료'}[state] || description;
        } else if (key === 'mirror' && !byId('secondDisplay').hidden) {
          hint.textContent = byId('closeDisplay').hidden ? '새 창 · 연결 안내' : '수업 창 관리';
        } else {
          hint.textContent = active ? '현재 화면' : description;
        }
        button.setAttribute('aria-current',String(active));
      }
      const empty = scene === 'camera' && view === 'empty';
      byId('printScreen').disabled = empty;
      byId('shareScreen').disabled = empty;
      byId('materialHint').textContent = empty
        ? '카메라, 사진 또는 판서 화면을 열면 공유하고 인쇄할 수 있어요.'
        : '공유와 인쇄에는 현재 화면과 필기만 담깁니다.';
      panel.showModal();
      panel.scrollTop = 0;
    };
    byId('hubClose').onclick = () => panel.close();
    panel.onclick = event => {
      if (event.target.closest('.hub-link')) panel.close();
    };
  }

  window.classroomHub = {bind};
})();
