import {studio} from './studio.js';
import {setupSmart} from './smart.js';
import {setupDesktop,orderedLibrary} from './desktop.js';
import { t, language, setLanguage, locale } from './i18n.js';

const $ = id => document.getElementById(id);

const APP_VERSION='4.0.1';
let versionMismatch=false;
function showVersionError(){
  versionMismatch=true;
  document.body.replaceChildren();
  const panel=document.createElement('main'),heading=document.createElement('h1'),message=document.createElement('p');
  panel.className='shutdown-panel';heading.textContent=t('versionMismatchTitle');message.textContent=t('versionMismatchHelp');
  const quit=document.createElement('button');quit.className='power-button';quit.textContent=t('quitApp');
  quit.onclick=async()=>{
    quit.disabled=true;
    try{
      const response=await fetch('/api/shutdown',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true})});
      if(!response.ok)throw new Error('SHUTDOWN_UNAVAILABLE');
      heading.textContent=t('appClosing');message.textContent=t('appClosingHelp');
    }catch{message.textContent=t('versionMismatchHelp')+' '+t('errors.SHUTDOWN_UNAVAILABLE');quit.disabled=false;}
  };
  panel.append(heading,message,quit);document.body.append(panel);
}
if(['shutdownApp','shutdownPanel','fixed','headline'].some(id=>!$(id))){showVersionError();throw new Error('UI_VERSION_MISMATCH');}

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const LIBRARY_PAGE_SIZE=60, QUEUE_PAGE_SIZE=40;
let libraryPage=0,queuePage=0,profilePage=0;
let cachedLibrary;
function normalizeTitle(value){
  return value.toLowerCase().replaceAll('\u0307','').replaceAll('ı','i');
}
// Status replies reuse immutable detail arrays until the server revision changes.
// Do not retain maps for other accounts, or rebuild search strings on every key.
function libraryIndex(a){
  if(cachedLibrary?.source!==a.library||cachedLibrary?.account!==a.name){
    cachedLibrary={source:a.library,account:a.name,byId:new Map(a.library.map(g=>[g.appid,g]))};
  }
  return cachedLibrary;
}
function titleIndex(a){
  const cache=libraryIndex(a);
  return cache.titles??=new Map(a.library.map(g=>[g.appid,normalizeTitle(g.name+' '+g.appid)]));
}
function sortedGames(a){
  const cache=libraryIndex(a),pins=a.priorityGames.join(',');
  if(!cache.sorted||cache.order!==a.gameOrder||cache.pins!==pins){
    cache.sorted=orderedLibrary(a);cache.order=a.gameOrder;cache.pins=pins;
  }
  return cache.sorted;
}

