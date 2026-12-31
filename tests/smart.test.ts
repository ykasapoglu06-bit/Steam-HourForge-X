import {it,expect,afterEach} from 'vitest';
import {daily,Smart,release} from '../src/smart.js';
import {exportSettings} from '../src/backup.js';
import {mkdtempSync,rmSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
// @ts-expect-error browser module
import {buckets} from '../ui/smart.js';

const dirs:string[]=[];
function temp(){const dir=mkdtempSync(join(tmpdir(),'hourforge-smart-'));dirs.push(dir);return dir;}
afterEach(()=>{for(const dir of dirs.splice(0))rmSync(dir,{recursive:true,force:true});});
it('keeps seven local dates while preserving foreign files and excluding secrets',()=>{
  const dir=temp(),settings=exportSettings([]);
  writeFileSync(join(dir,'other.json'),'{}');
  for(let d=1;d<=10;d++)daily(dir,settings,new Date(2026,0,d));
  daily(dir,settings,new Date(2026,0,10));
  expect(readdirSync(dir)).toHaveLength(8);
  expect(readdirSync(dir)).toContain('hourforge-settings-2026-01-04.json');
  expect(readdirSync(dir)).toContain('other.json');
  expect(()=>daily(dir,{...settings,password:'invalid'},new Date(2026,0,11))).toThrow();
});
it('counts only measured differences, once, across restarts',async()=>{
  const now=Date.now();
  const a={steamId:'123',libraryCheckedAt:now,name:'local',label:'Test',achievements:{},library:[
    {appid:1,playtimeMinutes:800,playtimeDeltaMinutes:5,measuredAt:now},
    {appid:2,playtimeMinutes:600,playtimeDeltaMinutes:null,measuredAt:null}
  ]};
  const manager={backup:()=>exportSettings([]),getStates:()=>[a]} as any;
  const root=temp(),smart=new Smart(manager,root);
  smart.tick();smart.tick();
  const reports=await new Smart(manager,root).action('stats') as any;
  expect(Object.values(reports[0].days)).toEqual([{games:{1:5},minutes:5}]);
  expect(JSON.stringify(reports)).not.toContain('"steamId"');
  await expect(smart.action('install')).rejects.toThrow();
});
it('validates stable release URLs, numeric versions and hashes',()=>{
  const asset={name:'Setup.exe',size:12,digest:'sha256:'+'1'.repeat(64),browser_download_url:'https://github.com/ykasapoglu06-bit/Steam-HourForge-X/releases/download/v3.10.0/Setup.exe'};
  const info={tag_name:'v3.10.0',assets:[asset]};
  expect(release(info,'3.9.0')?.version).toBe('3.10.0');
  expect(release(info,'3.10.0')).toBeNull();
  expect(()=>release({...info,prerelease:true},'3.4.0')).toThrow();
  expect(()=>release({...info,assets:[{...asset,digest:''}]},'3.4.0')).toThrow();
  expect(()=>release({...info,assets:[{...asset,browser_download_url:'https://example.org/Setup.exe'}]},'3.4.0')).toThrow();
});
it('groups days, Monday weeks and months across year boundaries',()=>{
  const days={'2026-12-31':{minutes:2},'2027-01-01':{minutes:3}};
  const now=new Date(2027,0,1);
  expect(buckets(days,'day',now).at(-1).minutes).toBe(3);
  expect(buckets(days,'week',now).at(-1).minutes).toBe(5);
  expect(buckets(days,'month',now).at(-2).minutes).toBe(2);
});
