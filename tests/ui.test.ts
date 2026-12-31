import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error jsdom types are only used in this test.
import { JSDOM } from "jsdom";
let dom:any;
it('opens sign-in for a restored profile without sending a silent connection request',async()=>{
  dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});
  const {window}=dom, {document}=window;
  window.scrollTo=()=>{};
  const profile={name:'restored',label:'Restored',status:'offline',needsSignIn:true,enabled:false,
    gamesPlaying:[],library:[],priorityGames:[],cardQueue:[],queue:[],nextGames:[],manualGames:[],mode:'hours',authPhase:'idle'};
  const fetch=vi.fn(async()=>Response.json({accounts:[profile]}));
  for(const [key,value] of Object.entries({window,document,fetch,localStorage:window.localStorage,setInterval:()=>0}))vi.stubGlobal(key,value);
  vi.resetModules();
  // @ts-expect-error browser module
  await import('../ui/app.js');
  await vi.waitFor(()=>expect(document.querySelector('.account-card')).toBeTruthy());
  document.querySelector('[data-language="tr"]').click();
  document.querySelector('[data-view="accounts"]').click();
  const button=document.querySelector('[data-manage]');
  expect(button.textContent).toBe('Giriş yap');
  expect(document.querySelector('.account-card .status').textContent).toBe('Giriş gerekli');
  expect(document.querySelector('[data-control="start"]').hidden).toBe(true);
  expect(document.getElementById('windowsStartRow').hidden).toBe(true);
  const chooser=vi.spyOn(document.getElementById('importBackup'),'click');
  document.getElementById('chooseBackup').click();
  expect(chooser).toHaveBeenCalledOnce();
  button.click();
  expect(document.getElementById('loginPanel').hidden).toBe(false);
  expect(fetch.mock.calls.flat()).not.toContain('/api/control');
});
it('uses selected-account details, refreshes on switch and displays recorded changes', async () => {
  dom = new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'), {url:'http://127.0.0.1:17321'});
  dom.window.scrollTo = () => {};
  dom.window.HTMLDialogElement.prototype.showModal = function(){this.open=true;};
  dom.window.HTMLDialogElement.prototype.close = function(){this.open=false;};
  const accounts = ['first','second'].map(name => ({
    name,label:name,status:'farming',connectedSince:1,mode:'hours',gamesPlaying:[],
    priorityGames:[],rotationMinutes:30,libraryCount:1,nextGames:[],cardStatus:'waiting',
    balancedRotation:name==='second'
  }));
  const poll:Function[]=[];
  const seen:string[]=[];
  const fetch=async(path:string,options:any)=>{
    if(path==='/api/token-storage')return Response.json({storage:'available'});
    if(options?.method==='POST')return Response.json({ok:true});
    seen.push(path);
    const params=new URL(path,'http://localhost').searchParams;
    const selected=params.get('selected')||'first';
    const revision=selected+'-1';
    const detail=params.get('revision')===revision?undefined:{
      library:[{appid:620,name:'Game '+selected,playtimeMinutes:95,playtimeDeltaMinutes:7,measuredAt:Date.now(),waitReason:'group',waitGroup:3}],
      queue:[],cardQueue:[],achievements:{},manualGames:[],hourGoals:{}
    };
    return Response.json({accounts,selected,revision,detail,diskVersion:'2.7.0'});
  };
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch,setInterval:(fn:Function)=>poll.push(fn)}))vi.stubGlobal(key,value);
  vi.resetModules();
  // @ts-expect-error browser module
  await import('../ui/app.js');
  const doc=dom.window.document, byId=(id:string)=>doc.getElementById(id);
  await vi.waitFor(()=>expect(byId('accountCards').children.length).toBe(2));
  expect(byId('versionBanner').hidden).toBe(false);
  expect(byId('versionInfo').textContent).toContain('2.7.0');
  await poll[0]();
  expect(seen.at(-1)).toContain('revision=first-1');
  doc.querySelector('[data-view="library"]').click();
  doc.querySelector('[data-filter="all"]').click();
  expect(byId('libraryGames').textContent).toContain('Game first');
  expect(byId('libraryGames').textContent).toContain('3. grup');
  expect(byId('libraryGames').textContent).toContain('+7 dk');
  doc.querySelector('[data-account="second"]').click();
  await vi.waitFor(()=>expect(byId('libraryGames').textContent).toContain('Game second'));
  expect(byId('libraryGames').textContent).not.toContain('Game first');
  expect(seen.at(-1)).toBe('/api/status?selected=second');
  byId('settings').click();
  expect(byId('balancedRotation').checked).toBe(true);
  byId('settingsDialog').close();
  doc.querySelector('[data-view="accounts"]').click();
  doc.querySelector('[data-token="second"]').click();
  await vi.waitFor(()=>expect(byId('tokenToggle').textContent).toBe('Oturumu koru'));
});
it('filters goals, displays remaining minutes and handles completed selections in both languages',async()=>{
  dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});
  dom.window.scrollTo=()=>{};
  const account={name:'goals',label:'Games',status:'farming',mode:'fixed',connectedSince:123,
    gamesPlaying:[],eligibleGameCount:2,priorityGames:[1],eligiblePriorityCount:0,queue:[],nextGames:[],
    completedGoalIds:[1],hourGoals:{1:120,2:240},cardQueue:[],cardStatus:'waiting',
    library:[{appid:1,name:'Finished',playtimeMinutes:120},{appid:2,name:'Pending',playtimeMinutes:150},{appid:3,name:'Other',playtimeMinutes:15}]};
  const fetch=async()=>new Response(JSON.stringify({accounts:[account]}));
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch,setInterval:()=>0}))vi.stubGlobal(key,value);
  vi.resetModules();
  // @ts-expect-error browser JavaScript module.
  await import('../ui/app.js');
  const $=(id:string)=>dom.window.document.getElementById(id);
  const click=(selector:string)=>dom.window.document.querySelector(selector).click();
  await vi.waitFor(()=>expect($('accountCards').children.length).toBe(1));
  expect($('headline').textContent).toContain('hedef');
  click('[data-view="library"]');
  click('[data-filter="goals"]');
  expect($('libraryDetails').open).toBe(true);
  expect($('libraryGames').children).toHaveLength(2);
  expect($('libraryGames').textContent).toContain('1 sa 30 dk kaldı');
  expect($('libraryGames').querySelector('progress[value="150"]').max).toBe(240);
  click('[data-filter="completed"]');
  expect($('libraryGames').children).toHaveLength(1);
  expect($('libraryGames').textContent).toContain('Finished');
  click('[data-language="en"]');
  click('[data-filter="goals"]');
  expect($('libraryGames').textContent).toContain('1 h 30 min left');
});
it('opens all seven views with three accounts and long names without missing controls',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const accounts=Array.from({length:3},(_,i)=>({name:'demo-'+i,label:'Uzun hesap etiketi '+i,displayName:'A long display name with Türkçe İ ı '+i,status:'farming',connectedSince:Date.now(),steamId:'7656119800000000'+i,mode:'hours',gamesPlaying:[620],library:[{appid:620,name:'Long game title '+i,playtimeMinutes:120}],priorityGames:[620],rotationMinutes:30,cardQueue:[],cardStatus:'waiting',queue:[[620]],nextGames:[],manualGames:[],achievements:{}}));
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:async()=>new Response(JSON.stringify({accounts,version:JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version})),setInterval:()=>0}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('accountCards').children.length).toBe(3));
 for(const view of ['activity','library','insights','discover','queue','accounts','about']){
  dom.window.document.querySelector(`[data-view="${view}"]`).click();expect($(view+'View').hidden).toBe(false);
  expect(dom.window.document.querySelector(`[data-view="${view}"]`).getAttribute('aria-current')).toBe('page');
 }
 for(const button of dom.window.document.querySelectorAll('[data-language]')){button.click();expect($('aboutView').textContent).toContain('Joseph-06');}
 expect($('accountList').children.length).toBe(3);expect($('accountSelector').options.length).toBe(3);
 $('settings').click();expect($('settingsDialog').open).toBe(true);expect($('editLabel').value).toContain('Uzun hesap');
});
it('replaces outdated HTML with readable recovery guidance instead of a partly blank app',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.document.getElementById('fixed').remove();
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await expect(import('../ui/app.js')).rejects.toThrow('UI_VERSION_MISMATCH');
 expect(dom.window.document.body.textContent).toContain('yeniden başlat');expect(dom.window.document.body.textContent).toContain('Kayıtlı hesapların korunur');
});
it('stops polling and rendering after detecting incompatible backend versions',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 const intervals:Function[]=[],fetchMock=vi.fn(async()=>new Response('{"accounts":[],"version":"2.4.2"}'));
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:(fn:Function)=>{intervals.push(fn);return 0;}}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');await vi.waitFor(()=>expect(dom.window.document.body.textContent).toContain('farklı sürümlerde'));
 for(const fn of intervals)await fn();expect(fetchMock).toHaveBeenCalledOnce();
});
it.each([false,true])('closes its tab only after shutdown, retaining fallback when blocked (%s)',async(blockClose)=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 const closeTab=vi.spyOn(dom.window,'close').mockImplementation(()=>{if(blockClose)throw new Error('Browser refused closing');});
 let closed=false;const calls:any[]=[];const clear=vi.fn();
 const fetchMock=vi.fn(async(path:string,options?:any)=>{if(path==='/api/shutdown'){calls.push(JSON.parse(options.body));closed=true;return new Response('{"ok":true}',{status:202});}if(closed)throw new TypeError('Failed to fetch');return new Response('{"accounts":[]}');});
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>123,clearInterval:clear}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('shutdownApp').disabled).toBe(false));$('shutdownApp').click();$('shutdownApp').click();
 await vi.waitFor(()=>expect($('shutdownTitle').textContent).toBe('Steam HourForge X kapandı'));
 expect(calls).toEqual([{confirmed:true}]);expect(clear).toHaveBeenCalledTimes(2);expect($('shutdownPanel').hidden).toBe(false);expect($('shutdownMessage').textContent).toContain('kayıtlı hesapların');
 expect($('shutdownApp').disabled).toBe(true);expect(closeTab).toHaveBeenCalledOnce();closeTab.mockRestore();
});
it('keeps keyboard focus on the selected login tab after its request finishes',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 const a:any={name:'login',label:'Login',status:'offline',authPhase:'idle',gamesPlaying:[],library:[],priorityGames:[],cardQueue:[],queue:[],nextGames:[],manualGames:[],mode:'hours',cardStatus:'waiting',achievements:{}};
 const fetchMock=async(_path:string,options?:any)=>{if(options?.method){a.status='connecting';a.authPhase='qr';return new Response('{"ok":true}');}return new Response(JSON.stringify({accounts:[a]}));};
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>0}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('loginPanel').hidden).toBe(false));
 $('credentialsTab').focus();$('credentialsTab').dispatchEvent(new dom.window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));
 await vi.waitFor(()=>expect(dom.window.document.activeElement).toBe($('qrTab')));
 expect($('qrTab').getAttribute('aria-selected')).toBe('true');expect($('qrPane').hidden).toBe(false);
});
it('explains achievement handoff, disables conflicting account actions and keeps pause available',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 const a:any={name:'busy',label:'Busy account',status:'offline',samBusy:true,steamId:'76561198000000000',manualPaused:false,gamesPlaying:[],library:[],priorityGames:[],cardQueue:[],queue:[],nextGames:[],manualGames:[],mode:'hours',cardStatus:'waiting',achievements:{}};
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:async()=>new Response(JSON.stringify({accounts:[a]})),setInterval:()=>0}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('headline').textContent).toContain('Başarım'));
 expect($('logout').disabled).toBe(true);expect($('pause').disabled).toBe(false);expect($('pauseAll').disabled).toBe(false);
 dom.window.document.querySelector('[data-view="accounts"]').click();
 for(const action of ['start','logout'])expect($('accountCards').querySelector(`[data-control="${action}"]`).disabled).toBe(true);
 expect($('accountCards').querySelector('[data-remove]').disabled).toBe(true);
 expect($('accountCards').querySelector('[role="status"]').textContent).toContain('geçici');
 expect(dom.window.document.querySelector('[data-view="accounts"]').getAttribute('aria-current')).toBe('page');
});
afterEach(()=>{dom?.window.close();vi.unstubAllGlobals();vi.restoreAllMocks();});
it('removes a confirmed account, shows the empty state and lets the user add another',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 let accounts:any[]=[{name:'test',label:'Test account',status:'offline',gamesPlaying:[],library:[],priorityGames:[],cardQueue:[],queue:[],nextGames:[],manualGames:[],mode:'hours',cardStatus:'waiting',achievements:{}}];const calls:any[]=[];
 const fetchMock=vi.fn(async(path:string,options?:any)=>{if(!options?.method)return new Response(JSON.stringify({accounts}));const body=JSON.parse(options.body);calls.push({path,body});if(path==='/api/remove-account')accounts=[];return new Response('{"ok":true}');});
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>0,confirm:()=>true}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('accountCards').querySelector('[data-remove]')).not.toBeNull());
 $('accountCards').querySelector('[data-remove]').click();expect($('removeDialog').open).toBe(true);expect($('removeLabel').textContent).toBe('Test account');expect(calls).toHaveLength(0);
 $('removeDialog').querySelector('[data-close]').click();expect($('removeDialog').open).toBe(false);expect(calls).toHaveLength(0);
 $('accountCards').querySelector('[data-remove]').click();$('removeForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 await vi.waitFor(()=>expect($('emptyAccounts').hidden).toBe(false));expect(calls[0]).toEqual({path:'/api/remove-account',body:{name:'test',confirmed:true}});expect($('hero').hidden).toBe(true);expect($('accountCards').children.length).toBe(0);
 $('addFirstAccount').click();expect($('addDialog').open).toBe(true);
});
it('offers password login first, retries Guard codes, clears secrets and keeps errors scoped',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});
 dom.window.scrollTo=()=>{};
 const a:any={name:'second',label:'Second account',status:'offline',steamId:null,steamAccountName:null,connectedSince:null,authPhase:'idle',authChallenge:null,authError:null,gamesPlaying:[],library:[],priorityGames:[],manualGames:[],queue:[],nextGames:[],cardQueue:[],cardStatus:'waiting',rotationMinutes:30,mode:'hours',achievements:{}};
 const calls:any[]=[];let wrong=true;
 const fetchMock=vi.fn(async(path:string,options?:any)=>{
   if(!options?.method)return new Response(JSON.stringify({accounts:[a]}));
   const data=JSON.parse(options.body);calls.push({path,data});
   if(path==='/api/login'){a.status='connecting';a.authPhase='guard';a.authChallenge={methods:['email']};return new Response('{"ok":true}');}
   if(path==='/api/guard'&&wrong){wrong=false;return new Response('{"error":"AUTH_GUARD_INVALID"}',{status:400});}
   if(path==='/api/guard'){a.authPhase='steam';a.authChallenge=null;}
   return new Response('{"ok":true}');
 });
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>0,confirm:()=>true}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');
 const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('loginPanel').hidden).toBe(false));
 expect($('credentialsPane').hidden).toBe(false);expect($('qrPane').hidden).toBe(true);expect($('hero').hidden).toBe(true);expect($('stats').hidden).toBe(true);expect($('pauseAll').disabled).toBe(true);
 $('steamUsername').value='test-user';$('steamPassword').value='secret-password';$('togglePassword').click();expect($('steamPassword').type).toBe('text');
 $('credentialsForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 await vi.waitFor(()=>expect($('guardPane').hidden).toBe(false));await vi.waitFor(()=>expect($('steamPassword').value).toBe(''));
 expect(calls[0]).toEqual({path:'/api/login',data:{name:'second',method:'credentials',accountName:'test-user',password:'secret-password'}});expect(JSON.stringify(dom.window.localStorage)).not.toContain('secret-password');
 $('guardCode').value='WRONG';$('guardForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 await vi.waitFor(()=>expect($('authError').textContent).toContain('Kod yanlış'));expect($('toast').hidden).toBe(true);
 $('guardCode').value='ABCDE';$('guardForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
 await vi.waitFor(()=>expect($('guardPane').hidden).toBe(true));expect($('guardCode').value).toBe('');
 expect(calls.filter(c=>c.path==='/api/login')).toHaveLength(1);
 dom.window.document.querySelector('[data-view="accounts"]').click();expect($('loginPanel').hidden).toBe(true);
});
it("renders collapsed lists, priority selection, queue, achievements and sign-out controls",async()=>{
  dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});
  // jsdom does not implement the browser's native dialog open/close methods.
  dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
  dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
  dom.window.scrollTo=()=>{};
 const a:any={name:'main',label:'Main',status:'farming',enabled:true,priorityGames:[730],rotationMinutes:30,qrCode:null,qrExpiresAt:null,libraryRefreshing:false,libraryCheckedAt:Date.now(),libraryError:null,steamAccountName:'Player',steamId:'76561198000000000',gamesPlaying:[730,620],isPaused:false,lastError:null,connectedSince:new Date().toISOString(),mode:'hours',manualPaused:false,library:[{appid:730,name:'CS2',playtimeMinutes:60},{appid:620,name:'Portal 2',playtimeMinutes:0},{appid:440,name:'Team Fortress 2',playtimeMinutes:0}],cardStatus:'ready',cardQueue:[],cardCheckedAt:Date.now(),cardError:null,batchIndex:0,batchCount:2,nextBatchAt:Date.now()+1800000,lastReportedAt:Date.now(),queue:[[730,620],[730,440]],nextGames:[730,440],manualGames:[],achievements:{}};
  a.avatarUrl='https://avatars.steamstatic.com/test_full.jpg';a.displayName='Steam Player';a.vanityUrl='yuu55uuf';
  const calls:{path:string;body:any}[]=[];
  const fetchMock=vi.fn(async(path:string,options?:any)=>{
    if(!options?.method)return new Response(JSON.stringify({accounts:[a]}),{headers:{'Content-Type':'application/json'}});
    const body=JSON.parse(options.body);calls.push({path,body});
    if(path==='/api/preferences')a.priorityGames=body.preferences.priorityGames;
    if(path==='/api/achievements')a.achievements[body.appid]={unlocked:0,total:73,checkedAt:Date.now()};
    if(path==='/api/achievement-preview')return new Response(JSON.stringify({steamId:a.steamId,appid:620,unlocked:0,total:1,nonce:'a'.repeat(48),expiresAt:Date.now()+120000,achievements:[{id:'PORTAL_TEST',name:'Test achievement',unlocked:false}]}));
    if(path==='/api/achievement-complete'){
      a.achievements[620]={unlocked:1,total:1,checkedAt:Date.now()};
      return new Response(JSON.stringify({completed:1,rejected:0,unlocked:1,total:1}));
    }
    if(path==='/api/profile')return new Response(JSON.stringify({steamId:a.steamId,games:a.library.map((g:any)=>({...g,owned:true}))}));
    return new Response(JSON.stringify({ok:true}));
  });
  for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>0,confirm:()=>true}))vi.stubGlobal(key,value);
  vi.resetModules();
  // @ts-expect-error browser module is plain JavaScript.
  await import('../ui/app.js');
  const $=(id:string)=>dom.window.document.getElementById(id);
  await vi.waitFor(()=>expect($('headline').textContent).toContain('Saat sırası'));
  dom.window.document.querySelector('[data-view="accounts"]').click();
  expect($('accountsView').hidden).toBe(false);
  expect($('accountCards').querySelector('.account-avatar').getAttribute('src')).toBe(a.avatarUrl);
  expect($('accountCards').querySelector('h3').textContent).toBe('Steam Player');
  expect($('accountCards').textContent).toContain('SteamID64');expect($('accountCards').textContent).toContain('STEAM_0:0:19867136');expect($('accountCards').textContent).toContain('/id/yuu55uuf');
  const links=[...$('accountCards').querySelectorAll('a')].map((link:any)=>link.href);
  expect(links).toEqual([`https://steamcommunity.com/profiles/${a.steamId}/`,`https://vaclist.net/account/${a.steamId}`,`https://csrep.gg/player/${a.steamId}`,`https://csstats.gg/player/${a.steamId}`,`https://cswat.ch/stats/${a.steamId}`,`https://steamidcheck.com/profile/${a.steamId}`]);
  expect($('accountCards').querySelectorAll('.service-link img')).toHaveLength(6);
  const firstService=$('accountCards').querySelector('.service-link');
  expect(firstService.textContent).toContain('Steam profili');
  expect(firstService.querySelector('img').getAttribute('src')).toBe('/logos/steam.ico');
  expect(firstService.rel).toContain('noopener');expect(firstService.target).toBe('_blank');
  dom.window.document.querySelector('[data-view="about"]').click();expect($('aboutView').hidden).toBe(false);expect($('hero').hidden).toBe(true);
  dom.window.document.querySelector('[data-language="en"]').click();expect(dom.window.document.querySelector('[data-language="en"]').getAttribute('aria-pressed')).toBe('true');
  expect($('aboutView').textContent).toContain('Your games and accounts in one place');expect($('aboutView').textContent).toContain('Joseph-06');
  $('language').value='tr';$('language').dispatchEvent(new dom.window.Event('change'));
  dom.window.document.querySelector('[data-view="activity"]').click();
  expect($('libraryDetails').open).toBe(false);expect($('libraryGames').children.length).toBe(0);
  $('libraryDetails').open=true;$('libraryDetails').dispatchEvent(new dom.window.Event('toggle'));
  expect($('libraryGames').querySelectorAll('.game')).toHaveLength(3);
  $('libraryGames').querySelector('[data-pin="620"]').click();
  await vi.waitFor(()=>expect(a.priorityGames).toEqual([730,620]));
  await vi.waitFor(()=>expect($('libraryGames').querySelector('[data-pin="620"]').getAttribute('aria-pressed')).toBe('true'));
  $('libraryGames').querySelector('[data-achievement="620"]').click();
  await vi.waitFor(()=>expect($('libraryGames').textContent).toContain('0/73 başarım'));
  expect(calls.some(call=>call.path==='/api/achievement-complete')).toBe(false);
  $('libraryGames').querySelector('[data-complete-achievements="620"]').click();
  await vi.waitFor(()=>expect($('samMissingList').textContent).toContain('Test achievement'));
  expect($('achievementDialog').open).toBe(true);expect($('samAccount').textContent).toContain(a.steamId);
  expect(calls.some(call=>call.path==='/api/achievement-complete')).toBe(false);
  $('applyAchievements').click();
  await vi.waitFor(()=>expect($('samStatus').textContent).toContain('Tamamlanan: 1'));
  expect(calls.find(call=>call.path==='/api/achievement-complete')!.body).toEqual({name:'main',appid:620,nonce:'a'.repeat(48),confirmed:true});
  await vi.waitFor(()=>expect($('closeAchievement').disabled).toBe(false));$('closeAchievement').click();
  expect($('nextPreview').textContent).toContain('Team Fortress 2');
  dom.window.document.querySelector('[data-view="queue"]').click();expect($('queueView').hidden).toBe(false);
  expect($('fullQueue').querySelectorAll('details')).toHaveLength(2);
  expect($('fullQueue').querySelectorAll('li')).toHaveLength(0);
  const firstGroup=$('fullQueue').querySelector('details');
  firstGroup.open=true;
  await vi.waitFor(()=>expect(firstGroup.querySelector('li')?.textContent).toBe('CS2 ★'));
  $('profileInput').value='76561198000000000';$('profileForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));
  await vi.waitFor(()=>expect($('profileSummary').textContent).toContain('3'));
  expect($('profileDetails').open).toBe(false);expect($('profileGames').children).toHaveLength(0);
  $('logout').click();await vi.waitFor(()=>expect(calls.some(call=>call.body.action==='logout')).toBe(true));
  await vi.waitFor(()=>expect($('toast').textContent).toContain('Çıkış yapıldı'));
  await vi.waitFor(()=>expect($('hours').disabled).toBe(false));
  expect(dom.window.document.querySelector('[data-i18n="cardRewardNote"]')).toBeNull();
});

