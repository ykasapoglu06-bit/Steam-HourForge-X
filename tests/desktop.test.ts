import {expect,it,vi,afterEach} from 'vitest';
import {readFileSync} from 'node:fs';
// @ts-expect-error jsdom is a test-only dependency.
import {JSDOM} from 'jsdom';
// @ts-expect-error Browser ES module.
import {analyzeLibrary,calculatePlan,orderedLibrary,reorder,customPalette} from '../ui/desktop.js';
import {ConfigSchema} from '../src/config.js';
import {exportSettings,parseBackup} from '../src/backup.js';

const games=[
  {appid:2,name:'Second',playtimeMinutes:60},
  {appid:1,name:'First',playtimeMinutes:150},
  {appid:3,name:'Third',playtimeMinutes:0},
  {appid:4,name:'Fourth',playtimeMinutes:0}
];

it('estimates days from confirmed totals starting today including year boundaries',()=>{
  const now=new Date(2026,11,30,16,0);
  expect(calculatePlan(150,240,30,now)).toMatchObject({days:3,percent:62,finish:new Date(2027,0,1,16,0)});
  expect(calculatePlan(250,240,30,now)).toMatchObject({remaining:0,percent:100,days:0});
  expect(calculatePlan(239,240,30,now).finish).toEqual(now);
  expect(analyzeLibrary({library:games,achievements:{1:{unlocked:1,total:4},42:{unlocked:8,total:8}}}))
    .toMatchObject({played:2,unplayed:2,minutes:210,achievements:'25%'});
});
it('moves games within pinned and regular groups and appends new games',()=>{
  const a={library:games,priorityGames:[1,2],gameOrder:[4,1,2,4,5]};
  expect(orderedLibrary(a).map((g:any)=>g.appid)).toEqual([1,2,4,3]);
  expect(reorder(a,1,4)).toBeNull();
  expect(reorder(a,4,3).gameOrder).toEqual([1,2,3,4]);
  expect(reorder(a,1,2).priorityGames).toEqual([2,1]);
});
it('round trips profile settings without credentials and reads older backups',()=>{
  const config=ConfigSchema.parse({accounts:[{name:'alpha',games:['ALL'],gameOrder:[2,1],goalPace:{1:30},
    customProfile:{gameOrder:[2,1],priorityGames:[1],rotationMinutes:30,balancedRotation:true,farmingMode:'hours'}}]});
  const backup=exportSettings(config.accounts);
  expect(parseBackup(backup).accounts[0]).toMatchObject({gameOrder:[2,1],goalPace:{1:30},customProfile:{priorityGames:[1]}});
  expect(JSON.stringify(backup)).not.toContain('password');
  const old=JSON.parse(JSON.stringify(backup));
  delete old.accounts[0].customProfile;delete old.accounts[0].gameOrder;delete old.accounts[0].goalPace;
  expect(parseBackup(old).accounts[0]).toMatchObject({gameOrder:[],goalPace:{}});
});

it('keeps the surface, actions and button labels legible when custom colors collide',()=>{
  function l(hex:string){
    return hex.match(/[a-f0-9]{2}/gi)!.map(c=>parseInt(c,16)/255)
      .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
      .reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i]!,0);
  }
  function ratio(a:string,b:string){return (Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);}
  const colors=['#000000','#ffffff','#555555','#767676','#777777','#f3f3f3','#00ff00','#0000ff','#ff0000'];
  for(const base of colors)for(const selected of colors){
    const {surface,accent,ink}=customPalette(base,selected);
    expect(ratio(accent,surface)).toBeGreaterThanOrEqual(6.6);
    expect(ratio(ink,accent)).toBeGreaterThanOrEqual(4.5);
  }
  expect(customPalette('#172838','#76dcff')).toMatchObject({surface:'#172838',accent:'#76dcff'});
});

it('round-trips large numeric queues in a settings-only backup',()=>{
  const ids=Array.from({length:5000},(_,i)=>i+1);
  const config=ConfigSchema.parse({accounts:[{name:'large',games:ids}]});
  const backup=exportSettings(config.accounts);
  expect(parseBackup(backup).accounts[0]?.games).toEqual(ids);
});