// Keep the select and its focus stable while polling. Ranges are one-based.
function pager(key,total,size,page,change){
  const panel=$(key+'Pager'),select=$(key+'Page');
  const count=Math.ceil(total/size);
  page=Math.max(0,Math.min(page,count-1));
  panel.hidden=count<=1;
  if(count<=1)return page;
  const signature=[total,size,language].join('/');
  if(select.dataset.signature!==signature){
    select.innerHTML=Array.from({length:count},(_,i)=>
      '<option value="'+i+'">'+(i*size+1)+'–'+Math.min(total,(i+1)*size)+'</option>').join('');
    select.dataset.signature=signature;
  }
  select.value=String(page);
  text(key+'Range',t('pageCount',{page:page+1,pages:count}));
  $(key+'Prev').disabled=page===0;
  $(key+'Next').disabled=page===count-1;
  $(key+'Prev').onclick=()=>change(page-1);
  $(key+'Next').onclick=()=>change(page+1);
  select.onchange=()=>change(Number(select.value));
  return page;
}
function renderLibrary(a){
  const search=normalizeTitle($('search').value.trim());
  const saved=savedGames(a.name);
  text('savedFilter',t('myList')+(saved.size?' · '+saved.size:''));
  show('listHelp',filter==='saved');
  let games=sortedGames(a);
  if(filter==='saved')games=games.filter(g=>saved.has(g.appid));
  if(filter==='waiting')games=games.filter(g=>['group','full','cards'].includes(g.waitReason));
  if(filter==='active'){const active=activeSet(a);games=games.filter(g=>active.has(g.appid));}
  if(filter==='priority')games=games.filter(g=>a.priorityGames.includes(g.appid));
  if(filter==='cards'){
    const {byId}=libraryIndex(a);
    games=(a.eligibleCardQueue||a.cardQueue).map(g=>({...byId.get(g.appid),...g}));
  }
  if(filter==='goals')games=games.filter(g=>a.hourGoals?.[g.appid]);
  if(filter==='completed')games=games.filter(g=>a.hourGoals?.[g.appid]&&g.playtimeMinutes>=a.hourGoals[g.appid]);
  if(search){
    const titles=titleIndex(a);
    games=games.filter(g=>(titles.get(g.appid)??normalizeTitle(g.name+' '+g.appid)).includes(search));
  }
  if($('libraryDetails').open){
    libraryPage=pager('library',games.length,LIBRARY_PAGE_SIZE,libraryPage,page=>{
      libraryPage=page;renderLibrary(current());
    });
    const offset=libraryPage*LIBRARY_PAGE_SIZE;
    renderGames('libraryGames',games.slice(offset,offset+LIBRARY_PAGE_SIZE),a);
  }
  text('librarySummary',t('expandGames',{count:games.length}));text('gameCount',t('profileResults',{count:games.length}));text('slots',t('slots',{count:a.priorityGames.length}));
  document.querySelectorAll('[data-filter]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.filter===filter));
}
function renderProfileGames(a){
  const games=profileResult.games;
  profilePage=pager('profile',games.length,LIBRARY_PAGE_SIZE,profilePage,page=>{
    profilePage=page;renderProfileGames(current());
  });
  const offset=profilePage*LIBRARY_PAGE_SIZE;
  renderGames('profileGames',games.slice(offset,offset+LIBRARY_PAGE_SIZE),a,true);
}
let accounts=[],selectedName='',view='activity',filter='all',reachable=false,lastSuccess=0,profileResult=null,profileBusy=false,mutating=false,pollTask=null;
let gameSignatures=new Map(),sidebarSignature='',accountSignature='',toastTimer,queueSignature='';
const achievementBusy=new Set(),achievementErrors=new Map();
let samPreview=null,samWriting=false,samPreviewSequence=0;
let backupPending=null;
let quitting=false,appClosed=false,shutdownPollTimer=null;
let loginMethod='credentials',loginPending=false,loginLocalError='',loginAccount='',loginLastPhase='';
try { selectedName=localStorage.getItem('steam-hourforge-x.account')||''; } catch {}
let detailCache=null, diskVersion=APP_VERSION;
const summaryCount = a => a.libraryCount ?? a.library?.length ?? 0;
const current = () => accounts.find(account=>account.name===selectedName)||accounts[0];
const time = value => value ? new Date(value).toLocaleTimeString(locale(),{hour:'2-digit',minute:'2-digit',second:'2-digit'}) : '—';
const hours = value => (Number(value||0)/60).toLocaleString(locale(),{maximumFractionDigits:1});
const duration = value => { const minutes=Math.max(0,Math.floor(value/60000));return `${Math.floor(minutes/60)} ${t('hour')} ${minutes%60} ${t('minute')}`; };
const needsSignIn = a => a.needsSignIn && !a.samBusy && ['offline','error','skipped'].includes(a.status);
const status = account => account.samBusy?t('achievementOperation'):needsSignIn(account)?t('needsSignIn'):t('status.'+account.status);
const activeSet = account => new Set(reachable&&account.status==='farming'&&!account.isPaused&&!account.samBusy?account.gamesPlaying:[]);
const show = (id,visible) => { $(id).hidden=!visible; };
const text = (id,value) => { $(id).textContent=value; };

function translate(){
  $('steamPassword').type='password';$('togglePassword').setAttribute('aria-pressed','false');
  document.documentElement.lang=language;$('language').value=language;document.querySelectorAll('[data-language]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.language===language)));
  document.querySelectorAll('[data-i18n]').forEach(element=>element.textContent=t(element.dataset.i18n));
  document.querySelectorAll('[data-placeholder]').forEach(element=>element.placeholder=t(element.dataset.placeholder));
  document.querySelectorAll('[data-aria]').forEach(element=>element.setAttribute('aria-label',t(element.dataset.aria)));
  gameSignatures.clear();sidebarSignature='';accountSignature='';queueSignature='';render();
}

function toast(message,error=false){
  clearTimeout(toastTimer);text('toastMessage',message);$('toast').classList.toggle('error',error);show('toast',Boolean(message));
  if(message)toastTimer=setTimeout(()=>show('toast',false),error?8000:4500);
}

async function request(path,body){
  const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json',...toolsX.headers()},body:JSON.stringify(body)});
  if(response.status===423){toolsX.lock();throw Error('LOCKED');}
  const data=await response.json();if(!response.ok)throw new Error(data.error||'OPERATION_FAILED');return data;
}
function errorMessage(error){const message=t('errors.'+error.message);return message.startsWith('errors.')?t('errors.OPERATION_FAILED'):message;}

async function mutate(operation,successKey){
  if(mutating)return;mutating=true;render();
  try{await operation();if(pollTask)await pollTask;await poll();if(successKey)toast(t(successKey));}
  catch(error){toast(errorMessage(error),true);}
  finally{mutating=false;gameSignatures.clear();render();}
}

async function command(action,name=current()?.name){
  if(!name)return;
  await mutate(()=>request('/api/control',{name,action}),action==='logout'?'loggedOut':['hours','cards','fixed'].includes(action)?'switched':action==='refreshLibrary'?'libraryRefreshed':null);
}

function selectAccount(name){
  if(samWriting||loginPending)return;
  toast('');$('steamPassword').value='';$('guardCode').value='';loginMethod='credentials';loginLocalError='';
  if($('achievementDialog').open)closeAchievement();
  libraryPage=0;
  selectedName=name;profileResult=null;gameSignatures.clear();
  if(accounts.some(item=>item.name===name && !item.library)){
    detailCache=null;
    void poll().then(()=>{if(selectedName===name && !detailCache)void poll();});
  }
  queueSignature='';$('profileDetails').open=false;
  text('profileStatus','');
  try{localStorage.setItem('steam-hourforge-x.account',name);}catch{}
  render();
  window.scrollTo({top:0,behavior:'instant'});
}

function setView(next){
  toast('');
  if(next==='library'&&view!=='library')$('libraryDetails').open=true;
  if(view==='library'&&next!=='library')$('libraryDetails').open=false;
  view=['activity','library','insights','discover','accounts','queue','about','health'].includes(next)?next:'activity';
  render();
  window.scrollTo({top:0,behavior:'instant'});
}

function renderLogin(a){
  const connected=Boolean(a.connectedSince)&&['farming','paused','online'].includes(a.status);
  const visible=reachable&&!connected&&!a.samBusy&&view==='activity';show('loginPanel',visible);
  if(!visible){$('steamPassword').value='';return false;}
  if(loginAccount!==a.name){loginAccount=a.name;$('steamUsername').value=a.steamAccountName||'';$('steamPassword').value='';$('guardCode').value='';loginLocalError='';}
  const phase=a.authPhase||'idle',guard=phase==='guard',busy=loginPending||(a.status==='connecting'&&['credentials','steam'].includes(phase));
  const methods=a.authChallenge?.methods||[],codeAvailable=methods.includes('email')||methods.includes('authenticator');
  if(guard&&codeAvailable&&loginLastPhase!=='guard')queueMicrotask(()=>$('guardCode').focus({preventScroll:true}));loginLastPhase=phase;
  for(const method of ['credentials','qr']){const tab=$(method==='qr'?'qrTab':'credentialsTab');tab.setAttribute('aria-selected',String(loginMethod===method));tab.tabIndex=loginMethod===method?0:-1;tab.disabled=loginPending||guard;}
  show('credentialsPane',!guard&&loginMethod==='credentials');show('qrPane',!guard&&loginMethod==='qr');show('guardPane',guard);
  show('guardForm',guard&&codeAvailable);show('approvalHelp',guard&&methods.includes('approval'));
  text('guardHelp',t(codeAvailable?(methods.includes('email')?'emailGuardHelp':'appGuardHelp'):'approvalOnly'));
  $('submitCredentials').disabled=busy;$('submitGuard').disabled=loginPending;
  text('submitCredentials',t(busy?'authConnecting':'signIn'));
  const error=loginLocalError||(a.authError?t('errors.'+a.authError):'');text('authError',error);show('authError',Boolean(error));
  const qr=loginMethod==='qr'&&!guard;show('qrPanel',qr);show('qrImage',qr&&Boolean(a.qrCode));show('qrWaiting',qr&&!a.qrCode);
  if(a.qrCode&&$('qrImage').getAttribute('src')!==a.qrCode)$('qrImage').src=a.qrCode;
  if(!a.qrCode)$('qrImage').removeAttribute('src');
  show('retryQR',qr&&phase!=='qr');$('retryQR').disabled=loginPending;show('loginProgress',busy);text('loginProgress',t(phase==='steam'?'steamConnecting':'authConnecting'));
  show('cancelLogin',['connecting','reconnecting'].includes(a.status));$('cancelLogin').disabled=loginPending;
  return true;
}

function renderSidebar(){
  const signature=JSON.stringify([language,selectedName,reachable,accounts.map(a=>[a.name,a.label,a.status,a.needsSignIn,a.isPaused,a.samBusy,a.gamesPlaying.length,a.avatarUrl,a.displayName])]);
  if(signature===sidebarSignature)return;sidebarSignature=signature;
  $('accountList').innerHTML=accounts.map(a=>`<button class="account-item ${a.name===current()?.name?'selected':''}" data-account="${escape(a.name)}" aria-current="${a.name===current()?.name?'true':'false'}"><img class="rail-avatar" src="${escape(a.avatarUrl||'./avatar.svg')}" data-avatar alt=""><span><strong>${escape(a.label)}</strong><small>${escape(status(a))}</small></span><b>${activeSet(a).size}</b></button>`).join('');
  text('accountTotal',accounts.length);
  let selector=$('accountSelector');
  if(!selector){selector=document.createElement('select');selector.id='accountSelector';selector.className='account-switch';$('accountLabel').after(selector);selector.onchange=()=>selectAccount(selector.value);}
  selector.setAttribute('aria-label',t('chooseAccount'));
  selector.innerHTML=accounts.map(a=>`<option value="${escape(a.name)}">${escape(a.label)}</option>`).join('');selector.value=current()?.name||'';selector.hidden=accounts.length<2;
  $('accountLabel').hidden=accounts.length>1;
}

function goalMeter(game,a,fromProfile){
  const target=a.hourGoals?.[game.appid];
  if(!target||fromProfile)return '';
  const elapsed=Math.min(target,Math.max(0,game.playtimeMinutes||0));
  const left=target-elapsed;
  const label=left?t('goalRemaining',{hours:Math.floor(left/60),minutes:left%60}):t('goalReached');
  return `<div class="goal-meter"><progress max="${target}" value="${elapsed}" aria-label="${escape(t('hourGoal')+' · '+game.name)}"></progress>${left?`<small>${escape(label)}</small>`:''}</div>`;
}

// Each account has a local list of games to play later. No login, launch or priority changes.
const lists=new Map();
const listKey=name=>'steam-hourforge-x.saved.'+name;
function savedGames(name){
  if(!lists.has(name)){
    let ids=[];
    try{ids=JSON.parse(localStorage.getItem(listKey(name))||'[]');}catch{}
    lists.set(name,new Set(Array.isArray(ids)?ids.filter(id=>Number.isSafeInteger(id)&&id>0).slice(0,5000):[]));
  }
  return lists.get(name);
}
function toggleSaved(id){
  const a=current();
  if(!a?.library?.some(g=>g.appid===id))return;
  const list=new Set(savedGames(a.name));
  if(!list.delete(id)){
    if(list.size>=5000){toast(t('savedFull'),true);return;}
    list.add(id);
  }
  try{localStorage.setItem(listKey(a.name),JSON.stringify([...list]));}
  catch{toast(t('saveLocalError'),true);return;}
  lists.set(a.name,list);
  gameSignatures.delete('libraryGames');
  render();
  const next=$('libraryGames').querySelector('[data-save-game="'+id+'"]');
  (next||$('savedFilter')).focus({preventScroll:true});
}
function savedButton(game,a){
  const saved=savedGames(a.name).has(game.appid);
  return '<button class="save-game" data-save-game="'+game.appid+'" aria-pressed="'+saved+'" aria-label="'+
    escape(t('myList')+' · '+game.name)+'" title="'+escape(t(saved?'removeList':'addList'))+'">'+
    '<svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" fill="'+(saved?'currentColor':'none')+'"><path d="M5 2.5h10V17l-5-3.2L5 17z"/></svg>'+
    escape(t(saved?'onList':'addList'))+'</button>';
}

function gameMarkup(game,a,fromProfile=false,sortable=false,inLibrary=false){
  const active=activeSet(a).has(game.appid),pin=a.priorityGames.includes(game.appid),owned=game.owned!==false;
  const reached=a.hourGoals?.[game.appid]&&(fromProfile?a.completedGoalIds?.includes(game.appid):game.playtimeMinutes>=a.hourGoals[game.appid]);
  const subtitle=!fromProfile&&game.waitReason?t('reason.'+(!reachable?'offline':game.waitReason),{group:game.waitGroup}):reached?t('goalReached'):active?t('activeLabel'):fromProfile?(owned?t('owned'):t('notOwned')):pin?t('priorityLabel'):game.remaining?`${game.remaining} ${t('cards').toLocaleLowerCase(locale())}`:t('queued');
  const progress=a.achievements?.[game.appid],busy=achievementBusy.has(a.name+':'+game.appid),failed=achievementErrors.get(a.name+':'+game.appid);
  const achievement=progress?t('achievementCount',progress):failed?t('achievementUnavailable'):t('checkAchievements');
  const complete=owned&&(!progress||progress.unlocked<progress.total)?`<button class="achievement-button sam-open" data-complete-achievements="${game.appid}" ${a.samBusy||achievementBusy.size>0||!reachable||!a.connectedSince?'disabled':''}>${escape(t(progress?'completeAchievements':'inspectLocalAchievements'))}</button>`:'';
  const moves=sortable?`<div class="move-controls"><button data-move="up" aria-label="${escape(t('earlier')+' '+game.name)}">↑</button><button data-move="down" aria-label="${escape(t('later')+' '+game.name)}">↓</button></div>`:'';
  const cover=a.sample?'./logo.png':'https://cdn.akamai.steamstatic.com/steam/apps/'+game.appid+'/header.jpg';
  return `<article class="game ${active?'active':''}" ${sortable?'draggable="true" data-game-id="'+game.appid+'"':''}>${moves}<img draggable="false" src="${cover}" alt="" loading="lazy" data-game-image><div class="game-body"><div class="game-title" title="${escape(game.name)}">${escape(game.name)}</div><small class="${active?'activity-tag':pin?'priority-tag':''}">${escape(subtitle)}</small><small>${escape(t('ownedHours',{hours:hours(game.playtimeMinutes)}))} · ${game.appid}</small>${inLibrary?savedButton(game,a):''}${fromProfile?'':'<small class="measurement">'+escape(reachable&&Number.isFinite(game.playtimeDeltaMinutes)&&game.measuredAt&&Date.now()-game.measuredAt<900000?t('measured',{minutes:game.playtimeDeltaMinutes,time:time(game.measuredAt)}):t('waitingForTime'))+'</small>'}${a.manualGames?.includes(game.appid)?`<small>${escape(t('manualTag'))}</small>`:''}${owned?`<button class="achievement-button" data-achievement="${game.appid}" title="${escape(t('achievementHelp'))}" ${busy||a.samBusy||!reachable||!a.connectedSince?'disabled':''}>${escape(busy?t('checkingAchievementProgress'):achievement)}</button>${complete}${goalMeter(game,a,fromProfile)}<button class="achievement-button goal-button" data-goal="${game.appid}" ${mutating||!reachable?'disabled':''}>${escape(a.hourGoals?.[game.appid]?t('goalProgress',{hours:hours(a.hourGoals[game.appid]),done:(reached?t('goalReached'):t('goalPending'))}):t('setHourGoal'))}</button>${failed?`<small class="achievement-error">${escape(errorMessage(new Error(failed)))}</small>`:''}`:''}</div><button class="pin" data-pin="${game.appid}" aria-pressed="${pin}" aria-label="${escape(t(pin?'unpin':'pin')+' '+game.name)}" title="${escape(t(pin?'unpin':'pin'))}" ${!owned||mutating||!reachable?'disabled':''}>${pin?'★':'☆'}</button></article>`;
}

function renderGames(id,games,a,fromProfile=false,emptyKey='noGames'){
  const completed=fromProfile?new Set(a.completedGoalIds):null;
  const visible=games.map(g=>[a.hourGoals?.[g.appid],completed?.has(g.appid),a.achievements?.[g.appid]]);
  const signature=JSON.stringify([filter,visible,language,reachable,mutating,a.name,Boolean(a.connectedSince),fromProfile,emptyKey,games,a.priorityGames,a.manualGames,[...activeSet(a)],a.samBusy,[...achievementBusy],[...achievementErrors]]);
  if(gameSignatures.get(id)===signature)return;gameSignatures.set(id,signature);
  const focused=document.activeElement?.closest('[data-pin]')?.dataset.pin;
  const hadFocus=focused&&$(id).contains(document.activeElement);
  $(id).innerHTML=games.length?games.map(game=>gameMarkup(game,a,fromProfile,id==='libraryGames'&&filter!=='cards'&&!mutating&&reachable&&!a.samBusy,id==='libraryGames')).join(''):`<p class="empty">${escape(t(emptyKey))}</p>`;
  if(hadFocus)$(id).querySelector(`[data-pin="${Number(focused)}"]`)?.focus({preventScroll:true});
}

function renderAccounts(){
  const signature=JSON.stringify([language,reachable,mutating,accounts.map(a=>[a.name,a.label,a.status,a.needsSignIn,a.manualPaused,summaryCount(a),a.priorityGames.length,a.gamesPlaying,a.mode,a.steamId,a.avatarUrl,a.displayName,a.vanityUrl,a.samBusy])]);
  if(signature===accountSignature)return;accountSignature=signature;
  $('accountCards').innerHTML=accounts.map(a=>{
    const offline=['offline','error','skipped'].includes(a.status);
    const id=/^\d{17}$/.test(a.steamId||'')?a.steamId:null;
    const accountId=id?BigInt(id)-76561197960265728n:0n;
    const steam2=`STEAM_0:${accountId%2n}:${accountId/2n}`;
    const vanity=/^[a-zA-Z0-9_-]{1,64}$/.test(a.vanityUrl||'')?a.vanityUrl:null;
    const links=id?[
      [t('steamProfile'),`https://steamcommunity.com/profiles/${id}/`,'steam.ico'],
      ['VacList',`https://vaclist.net/account/${id}`,'vaclist.ico'],
      ['CSRep',`https://csrep.gg/player/${id}`,'csrep.ico'],
      ['CSStats',`https://csstats.gg/player/${id}`,'csstats.ico'],
      ['CSWatch',`https://cswat.ch/stats/${id}`,'cswatch.png'],
      ['SteamIDCheck',`https://steamidcheck.com/profile/${id}`,'steamidcheck.svg']
    ].map(([name,href,icon])=>`<a class="service-link ${icon==='steam.ico'?'steam-profile-link':''}" href="${href}" target="_blank" rel="noopener noreferrer" title="${escape(t('openService',{name}))}"><img src="./logos/${icon}" alt="" loading="lazy"><span>${name}</span><span class="external-arrow" aria-hidden="true">↗</span></a>`).join(''):'';
    return `<article class="account-card" data-status="${escape(a.status)}"><div class="account-identity"><img class="account-avatar" src="${escape(a.avatarUrl||'./avatar.svg')}" data-avatar alt="${escape(t('profilePhoto'))}"><div><h3>${escape(a.displayName||a.label)}</h3><small class="account-label">${escape(a.label)}</small><div class="status">${escape(status(a))}</div></div></div>${id?`<div class="profile-identity"><dl><div><dt>SteamID64</dt><dd>${id}</dd></div><div><dt>SteamID</dt><dd>${steam2}</dd></div><div><dt>Vanity URL</dt><dd>${vanity?`/id/${escape(vanity)}`:escape(t('vanityUnavailable'))}</dd></div></dl></div>`:offline?`<p>${escape(t('loggedOutHelp'))}</p>`:''}<div class="meta"><div><strong>${summaryCount(a)}</strong><span>${escape(t('totalGames'))}</span></div><div><strong>${activeSet(a).size}</strong><span>${escape(t('active'))}</span></div><div><strong>${a.priorityGames.length}</strong><span>${escape(t('pinned'))}</span></div></div>${links?`<div class="service-links">${links}</div><p class="external-note">${escape(t('externalServicesNote'))}</p>`:''}${a.samBusy?`<p class="account-operation" role="status">${escape(t(a.manualPaused?'samPausePending':'samBusy'))}</p>`:''}<div class="actions"><button class="primary" data-manage="${escape(a.name)}">${escape(t(needsSignIn(a)?'signIn':'manage'))}</button><button ${needsSignIn(a)?'hidden':''} data-control="${offline?'start':'stop'}" data-name="${escape(a.name)}" ${mutating||!reachable||a.samBusy?'disabled':''}>${escape(t(offline?'connect':'disconnect'))}</button><button data-control="logout" data-name="${escape(a.name)}" ${mutating||!reachable||a.samBusy?'disabled':''}>${escape(t('logout'))}</button><button data-token="${escape(a.name)}" ${mutating||!reachable||a.samBusy?'disabled':''}>${escape(t('tokenSettings'))}</button><button class="danger-text" data-remove="${escape(a.name)}" ${mutating||!reachable||a.samBusy?'disabled':''}>${escape(t('removeAccount'))}</button></div></article>`;
  }).join('');
}

function render(){
  if(versionMismatch)return;
  if(quitting){
    $('compact').hidden=true;document.querySelector('.app-shell').hidden=false;
    show('versionBanner',false);
    document.querySelectorAll('main>section,main>.view,main>footer').forEach(element=>element.hidden=true);
    show('connectionBanner',false);show('toast',false);show('shutdownPanel',true);
    text('shutdownTitle',t(appClosed?'appClosed':'appClosing'));
    text('shutdownMessage',t(appClosed?'appClosedHelp':'appClosingHelp'));
    document.querySelectorAll('button,input,select').forEach(element=>element.disabled=true);
    return;
  }
  const versionText=t('versions',{running:APP_VERSION,disk:diskVersion||'—'});
  text('versionInfo',versionText);
  text('versionNotice',versionText+' · '+t('restartHint'));
  show('versionBanner',Boolean(diskVersion&&diskVersion!==APP_VERSION));
  show('shutdownPanel',false);
  $('shutdownApp').disabled=mutating||loginPending||!reachable||accounts.some(account=>account.samBusy);
  $('shutdownApp').title=t(accounts.some(account=>account.samBusy)?'quitBusyHelp':'quitHelp');
  const a=current();
  if(!a?.library||cachedLibrary?.account!==a.name){
    cachedLibrary=null;queueSignature=null;
    $('queueSearch').oninput=null;$('queueResults').replaceChildren();$('fullQueue').replaceChildren();
    if($('queueSearch').dataset.account!==a?.name){queuePage=0;libraryPage=0;$('queueSearch').value='';}
  }
  document.querySelectorAll('[data-view]').forEach(button=>{button.classList.toggle('selected',button.dataset.view===view);button.setAttribute('aria-current',button.dataset.view===view?'page':'false');});
  for(const name of ['activity','library','insights','discover','accounts','queue','about','health'])show(name+'View',view===name);
  text('viewName',t(view==='activity'?'dashboard':view));renderSidebar();renderAccounts();
  text('overall',t('connectedAccounts',{count:accounts.filter(x=>['farming','paused','online'].includes(x.status)).length}));
  show('connectionBanner',!reachable);text('connectionBanner',t('offlineBanner'));
  ['pauseAll','resumeAll','addAccount','addAccount2'].forEach(id=>$(id).disabled=mutating||!reachable);
  show('emptyAccounts',!a&&view!=='about');
  smart.render(a,accounts,view,reachable);
  if(view==='health')renderHealth();
  if(!a?.library)desktop.render(a,accounts,view,reachable,mutating);
  if(a&&!a.library){
    for(const id of ['hero','stats','loginPanel','activityView','libraryView','insightsView','discoverView','queueView','cardFocus'])show(id,false);
    $('qrImage').removeAttribute('src');
    return;
  }
  if(!a){text('accountLabel','');$('accountLabel').hidden=true;for(const id of ['hero','stats','loginPanel','activityView','libraryView','insightsView','discoverView','queueView','cardFocus'])show(id,false);$('pauseAll').disabled=$('resumeAll').disabled=true;return;}
  const needsLogin=renderLogin(a);
  $('pauseAll').disabled=mutating||!reachable||!accounts.some(x=>(x.samBusy&&!x.manualPaused)||(x.status==='farming'&&!x.isPaused));
  $('resumeAll').disabled=mutating||!reachable||!accounts.some(x=>x.manualPaused);
  text('accountLabel',a.label);const running=reachable&&a.status==='farming'&&!a.isPaused,cardActive=a.mode==='cards'&&(a.eligibleCardQueue||a.cardQueue).length>0;
  text('statusLabel',reachable?status(a):t('status.offline'));
  $('stateChip').classList.toggle('warning',!running);
  text('headline',a.schedulePaused?({tr:'Takvim dışında',en:'Outside schedule',de:'Außerhalb des Zeitplans'})[language]:!reachable?t('stoppedTitle'):running?t(a.mode==='fixed'?'workingFixed':cardActive?'workingCards':'workingHours'):a.status==='paused'?t('pausedTitle'):a.status==='offline'?t('stoppedTitle'):a.status==='connecting'||a.status==='online'?t('connectionTitle'):status(a));
  const cardName=(a.eligibleCardQueue||a.cardQueue)[0]?.name||'';
  text('description',!reachable?t('offlineBanner'):running?cardActive?t('cardsSummary',{game:cardName}):t('prioritySummary',{pinned:a.eligiblePriorityCount??a.priorityGames.length,rest:Math.max(0,(a.eligibleGameCount??a.library.length)-(a.eligiblePriorityCount??a.priorityGames.length))}):a.status==='paused'?t(a.manualPaused?'manualPause':'steamPause'):a.qrCode?t('qrHelp'):t('connectIssue'));
  const eligiblePins=a.eligiblePriorityCount??a.priorityGames.length;
  const fixedDone=a.priorityGames.length>0&&a.priorityGames.every(id=>a.completedGoalIds?.includes(id));
  if(a.mode==='fixed'&&running){
    if(!eligiblePins)text('headline',t('fixedWaiting'));
    text('description',t(eligiblePins?'fixedSummary':a.priorityGames.length?'fixedWaitingHelp':'fixedEmpty',{count:eligiblePins}));
  }
  if(running&&(a.mode==='fixed'?fixedDone:a.eligibleGameCount===0&&a.completedGoalIds?.length)){
    text('headline',t('targetsFinished'));text('description',t('targetsFinishedHelp'));
  }
  if(reachable&&a.pauseReason==='local')text('description',t('localPause',{game:a.library.find(g=>g.appid===a.playingAppId)?.name||'App '+a.playingAppId}));
  if(a.samBusy)text('description',t(a.manualPaused?'samPausePending':'samBusy'));
  if(a.samBusy)text('headline',t('achievementOperation'));
  text('pause',t(a.manualPaused?'resume':'pause'));$('pause').disabled=mutating||!reachable||(!a.samBusy&&!['farming','paused'].includes(a.status));
  const offline=['offline','error','skipped'].includes(a.status);text('connect',t(needsSignIn(a)?'signIn':offline?'connect':'disconnect'));$('connect').disabled=mutating||!reachable||a.samBusy;
  $('logout').disabled=mutating||!reachable||!a.steamId||a.samBusy;
  text('activeCount',reachable?activeSet(a).size:'—');text('libraryCount',a.library.length);text('priorityCount',a.priorityGames.length);text('remainingCards',a.cardCheckedAt?(a.eligibleCardQueue||a.cardQueue).reduce((sum,g)=>sum+g.remaining,0):'—');
  show('hero',!needsLogin&&!['accounts','about','health','insights'].includes(view));show('stats',!needsLogin&&!['accounts','about','health','insights'].includes(view));
  show('activityView',view==='activity'&&!needsLogin);
  show('logout',false);
  const active=activeSet(a);text('activeSummary',t('expandGames',{count:active.size}));if($('activeDetails').open)renderGames('activeGames',a.library.filter(g=>active.has(g.appid)),a,false,'noActive');
  const libraryById=libraryIndex(a).byId;
  const names=ids=>ids.map(id=>libraryById.get(id)?.name||`App ${id}`);
  text('nextPreview',a.nextGames?.length?names(a.nextGames).join(' · '):t('noNext'));
  if(view==='queue')renderQueue(a,libraryById);
  $('priorityChips').innerHTML=a.priorityGames.length?a.priorityGames.map(id=>{const g=libraryById.get(id);return `<button data-show-pin="${id}">★ ${escape(g?.name||id)}</button>`}).join(''):`<p class="empty">${escape(t('prioritiesEmpty'))}</p>`;
  show('fullPins',a.mode!=='fixed'&&!cardActive&&eligiblePins>=32);
  show('cardFocus',view==='activity'&&a.mode==='cards'&&!needsLogin);
  const currentCards=a.eligibleCardQueue||a.cardQueue;
  const scanLabel={checking:'checkingCards',error:'cardScanFailed',ready:'cardFinished',waiting:'waitingCards'};
  text('cardCurrent',currentCards[0]?.name||t(scanLabel[a.cardStatus]||'waitingCards'));
  text('cardFocusInfo',currentCards.length?t('cardFocusInfo',{remaining:currentCards[0].remaining,games:currentCards.length,drops:a.cardSessionDrops||0}):a.cardStatus==='ready'?t('cardFallback'):'');
  text('cardChecked',a.cardCheckedAt?t('checked',{time:time(a.cardCheckedAt)}):t('waitingCards'));
  $('cardBadgeLink').href=(a.eligibleCardQueue||a.cardQueue)[0]?`https://steamcommunity.com/profiles/${a.steamId}/gamecards/${(a.eligibleCardQueue||a.cardQueue)[0].appid}/`:'https://steamcommunity.com/my/badges/';
  for(const mode of ['hours','cards','fixed']){$(mode).setAttribute('aria-pressed',a.mode===mode);$(mode).disabled=mutating||!reachable;}
  text('modeHelp',t(a.mode==='fixed'?(a.priorityGames.length?'fixedHelp':'fixedEmpty'):a.mode==='hours'?'hoursHelp':'cardsHelp'));
  text('batch',cardActive?`1 / ${(a.eligibleCardQueue||a.cardQueue).length}`:a.batchCount?`${a.batchIndex+1} / ${a.batchCount}`:'—');text('lastReport',time(a.lastReportedAt));
  $('next').disabled=mutating||!running||cardActive||a.batchCount<=1;
  text('cardInfo',a.cardStatus==='checking'?t('checkingCards'):a.cardStatus==='error'?t('cardScanFailed'):a.cardCheckedAt?t('cardSummary',{games:(a.eligibleCardQueue||a.cardQueue).length,cards:(a.eligibleCardQueue||a.cardQueue).reduce((sum,g)=>sum+g.remaining,0)})+' '+t('checked',{time:time(a.cardCheckedAt)}):t('waitingCards'));
  $('cardQueue').innerHTML=(a.eligibleCardQueue||a.cardQueue).slice(0,5).map(g=>`<li><span>${escape(g.name)}</span><b>${g.remaining}</b></li>`).join('');
  $('refreshCards').disabled=mutating||!reachable||a.cardStatus==='checking'||!a.connectedSince;
  $('refreshLibrary').disabled=$('scanAll').disabled=mutating||!reachable||a.libraryRefreshing||!a.connectedSince;
  text('libraryStatus',a.libraryRefreshing?t('scanning'):a.libraryError?errorMessage(new Error(a.libraryError)):a.libraryCheckedAt?t('librarySynced',{count:a.library.length,time:time(a.libraryCheckedAt)}):t('librarySyncHelp'));
  text('refreshLibrary',t(a.libraryRefreshing?'scanning':'refreshLibrary'));text('scanAll',t(a.libraryRefreshing?'scanning':'ownLibrary'));
  $('profileForm').querySelector('button').disabled=profileBusy||!reachable||!a.connectedSince;
  $('profileLink').href=a.steamId?`https://steamcommunity.com/profiles/${a.steamId}/`:'https://steamcommunity.com/my/';
  $('badgesLink').href=a.steamId?`https://steamcommunity.com/profiles/${a.steamId}/badges/`:'https://steamcommunity.com/my/badges/';
  if(view==='library'||$('libraryDetails').open)renderLibrary(a);
  show('profileDetails',Boolean(profileResult));
  if(profileResult){if($('profileDetails').open)renderProfileGames(a);text('profileSummary',t('expandGames',{count:profileResult.games.length}));text('profileStatus',t('profileResults',{count:profileResult.games.length}));}
  else if(!profileBusy){$('profileGames').innerHTML='';gameSignatures.delete('profileGames');}
  desktop.render(a,accounts,view,reachable,mutating);
  text('lastUpdate',lastSuccess?t('updated',{time:time(lastSuccess)}):'');tick();
}

function tick(){if(versionMismatch)return;const a=current();if(!a)return;text('uptime',a.connectedSince?duration(Date.now()-new Date(a.connectedSince)):'—');text('countdown',a.isPaused?t('status.paused'):a.nextBatchAt?Math.max(0,Math.ceil((a.nextBatchAt-Date.now())/60000))+' '+t('min'):'—');text('qrTimer',a.qrExpiresAt?t('qrRemaining',{minutes:Math.max(0,Math.ceil((a.qrExpiresAt-Date.now())/60000))}):'');}

function renderQueue(a,libraryById){
  const groups=a.queue||[];
  const cards=a.mode==='cards'&&(a.eligibleCardQueue||a.cardQueue||[]).length>0;
  const fixed=a.mode==='fixed',pins=new Set(cards?[]:a.priorityGames);
  const reporting=reachable&&a.status==='farming'&&!a.isPaused&&!a.samBusy;
  const first=groups[0]||[],limit=cards?1:32;
  const pinned=first.filter(id=>pins.has(id)).length;
  const total=cards?groups.length:fixed?first.length:(a.eligibleGameCount??new Set(groups.flat()).size);
  const waiting=Math.max(0,total-first.length);
  text('slotTotal',first.length+' / '+limit);
  text('slotLegend',t('queueSlots',{pinned,other:first.length-pinned,free:limit-first.length}));
  text('queueSummary',t('queueSummary',{games:total,groups:groups.length,waiting}));
  const note=cards?'queueCards':fixed?'queueFixed':pinned===limit?'fullPins':'';
  show('queueNotice',Boolean(note));text('queueNotice',note?t(note):'');
  const search=$('queueSearch'),results=$('queueResults'),container=$('fullQueue');
  if(search.dataset.account!==a.name){search.value='';search.dataset.account=a.name;queuePage=0;}
  const signature=JSON.stringify([a.name,a.priorityGames,language,reporting,reachable,cards]);
  if(queueSignature?.groups===groups&&queueSignature.library===a.library&&queueSignature.key===signature)return;
  queueSignature={groups,library:a.library,key:signature};
  $('queueSlots').innerHTML=Array.from({length:limit},(_,i)=>
    '<i class="'+(i>=first.length?'free':pins.has(first[i])?'pinned':'regular')+'"></i>').join('');
  // Build the reverse index only when the user actually searches.
  let positions;
  function searchQueue(){
    const query=normalizeTitle(search.value.trim());
    results.hidden=!query;results.replaceChildren();
    if(!query)return;
    if(!positions){
      positions=new Map();
      groups.forEach((group,index)=>{
        for(const id of group)if(!positions.has(id))positions.set(id,index+1);
      });
    }
    const matches=[];
    const exact=Number(query);
    if(libraryById.has(exact)||positions.has(exact))matches.push(exact);
    for(const [id,title] of titleIndex(a)){
      if(matches.length>=8)break;
      if(id!==exact&&title.includes(query))matches.push(id);
    }
    if(!matches.length)results.textContent=t('noGames');
    for(const id of matches){
      const game=libraryById.get(id),number=positions.get(id);
      const row=document.createElement(number?'button':'div');
      const name=document.createElement('b'),detail=document.createElement('span');
      name.textContent=(game?.name||String(id))+(pins.has(id)?' ★':'');
      const reason=!reachable?'offline':game?.waitReason;
      const parts=[String(id)];
      if(number)parts.push(t('queueGroup',{number}));
      if(reason&&reason!=='group')parts.push(t('reason.'+reason));
      detail.textContent=parts.join(' · ');
      if(number)row.onclick=()=>{
        const index=number-1,page=Math.floor(index/QUEUE_PAGE_SIZE);
        if(queuePage!==page)drawPage(page);
        const group=container.children[index%QUEUE_PAGE_SIZE];
        group.open=true;group.querySelector('summary').focus();
      };
      row.append(name,detail);results.append(row);
    }
  }
  search.oninput=searchQueue;searchQueue();
  function drawPage(page){
    queuePage=pager('queue',groups.length,QUEUE_PAGE_SIZE,page,drawPage);
    const offset=queuePage*QUEUE_PAGE_SIZE;
    container.innerHTML=groups.slice(offset,offset+QUEUE_PAGE_SIZE).map((group,local)=>{
      const index=offset+local;
      const title=index===0?t(reporting?'nowPlaying':'firstGroup'):index===1?t('upNext'):t('queueGroup',{number:index+1});
      return `<details class="queue-group"><summary>${escape(title)} <span>${group.length}</span></summary></details>`;
    }).join('')||`<p class="empty">${escape(t('noGames'))}</p>`;
    container.querySelectorAll('details').forEach((details,index)=>{
      details.ontoggle=()=>{
        if(!details.open||details.querySelector('ol'))return;
        const list=document.createElement('ol');
        for(const id of groups[offset+index]){
          const item=document.createElement('li');
          item.textContent=(libraryById.get(id)?.name||String(id))+(pins.has(id)?' ★':'');
          list.append(item);
        }
        details.append(list);
      };
    });
  }
  drawPage(queuePage);
}

async function poll(){
  if(quitting||versionMismatch)return;
  if(pollTask)return pollTask;
  const requested=selectedName;
  pollTask=(async()=>{
    try{
      const query=new URLSearchParams();
      if(requested)query.set('selected',requested);
      if(detailCache?.name===requested)query.set('revision',detailCache.revision);
      const response=await fetch('/api/status'+(requested?'?'+query:''),{cache:'no-store',headers:toolsX.headers(),signal:AbortSignal.timeout(10000)});
      if(response.status===423){toolsX.lock();return;}
      if(!response.ok)throw Error();
      const data=await response.json();
      if(background||quitting||requested!==selectedName)return;
      if(data.version&&data.version!==APP_VERSION){showVersionError();return;}
      diskVersion=data.diskVersion??null;
      if(data.selected){
        if(data.detail)detailCache={name:data.selected,revision:data.revision,detail:data.detail};
        if(detailCache?.name!==data.selected||detailCache.revision!==data.revision){
          detailCache=null;
          throw new Error('INCOMPLETE_STATUS');
        }
        const selected=data.accounts.find(a=>a.name===data.selected);
        Object.assign(selected,detailCache.detail);
        selectedName=selected.name;
      }else detailCache=null;
      accounts=data.accounts;reachable=true;lastSuccess=Date.now();
      if(!accounts.some(a=>a.name===selectedName))selectedName=accounts[0]?.name||'';
      render();desktop.ready();
    }catch(error){
      if(background||quitting||requested!==selectedName)return;
      console.error('Dashboard update failed',error);reachable=false;render();
    }finally{pollTask=null;}
  })();
  return pollTask;
}

async function togglePriority(id){
  const a=current();if(!a||mutating)return;const pins=a.priorityGames.includes(id)?a.priorityGames.filter(x=>x!==id):[...a.priorityGames,id];
  if(pins.length>32){toast(t('maxPriority'),true);return;}
  await mutate(()=>request('/api/preferences',{name:a.name,preferences:{label:a.label,priorityGames:pins,rotationMinutes:a.rotationMinutes}}),'pinSaved');
}

document.addEventListener('click',event=>{
  const button=event.target.closest('button');if(!button)return;
  if(button.dataset.view){setView(button.dataset.view);return;}
  if(button.dataset.go){setView(button.dataset.go);return;}
  if(button.dataset.account){selectAccount(button.dataset.account);return;}
  if(button.dataset.token){void sessionProtection(button.dataset.token);return;}
  if(button.dataset.remove){openRemove(button.dataset.remove);return;}
  if(button.dataset.manage){selectAccount(button.dataset.manage);setView('activity');window.scrollTo({top:0});return;}
  if(button.dataset.filter){libraryPage=0;filter=button.dataset.filter;$('libraryDetails').open=true;render();return;}
  if(button.dataset.saveGame){toggleSaved(Number(button.dataset.saveGame));return;}
  if(button.dataset.pin){void togglePriority(Number(button.dataset.pin));return;}
  if(button.dataset.goal&&!mutating&&reachable){openGoal(Number(button.dataset.goal));return;}
  if(button.dataset.achievement){void checkAchievement(Number(button.dataset.achievement));return;}
  if(button.dataset.completeAchievements){void previewCompletion(Number(button.dataset.completeAchievements));return;}
  if(button.dataset.showPin){libraryPage=0;filter='priority';$('libraryDetails').open=true;setView('library');return;}
  if(button.dataset.close){$(button.dataset.close).close();return;}
  if(button.dataset.control){if(['stop','logout'].includes(button.dataset.control)&&!confirm(t(button.dataset.control==='logout'?'logoutConfirm':'stopConfirm')))return;if(button.dataset.control==='start'){selectAccount(button.dataset.name);setView('activity');}void command(button.dataset.control,button.dataset.name);}
});
document.addEventListener('error',event=>{
  if(event.target instanceof window.HTMLImageElement && event.target.hasAttribute('data-avatar') && !event.target.src.endsWith('/avatar.svg'))event.target.src='./avatar.svg';
  if(event.target instanceof window.HTMLImageElement && event.target.hasAttribute('data-game-image')&&!event.target.hasAttribute('data-fallback')){event.target.setAttribute('data-fallback','');event.target.src='./logo.png';}
},true);

$('dismissToast').onclick=()=>toast('');
$('togglePassword').onclick=()=>{const visible=$('steamPassword').type==='password';$('steamPassword').type=visible?'text':'password';$('togglePassword').setAttribute('aria-pressed',String(visible));text('togglePassword',t(visible?'hidePassword':'showPassword'));};
async function startLogin(method,credentials={}){
  const a=current();if(!a||loginPending)return;loginMethod=method;loginLocalError='';loginPending=true;toast('');render();
  try{await request('/api/login',{name:a.name,method,...credentials});await poll();}
  catch(error){if(current()?.name===a.name)loginLocalError=errorMessage(error);}
  finally{$('steamPassword').value='';$('steamPassword').type='password';$('togglePassword').setAttribute('aria-pressed','false');text('togglePassword',t('showPassword'));loginPending=false;render();}
}
$('credentialsForm').onsubmit=event=>{event.preventDefault();void startLogin('credentials',{accountName:$('steamUsername').value.trim(),password:$('steamPassword').value});};
async function selectLoginMethod(method){
  loginMethod=method;loginLocalError='';toast('');
  if(method==='qr'&&current()?.authPhase!=='qr')await startLogin('qr');
  else if(method==='credentials'&&current()?.authPhase==='qr')await command('stop');
  render();
}
document.querySelectorAll('[data-login-method]').forEach(button=>{
  button.onclick=()=>selectLoginMethod(button.dataset.loginMethod);
  button.onkeydown=async event=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(event.key)){
    event.preventDefault();const other=event.key==='Home'?$('credentialsTab'):event.key==='End'?$('qrTab'):button.id==='qrTab'?$('credentialsTab'):$('qrTab');
    await selectLoginMethod(other.dataset.loginMethod);other.focus();
  }};
});
$('retryQR').onclick=()=>startLogin('qr');
$('cancelLogin').onclick=async()=>{await command('stop');loginLocalError='';render();};
$('guardForm').onsubmit=async event=>{event.preventDefault();const a=current();if(!a||loginPending)return;loginPending=true;loginLocalError='';render();try{await request('/api/guard',{name:a.name,code:$('guardCode').value.trim()});await poll();}catch(error){if(current()?.name===a.name)loginLocalError=errorMessage(error);}finally{$('guardCode').value='';loginPending=false;render();}};