it.each(['paused','farming'])('reenables missing-achievement controls after Steam reconnects without reloading (%s)',async(status)=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 const a:any={name:'demo',label:'Demo',status,manualPaused:status==='paused',isPaused:status==='paused',connectedSince:123,mode:'hours',gamesPlaying:[],library:[{appid:620,name:'Demo game',playtimeMinutes:0}],priorityGames:[],rotationMinutes:30,cardQueue:[],cardStatus:'waiting',queue:[],nextGames:[],manualGames:[],achievements:{},samBusy:false};
 const intervals:Function[]=[];const calls:string[]=[];
 const fetchMock=vi.fn(async(path:string,options?:any)=>{
  calls.push(path);
  if(options?.method){a.achievements[620]={unlocked:1,total:10,checkedAt:123};a.connectedSince=null;return new Response('{"ok":true}');}
  return new Response(JSON.stringify({accounts:[a]}));
 });
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:(fn:Function)=>{intervals.push(fn);return 0;}}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('accountSelector').options.length).toBe(1));
 dom.window.document.querySelector('[data-view="library"]').click();$('libraryDetails').open=true;$('libraryDetails').dispatchEvent(new dom.window.Event('toggle'));
 $('libraryGames').querySelector('[data-achievement="620"]').click();
 await vi.waitFor(()=>expect($('libraryGames').textContent).toContain('1/10 başarım'));
 const complete=()=>$('libraryGames').querySelector('[data-complete-achievements="620"]');
 expect(complete().disabled).toBe(true);
 a.connectedSince=456;await intervals[0]();
 expect(complete().textContent).toContain('Eksik başarımları tamamla');expect(complete().disabled).toBe(false);
 expect($('libraryGames').querySelector('[data-achievement="620"]').disabled).toBe(false);
 expect(calls.filter(path=>path==='/api/achievements')).toHaveLength(1);
 expect(calls).not.toContain('/api/achievement-complete');
 // A later disconnect must disable the same controls again.
 a.connectedSince=null;await intervals[0]();expect(complete().disabled).toBe(true);
 a.samBusy=true;await intervals[0]();expect($('accountList').textContent).toContain('Başarım işlemi sürüyor');
 a.samBusy=false;await intervals[0]();expect($('accountList').textContent).not.toContain('Başarım işlemi sürüyor');
});

