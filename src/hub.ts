import {DatabaseSync} from 'node:sqlite';
import {createHash,randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,unlinkSync,mkdirSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {lookup} from 'node:dns/promises';
import {z} from 'zod';
import {Remote} from './mobile.js';
import {BackupSchema} from './backup.js';
import {ConfigSchema} from './config.js';
import type {AccountManager} from './manager.js';
import type {Smart} from './smart.js';

const windowRule=z.object({from:z.number().int().min(0).max(1439),to:z.number().int().min(0).max(1439)}).nullable();
const meta=z.object({tag:z.string().max(32),color:z.string().regex(/^#[0-9a-f]{6}$/i),rank:z.number().int().min(0).max(100),enabled:z.boolean(),week:z.array(windowRule).length(7),lists:z.array(z.object({title:z.string().min(1).max(40),ids:z.array(z.number().int().positive()).max(50000)})).max(30)});
type Meta=z.infer<typeof meta>;
const count=z.number().int().nonnegative().max(1e9);
const history=z.record(z.string().regex(/^\d{1,20}$/),z.object({last:z.number().nonnegative(),days:z.record(z.string().regex(/^\d{4}-\d\d-\d\d$/),z.object({minutes:count,games:z.record(z.string().regex(/^\d+$/),count)}))}));
const sid=z.string().regex(/^\d{1,20}$/);
const sessionRow=z.object({id:sid,day:z.string().regex(/^\d{4}-\d\d-\d\d$/),local:count,app:count});
const eventRow=z.object({id:sid,at:z.number().int().nonnegative(),kind:z.enum(['achievement','offline']),detail:z.string().max(100)});
const transfer=z.object({spans:z.array(sessionRow).max(30000).default([]),events:z.array(eventRow).max(50000).default([]),format:z.literal('hourforge-move-1'),settings:BackupSchema,history,profiles:z.array(z.object({name:z.string().max(100),meta})).max(20)});
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
export function permitted(p:Meta,now:Date){
  if(!p.enabled)return true;
  const index=(now.getDay()+6)%7,today=p.week[index],prev=p.week[(index+6)%7],min=now.getHours()*60+now.getMinutes();
  if(prev&&prev.from>prev.to&&min<prev.to)return true;
  if(!today)return false;
  return today.from===today.to||(min>=today.from&&(today.to<today.from||min<today.to));
}
export class Hub {
  private db:DatabaseSync;
  private remote:Remote;
  private pinFile:string;
  private nextAttempt=0;
  private profiles=new Map<string,Meta>();
  private seen=new Set<string>();
  private previous=Date.now();
  private cacheTime=0;
  private timer?:ReturnType<typeof setInterval>;
  private session='';
  private until=0;
  constructor(private root:string,private manager:AccountManager,private smart:Smart){
    mkdirSync(root,{recursive:true});
    this.pinFile=join(root,'panel-lock.json');
    this.remote=new Remote(manager);
    this.db=new DatabaseSync(join(root,'hourforge.sqlite'));
    this.db.exec('CREATE TABLE IF NOT EXISTS profiles(name TEXT PRIMARY KEY,settings TEXT);CREATE TABLE IF NOT EXISTS spans(id TEXT,day TEXT,local INTEGER,app INTEGER,PRIMARY KEY(id,day));CREATE TABLE IF NOT EXISTS events(id TEXT,at INTEGER,kind TEXT,detail TEXT,UNIQUE(id,at,kind,detail))');
    for(const row of this.db.prepare('SELECT * FROM profiles').all()){
      try{this.profiles.set(String(row.name),meta.parse(JSON.parse(String(row.settings))));}catch{}
    }
    this.tick();
  }
  start(){this.timer??=setInterval(()=>{try{this.tick();}catch{}},15000).unref();}
  close(){clearInterval(this.timer);this.remote.stop();this.db.close();}
  protected(){return existsSync(this.pinFile);}
  allowed(key:unknown){return !this.protected()||!!this.session&&key===this.session&&this.until>Date.now();}
  lock(){this.session='';this.remote.stop();}
  unlock(pin:unknown){
    if(Date.now()<this.nextAttempt||typeof pin!=='string'||!/^\d{6,12}$/.test(pin))throw Error('PIN_INVALID');
    this.nextAttempt=Date.now()+2500;
    const data=JSON.parse(readFileSync(this.pinFile,'utf8'));
    if(!timingSafeEqual(scryptSync(pin,data.salt,32),Buffer.from(data.hash,'hex')))throw Error('PIN_INVALID');
    this.session=randomBytes(32).toString('hex');this.until=Date.now()+12*3600000;
    return {key:this.session};
  }
  private store(name:string,p:Meta){
    this.db.prepare('INSERT OR REPLACE INTO profiles VALUES(?,?)').run(name,JSON.stringify(p));
    this.profiles.set(name,p);
  }
  private tick(){
    const now=new Date(),delta=Math.floor((+now-this.previous)/1000);
    this.previous=+now;
    const day=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
    if(+now>=this.cacheTime){
      this.cacheTime=+now+86400000;
      this.db.exec("DELETE FROM spans WHERE day<date('now','-3 years'); DELETE FROM events WHERE at<unixepoch('now','-3 years')*1000;");
    }
    for(const a of this.manager.getStates()){
      const p=this.profiles.get(a.name);
      if(!a.samBusy&&(p||a.schedulePaused)){
        try{this.manager.schedule(a.name,!!p&&!permitted(p,now));}
        catch(err){if(!(err instanceof Error)||err.message!=='REQUEST_BUSY')throw err;}
      }
      const id=a.steamId||a.name;
      if(delta>0&&delta<45&&(a.pauseReason==='local'||a.status==='farming')){
        this.db.prepare('INSERT INTO spans VALUES(?,?,?,?) ON CONFLICT(id,day) DO UPDATE SET local=local+excluded.local,app=app+excluded.app').run(id,day,a.pauseReason==='local'?delta:0,a.status==='farming'?delta:0);
      }
      const record=(at:number,kind:string,detail:string)=>{
        const key=JSON.stringify([id,at,kind,detail]);
        if(this.seen.has(key))return;
        this.db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?,?)').run(id,at,kind,detail);
        if(this.seen.size>8000)this.seen.clear();
        this.seen.add(key);
      };
      for(const e of a.events)if(e.kind==='disconnected')record(e.at,'offline','');
      for(const [game,g] of Object.entries(a.achievements))if(g.checkedAt)record(g.checkedAt,'achievement',game+' · '+g.unlocked+'/'+g.total);
    }
  }
  async run(data:any){
    const {action,name}=data;
    const states=this.manager.getStates(),a=states.find(s=>s.name===name);
    if(action==='pin'){
      if(data.pin===''){if(this.protected())unlinkSync(this.pinFile);this.lock();return {};}
      if(typeof data.pin!=='string'||!/^\d{6,12}$/.test(data.pin))throw Error('PIN_INVALID');
      const salt=randomBytes(16).toString('hex');
      writeFileSync(this.pinFile+'.tmp',JSON.stringify({salt,hash:scryptSync(data.pin,salt,32).toString('hex')}));
      renameSync(this.pinFile+'.tmp',this.pinFile);this.lock();return {};
    }
    if(action==='lock'){this.lock();return {};}
    if(action==='phone-on')return this.remote.start();
    if(action==='phone-off')this.remote.stop();
    if(action==='phone-approve')return this.remote.approve(data.code);
    if(action==='phone-revoke')return this.remote.revoke(data.code);
    if(action==='phone-state'||action==='phone-off')return this.remote.state();
    if(action==='goals'&&a){
      const ids=z.array(z.number().int().positive()).nonempty().max(50000).parse(data.ids);
      this.manager.setGoals(name,ids,z.number().int().positive().max(60000000).nullable().parse(data.minutes));return {ok:true};
    }
    if(action==='profile'){
      if(!a)throw Error('ACCOUNT_NOT_FOUND');
      const p=meta.parse(data.meta);
      this.store(a.name,p);this.manager.schedule(a.name,!permitted(p,new Date()));return {};
    }
    if(action==='profiles')return {profiles:Object.fromEntries(this.profiles),protected:this.protected()};
    if(action==='report'&&a){
      const id=a.steamId||a.name;
      const libraries=states.filter(s=>s.name!==a.name&&s.library.length).map(s=>new Set(s.library.map(g=>g.appid)));
      return {common:libraries.length?a.library.filter(g=>libraries.every(set=>set.has(g.appid))).map(g=>g.name):[],
        events:this.db.prepare('SELECT at,kind,detail FROM events WHERE id=? ORDER BY at DESC LIMIT 300').all(id),
        spans:this.db.prepare('SELECT day,local,app FROM spans WHERE id=? ORDER BY day DESC LIMIT 731').all(id),
        weights:states.map(s=>({label:s.label,kb:Math.ceil(Buffer.byteLength(JSON.stringify(s.library))/1024),active:s.gamesPlaying.length,status:s.status,micros:s.refreshMicros}))};
    }
    if(action==='point'||action==='pre-update'){
      const snapshot=await this.runSnapshot();
      writeFileSync(join(this.root,action==='point'?'before-repair.json':'before-update.json'),JSON.stringify(snapshot));
      return {ok:true};
    }
    if(action==='move'){
      const settings=this.manager.backup();
      const profiles=states.flatMap((s,i)=>this.profiles.has(s.name)?[{name:settings.accounts[i].name,meta:this.profiles.get(s.name)}]:[]);
      const measured=this.smart.exportActivity();
      const active=new Set([...Object.keys(measured),...states.map(s=>s.steamId).filter(Boolean)]);
      const spans=this.db.prepare('SELECT * FROM spans ORDER BY day DESC LIMIT 30000').all().filter(r=>active.has(String(r.id)));
      const events=this.db.prepare('SELECT * FROM events ORDER BY at DESC LIMIT 50000').all().filter(r=>active.has(String(r.id)));
      const body=transfer.parse({spans,events,format:'hourforge-move-1',settings,history:measured,profiles});
      return {body,checksum:digest(body)};
    }
    if(action==='preview'||action==='import'){
      const body=transfer.parse(data.file?.body);
      if(digest(body)!==data.file.checksum)throw Error('BACKUP_INVALID');
      const ids=new Set(body.settings.accounts.map(x=>x.name));
      if(body.profiles.some(x=>!ids.has(x.name))||new Set(body.profiles.map(x=>x.name)).size!==body.profiles.length)throw Error('BACKUP_INVALID');
      const preview=this.manager.previewBackup(body.settings);
      if(action==='preview')return preview;
      if(data.confirmed!==true)throw Error('BACKUP_CONFIRM_REQUIRED');
      const point=await this.runSnapshot();
      writeFileSync(join(this.root,'before-import.json'),JSON.stringify(point));
      await this.manager.restoreBackup(body.settings,true);
      this.smart.mergeActivity(body.history);
      this.db.exec('BEGIN');
      try{
        const insertSpan=this.db.prepare('INSERT OR IGNORE INTO spans VALUES(?,?,?,?)');
        for(const r of body.spans)insertSpan.run(r.id,r.day,r.local,r.app);
        const insertEvent=this.db.prepare('INSERT OR IGNORE INTO events VALUES(?,?,?,?)');
        for(const r of body.events)insertEvent.run(r.id,r.at,r.kind,r.detail);
        const insertProfile=this.db.prepare('INSERT OR REPLACE INTO profiles VALUES(?,?)');
        for(const item of body.profiles){
          const i=body.settings.accounts.findIndex(x=>x.name===item.name);
          insertProfile.run(preview.accounts[i].name,JSON.stringify(item.meta));
        }
        this.db.exec('COMMIT');
      }catch(e){this.db.exec('ROLLBACK');throw e;}
      for(const item of body.profiles){
        const i=body.settings.accounts.findIndex(x=>x.name===item.name);
        const target=preview.accounts[i].name;
        this.profiles.set(target,item.meta);
        this.manager.schedule(target,!permitted(item.meta,new Date()));
      }
      return {ok:true};
    }
    if(action==='audit'){
      const basic=await this.smart.action('diagnose');
      const file=join(this.root,'.test-'+randomBytes(6).toString('hex'));
      let write=false,config=false;
      try{writeFileSync(file,'ok',{flag:'wx'});unlinkSync(file);write=true;}catch{}
      try{config=ConfigSchema.safeParse(JSON.parse(readFileSync('config.json','utf8'))).success;}catch{}
      const dns=await lookup('steamcommunity.com').then(()=>true,()=>false);
      const bad:string[]=[];
      if(existsSync('integrity.json')){
        const manifest=JSON.parse(readFileSync('integrity.json','utf8'));
        for(const [path,hash] of Object.entries(manifest)){
          if(!/^(ui|dist|native)\/[\w./-]+$/.test(path)&&!['Start.exe','WebView2Loader.dll'].includes(path)||path.includes('..'))continue;
          try{if(createHash('sha256').update(readFileSync(path)).digest('hex')!==hash)bad.push(path);}catch{bad.push(path);}
        }
      }
      return {basic,write,config,dns,node:process.version,integrity:existsSync('integrity.json')?bad:null};
    }
    throw Error('INVALID_ACTION');
  }
  private async runSnapshot():Promise<unknown>{return this.run({action:'move'});}
}
