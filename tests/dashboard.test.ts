import { afterEach, expect, it, vi } from "vitest";
import type { Server } from "node:http";
import { startDashboard } from "../src/dashboard.js";
import { readFileSync } from "node:fs";
let server: Server;
it('serves desktop modules and validates pace and origin on desktop actions',async()=>{
  const setGoal=vi.fn(),applyProfile=vi.fn();
  server=await startDashboard({getStates:()=>[],setGoal,applyProfile} as any,0);
  const url='http://127.0.0.1:'+(server.address() as any).port;
  for(const asset of ['/desktop.js','/de.js','/labels.js','/desktop.css'])expect((await fetch(url+asset)).ok).toBe(true);
  const post=(route:string,data:object,origin=url)=>fetch(url+'/api/'+route,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name:'demo',...data})});
  for(const dailyMinutes of [-1,0,1.5,1441,'5'])expect((await post('goal',{appid:1,minutes:123,dailyMinutes})).status).toBe(400);
  expect((await post('goal',{appid:1,minutes:123,dailyMinutes:45})).status).toBe(200);
  expect(setGoal).toHaveBeenCalledExactlyOnceWith('demo',1,123,45);
  expect((await post('work-profile',{profile:'save'},'https://example.com')).status).toBe(403);
  expect((await post('work-profile',{profile:'save'})).status).toBe(200);
  expect(applyProfile).toHaveBeenCalledExactlyOnceWith('demo','save');
});
it('requires a local, confirmed boolean to change Windows session protection', async () => {
  const tokenStorage = vi.fn(() => 'available');
  const setTokenProtection = vi.fn(() => 'protected');
  server = await startDashboard({getStates:()=>[], tokenStorage, setTokenProtection} as any, 0);
  const url = 'http://127.0.0.1:' + (server.address() as any).port;
  const post = (values:object, origin=url) => fetch(url+'/api/token-storage', {
    method:'POST', headers:{Origin:origin,'Content-Type':'application/json'},
    body:JSON.stringify({name:'demo',...values})
  });
  expect(await (await post({})).json()).toEqual({storage:'available'});
  expect((await post({enabled:true})).status).toBe(400);
  expect((await post({enabled:'false',confirmed:true})).status).toBe(400);
  expect((await post({enabled:true,confirmed:true},'https://example.com')).status).toBe(403);
  expect(setTokenProtection).not.toHaveBeenCalled();
  expect(await (await post({enabled:true,confirmed:true})).json()).toEqual({storage:'protected'});
  expect(setTokenProtection).toHaveBeenCalledExactlyOnceWith('demo',true,true);
});
it('keeps the dashboard, both translations and status version aligned with the package',async()=>{
  server=await startDashboard({getStates:()=>[]} as any,0);
  const url=`http://127.0.0.1:${(server.address() as any).port}`;
  const {version}=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
  expect(await (await fetch(url+'/api/status')).json()).toMatchObject({version,diskVersion:version});
  expect(await (await fetch(url+'/app.js')).text()).toContain(`APP_VERSION='${version}'`);
  expect(await (await fetch(url+'/')).text()).toContain(`Steam HourForge X ${version}`);
  const translations=await (await fetch(url+'/i18n.js')).text();
  expect(translations).toContain(`Version ${version}`);
  expect(translations).toContain(`Sürüm ${version}`);
});
it('accepts large backup envelopes and bounds oversized files',async()=>{
  const previewBackup=vi.fn().mockReturnValue({accounts:[]});
  server=await startDashboard({getStates:()=>[],previewBackup} as any,0);
  const url=`http://127.0.0.1:${(server.address() as any).port}`;
  const post=(bytes:number)=>fetch(url+'/api/backup-preview',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify({backup:'x'.repeat(bytes)})});
  expect((await post(8*1024*1024)).status).toBe(200);
  expect((await post(8*1024*1024+128)).status).toBe(413);
  expect(previewBackup).toHaveBeenCalledOnce();
});
it('rejects an unfinished control request if shutdown starts before the body is complete',async()=>{
  const {request}=await import('node:http');
  const control=vi.fn();
  server=await startDashboard({getStates:()=>[],control} as any,0,vi.fn());
  const url=`http://127.0.0.1:${(server.address() as any).port}`;
  const headers={Origin:url,'Content-Type':'application/json'};
  const started=new Promise<void>(resolve=>server.once('request',()=>resolve()));
  let complete!:()=>void;
  const result=new Promise<number|undefined>((resolve,reject)=>{
    const req=request(url+'/api/control',{method:'POST',headers},res=>{res.resume();resolve(res.statusCode);});
    req.on('error',reject);req.write('{"name":"example",');
    complete=()=>req.end('"action":"pause"}');
  });
  await started;
  expect((await fetch(url+'/api/shutdown',{method:'POST',headers,body:'{"confirmed":true}'})).status).toBe(202);
  complete();
  expect(await result).toBe(503);
  expect(control).not.toHaveBeenCalled();
});
it('accepts only the JSON media type, including optional parameters',async()=>{
  const addAccount=vi.fn().mockReturnValue('new');
  server=await startDashboard({getStates:()=>[],addAccount} as any,0);
  const url=`http://127.0.0.1:${(server.address() as any).port}`;
  const post=(type:string)=>fetch(url+'/api/accounts',{method:'POST',headers:{Origin:url,'Content-Type':type},body:'{"label":"Example"}'});
  expect((await post('application/json-other')).status).toBe(403);
  expect((await post('Application/JSON; charset=UTF-8')).status).toBe(201);
  expect(addAccount).toHaveBeenCalledOnce();
});
it('requires local confirmed shutdown, rejects new work and calls shutdown once',async()=>{
 const quit=vi.fn(),control=vi.fn();server=await startDashboard({getStates:()=>[],control} as any,0,quit);
 const url=`http://127.0.0.1:${(server.address() as any).port}`;
 const post=(path:string,body:unknown,origin=url)=>fetch(url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 expect((await post('/api/shutdown',{confirmed:true},'https://example.com')).status).toBe(403);
 expect((await post('/api/shutdown',{})).status).toBe(400);expect(quit).not.toHaveBeenCalled();
 expect((await post('/api/shutdown',{confirmed:true})).status).toBe(202);
 expect((await post('/api/shutdown',{confirmed:true})).status).toBe(202);
 expect((await post('/api/control',{name:'main',action:'start'})).status).toBe(503);expect(control).not.toHaveBeenCalled();
 await vi.waitFor(()=>expect(quit).toHaveBeenCalledOnce());
});
it('does not interrupt an in-progress native achievement operation',async()=>{
 const quit=vi.fn();server=await startDashboard({getStates:()=>[{samBusy:true}]} as any,0,quit);
 const url=`http://127.0.0.1:${(server.address() as any).port}`;
 expect((await fetch(url+'/api/shutdown',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:'{"confirmed":true}'})).status).toBe(409);
 expect(quit).not.toHaveBeenCalled();
});
it('requires local origin and explicit confirmation before removing a local account',async()=>{
 const manager={getStates:()=>[],removeAccount:vi.fn()};server=await startDashboard(manager as any,0);const url=`http://127.0.0.1:${(server.address() as any).port}`;
 const post=(origin:string,confirmed?:boolean)=>fetch(url+'/api/remove-account',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({name:'test',confirmed})});
 expect((await post('https://example.com',true)).status).toBe(403);expect((await post(url)).status).toBe(400);expect(manager.removeAccount).not.toHaveBeenCalled();
 expect((await post(url,true)).status).toBe(200);expect(manager.removeAccount).toHaveBeenCalledWith('test');
});