document.querySelectorAll('[data-language]').forEach(b=>b.onclick=()=>{setLanguage(b.dataset.language);translate();});
$('language').onchange=()=>{setLanguage($('language').value);translate();};
$('search').oninput=()=>{libraryPage=0;$('libraryDetails').open=true;const a=current();if(a?.library)renderLibrary(a);};
$('logout').onclick=()=>{if(confirm(t('logoutConfirm')))void command('logout');};
for(const id of ['activeDetails','profileDetails'])$(id).addEventListener('toggle',render);
$('libraryDetails').addEventListener('toggle',()=>{const a=current();if(a?.library&&$('libraryDetails').open)renderLibrary(a);});
$('pause').onclick=()=>command(current()?.manualPaused?'resume':'pause');
$('connect').onclick=()=>{const a=current();if(!a)return;if(needsSignIn(a)){setView('activity');return;}const action=['offline','error','skipped'].includes(a.status)?'start':'stop';if(action==='stop'&&!confirm(t('stopConfirm')))return;void command(action);};
$('next').onclick=()=>command('next');$('hours').onclick=()=>command('hours');$('cards').onclick=()=>command('cards');$('fixed').onclick=()=>command('fixed');
$('refreshCards').onclick=()=>command('refreshCards');$('refreshLibrary').onclick=()=>command('refreshLibrary');
$('scanAll').onclick=async()=>{await command('refreshLibrary');filter='all';setView('library');};
$('pauseAll').onclick=()=>command('pause','*');$('resumeAll').onclick=()=>command('resume','*');
$('showPriorities').onclick=()=>{libraryPage=0;filter='all';$('libraryDetails').open=true;setView('library');};
function openAdd(){text('addError','');$('newLabel').value='';$('addDialog').showModal();$('newLabel').focus();}
$('addAccount').onclick=openAdd;$('addAccount2').onclick=openAdd;$('addFirstAccount').onclick=openAdd;
$('addForm').onsubmit=async event=>{
  event.preventDefault();const button=event.submitter;button.disabled=true;text('addError','');
  try{const result=await request('/api/accounts',{label:$('newLabel').value.trim()});if(pollTask)await pollTask;await poll();selectAccount(result.name);$('addDialog').close();setView('activity');window.scrollTo({top:0});}
  catch(error){text('addError',errorMessage(error));}finally{button.disabled=false;}
};
let tokenRequest=0;
async function sessionProtection(name,enabled){
  const account=accounts.find(item=>item.name===name);
  if(!account||mutating||account.samBusy)return;
  const dialog=$('tokenDialog'),button=$('tokenToggle');
  if(enabled!==undefined&&!confirm(t(enabled?'confirmProtect':'confirmUnprotect',{name:account.label})))return;
  const id=++tokenRequest;
  text('tokenLabel',account.label);
  text('tokenStatus','…');
  button.hidden=true;
  if(!dialog.open)dialog.showModal();
  try{
    const result=await request('/api/token-storage',enabled===undefined?{name}:{name,enabled,confirmed:true});
    if(id!==tokenRequest||!dialog.open)return;
    text('tokenStatus',t('storage.'+result.storage));
    const protect=result.storage==='available';
    if(protect||result.storage==='protected'){
      button.textContent=t(protect?'protectToken':'unprotectToken');
      button.onclick=()=>sessionProtection(name,protect);
      button.hidden=false;
    }
  }catch(error){if(id===tokenRequest)text('tokenStatus',errorMessage(error));}
}

