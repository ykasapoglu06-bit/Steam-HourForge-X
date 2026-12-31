import {t,locale} from './i18n.js';

const $=id=>document.getElementById(id);
const bridge=()=>window.chrome?.webview;
const prefix='steam-hourforge-x.';
function read(key,initial){try{return localStorage.getItem(prefix+key)??initial;}catch{return initial;}}
function write(key,value){try{localStorage.setItem(prefix+key,String(value));}catch{}}
function replace(id,html){
  const node=$(id);
  if(node._content!==html){node.innerHTML=html;node._content=html;}
}

export function orderedLibrary(account){
  const library=new Map(account.library.map(game=>[game.appid,game]));
  const result=[];
  for(const id of [...account.priorityGames,...account.gameOrder||[]]){
    if(library.has(id)){result.push(library.get(id));library.delete(id);}
  }
  return result.concat([...library.values()]);
}

export function reorder(account,from,to){
  const pins=new Set(account.priorityGames);
  if(from===to||pins.has(from)!==pins.has(to))return null;
  const ids=orderedLibrary(account).map(game=>game.appid);
  const source=ids.indexOf(from),target=ids.indexOf(to);
  if(source<0||target<0)return null;
  ids.splice(target,0,...ids.splice(source,1));
  return {gameOrder:ids,priorityGames:ids.filter(id=>pins.has(id))};
}

export function calculatePlan(played,target,daily,now=new Date()){
  const remaining=Math.max(0,target-played);
  const days=Math.ceil(remaining/daily);
  const finish=new Date(now);
  finish.setDate(finish.getDate()+Math.max(0,days-1));
  return {remaining,days,finish,percent:Math.min(100,Math.floor(100*played/target))};
}
function estimate(played,target,daily){
  const {remaining,days,finish}=calculatePlan(played,target,daily);
  return remaining?t('eta',{days,date:finish.toLocaleDateString(locale(),{year:'numeric',month:'short',day:'numeric'}),daily}):t('goalReached');
}
export function analyzeLibrary(a){
  const played=a.library.filter(game=>game.playtimeMinutes>0).sort((l,r)=>r.playtimeMinutes-l.playtimeMinutes);
  const checked=a.library.map(g=>a.achievements?.[g.appid]).filter(item=>item?.total>0);
  return {top:played.slice(0,6),minutes:played.reduce((n,g)=>n+g.playtimeMinutes,0),
    played:played.length,unplayed:a.library.length-played.length,
    achievements:checked.length?Math.floor(100*checked.reduce((n,g)=>n+g.unlocked,0)/checked.reduce((n,g)=>n+g.total,0))+'%':'—'};
}

function luminance(rgb){
  return rgb.map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
    .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);
}
function tone(rgb,end,accept){
  for(let i=0;i<=100;i++){
    const mixed=rgb.map(c=>Math.round(c+(end-c)*i/100));
    if(accept(luminance(mixed)))return mixed;
  }
  return [end,end,end];
}
export function customPalette(surfaceHex,accentHex){
  const rgb=hex=>hex.match(/[a-f0-9]{2}/gi).map(c=>parseInt(c,16));
  const hex=colors=>'#'+colors.map(c=>c.toString(16).padStart(2,'0')).join('');
  const raw=rgb(surfaceHex),bright=luminance(raw)>.179;
  // Leave headroom for muted text, hover states and tinted selection backgrounds.
  const surface=tone(raw,bright?255:0,l=>bright?l>=.62:l<=.055);
  const base=luminance(surface);
  const accent=tone(rgb(accentHex),bright?0:255,l=>
    (bright?(base+.05)/(l+.05):(l+.05)/(base+.05))>=6.6);
  return {bright,surface:hex(surface),accent:hex(accent),ink:bright?'#ffffff':'#000000'};
}