it('keeps credentials and Guard submissions local and never echoes secrets',async()=>{
  const manager={getStates:()=>[],login:vi.fn(),guard:vi.fn()};
  server=await startDashboard(manager as any,0);const url=`http://127.0.0.1:${(server.address() as any).port}`;
  const body={name:'main',method:'credentials',accountName:'user',password:'private-test-password'};
  for(const path of ['/api/login','/api/guard']){
    expect((await fetch(url+path,{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:JSON.stringify(body)})).status).toBe(403);
  }
  expect(manager.login).not.toHaveBeenCalled();expect(manager.guard).not.toHaveBeenCalled();
  const response=await fetch(url+'/api/login',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(body)});
  expect(response.status).toBe(202);expect(await response.text()).not.toContain(body.password);
  expect(manager.login).toHaveBeenCalledWith('main',body);
  const code=await fetch(url+'/api/guard',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify({name:'main',code:'ABCDE'})});
  expect(code.status).toBe(200);expect(manager.guard).toHaveBeenCalledWith('main','ABCDE');
});
afterEach(async () => { if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); } });
it("serves live state and rejects controls from another website", async () => {
  const manager = { getStates: () => [{ name: "main", status: "farming", gamesPlaying: [730] }], control: vi.fn() };
  server = await startDashboard(manager as any, 0);
  const port = (server.address() as any).port;
  const url = `http://127.0.0.1:${port}`;
  const state = await fetch(url + "/api/status").then(r => r.json());
  expect(state.accounts[0].gamesPlaying).toEqual([730]);
  const bad = await fetch(url + "/api/control", { method: "POST", headers: { Origin: "https://example.com", "Content-Type": "application/json" }, body: JSON.stringify({ name: "main", action: "pause" }) });
  expect(bad.status).toBe(403);
  expect(manager.control).not.toHaveBeenCalled();
  const good = await fetch(url + "/api/control", { method: "POST", headers: { Origin: url, "Content-Type": "application/json" }, body: JSON.stringify({ name: "main", action: "pause" }) });
  expect(good.status).toBe(200);
  expect(manager.control).toHaveBeenCalledWith("main", "pause");
});

