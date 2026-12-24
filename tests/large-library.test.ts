import { afterEach, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
// @ts-expect-error jsdom types are only used in tests
import { JSDOM } from "jsdom";

let dom:any;
afterEach(()=>{dom?.window.close();vi.unstubAllGlobals();vi.resetModules();});

async function openLibrary(){
  dom=new JSDOM(readFileSync(new URL('../ui/index.html',import.meta.url),'utf8'),{url:'http://127.0.0.1:17321'});
  const {window}=dom,{document}=window;
  window.scrollTo=()=>{};
  const timers:Function[]=[];
  const data={count:121,revision:1};
  const fetch=async(path:string)=>{
    if(path==='/api/token-storage')return Response.json({storage:'available'});
    const selected='local',revision=String(data.revision);
    const library=Array.from({length:data.count},(_,i)=>({appid:i+1,name:'Sample '+(i+1),playtimeMinutes:1}));
    const detail=new URL(path,window.location.href).searchParams.get('revision')===revision?undefined:{
      library,queue:library.map(g=>[g.appid]),achievements:{},cardQueue:[],manualGames:[],hourGoals:{}
    };
    return Response.json({selected,revision,detail,accounts:[{
      name:selected,label:'Demo',status:'paused',isPaused:true,connectedSince:1,mode:'hours',
      gamesPlaying:[],priorityGames:[],rotationMinutes:30,libraryCount:library.length,eligibleGameCount:library.length
    }]});
  };
  for(const [key,value] of Object.entries({window,document,fetch,localStorage:window.localStorage,setInterval:(fn:Function)=>timers.push(fn)}))vi.stubGlobal(key,value);
  vi.resetModules();
  // @ts-expect-error browser module
  await import('../ui/app.js');
  const get=(id:string)=>document.getElementById(id);
  await vi.waitFor(()=>expect(get('libraryCount').textContent).toBe('121'));
  const input=(id:string,value:string,type='input')=>{get(id).value=value;get(id).dispatchEvent(new window.Event(type));};
  const go=(view:string)=>document.querySelector('[data-view="'+view+'"]').click();
  return {get,go,input,data,poll:()=>timers[0]!()};
}

it('jumps to the real last group, preserves it on unchanged polls and clamps after a refresh',async()=>{
  const {get,go,input,poll,data}=await openLibrary();
  go('queue');
  const list=get('fullQueue');
  expect(list.children).toHaveLength(40);
  expect(get('queuePrev').disabled).toBe(true);
  get('queueNext').click();
  expect(list.firstElementChild.textContent).toContain('Grup 41');
  input('queueSearch','121');
  get('queueResults').querySelector('button').click();
  expect(get('queuePage').value).toBe('3');
  expect(list.children).toHaveLength(1);
  const last=list.firstElementChild;
  expect(last.open).toBe(true);
  expect(dom.window.document.activeElement).toBe(last.querySelector('summary'));
  await vi.waitFor(()=>expect(last.querySelector('li')?.textContent).toBe('Sample 121'));
  await poll();
  expect(list.firstElementChild).toBe(last);
  expect(last.open).toBe(true);
  data.count=41;data.revision++;
  await poll();
  expect(get('queuePage').value).toBe('1');
  expect(get('queueNext').disabled).toBe(true);
  expect(get('queueResults').querySelector('button')).toBeNull();
  input('queuePage','0','change');
  expect(list.children).toHaveLength(40);
});

it('caps the visible game cards, searches all pages and resets filters to the first page',async()=>{
  const {get,go,input}=await openLibrary();
  go('library');
  const games=get('libraryGames');
  expect(games.children).toHaveLength(60);
  get('libraryNext').click();
  expect(games.firstElementChild.dataset.gameId).toBe('61');
  get('libraryNext').click();
  expect(games.children).toHaveLength(1);
  expect(games.firstElementChild.dataset.gameId).toBe('121');
  input('search','Sample 60');
  expect(get('libraryPager').hidden).toBe(true);
  expect(games.firstElementChild.dataset.gameId).toBe('60');
  input('search','');
  expect(get('libraryPage').value).toBe('0');
  expect(games.children).toHaveLength(60);
});

it('points to the exact independent ArchiSteamFarm source and distinguishes Valve documentation',async()=>{
  const {go}=await openLibrary();
  go('about');
  const note=dom.window.document.querySelector('.source-note');
  expect(note.textContent).toContain('32');
  expect(note.textContent).toContain('Valve');
  expect(note.querySelector('a').href).toMatch(/^https:\/\/github.com\/JustArchiNET\/ArchiSteamFarm\/blob\/[a-f0-9]{40}\/.*ArchiHandler\.cs#L/);
  expect(note.querySelector('a').rel).toContain('noopener');
});