function openRemove(name){const a=accounts.find(item=>item.name===name);if(!a||mutating||a.samBusy)return;$('removeDialog').dataset.name=name;text('removeLabel',a.label);text('removeError','');$('removeDialog').showModal();}
$('removeFromSettings').onclick=()=>{const name=$('settingsDialog').dataset.name;$('settingsDialog').close();openRemove(name);};
$('removeForm').onsubmit=async event=>{event.preventDefault();if(mutating)return;const name=$('removeDialog').dataset.name;mutating=true;render();$('confirmRemove').disabled=true;text('confirmRemove',t('removingAccount'));text('removeError','');
try{await request('/api/remove-account',{name,confirmed:true});lists.delete(name);try{localStorage.removeItem(listKey(name));}catch{}$('removeDialog').close();if(selectedName===name){selectedName='';loginAccount='';profileResult=null;loginLocalError='';$('steamPassword').value='';$('guardCode').value='';try{localStorage.removeItem('steam-hourforge-x.account');}catch{}}if(pollTask)await pollTask;await poll();toast(t('accountRemoved'));}
catch(error){text('removeError',errorMessage(error));}finally{mutating=false;$('confirmRemove').disabled=false;text('confirmRemove',t('removeAccountConfirm'));render();}};
$('settings').onclick=()=>{const a=current();if(!a)return;$('settingsDialog').dataset.name=a.name;$('editLabel').value=a.label;$('rotation').value=a.rotationMinutes;$('balancedRotation').checked=Boolean(a.balancedRotation);text('settingsError','');$('settingsDialog').showModal();};
$('settingsForm').onsubmit=async event=>{
  event.preventDefault();const a=accounts.find(a=>a.name===$('settingsDialog').dataset.name);if(!a)return;event.submitter.disabled=true;text('settingsError','');
  try{await request('/api/preferences',{name:a.name,preferences:{label:$('editLabel').value.trim(),priorityGames:a.priorityGames,rotationMinutes:Number($('rotation').value),balancedRotation:$('balancedRotation').checked}});if(pollTask)await pollTask;await poll();$('settingsDialog').close();toast(t('saved'));}
  catch(error){text('settingsError',errorMessage(error));}finally{event.submitter.disabled=false;}
};
$('clearPins').onclick=async()=>{const a=accounts.find(a=>a.name===$('settingsDialog').dataset.name);if(!a||!confirm(t('removePinConfirm')))return;await mutate(()=>request('/api/preferences',{name:a.name,preferences:{label:a.label,priorityGames:[],rotationMinutes:a.rotationMinutes}}),'pinSaved');};
$('profileForm').onsubmit=async event=>{
  event.preventDefault();const a=current();if(!a||profileBusy)return;profileBusy=true;profilePage=0;profileResult=null;$('profileDetails').open=false;$('profileGames').innerHTML='';text('profileStatus',t('searching'));render();
  try{const result=await request('/api/profile',{name:a.name,profile:$('profileInput').value.trim()});if(current()?.name===a.name)profileResult=result;}
  catch(error){if(current()?.name===a.name)text('profileStatus',errorMessage(error));}
  finally{profileBusy=false;render();}
};
async function checkAchievement(appid){
  const a=current();if(!a)return;const key=a.name+':'+appid;if(achievementBusy.has(key))return;
  achievementBusy.add(key);achievementErrors.delete(key);render();
  try{await request('/api/achievements',{name:a.name,appid});await poll();}
  catch(error){achievementErrors.set(key,error.message);}
  finally{achievementBusy.delete(key);gameSignatures.clear();render();}
}
$('gameForm').onsubmit=async event=>{
  event.preventDefault();const a=current();if(!a)return;const raw=$('gameInput').value.trim();let appid;
  if(/^\d+$/.test(raw))appid=Number(raw);else{try{const url=new URL(raw);if(url.protocol==='https:'&&url.hostname==='store.steampowered.com')appid=Number(url.pathname.match(/^\/app\/(\d+)(?:\/|$)/)?.[1]);}catch{}}
  if(!Number.isSafeInteger(appid)||appid<1||appid>2147483647){text('gameError',t('errors.INVALID_APPID'));return;}
  event.submitter.disabled=true;text('gameError','');
  try{await request('/api/games',{name:a.name,appid});await poll();$('gameInput').value='';toast(t('gameAdded'));}
  catch(error){text('gameError',errorMessage(error));}finally{event.submitter.disabled=false;}
};
let background=false,pollTimer,tickTimer,alertPoll=false;
async function pollAlerts(){
  if(!background||quitting||versionMismatch||alertPoll||!$('trayAlerts').checked)return;
  alertPoll=true;
  try {
    const response=await fetch('/api/status?background=1',{cache:'no-store',headers:toolsX.headers(),signal:AbortSignal.timeout(10000)});
    if(!response.ok)return;
    const data=await response.json();
    if(background&&!quitting&&data.version===APP_VERSION)desktop.notifications(data.accounts,true);
  }catch{ /* The foreground status check reports connection errors on restore. */ }
  finally{alertPoll=false;}
}
function foregroundTimers(){
  pollTimer=setInterval(poll,gaming?15000:3000);
  tickTimer=setInterval(tick,gaming?5000:1000);
}
function setBackground(value){
  if(background===value||quitting||versionMismatch)return;
  background=value;
  clearInterval(pollTimer);clearInterval(tickTimer);
  if(background){
    cachedLibrary=null;gameSignatures.clear();queueSignature=null;
    $('queueSearch').oninput=null;
    for(const id of ['libraryGames','queueResults','fullQueue'])$(id).replaceChildren();
    if(!mutating&&!loginPending&&!document.querySelector('dialog[open]')){
      detailCache=null;
      accounts=accounts.map(a=>{
        if(!a.library)return a;
        const summary={...a};
        for(const key of ['library','queue','cardQueue','eligibleCardQueue','manualGames','achievements','completedGoalIds','hourGoals','goalPace','gameOrder'])delete summary[key];
        return summary;
      });
    }
    // Keep the Steam connections alive without repainting the hidden dashboard.
    if($('trayAlerts').checked)pollTimer=setInterval(pollAlerts,15000);
  }else{
    foregroundTimers();
    if(pollTask)void pollTask.then(()=>{if(!background&&!quitting)void poll();});
    else void poll();
  }
}
let gaming=false;
const toolsX=studio({current,accounts:()=>accounts,request,selectAccount,setView,poll});
const smart=setupSmart({current,request,escape,setView,needsSignIn,performanceMode(on){
  if(gaming===on)return;
  gaming=on;
  document.body.classList.toggle('game-saving',on);
  if(background||quitting||versionMismatch)return;
  clearInterval(pollTimer);clearInterval(tickTimer);foregroundTimers();
}});
const desktop=setupDesktop({current,request,mutate,escape,selectAccount,toast,hours,setBackground,smart,toolsX});
translate();poll();foregroundTimers();
async function checkShutdown(){
  try{
    await fetch('/api/status',{cache:'no-store',signal:AbortSignal.timeout(2000)});
    shutdownPollTimer=setTimeout(checkShutdown,300);
  }catch(error){
    if(error.name==='TimeoutError'||error.name==='AbortError'){shutdownPollTimer=setTimeout(checkShutdown,500);return;}
    appClosed=true;shutdownPollTimer=null;render();
    try{window.close();}catch{/* Browser-owned tabs can refuse script closing; keep the closed screen. */}
  }
}
$('updateClose').onclick=()=>{if(confirm(t('restartConfirm')))$('shutdownApp').click();};
$('shutdownApp').onclick=async()=>{
  if(quitting||mutating||loginPending||accounts.some(account=>account.samBusy))return;
  const controls=[...document.querySelectorAll('button,input,select')].map(element=>[element,element.disabled]);
  quitting=true;render();
  try{
    await request('/api/shutdown',{confirmed:true});
    clearInterval(pollTimer);clearInterval(tickTimer);clearTimeout(toastTimer);
    $('steamPassword').value='';$('guardCode').value='';
    await checkShutdown();
  }catch(error){quitting=false;for(const [element,disabled] of controls)element.disabled=disabled;render();toast(errorMessage(error),true);}
};

