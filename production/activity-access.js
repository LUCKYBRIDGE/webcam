// Classroom entry check. The server alone decides whether this browser belongs to a student.
(() => {
  'use strict';
  const story = 'https://story.knolquiz.com';
  const host = location.hostname;
  const root = document.documentElement;
  const site = host === 'knolquiz.com' ? 'quiz' : host.split('.')[0];
  if (host !== 'knolquiz.com' && !host.endsWith('.knolquiz.com')) return;
  const path = () => {
    try {return decodeURIComponent(location.pathname).split('/').filter(Boolean)[0]?.replace(/\.html$/i,'').toLowerCase() || '';}
    catch {return 'invalid';}
  };
  const activities = {
    rollingpaper: 'rollingpaper', santa: 'rhythmsanta', manito: 'knolmanito', name: 'name',
    print: 'knolprint', webcam: 'knolcam', story: 'knolstory'
  };
  const art = ['art-tile','art-free','art-collab'];
  const discuss = ['debate-moon','debate-sea','debate-community'];
  const isDesk = () => site === 'story' && ['class-desk','login','teacher','admin','policy'].includes(path());
  const required = () => {
    if (isDesk()) return [];
    if (site === 'quiz') {
      if (/^(index|my|manual|privacy|about|policy|character|404|grade[1-6]|)$/.test(path())) return [];
      if (/^ifstory/.test(path())) return ['knolstory'];
      return [path()];
    }
    if (site === 'art') {
      if (path() === 'collab') return [new URLSearchParams(location.search).get('mode') === 'free' ? 'art-free' : 'art-collab'];
      if (['about','exhibition-view','artwork-view'].includes(path())) return art;
      return ['art-tile'];
    }
    if (site === 'discuss') {
      const key = {'moon-survival':discuss[0], 'sea-survival':discuss[1], community:discuss[2]}[path()];
      return key ? [key] : discuss;
    }
    return [activities[site]];
  };
  if (isDesk()) return;
  // Re-evaluate the current path on navigation rather than trusting links or role hints.
  let waiting = true, active = null, flight, timer, last = 0, dialog, repeat = false;
  const ready = fn => document.body ? fn() : document.addEventListener('DOMContentLoaded',fn,{once:true});
  const block = e => { if (waiting && !(e.target instanceof Node && dialog?.contains(e.target))) { e.stopImmediatePropagation(); if(e.cancelable)e.preventDefault(); } };
  for(const event of ['keydown','keyup','pointerdown','click','submit','touchstart'])window.addEventListener(event,block,{capture:true,passive:false});
  function checkView(failed=false) {
    const needs = required();
    const denied = failed || (active && needs.length && !needs.some(key=>active.includes(key)));
    waiting = !!denied;
    root.style.removeProperty('visibility');
    if (!denied) {
      if (dialog) {dialog.close();dialog.remove();dialog=null;}
      return;
    }
    ready(()=>{
      if (!waiting) return;
      if (!dialog) {
        dialog=document.createElement('dialog');
        dialog.setAttribute('aria-label','학급 이용 안내');
        dialog.addEventListener('cancel',e=>e.preventDefault());
        dialog.style.cssText='box-sizing:border-box;max-width:min(92vw,440px);padding:26px;border:0;border-radius:18px;color:#153b37;background:white;text-align:left;font:16px/1.6 system-ui;word-break:keep-all;box-shadow:0 0 0 150vmax #f0f6f4';
        document.body.append(dialog);
      }
      const title=document.createElement('h2'),text=document.createElement('p'),back=document.createElement('a'),retry=document.createElement('button');
      title.textContent=failed?'이용 설정을 확인하지 못했어요':'지금은 닫힌 활동이에요';
      text.textContent=failed?'인터넷 연결을 확인하고 다시 시도해 주세요.':'선생님이 우리 반에 열어 둔 활동만 이용할 수 있어요.';
      back.href='https://knolquiz.com/';
      back.textContent='허용된 활동 보기';
      back.style.cssText='display:inline-block;padding:12px;color:#15574b;font-weight:700';
      retry.type='button';retry.textContent='다시 확인';retry.onclick=refresh;
      retry.style.cssText='min-height:44px;padding:8px 16px;color:white;background:#205b51;border-radius:10px;border:0;font:inherit';
      dialog.replaceChildren(title,text,retry,back);
      if(!failed && site==='art' && active){
        for(const [key,label,url] of [['art-tile','테셀레이션','/'],['art-collab','온라인 협동화','/collab.html'],['art-free','자유 그리기','/collab.html?mode=free']]){
          if(active.includes(key)){
            const link=back.cloneNode();link.href=url;link.textContent=label;dialog.append(link);
          }
        }
      }
      if(site==='story'){
        const account=back.cloneNode();account.href='/login';account.textContent='계정 확인';dialog.append(account);
      }
      if(!dialog.open)dialog.showModal();
    });
  }
  function update() {
    window.knolClassActivities=active===null?null:Object.freeze([...active]);
    document.dispatchEvent(new Event('knol-class-access'));
    checkView();
  }
  function refresh(){
    if(flight){repeat=true;return flight;}
    clearTimeout(timer);
    flight=(async()=>{
      try{
        const response=await fetch(story+'/api/v1/class/student-access',{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error();
        const {success,data}=await response.json();
        if(!success||!data||(data.allowed!==null&&(!Array.isArray(data.allowed)||data.allowed.some(x=>typeof x!=='string'))))throw Error();
        active=data.allowed;
        last=Date.now();
        update();
      }catch{checkView(true);}
      finally{
        flight=null;
        if(repeat){repeat=false;timer=setTimeout(refresh,150);}
        else if(!document.hidden&&(active!==null||waiting))timer=setTimeout(refresh,45000+Math.random()*5000);
      }
    })();
    return flight;
  }
  root.style.visibility='hidden';
  refresh();
  const resume=()=>{if(!document.hidden&&Date.now()-last>1500)void refresh();};
  window.addEventListener('focus',resume);
  window.addEventListener('pageshow',e=>{if(e.persisted)void refresh();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(timer);else void refresh();});
  window.addEventListener('knolstory-account-session-changed',()=>void refresh());
  window.addEventListener('popstate',()=>{if(active)checkView();resume();});
  document.addEventListener('knol-account-known',e=>{if((e.detail?.role==='student')!==(active!==null))void refresh();});
})();