afterEach(()=>{vi.unstubAllGlobals();vi.resetModules();});
it('renders a localized desktop, switches modes, saves order and deduplicates alerts',async()=>{
  const {window}=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});
  try{
    const {document}=window;
    const $=(id:string)=>document.getElementById(id);
    const click=(selector:string)=>document.querySelector(selector).click();
    window.scrollTo=()=>{};
    window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
    window.HTMLDialogElement.prototype.close=function(){this.open=false;};
    const scheme={matches:true,addEventListener:vi.fn()};
    window.matchMedia=()=>scheme;
    const postMessage=vi.fn();
    let receive:any;
    window.chrome={webview:{postMessage,addEventListener:(_:string,fn:any)=>receive=fn}};
    const a={name:'sample',label:'Test',status:'farming',gamesPlaying:[1],connectedSince:1,mode:'hours',
      priorityGames:[],gameOrder:[],rotationMinutes:30,library:games,queue:[],cardQueue:[],manualGames:[],
      hourGoals:{1:240},goalPace:{1:30},events:[] as any[]};
    const posts:any[]=[],timers:Function[]=[],reads:string[]=[];
    const fetch=async(path:string,options:any)=>{
      if(options?.method==='POST'){
        const body=JSON.parse(options.body);posts.push({path,body});
        if(body.preferences)Object.assign(a,body.preferences);
        return Response.json({ok:true});
      }
      reads.push(path);
      if(path==='/api/status?background=1'){
        const version=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;
        return Response.json({version,accounts:[{name:a.name,label:a.label,events:a.events}]});
      }
      return Response.json({accounts:[a]});
    };
    const clear=vi.fn();
    for(const [key,value] of Object.entries({window,document,fetch,localStorage:window.localStorage,clearInterval:clear,setInterval:(fn:Function)=>timers.push(fn)}))vi.stubGlobal(key,value);
    window.localStorage.setItem('steam-hourforge-x.saved.sample',JSON.stringify(Array.from({length:32},(_,i)=>i+100)));
    window.localStorage.setItem('steam-hourforge-x.saved.other','[2]');
    vi.resetModules();
    // @ts-expect-error Browser ES module.
    await import('../ui/app.js');
    await vi.waitFor(()=>expect(postMessage).toHaveBeenCalledWith('ready'));
    expect($('windowsStartRow').hidden).toBe(true);
    receive({data:'startup:off'});
    expect($('windowsStartRow').hidden).toBe(false);
    click('#windowsStart');
    expect(postMessage).toHaveBeenCalledWith('startup:on');
    expect($('windowsStart').disabled).toBe(true);
    receive({data:'startup:on'});
    expect($('windowsStart').checked).toBe(true);
    click('#windowsStart');
    expect(postMessage).toHaveBeenCalledWith('startup:off');
    receive({data:'startup:conflict'});
    expect($('windowsStart').disabled).toBe(true);
    expect($('windowsStartInfo').textContent.length).toBeGreaterThan(20);
    receive({data:'startup:off'});
    expect($('windowsStart').disabled).toBe(false);
    click('#miniToggle');expect(postMessage).toHaveBeenCalledWith('mini');receive({data:'mini'});
    expect($('compact').hidden).toBe(false);expect($('miniGoal').textContent).toContain('3 gün');
    receive({data:'full'});expect($('compact').hidden).toBe(true);
    click('#appearance');click('[data-theme-choice="system"]');
    const root=document.documentElement;
    expect(root.dataset.bright).toBe('true');
    scheme.matches=false;scheme.addEventListener.mock.calls[0]![1]();
    expect(root.dataset.bright).toBe('false');
    click('#compactMode');click('#reduceMotion');
    expect(root.dataset.density).toBe('compact');
    expect(root.dataset.motion).toBe('reduce');
    expect(window.localStorage.getItem('steam-hourforge-x.compact')).toBe('true');
    $('surfacePicker').value='#777777';$('accentPicker').value='#777777';
    $('accentPicker').dispatchEvent(new window.Event('input'));
    expect(root.dataset.theme).toBe('custom');
    expect($('colorNotice').hidden).toBe(false);
    expect($('surfacePicker').value).toBe('#777777');
    click('#themeReset');
    expect(root.dataset.density).toBe('normal');
    expect(root.dataset.motion).toBe('auto');
    expect(root.dataset.theme).toBe('dark');
    click('[data-theme-choice="oled"]');
    expect(window.localStorage.getItem('steam-hourforge-x.theme')).toBe('oled');
    click('[data-close="themeDialog"]');click('[data-language="de"]');click('[data-view="insights"]');
    expect($('insightsView').textContent).toContain('Bibliotheksanalyse');
    expect($('plans').textContent).toContain('3 Tage');
    click('#plans [data-goal="1"]');
    $('deadline').value=$('deadline').min;
    $('deadline').dispatchEvent(new window.Event('input'));
    expect($('goalDaily').value).toBe('90');
    $('goalHours').value='38';
    $('goalHours').dispatchEvent(new window.Event('input'));
    expect($('deadline').checkValidity()).toBe(false);
    $('goalDialog').close();
    click('[data-view="library"]');click('[data-filter="all"]');
    click('[data-save-game="3"]');
    expect(JSON.parse(window.localStorage.getItem('steam-hourforge-x.saved.sample'))).toHaveLength(33);
    expect(window.localStorage.getItem('steam-hourforge-x.saved.other')).toBe('[2]');
    expect(posts).toHaveLength(0);
    expect(a.priorityGames).toEqual([]);
    click('[data-filter="saved"]');
    expect($('libraryGames').querySelectorAll('.game')).toHaveLength(1);
    expect($('libraryGames').querySelector('[data-save-game="3"]').getAttribute('aria-pressed')).toBe('true');
    click('[data-save-game="3"]');
    expect($('libraryGames').querySelectorAll('.game')).toHaveLength(0);
    expect(document.activeElement).toBe($('savedFilter'));
    click('[data-filter="all"]');click('[data-game-id="1"] [data-move="up"]');
    await vi.waitFor(()=>expect($('libraryGames').firstElementChild.dataset.gameId).toBe('1'));
    expect(posts[0].body.preferences.gameOrder).toEqual([1,2,3,4]);
    Object.assign(a,{queue:[[1,2],[1,3,4]],priorityGames:[1],eligibleGameCount:4,
      library:games.map(g=>({...g,waitReason:g.appid>2?'group':'active',waitGroup:2}))});
    await timers[0]!();
    click('[data-view="queue"]');
    expect($('slotTotal').textContent).toBe('2 / 32');
    expect($('queueSlots').querySelectorAll('.pinned')).toHaveLength(1);
    expect($('queueSlots').querySelectorAll('.free')).toHaveLength(30);
    $('queueSearch').value='THIRD';$('queueSearch').dispatchEvent(new window.Event('input'));
    expect($('queueResults').textContent).toContain('Gruppe 2');
    click('#queueResults button');expect($('fullQueue').children[1].open).toBe(true);
    $('queueSearch').value='1';$('queueSearch').dispatchEvent(new window.Event('input'));
    expect($('queueResults').textContent).toContain('Gruppe 1');
    click('[data-view="library"]');click('[data-filter="waiting"]');
    expect($('libraryGames').querySelectorAll('.game')).toHaveLength(2);
    click('[data-view="activity"]');click('[data-profile="save"]');
    await vi.waitFor(()=>expect(posts[1]).toEqual({path:'/api/work-profile',body:{name:'sample',profile:'save'}}));
    a.events=['goalReached','cardsEmpty','disconnected'].map((kind,i)=>({at:Date.now()-i,kind,detail:i?'':'1'}));
    await timers[0]!();await timers[0]!();
    expect(postMessage.mock.calls.filter(([msg])=>msg.startsWith('notify:'))).toHaveLength(1);
    click('#bell');expect($('notices').children).toHaveLength(3);
    click('#markRead');expect($('unread').hidden).toBe(true);
    const timerCount=timers.length;
    receive({data:'background'});receive({data:'background'});
    expect(clear).toHaveBeenCalledTimes(2);
    expect(timers).toHaveLength(timerCount+1);
    a.events.unshift({kind:'disconnected',at:Date.now()+500,detail:''});
    await timers.at(-1)!();
    expect(reads.at(-1)).toBe('/api/status?background=1');
    expect(postMessage.mock.calls.filter(([msg])=>msg.startsWith('notify:'))).toHaveLength(2);
    receive({data:'foreground'});
    await vi.waitFor(()=>expect($('notices').children).toHaveLength(4));
    expect(timers).toHaveLength(timerCount+3);
    expect(postMessage.mock.calls.filter(([msg])=>msg.startsWith('notify:'))).toHaveLength(2);
    click('#trayAlerts');
    receive({data:'background'});
    expect(timers).toHaveLength(timerCount+3);
  }finally{window.close();}
});