it('ignores an earlier preview response after closing and opening another game',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const a={name:'demo',label:'Demo',status:'farming',connectedSince:123,mode:'hours',gamesPlaying:[],library:[{appid:620,name:'First game',playtimeMinutes:0},{appid:730,name:'Second game',playtimeMinutes:0}],priorityGames:[],rotationMinutes:30,cardQueue:[],cardStatus:'waiting',queue:[],nextGames:[],manualGames:[],achievements:{}};
 const pending=new Map<number,(r:Response)=>void>();
 const fetchMock=vi.fn(async(path:string,options?:any)=>{
  if(path==='/api/achievement-preview')return new Promise<Response>(resolve=>pending.set(JSON.parse(options.body).appid,resolve));
  return new Response(JSON.stringify({accounts:[a]}));
 });
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>0}))vi.stubGlobal(key,value);
 vi.resetModules();
 // @ts-expect-error browser module is plain JavaScript.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);
 await vi.waitFor(()=>expect($('accountSelector').options.length).toBe(1));
 dom.window.document.querySelector('[data-view="library"]').click();$('libraryDetails').open=true;$('libraryDetails').dispatchEvent(new dom.window.Event('toggle'));
 $('libraryGames').querySelector('[data-complete-achievements="620"]').click();await vi.waitFor(()=>expect(pending.has(620)).toBe(true));$('cancelAchievement').click();
 $('libraryGames').querySelector('[data-complete-achievements="730"]').click();await vi.waitFor(()=>expect(pending.has(730)).toBe(true));
 const result=(appid:number,name:string)=>new Response(JSON.stringify({appid,steamId:'76561198000000000',nonce:'a'.repeat(48),expiresAt:Date.now()+120000,achievements:[{id:name,name,unlocked:false}]}));
 pending.get(730)!(result(730,'Current preview'));await vi.waitFor(()=>expect($('samMissingList').textContent).toContain('Current preview'));
 pending.get(620)!(result(620,'Stale preview'));await vi.waitFor(()=>expect(fetchMock.mock.settledResults.every(r=>r.type!=='incomplete')).toBe(true));await new Promise(resolve=>setTimeout(resolve,0));
 expect($('samGame').textContent).toContain('Second game');expect($('samMissingList').textContent).toContain('Current preview');expect($('samMissingList').textContent).not.toContain('Stale preview');
});

