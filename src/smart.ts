import {readdir,stat} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {existsSync,readFileSync,writeFileSync,renameSync,mkdirSync,readdirSync,unlinkSync,mkdtempSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawn} from 'node:child_process';
import {createRequire} from 'node:module';
import type { AccountManager } from './manager.js';
import {parseBackup} from './backup.js';
import {APP_VERSION} from './dashboard.js';

const repo='ykasapoglu06-bit/Steam-HourForge-X';
const date=(d:Date)=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
function save(file:string,data:unknown){
  const tmp=file+'.'+randomUUID()+'.tmp';
  writeFileSync(tmp,JSON.stringify(data),{flag:'wx',mode:0o600});
  renameSync(tmp,file);
}
export function daily(folder:string,settings:unknown,now=new Date()){
  mkdirSync(folder,{recursive:true});
  const today=date(now), nameToday='hourforge-settings-'+today+'.json', file=join(folder,nameToday);
  if(!existsSync(file))save(file,parseBackup(settings));
  parseBackup(JSON.parse(readFileSync(file,'utf8')));
  const copies=readdirSync(folder,{withFileTypes:true}).filter(e=>e.isFile()&&/^hourforge-settings-\d{4}-\d\d-\d\d\.json$/.test(e.name)&&e.name<=nameToday).map(e=>e.name).sort();
  for(const name of copies.slice(0,-7)){
    const old=join(folder,name);
    try{parseBackup(JSON.parse(readFileSync(old,'utf8')));}catch{continue;}
    unlinkSync(old);
  }
  return today;
}
export function release(info:any,current=APP_VERSION){
  const tag=info?.tag_name;
  if(typeof tag!=='string'||!/^v?\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(tag)||info.draft||info.prerelease)throw Error('INVALID_RELEASE');
  const version=tag.replace(/^v/,''),parts=current.split('.');
  if((version.split('.').map((v,i)=>Number(v)-Number(parts[i])).find(n=>n!==0)??0)<=0)return null;
  const url='https://github.com/'+repo+'/releases/download/'+tag+'/Setup.exe';
  const asset=info.assets?.find((a:any)=>a.name==='Setup.exe'&&a.browser_download_url===url);
  if(!asset||!/^sha256:[0-9a-f]{64}$/.test(asset.digest)||!(asset.size>0&&asset.size<=180_000_000))throw Error('NO_INSTALLER');
  return {version,url,size:asset.size,digest:asset.digest.slice(7)};
}

