import {expect,it,afterEach} from 'vitest';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {Hub,permitted} from '../src/hub.js';
import {AccountManager} from '../src/manager.js';
import {ConfigSchema} from '../src/config.js';
import {Smart} from '../src/smart.js';
import {startDashboard} from '../src/dashboard.js';
import {privateIP} from '../src/mobile.js';
const folders:string[]=[];
const hubs:Hub[]=[];
afterEach(()=>{for(const h of hubs.splice(0))h.close();for(const f of folders.splice(0))rmSync(f,{recursive:true,force:true});});
const p={enabled:true,week:[{from:1380,to:90},null,null,null,null,null,null],color:'#124578',rank:0,tag:'one',lists:[]};
function setup(){
 const dir=mkdtempSync(join(tmpdir(),'studio-'));folders.push(dir);
 const manager=new AccountManager(ConfigSchema.parse({accounts:[{name:'alpha',games:[440],enabled:false}],settings:{dataDirectory:dir}}),join(dir,'config.json'));
 const smart=new Smart(manager,dir),hub=new Hub(dir,manager,smart);hubs.push(hub);
 return {dir,hub,smart,manager};
}
it('spans midnight and excludes the exact end of a weekly interval',()=>{
 expect(permitted(p,new Date(2024,0,1,23,0))).toBe(true);
 expect(permitted(p,new Date(2024,0,2,1,29))).toBe(true);
 expect(permitted(p,new Date(2024,0,2,1,30))).toBe(false);
 expect(permitted(p,new Date(2024,0,1,0,20))).toBe(false);
 expect(permitted({...p,enabled:false},new Date())).toBe(true);
});
it('validates all bulk targets before changing settings',async()=>{
 const {hub,manager}=setup();
 const a=manager.getStates()[0]!;
 a.library.push(...[440,620].map(appid=>({appid,name:'Game',playtimeMinutes:0,playtimeDeltaMinutes:null,measuredAt:null,waitReason:'offline' as const})));
 await expect(hub.run({action:'goals',name:'alpha',ids:[440,999],minutes:90})).rejects.toThrow();
 expect(a.hourGoals).toEqual({});
 await hub.run({action:'goals',name:'alpha',ids:[440,620],minutes:90});
 expect(a.hourGoals).toEqual({'440':90,'620':90});
});
it('keeps manual pause when the schedule opens',async()=>{
 const {manager}=setup();
 await manager.control('alpha','pause');manager.schedule('alpha',true);manager.schedule('alpha',false);
 expect(manager.getStates()[0]).toMatchObject({manualPaused:true,isPaused:true});
});
it('exports a verified portable snapshot without credentials and rejects modified profiles',async()=>{
 const {hub}=setup();await hub.run({action:'profile',name:'alpha',meta:p});
 const file:any=await hub.run({action:'move'});
 expect(JSON.stringify(file)).not.toMatch(/password|refreshToken|sharedSecret/);
 expect(await hub.run({action:'preview',file})).toMatchObject({count:1});
 await hub.run({action:'import',file,confirmed:true});
 file.body.profiles[0].meta.tag='altered';
 await expect(hub.run({action:'preview',file})).rejects.toThrow('BACKUP_INVALID');
});
it('applies a closed schedule immediately after a transfer',async()=>{
  const from=setup(),to=setup();
  await from.hub.run({action:'profile',name:'alpha',meta:{...p,week:Array(7).fill(null)}});
  const file=await from.hub.run({action:'move'});
  await to.hub.run({action:'import',file,confirmed:true});
  expect(to.manager.getStates()[0]?.schedulePaused).toBe(true);
  expect(to.manager.getStates()[0]?.manualPaused).toBe(false);
});
it('blocks status and control endpoints until unlocked, then revokes the panel key',async()=>{
 const {dir,hub,manager}=setup();
 await hub.run({action:'pin',pin:'904611'});
 expect(readFileSync(join(dir,'panel-lock.json'),'utf8')).not.toContain('904611');
 const server=await startDashboard(manager,0,undefined,undefined,hub);
 const origin='http://127.0.0.1:'+(server.address() as any).port;
 try{
  expect((await fetch(origin+'/api/status')).status).toBe(423);
  expect((await fetch(origin+'/api/control',{method:'POST'})).status).toBe(423);
  const res=await fetch(origin+'/api/unlock',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({pin:'904611'})});
  const headers={'X-HourForge-Panel':(await res.json()).key};
  expect((await fetch(origin+'/api/status',{headers})).status).toBe(200);
  hub.lock();expect((await fetch(origin+'/api/status',{headers})).status).toBe(423);
 }finally{server.closeAllConnections();server.close();}
});
it('keeps remote control disabled by default and limits interface selection',async()=>{
 expect(await setup().hub.run({action:'phone-state'})).toMatchObject({enabled:false,devices:[]});
 expect(privateIP('172.16.0.45')).toBe(true);
 expect(privateIP('172.32.0.1')).toBe(false);
 expect(privateIP('8.8.8.8')).toBe(false);
});