it("protects account and preference routes and routes validated requests",async()=>{
  const manager={getStates:()=>[],control:vi.fn(),addAccount:vi.fn().mockReturnValue('account-new'),updatePreferences:vi.fn(),lookupProfile:vi.fn().mockResolvedValue({steamId:'76561198000000000',games:[]})};
  server=await startDashboard(manager as any,0);const port=(server.address() as any).port;const url=`http://127.0.0.1:${port}`;
  for(const route of ['/api/accounts','/api/preferences','/api/profile']){
    const blocked=await fetch(url+route,{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:'{}'});
    expect(blocked.status).toBe(403);
  }
  expect(manager.addAccount).not.toHaveBeenCalled();expect(manager.updatePreferences).not.toHaveBeenCalled();expect(manager.lookupProfile).not.toHaveBeenCalled();
  const post=(route:string,body:unknown)=>fetch(url+route,{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(body)});
  expect((await post('/api/accounts',{label:'Second'})).status).toBe(201);
  expect(await (await post('/api/profile',{name:'main',profile:'76561198000000000'})).json()).toEqual({steamId:'76561198000000000',games:[]});
  expect((await post('/api/preferences',{name:'main',preferences:{label:'Main',priorityGames:[730],rotationMinutes:15}})).status).toBe(200);
  expect(manager.updatePreferences).toHaveBeenCalledWith('main',{label:'Main',priorityGames:[730],rotationMinutes:15});
  for(const route of ['/api/games','/api/achievements','/api/achievement-preview','/api/achievement-complete']){
    expect((await post(route,{name:'main',appid:'730'})).status).toBe(400);
    expect((await post(route,{name:'main',appid:-1})).status).toBe(400);
    const blocked=await fetch(url+route,{method:'POST',headers:{Origin:'https://example.com','Content-Type':'application/json'},body:JSON.stringify({name:'main',appid:730})});
    expect(blocked.status).toBe(403);
  }
});

it('preserves UTF-8 names split across incoming network chunks',async()=>{
 const {request}=await import('node:http');
 const manager={getStates:()=>[],addAccount:vi.fn().mockReturnValue('new')};server=await startDashboard(manager as any,0);
 const url=`http://127.0.0.1:${(server.address() as any).port}`,label='Türkçe İsim';
 const body=Buffer.from(JSON.stringify({label})),split=body.indexOf(Buffer.from('ü'))+1;
 const response=await new Promise<{status:number;body:string}>((resolve,reject)=>{
  const req=request(url+'/api/accounts',{method:'POST',headers:{Origin:url,'Content-Type':'application/json'}},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode!,body}));});
  req.on('error',reject);req.write(body.subarray(0,split));setTimeout(()=>req.end(body.subarray(split)),20);
 });
 expect(response.status).toBe(201);expect(manager.addAccount).toHaveBeenCalledWith(label);
});
it('accepts a large achievement subset while retaining bounded request bodies',async()=>{
 const manager={getStates:()=>[],completeAchievements:vi.fn().mockResolvedValue({completed:2000})};server=await startDashboard(manager as any,0);
 const url=`http://127.0.0.1:${(server.address() as any).port}`;
 const ids=Array.from({length:2000},(_,i)=>'ACHIEVEMENT_'+i.toString().padStart(5,'0'));
 const body={name:'demo',appid:620,nonce:'a'.repeat(48),confirmed:true,ids};
 const post=(path:string,body:unknown)=>fetch(url+path,{method:'POST',headers:{Origin:url,'Content-Type':'application/json'},body:JSON.stringify(body)});
 expect((await post('/api/achievement-complete',body)).status).toBe(200);expect(manager.completeAchievements).toHaveBeenCalledWith('demo',620,body.nonce,true,ids);
 manager.completeAchievements.mockClear();expect((await post('/api/achievement-complete',{...body,padding:'x'.repeat(1024*1024)})).status).toBe(413);expect(manager.completeAchievements).not.toHaveBeenCalled();
 expect((await post('/api/accounts',{label:'x'.repeat(9000)})).status).toBe(413);
});

it('protects goal and backup routes and requires restore confirmation',async()=>{
 const manager={getStates:()=>[],setGoal:vi.fn(),backup:vi.fn().mockReturnValue({format:'hourforge-settings',version:1,accounts:[]}),previewBackup:vi.fn().mockReturnValue({count:0,accounts:[]}),restoreBackup:vi.fn(async(_input,confirmed)=>{if(!confirmed)throw new Error('BACKUP_CONFIRM_REQUIRED');})};server=await startDashboard(manager as any,0);const url=`http://127.0.0.1:${(server.address() as any).port}`;
 const post=(path:string,body:any,origin=url)=>fetch(url+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
 for(const path of ['/api/goal','/api/backup','/api/backup-preview','/api/backup-restore'])expect((await post(path,{},'https://example.com')).status).toBe(403);
 expect((await post('/api/goal',{name:'demo',appid:620,minutes:600})).status).toBe(200);expect(manager.setGoal).toHaveBeenCalledWith('demo',620,600);expect((await post('/api/goal',{name:'demo',appid:620,minutes:-1})).status).toBe(400);
 expect((await post('/api/backup',{})).status).toBe(200);expect((await post('/api/backup-restore',{backup:{},confirmed:false})).status).toBe(400);expect((await post('/api/backup-preview',{backup:{}})).status).toBe(200);expect((await post('/api/backup-restore',{backup:{},confirmed:true})).status).toBe(200);
});