async function previewCompletion(appid){
  const a=current();if(!a||samWriting)return;
  const sequence=++samPreviewSequence;
  samPreview=null;const dialog=$('achievementDialog');
  text('samGame',(a.library.find(game=>game.appid===appid)?.name||appid)+' · '+appid);text('samAccount',a.label+' · '+a.steamId);
  text('samStatus',t('samPreviewLoading'));$('samMissingList').innerHTML='';show('samWarning',false);show('applyAchievements',false);$('applyAchievements').disabled=true;
  if(!dialog.open)dialog.showModal();
  try{
    const result=await request('/api/achievement-preview',{name:a.name,appid});
    if(!dialog.open||sequence!==samPreviewSequence)return;
    samPreview={...result,name:a.name};
    const missing=result.achievements.filter(row=>!row.unlocked);
    text('samStatus',missing.length?t('samMissing',{count:missing.length}):t('samAllDone'));
    $('samMissingList').innerHTML=missing.map(row=>`<li><label class="achievement-choice"><input type="checkbox" name="samSelected" value="${escape(row.id)}" checked><span>${escape(row.name)} <small>${escape(row.id)}</small></span></label></li>`).join('');
    show('samWarning',Boolean(result.nonce));show('applyAchievements',Boolean(result.nonce));$('applyAchievements').disabled=!result.nonce;
    await poll();
  }catch(error){if(dialog.open&&sequence===samPreviewSequence)text('samStatus',errorMessage(error));}
}
function closeAchievement(){if(!samWriting){samPreviewSequence++;samPreview=null;$('achievementDialog').close();}}
$('closeAchievement').onclick=closeAchievement;$('cancelAchievement').onclick=closeAchievement;
$('achievementDialog').addEventListener('cancel',event=>{if(samWriting)event.preventDefault();else{samPreviewSequence++;samPreview=null;}});
$('samMissingList').addEventListener('change',()=>{$('applyAchievements').disabled=samWriting||!$('samMissingList').querySelector('input:checked');});
$('selectAllAchievements').onclick=()=>{$('samMissingList').querySelectorAll('input').forEach(input=>input.checked=true);$('samMissingList').dispatchEvent(new window.Event('change'));};
$('clearAchievements').onclick=()=>{$('samMissingList').querySelectorAll('input').forEach(input=>input.checked=false);$('samMissingList').dispatchEvent(new window.Event('change'));};
$('applyAchievements').onclick=async()=>{
  const preview=samPreview;if(!preview||!preview.nonce||samWriting)return;
  if(Date.now()>preview.expiresAt){text('samStatus',t('samExpired'));$('applyAchievements').disabled=true;return;}
  samWriting=true;$('applyAchievements').disabled=true;$('closeAchievement').disabled=true;$('cancelAchievement').disabled=true;text('samStatus',t('samWorking'));
  try{
    const ids=[...$('samMissingList').querySelectorAll('input:checked')].map(input=>input.value);
    const allSelected=ids.length===preview.achievements.filter(row=>!row.unlocked).length;
    const result=await request('/api/achievement-complete',{name:preview.name,appid:preview.appid,nonce:preview.nonce,confirmed:true,...(allSelected?{}:{ids})});
    text('samStatus',t('samComplete',{completed:result.completed,rejected:result.rejected}));
    samPreview=null;show('applyAchievements',false);show('samWarning',false);await poll();
  }catch(error){text('samStatus',errorMessage(error));samPreview=null;show('applyAchievements',false);}
  finally{samWriting=false;$('closeAchievement').disabled=false;$('cancelAchievement').disabled=false;gameSignatures.clear();render();}
};



