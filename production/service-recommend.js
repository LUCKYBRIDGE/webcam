// Home pages share a dismissal preference, never identity or activity data.
(() => {
  'use strict';
  const host = location.hostname;
  const interview = host === 'luckybridge.github.io' && location.pathname === '/interview/workroom.html';
  const base = interview ? '/interview/' : host === 'santa.knolquiz.com' ? '/web/' : '/';
  const home = () => interview
    ? !document.documentElement.hidden && location.search === '?view=both' && location.hash === '#personal'
    : ['/', '/index.html'].includes(location.pathname) && !location.search &&
      (!location.hash || (host === 'rollingpaper.knolquiz.com' && location.hash === '#/'));
  if (window !== window.top || !home() || (!interview && !/^(?:[a-z]+\.)?knolquiz\.com$/.test(host))) return;
  const key = 'knol_services_hidden';
  function hidden() {
    try {
      if (!interview && document.cookie.split(';').some(pair => pair.trim() === key + '=1')) return true;
    } catch { /* Storage may be blocked. */ }
    try { return Number(localStorage.getItem(key)) > Date.now(); } catch { return false; }
  }
  if (hidden()) return;
  const sites = [
    ['rollingpaper', '놀링페이퍼', '마음을 모아 선물하기', '한 사람씩 고마운 마음을 적어 보세요. 모인 편지를 종이학 유리병이나 꽃다발로 펼쳐 볼 수 있어요.'],
    ['manito', '놀마니또', '우리 반 비밀 친구 뽑기', '편지를 열어 내 비밀 친구를 만나세요. 오늘의 미션으로 작은 친절을 실천하고, 공개식에서 나를 챙겨 준 친구를 찾아보세요.'],
    ['story', '놀스토리', '옛이야기를 내 이야기로', '주인공의 선택에 따라 결말이 어떻게 달라질까요? 옛이야기를 읽고 뒷이야기를 직접 만들어 보세요.'],
    ['print', '놀프린트', '작은 종이로 큰 그림 만들기', '그림 한 장을 여러 장의 종이로 나눠 인쇄하세요. 친구들과 한 칸씩 색칠하고 모으면 큰 협동화가 돼요.'],
    ['art', '놀아트', '한 조각에서 시작하는 미술', '타일의 모양을 바꾸고 색을 입혀 빈틈없는 무늬를 만들어 보세요. 온라인 협동화로 친구들과 함께 그릴 수도 있어요.'],
  ].filter(([id]) => host !== id + '.knolquiz.com');
  const events = ['pointerdown','keydown','hashchange','popstate','pagehide','focus','beforeprint'];
  let popup, timer, stopped = false;
  const eligible = () => home() && (interview || window.knolClassActivities === null) && !document.hidden &&
    !document.querySelector('dialog[open], [aria-modal="true"]:not([hidden]), [contenteditable="true"]:focus, input:focus, textarea:focus');
  function stop() {
    stopped = true;
    clearTimeout(timer);
    popup?.remove();
    for (const type of events) window.removeEventListener(type, interact, true);
    document.removeEventListener('knol-class-access', schedule);
  }
  function interact(event) {
    if (popup && event.composedPath().includes(popup)) return;
    if (event.type === 'keydown' && event.key === 'Tab') return;
    if (event.type === 'focus' && !hidden() && eligible()) return;
    stop();
  }
  function snooze(seconds) {
    try {
      if (!interview) document.cookie = key + '=1; Max-Age=' + seconds + '; Path=/; Domain=knolquiz.com; Secure; SameSite=Lax';
    } catch { /* Fall back to device storage on this origin. */ }
    if (!hidden()) {
      try { localStorage.setItem(key, String(Date.now() + seconds * 1000)); } catch { /* Dismiss this visit. */ }
    }
    stop();
  }
  function display() {
    if (stopped || hidden() || !eligible() || document.querySelector('knol-recommend')) return stop();
    popup = document.createElement('knol-recommend');
    const root = popup.attachShadow({mode:'open'});
    const css = `
      :host{all:initial;position:fixed;z-index:1000;right:max(12px,env(safe-area-inset-right));bottom:max(12px,env(safe-area-inset-bottom));width:min(372px,100vw - 24px);font:normal 14px/1.45 "Pretendard Variable",Pretendard,system-ui,sans-serif;color:#202e40}
      *{box-sizing:border-box}
      aside{background:white;border:1px solid #dce3ed;border-radius:22px;padding:8px 14px 4px;box-shadow:0 12px 48px #13294530,0 2px 8px #13294512;max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;touch-action:pan-y pinch-zoom}
      header,footer,nav,.row,a{display:flex;align-items:center}
      header,nav{justify-content:space-between}
      h2,h3,p{margin:0;word-break:keep-all}
      h2{font-size:19px;letter-spacing:-.04em;padding-left:6px}
      button,a{font:inherit;cursor:pointer;min-height:44px;border-radius:12px;border:0;background:transparent;color:inherit;font-weight:600}
      header button{font-size:24px;width:44px;color:#516071}
      .row{padding:6px;gap:12px;width:100%;text-align:left}
      .row:after{content:'›';margin-left:auto;color:#536276;font-size:21px}
      .row:hover,button:hover{background:#f0f6fc}
      :focus-visible{outline:3px solid #2058aa;outline-offset:-2px}
      b{display:block;font-size:15px}
      small{font-size:13px;color:#536276;font-weight:400}
      nav{margin-top:6px;border-top:1px solid #e6ebf0;padding-top:4px}
      nav button{padding:0 12px;color:#244e8b}
      nav button:nth-child(2){font-size:13px;color:#475776}
      footer{border-top:1px solid #e6ebf0;margin-top:4px}
      footer button{flex:1;font-size:13px;color:#344b65}
      .detail{padding:6px;display:grid;gap:8px}
      .detail img{object-fit:contain;width:100%;height:clamp(100px,20dvh,158px);background:#f1f6fc;border-radius:14px}
      h3{font-size:17px}
      a{justify-content:center;background:#2456a4;color:white;text-decoration:none}
      a:hover{background:#173c77}
      a:focus-visible{outline-color:white}
      @media(prefers-reduced-motion:no-preference){.detail{animation:slide .18s ease-out}@keyframes slide{from{opacity:.4;transform:translateX(8px)}}}
      @media(max-height:480px){header,nav{position:sticky;background:white;z-index:1}header{top:-8px}nav{bottom:-4px}}
      @media print{:host{display:none}}
    `;
    root.innerHTML = `
      <aside aria-label="놀 서비스 추천" aria-roledescription="슬라이드 모음">
        <header><h2 tabindex="-1">이런 활동도 해 보세요</h2><button aria-label="추천 닫기">×</button></header>
        <section></section>
        <nav aria-label="추천 넘기기"><button>‹ 이전</button><button aria-live="polite"></button><button>다음 ›</button></nav>
        <footer><button>하루 동안 보지 않기</button><button>일주일간 보지 않기</button></footer>
      </aside>`;
    if ('adoptedStyleSheets' in root && CSSStyleSheet.prototype.replaceSync) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      root.adoptedStyleSheets = [sheet];
    } else {
      const style = document.createElement('style');
      style.textContent = css;
      root.append(style);
    }
    const [close,prev,all,next,day,week] = root.querySelectorAll('button');
    const aside = root.querySelector('aside'), title = root.querySelector('h2'), content = root.querySelector('section');
    let page = 0;
    function show(index) {
      const count = sites.length + 1;
      page = (index + count) % count;
      all.textContent = (page ? '전체 보기' : '전체') + ' · ' + (page + 1) + ' / ' + count;
      content.replaceChildren();
      title.textContent = page ? sites[page-1][1] : '이런 활동도 해 보세요';
      content.className = page ? 'detail' : '';
      if (!page) {
        sites.forEach(([id,name,summary],i) => {
          const row = document.createElement('button');
          row.className = 'row';
          row.innerHTML = '<img alt="" width="36" height="36"><span><b></b><small></small></span>';
          row.querySelector('img').src = base + 'service-marks/' + id + (id === 'print' ? '.png' : '.svg');
          row.querySelector('b').textContent = name;
          row.querySelector('small').textContent = summary;
          row.onclick = () => { show(i + 1); title.focus({preventScroll:true}); };
          content.append(row);
        });
      } else {
        const [id,name,summary,detail] = sites[page-1];
        content.innerHTML = '<img alt=""><h3></h3><p></p><a target="_blank" rel="noopener noreferrer"></a>';
        content.querySelector('img').src = base + 'service-marks/' + id + '.webp';
        content.querySelector('h3').textContent = summary;
        content.querySelector('p').textContent = detail;
        const link = content.querySelector('a');
        link.href = 'https://' + id + '.knolquiz.com/';
        link.textContent = name + ' 열기 ↗';
        link.onclick = () => { setTimeout(() => snooze(1800),0); };
      }
      aside.scrollTop = 0;
    }
    close.onclick = stop;
    prev.onclick = () => show(page-1);
    next.onclick = () => show(page+1);
    all.onclick = () => show(0);
    day.onclick = () => snooze(86400);
    week.onclick = () => snooze(604800);
    root.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape') stop();
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        show(page + (e.key === 'ArrowRight' ? 1 : -1));
        title.focus({preventScroll:true});
      }
    });
    let start, swiped = 0;
    aside.addEventListener('touchstart', e => { start = e.touches.length === 1 ? e.touches[0] : null; }, {passive:true});
    aside.addEventListener('touchcancel', () => { start = null; });
    aside.addEventListener('touchend', e => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.clientX, dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) > Math.max(48,Math.abs(dy)*1.4)) {
        swiped = Date.now();
        show(page + (dx < 0 ? 1 : -1));
      }
    }, {passive:true});
    aside.addEventListener('click', e => {
      if (Date.now()-swiped < 300 && e.detail) { e.preventDefault(); e.stopPropagation(); }
    },true);
    show(0);
    document.body.append(popup);
  }
  function schedule() {
    if (!interview && window.knolClassActivities !== null) return stop();
    if (!stopped && !timer) timer = setTimeout(display, 2200);
  }
  for (const type of events) window.addEventListener(type, interact, true);
  document.addEventListener('knol-class-access', schedule);
  if (interview || window.knolClassActivities !== undefined) schedule();
})();