type RecordDay={minutes:number,games:Record<string,number>};
type History=Record<string,{last:number,days:Record<string,RecordDay>}>;
async function diskBytes(dir:string):Promise<number>{
  let total=0;
  for(const item of await readdir(dir,{withFileTypes:true})){
    const path=join(dir,item.name);
    try{
      if(item.isDirectory())total+=await diskBytes(path);
      else if(item.isFile())total+=(await stat(path)).size;
    }catch{/* WebView may release temporary files during a scan. */}
  }
  return total;
}
export class Smart {
  private disk?:Promise<number>;
  private nextScan=0;
  private history:History={};
  private file:string;
  private historyOK=true;
  private lastBackup='';
  private available:ReturnType<typeof release>=null;
  private checked=false;
  private busy=false;
  private checking=false;
  constructor(private manager:Pick<AccountManager,'getStates'|'backup'>,private root:string){
    this.file=join(root,'activity-days.json');
    try{if(existsSync(this.file))this.history=JSON.parse(readFileSync(this.file,'utf8'));}
    catch{this.historyOK=false;}
  }
  start(){
    this.tick();
    setInterval(()=>this.tick(),60000).unref();
    void this.check();
    setInterval(()=>void this.check(),86400000).unref();
  }
  tick(){
    try{if(this.lastBackup!==date(new Date()))this.lastBackup=daily(join(this.root,'automatic-backups'),this.manager.backup());}catch{this.lastBackup='';}
    if(!this.historyOK)return;
    try{
      let changed=false;
      for(const a of this.manager.getStates()){
        if(!a.steamId||!(/^\d+$/.test(a.steamId))||!a.libraryCheckedAt||a.libraryError)continue;
        const record=this.history[a.steamId]??={last:0,days:{}};
        if(record.last>=a.libraryCheckedAt)continue;
        record.last=a.libraryCheckedAt;
        const key=date(new Date(record.last));
        for(const g of a.library){
          if(g.measuredAt!==record.last||!g.playtimeDeltaMinutes||g.playtimeDeltaMinutes<0)continue;
          const day=record.days[key]??={minutes:0,games:{}};
          day.minutes+=g.playtimeDeltaMinutes;
          day.games[g.appid]=(day.games[g.appid]??0)+g.playtimeDeltaMinutes;
          changed=true;
        }
        for(const old of Object.keys(record.days).sort().slice(0,-731)){delete record.days[old];changed=true;}
      }
      if(changed){mkdirSync(this.root,{recursive:true});save(this.file,this.history);}
    }catch{this.historyOK=false;}
  }
  exportActivity(){
    this.tick();
    if(!this.historyOK)throw Error('HISTORY_INVALID');
    return this.history;
  }
  mergeActivity(data:History){
    if(!this.historyOK)throw Error('HISTORY_INVALID');
    const merged=structuredClone(this.history);
    for(const [id,entry] of Object.entries(data)){
      const target=merged[id]??={last:0,days:{}};
      for(const [key,d] of Object.entries(entry.days))if(!target.days[key])target.days[key]=d;
    }
    save(this.file,merged);this.history=merged;
  }
  private async check(){
    if(this.checking||this.busy)return;
    this.checking=true;
    try{
      const r=await fetch('https://api.github.com/repos/'+repo+'/releases/latest',{signal:AbortSignal.timeout(10000),redirect:'error'});
      if(!r.ok)throw Error();
      this.available=release(await r.json());this.checked=true;
    }catch{this.checked=false;this.available=null;}
    finally{this.checking=false;}
  }
  async install(version:string){
    const asset=this.available;
    if(process.platform!=='win32'||this.busy||!asset||version!==asset.version)return false;
    this.busy=true;
    try{
      const r=await fetch(asset.url,{signal:AbortSignal.timeout(180000)});
      if(!r.ok||!r.body||!/^https:\/\/(github\.com|release-assets\.githubusercontent\.com)\//.test(r.url))throw Error();
      const file=join(mkdtempSync(join(tmpdir(),'HourForge-')),'Setup.exe');
      const hash=createHash('sha256');
      let size=0;
      const {open}=await import('node:fs/promises');
      const handle=await open(file,'wx');
      try{
        for await(const chunk of r.body){
          size+=chunk.length;if(size>asset.size)throw Error();
          hash.update(chunk);await handle.writeFile(chunk);
        }
      }finally{await handle.close();}
      if(size!==asset.size||hash.digest('hex')!==asset.digest){unlinkSync(file);throw Error();}
      const child=spawn(file,['/DIR='+process.cwd(),'/NORESTART','/SILENT','/HOURFORGEUPDATE=1'],{stdio:'ignore',detached:true});
      await new Promise<void>((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
      child.unref();return true;
    }catch{this.busy=false;return false;}
  }
  async action(action:unknown){
    if(action==='disk'){
      if(!this.disk||Date.now()>=this.nextScan){
        this.nextScan=Date.now()+60000;
        this.disk=diskBytes(this.root).then(size=>Math.round(size/1048576),()=>-1);
      }
      return {mb:await this.disk};
    }
    if(action==='check')await this.check();
    if(action==='diagnose'){
      const files=['config.json','dist/index.js','ui/index.html','ui/smart.js',...(process.platform==='win32'?['Start.exe','WebView2Loader.dll','native/sam/HourForge.Achievements.exe']:[])];
      const missing=files.filter(f=>!existsSync(f));
      const req=createRequire(import.meta.url);
      for(const dep of Object.keys(JSON.parse(readFileSync('package.json','utf8')).dependencies)){
        try{req.resolve(dep);}catch{missing.push(dep);}
      }
      const steam=await fetch('https://steamcommunity.com/',{method:'HEAD',signal:AbortSignal.timeout(6000)}).then(r=>r.status<500,()=>false);
      return {missing,steam};
    }
    if(action==='stats'){
      this.tick();
      return this.manager.getStates().map(a=>{
        const totals=Object.values(a.achievements).reduce((s,g)=>[s[0]!+g.unlocked,s[1]!+g.total],[0,0]);
        const days=this.historyOK&&a.steamId?this.history[a.steamId]?.days:{};
        return {name:a.name,label:a.label,games:a.library.length,minutes:a.library.reduce((n,g)=>n+g.playtimeMinutes,0),totals,days:days??{},historyOK:this.historyOK};
      });
    }
    if(action!=='status'&&action!=='check')throw Error('INVALID_ACTION');
    return {standardPath:resolve(this.root)===resolve('data'),checked:this.checked,version:this.available?.version,backup:this.lastBackup,historyOK:this.historyOK};
  }
}