function renderHealth(){
 const summary=$('healthSummary'),list=$('healthEvents');if(!summary||!list)return;
 summary.innerHTML=accounts.map(a=>`<article class="health-card"><h3>${escape(a.label)}</h3><p>${escape(status(a))} · ${escape(t('healthLibrary',{count:summaryCount(a)}))}</p><p>${escape(t('healthSync',{time:time(a.libraryCheckedAt)}))}</p>${[a.authError,a.libraryError,a.runtimeError,a.cardStatus==='error'?'CARD_SCAN_FAILED':null].filter(Boolean).map(code=>`<p class="form-error">${escape(errorMessage(new Error(code)))}</p>`).join('')}${a.lastError?`<p>${escape(t('healthIssue'))}</p>`:''}</article>`).join('');
 const events=accounts.flatMap(a=>(a.events||[]).map(e=>({...e,label:a.label}))).sort((a,b)=>b.at-a.at).slice(0,100);
 list.innerHTML=events.length?events.map(e=>`<li><time>${escape(new Date(e.at).toLocaleString(locale()))}</time><strong>${escape(e.label)}</strong><span>${escape(t('event_'+e.kind))}${e.kind==='status'?' · '+escape(t('status.'+e.detail)):['group','library','cards','goal','goalReached'].includes(e.kind)?' · '+escape(e.kind==='group'?Number(e.detail)+1:e.detail):''}</span></li>`).join(''):`<li>${escape(t('noEvents'))}</li>`;
}
function openGoal(appid){const a=current();if(!a)return;const d=$('goalDialog');d.dataset.name=a.name;d.dataset.appid=String(appid);text('goalGame',a.library.find(g=>g.appid===appid)?.name||String(appid));$('goalHours').value=a.hourGoals?.[appid]?a.hourGoals[appid]/60:'';$('goalDaily').value=a.goalPace?.[appid]||120;$('deadline').value='';desktop.preview();text('goalError','');d.showModal();}
async function saveGoal(minutes){const d=$('goalDialog');const buttons=[...d.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await request('/api/goal',{name:d.dataset.name,appid:Number(d.dataset.appid),minutes,...(minutes===null?{}:{dailyMinutes:Number($('goalDaily').value)})});if(pollTask)await pollTask;await poll();d.close();}catch(e){text('goalError',errorMessage(e));}finally{buttons.forEach(b=>b.disabled=false);}}
$('goalForm').onsubmit=e=>{e.preventDefault();void saveGoal(Math.round(Number($('goalHours').value)*60));};$('clearGoal').onclick=()=>saveGoal(null);
$('exportBackup').onclick=async()=>{const b=$('exportBackup');b.disabled=true;try{const backup=await request('/api/backup',{});const url=URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='hourforge-settings-'+new Date().toISOString().slice(0,10)+'.json';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);text('backupStatus',t('backupExported'));}catch(e){text('backupStatus',errorMessage(e));}finally{b.disabled=false;}};
$('chooseBackup').onclick=()=>$('importBackup').click();
$('importBackup').onchange=async()=>{
  const input=$('importBackup'),file=input.files?.[0];
  backupPending=null;
  if(!file)return;
  $('chooseBackup').disabled=input.disabled=true;
  try{
    if(file.size>8*1024*1024)throw new Error('BACKUP_INVALID');
    const data=JSON.parse(await file.text());
    const preview=await request('/api/backup-preview',{backup:data});
    $('backupPreview').innerHTML=preview.accounts.map(a=>{
      const scope=a.allGames?t('all'):t('healthLibrary',{count:a.games});
      const details=t('backupDetails',{pins:a.priorities,manual:a.manualGames,goals:a.goals,minutes:a.rotationMinutes});
      return `<li><strong>${escape(a.label)}</strong> · ${escape(a.name)} · ${escape(t(a.exists?'backupExisting':'backupNew'))}<br>${escape(scope)} · ${escape(t('mode_'+a.mode))} · ${escape(t(a.manualPaused?'backupPaused':'backupRunning'))}<br>${escape(details)}${a.balancedRotation?' · '+escape(t('balancedRotation')):''}</li>`;
    }).join('');
    backupPending=data;
    text('restoreError','');
    $('backupDialog').showModal();
  }catch(e){text('backupStatus',errorMessage(e instanceof SyntaxError?new Error('BACKUP_INVALID'):e));}
  finally{input.value='';$('chooseBackup').disabled=input.disabled=false;}
};
$('restoreBackup').onclick=async()=>{if(!backupPending)return;const b=$('restoreBackup');b.disabled=true;try{await request('/api/backup-restore',{backup:backupPending,confirmed:true});backupPending=null;if(pollTask)await pollTask;await poll();$('backupDialog').close();const missing=accounts.filter(needsSignIn).length;text('backupStatus',missing?t('backupLogin',{count:missing}):t('backupRestored'));}catch(e){text('restoreError',errorMessage(e));}finally{b.disabled=false;}};