function setupTheme(){
  const root=document.documentElement;
  const system=window.matchMedia?.('(prefers-color-scheme: light)');
  const buttons=[...document.querySelectorAll('[data-theme-choice]')];
  const color=(key,fallback)=>/^#[\da-f]{6}$/i.test(read(key,''))?read(key,''):fallback;
  const accent=$('accentPicker'),surface=$('surfacePicker'),compact=$('compactMode'),motion=$('reduceMotion');
  accent.value=color('accent','#76dcff');
  surface.value=color('surface','#172838');
  compact.checked=read('compact','false')==='true';
  motion.checked=read('reduceMotion','false')==='true';
  function preferences(){
    root.dataset.density=compact.checked?'compact':'normal';
    root.dataset.motion=motion.checked?'reduce':'auto';
    write('compact',compact.checked);write('reduceMotion',motion.checked);
  }
  function setTheme(theme){
    if(!buttons.some(b=>b.dataset.themeChoice===theme))theme='dark';
    const palette=customPalette(surface.value,accent.value);
    root.dataset.theme=theme;
    root.dataset.bright=String(theme==='light'||(theme==='system'&&Boolean(system?.matches))||(theme==='custom'&&palette.bright));
    for(const key of ['surface','accent','ink'])root.style.setProperty('--user-'+key,palette[key]);
    const corrected=theme==='custom'&&(palette.accent!==accent.value||palette.surface!==surface.value);
    $('colorNotice').hidden=!corrected;
    $('appliedColors').textContent=palette.accent+' / '+palette.surface;
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.themeChoice===theme)));
    write('theme',theme);write('accent',accent.value);write('surface',surface.value);
  }
  system?.addEventListener?.('change',()=>{if(root.dataset.theme==='system')setTheme('system');});
  $('appearance').onclick=()=>$('themeDialog').showModal();
  buttons.forEach(button=>button.onclick=()=>setTheme(button.dataset.themeChoice));
  accent.oninput=surface.oninput=()=>setTheme('custom');
  compact.onchange=motion.onchange=preferences;
  $('themeReset').onclick=()=>{
    accent.value='#76dcff';surface.value='#172838';compact.checked=motion.checked=false;
    preferences();setTheme('dark');
  };
  preferences();setTheme(read('theme','dark'));
}