it('manages hour goals, shows account history and restores only a reviewed settings backup',async()=>{
 dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});dom.window.scrollTo=()=>{};dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
 const a:any={name:'demo',label:'Demo',status:'paused',manualPaused:true,isPaused:true,connectedSince:123,mode:'hours',gamesPlaying:[],library:[{appid:620,name:'Demo game',playtimeMinutes:120}],priorityGames:[],rotationMinutes:30,cardQueue:[],cardStatus:'ready',queue:[],nextGames:[],manualGames:[],achievements:{},hourGoals:{},events:[{at:123,kind:'paused',detail:''}],runtimeError:null};const calls:any[]=[];
 const backup={format:'hourforge-settings',version:1,accounts:[{name:'demo',label:'Restored',games:['ALL']}]};
 const fetchMock=vi.fn(async(path:string,options?:any)=>{if(!options?.method)return new Response(JSON.stringify({accounts:[a]}));const body=JSON.parse(options.body);calls.push({path,body});if(path==='/api/goal'){if(body.minutes===null)delete a.hourGoals[620];else a.hourGoals[620]=body.minutes;}if(path==='/api/backup-preview')return new Response(JSON.stringify({accounts:[{name:'demo',label:'Restored',exists:true,games:1,mode:'hours'}]}));if(path==='/api/backup-restore')a.label='Restored';return new Response('{"ok":true}');});
 for(const [key,value]of Object.entries({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,fetch:fetchMock,setInterval:()=>0}))vi.stubGlobal(key,value);vi.resetModules();
 // @ts-expect-error browser JavaScript module.
 await import('../ui/app.js');const $=(id:string)=>dom.window.document.getElementById(id);await vi.waitFor(()=>expect($('accountSelector').options.length).toBe(1));
 dom.window.document.querySelector('[data-view="library"]').click();$('libraryDetails').open=true;$('libraryDetails').dispatchEvent(new dom.window.Event('toggle'));$('libraryGames').querySelector('[data-goal="620"]').click();expect($('goalDialog').open).toBe(true);$('goalHours').value='10';$('goalDaily').value='45';$('goalDaily').dispatchEvent(new dom.window.Event('input'));expect($('estimate').textContent).toContain('45 dk');$('goalForm').dispatchEvent(new dom.window.Event('submit',{cancelable:true}));await vi.waitFor(()=>expect($('goalDialog').open).toBe(false));expect(calls[0]).toEqual({path:'/api/goal',body:{name:'demo',appid:620,minutes:600,dailyMinutes:45}});expect($('libraryGames').textContent).toContain('Hedef 10 sa');
 dom.window.document.querySelector('[data-view="accounts"]').click();dom.window.document.querySelector('[data-go="health"]').click();expect($('healthView').hidden).toBe(false);expect($('hero').hidden).toBe(true);expect($('healthEvents').textContent).toContain('Sen duraklattın');dom.window.document.querySelector('#healthView [data-go="accounts"]').click();
 Object.defineProperty($('importBackup'),'files',{configurable:true,value:[{size:100,text:async()=>JSON.stringify(backup)}]});$('importBackup').dispatchEvent(new dom.window.Event('change'));await vi.waitFor(()=>expect($('backupDialog').open).toBe(true));expect(calls.some(c=>c.path==='/api/backup-restore')).toBe(false);expect($('backupPreview').textContent).toContain('Restored');$('restoreBackup').click();await vi.waitFor(()=>expect($('backupDialog').open).toBe(false));expect(calls.find(c=>c.path==='/api/backup-restore').body).toEqual({backup,confirmed:true});expect($('backupStatus').textContent).toContain('geri yüklendi');
});