export function setupDesktop({current,request,mutate,escape,selectAccount,toast,hours,setBackground,smart,toolsX}){
  setupTheme();
  const icons=["M3 3h7v8H3zM14 3h7v5h-7zM3 15h7v6H3zM14 12h7v9h-7z","M4 4v16M9 4v16M14 6l5 14","M3 20h18M6 16v-5M12 16V5M18 16V9","M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0","M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1","M3 20v-1a6 6 0 0 1 12 0v1M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 3 0 7M18 14q4 1 3 6","M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.2"];
  document.querySelectorAll('.rail nav button').forEach((button,i)=>{
    const label=document.createElement('span');
    label.dataset.i18n=button.dataset.i18n;delete button.dataset.i18n;
    button.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+icons[i]+'"/></svg>';
    button.appendChild(label);
  });
  let ready=false,drag=null,alerts=[],readAt=Number(read('lastRead',0)),known=null;
  const mini=on=>{
    if($('compact').hidden===!on)return;
    if(on&&document.querySelector('dialog[open]')){bridge()?.postMessage('full');return;}
    $('compact').hidden=!on;
    document.querySelector('.app-shell').hidden=on;
    if(on)$('expandApp').focus();else $('miniToggle').focus();
  };
  const autoStart=$('windowsStart');
  autoStart.onchange=()=>{
    autoStart.disabled=true;
    bridge()?.postMessage(autoStart.checked?'startup:on':'startup:off');
  };
  bridge()?.addEventListener('message',event=>{
    toolsX?.receive(event.data);smart?.receive(event.data);
    if(event.data==='background'||event.data==='foreground'){
      setBackground(event.data==='background');
      return;
    }
    if(['startup:on','startup:off','startup:error','startup:conflict'].includes(event.data)){
      const state=event.data.slice(8);
      $('windowsStartRow').hidden=false;
      autoStart.checked=state==='on';
      autoStart.disabled=state==='error'||state==='conflict';
      const info=$('windowsStartInfo');
      info.dataset.i18n=state==='conflict'?'startupConflict':state==='error'?'startupError':'startupHelp';
      info.textContent=t(info.dataset.i18n);
      return;
    }
    if(current()?.sample&&event.data==='sample-insights'){
      document.querySelector('[data-view="insights"]').click();
      document.querySelector('[data-theme-choice="light"]').click();
    }
    if(current()?.sample&&event.data==='sample-library'){
      document.querySelector('[data-theme-choice="dark"]').click();
      document.querySelector('[data-view="library"]').click();
      document.querySelector('[data-filter="all"]').click();
      $('libraryDetails').scrollIntoView({block:'start'});
    }
    if(['mini','full'].includes(event.data))mini(event.data==='mini');
  });
  $('miniToggle').onclick=()=>bridge()?bridge().postMessage('mini'):mini(true);
  $('expandApp').onclick=()=>bridge()?bridge().postMessage('full'):mini(false);
  $('miniAccount').onchange=event=>selectAccount(event.target.value);
  $('miniPause').onclick=()=>$('pause').click();
  $('trayAlerts').checked=read('trayAlerts','true')==='true';
  $('trayAlerts').onchange=()=>write('trayAlerts',$('trayAlerts').checked);
  $('bell').onclick=()=>$('notificationDialog').showModal();
  $('markRead').onclick=()=>{readAt=Math.max(Date.now(),alerts[0]?.at||0);write('lastRead',readAt);showAlerts();};
  function showAlerts(){
    const count=alerts.filter(item=>item.at>readAt).length;
    $('unread').hidden=!count;$('unread').textContent=String(count);
    $('markRead').disabled=!count;
    replace('notices',alerts.map(item=>'<li class="'+(item.at>readAt?'fresh':'')+'"><strong>'+escape(item.message)+'</strong><small>'+escape(new Date(item.at).toLocaleString(locale()))+'</small></li>').join('')||'<li>'+escape(t('inboxEmpty'))+'</li>');
  }
  function notifications(accounts,background=false){
    alerts=accounts.flatMap(a=>(a.events||[]).filter(e=>['goalReached','cardsEmpty','disconnected'].includes(e.kind)).map(e=>{
      const game=e.kind==='goalReached'?' · '+(a.library?.find(g=>String(g.appid)===e.detail)?.name||'App '+e.detail):'';
      return {at:e.at,key:JSON.stringify([a.name,e.at,e.kind,e.detail]),message:a.label+' · '+t(e.kind==='goalReached'?'goalReached':'event_'+e.kind)+game};
    })).sort((a,b)=>b.at-a.at).slice(0,100);
    const fresh=known?alerts.filter(e=>!known.has(e.key)&&e.at>readAt):[];
    known=new Set(alerts.map(e=>e.key));
    if(fresh.length&&$('trayAlerts').checked&&!document.body.classList.contains('anonymous')){
      const suffix=fresh.length>1?' (+'+(fresh.length-1)+')':'';
      bridge()?.postMessage('notify:'+fresh[0].message.slice(0,210)+suffix);
    }
    if(!background)showAlerts();
  }
  $('presets').onclick=event=>{
    const profile=event.target.closest('button')?.dataset.profile,a=current();
    if(!a||!profile)return;
    mutate(()=>request('/api/work-profile',{name:a.name,profile}),profile==='save'?'profileSaved':'profileApplied');
  };
  const grid=$('libraryGames');
  function move(from,to,direction){
    const a=current();
    if(!a?.library||!from||!to)return;
    const changes=reorder(a,from,to);
    if(!changes){if(from!==to)toast(t('sortGroups'),true);return;}
    const preferences={label:a.label,rotationMinutes:a.rotationMinutes,...changes};
    mutate(()=>request('/api/preferences',{name:a.name,preferences}),'orderSaved').then(()=>{
      if(direction)grid.querySelector('[data-game-id="'+from+'"] [data-move="'+direction+'"]')?.focus();
    });
  }
  const article=e=>e.target.closest('[data-game-id]');
  grid.ondragstart=e=>{
    const game=article(e);
    if(!game?.draggable){e.preventDefault();return;}
    drag={id:Number(game.dataset.gameId),name:current().name};
    e.dataTransfer.setData('text/plain',String(drag.id));e.dataTransfer.effectAllowed='move';
  };
  const clear=()=>grid.querySelectorAll('.drop-here').forEach(n=>n.classList.remove('drop-here'));
  grid.ondragover=e=>{
    if(!drag||drag.name!==current()?.name||!article(e))return;
    e.preventDefault();clear();article(e).classList.add('drop-here');
  };
  grid.ondragend=()=>{drag=null;clear();};
  grid.ondrop=e=>{
    e.preventDefault();
    if(drag&&drag.name===current()?.name)move(drag.id,Number(article(e)?.dataset.gameId));
    drag=null;clear();
  };
  grid.addEventListener('click',e=>{
    const dir=e.target.closest('[data-move]')?.dataset.move;
    if(!dir)return;
    const game=article(e),next=dir==='up'?game.previousElementSibling:game.nextElementSibling;
    move(Number(game.dataset.gameId),Number(next?.dataset.gameId),dir);
  });
  function preview(){
    const id=Number($('goalDialog').dataset.appid);
    const game=current()?.library?.find(g=>g.appid===id);
    const target=Math.round(Number($('goalHours').value)*60);
    const deadline=$('deadline'),now=new Date();
    const day=Date.UTC(now.getFullYear(),now.getMonth(),now.getDate());
    deadline.min=new Date(day).toISOString().slice(0,10);
    deadline.setCustomValidity('');
    if(game&&target>0&&deadline.value&&deadline.valueAsNumber>=day){
      const days=1+(deadline.valueAsNumber-day)/86400000;
      const required=Math.ceil((target-(game.playtimeMinutes||0))/days);
      if(required>1440){
        deadline.setCustomValidity(t('impossible'));
        $('estimate').textContent=t('impossible');
        return;
      }
      if(required>0)$('goalDaily').value=String(required);
    }
    const daily=Number($('goalDaily').value);
    $('estimate').textContent=game&&target>0&&target<=60000000&&Number.isInteger(daily)&&daily>0&&daily<=1440?estimate(game.playtimeMinutes||0,target,daily):'';
  }
  $('goalHours').oninput=$('deadline').oninput=preview;
  $('goalDaily').oninput=()=>{$('deadline').value='';preview();};
  function bar(title,value,percent,detail='',id=0){
    const attr=id?'button data-goal="'+id+'"':'div';
    return '<'+attr+' class="metric"><span><b>'+escape(title)+'</b><strong>'+escape(value)+'</strong></span><i><i data-width="'+percent+'"></i></i>'+(detail?'<small>'+escape(detail)+'</small>':'')+'</'+(id?'button':'div')+'>';
  }
  function metrics(id,html){
    replace(id,html);
    $(id).querySelectorAll('[data-width]').forEach(n=>n.style.width=Math.min(100,Number(n.dataset.width))+'%');
  }

  function render(a,accounts,view,reachable,busy){
    document.querySelectorAll('.desk-icon').forEach(b=>b.title=t(b.dataset.aria));
    if(reachable)notifications(accounts);
    const currentView=a?.library;
    replace('miniAccount',accounts.map(x=>'<option value="'+escape(x.name)+'">'+escape(x.label)+'</option>').join(''));
    $('miniAccount').value=a?.name||'';
    $('miniAccount').hidden=!a;
    $('miniHeadline').textContent=currentView?$('headline').textContent:t(a?'status.online':'noAccountsTitle');
    $('miniDetail').textContent=currentView?$('description').textContent:'';
    $('miniPause').hidden=!currentView;
    $('miniPause').disabled=!currentView||$('pause').disabled;
    $('miniPause').textContent=$('pause').textContent;
    if(!currentView){replace('miniGames','');replace('miniGoal','');return;}
    const ids=new Set(reachable&&!a.isPaused&&a.status==='farming'?a.gamesPlaying:[]);
    replace('miniGames',a.library.filter(game=>ids.has(game.appid)).slice(0,3).map(game=>'<div><span>'+escape(game.name)+'</span><small>'+hours(game.playtimeMinutes)+' '+t('hour')+'</small></div>').join('')+(ids.size>3?'<small>+'+(ids.size-3)+'</small>':''));
    const preset=a.mode==='fixed'?'selected':a.mode==='cards'?'cards':a.balancedRotation?'balanced':'hours';
    document.querySelectorAll('[data-profile]').forEach(b=>{
      const name=b.dataset.profile;
      b.disabled=busy||!reachable||!!a.samBusy||(name==='custom'&&!a.hasCustomProfile)||(name==='selected'&&!a.priorityGames.length);
      if(!['custom','save'].includes(name))b.setAttribute('aria-pressed',String(name===preset));
    });
    $('presetHint').textContent=t('presetNote');
    const plans=a.library.filter(game=>a.hourGoals?.[game.appid]).map(game=>{
      const target=a.hourGoals[game.appid],played=game.playtimeMinutes||0,daily=a.goalPace?.[game.appid]||120;
      return {game,target,played,daily,...calculatePlan(played,target,daily)};
    }).sort((a,b)=>(!a.days)-(!b.days)||a.days-b.days||a.remaining-b.remaining);
    function goalCard(p,editable){
      return bar(p.game.name,p.percent+'% · '+hours(p.played)+' / '+hours(p.target)+' '+t('hour'),p.percent,estimate(p.played,p.target,p.daily),editable?p.game.appid:0);
    }
    $('goalPreview').hidden=!plans.length;
    metrics('goalPreview',plans.length?'<div class="section-heading"><h2>'+t('planner')+'</h2><button class="text-button" data-go="insights">'+t('insights')+' →</button></div>'+goalCard(plans[0],true):'');
    metrics('miniGoal',plans.length?goalCard(plans[0],false):'');
    if(view==='insights'){
      const summary=analyzeLibrary(a);
      const cards=[['totalTime',hours(summary.minutes)+' '+t('hour')],['played',summary.played],['unplayed',summary.unplayed],['checkedProgress',summary.achievements]];
      replace('analysisSummary',cards.map(([k,v])=>'<div><strong>'+v+'</strong><small>'+t(k)+'</small></div>').join(''));
      metrics('ranking',summary.top.map(g=>bar(g.name,hours(g.playtimeMinutes)+' '+t('hour'),100*g.playtimeMinutes/summary.top[0].playtimeMinutes)).join('')||'<p>'+t('noGames')+'</p>');
      metrics('plans',plans.map(p=>goalCard(p,true)).join('')||'<p>'+t('noPlans')+'</p><button data-go="library">'+t('seeLibrary')+'</button>');
    }
  }
  return {render,preview,notifications,ready(){
    if(!ready){ready=true;bridge()?.postMessage('ready');}
  }};
}
