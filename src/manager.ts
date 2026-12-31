import { SteamAccount, type AccountState, type ClaimConflictCheck } from "./account.js";
import { AccountSchema, AccountPreferencesSchema, type AppConfig, type AccountConfig } from "./config.js";
import {exportSettings,resolveBackup} from "./backup.js";
import {clearRuntime} from "./runtime-state.js";
import { tokenVault, type TokenStorage } from "./token-vault.js";
import { log } from "./logger.js";
import { writeFileSync, renameSync, appendFileSync, mkdirSync, existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { SamService, runSam } from './sam.js';
import { join } from 'node:path';

export class AccountManager {
  private sam:SamService;
  private accounts: SteamAccount[] = [];
  private lifecycleBusy=new Set<string>();
  private pendingLogins=new Map<string,string>();
  private shuttingDown=false;
  private restoring=false;
  private desktopSteamId:string|null=null;
  private runningAppId=0;
  private online=true;
  constructor(private config: AppConfig, private configPath = "config.json", initializeFile = true) {
    this.sam=new SamService(runSam,Date.now,entry=>{
      mkdirSync(config.settings.dataDirectory,{recursive:true});
      appendFileSync(join(config.settings.dataDirectory,'achievement-actions.jsonl'),JSON.stringify(entry)+'\n');
    });
    for (const account of config.accounts) this.accounts.push(this.createAccount(account));
    if(initializeFile&&!existsSync(this.configPath))this.save();
    log.info({ accounts: this.accounts.length }, "Accounts loaded");
  }
  private createAccount(config: AccountConfig): SteamAccount {
    let account: SteamAccount;
    const claimCheck: ClaimConflictCheck = (steamId, steamName) => {
      for (const other of this.accounts) {
        if (other === account) continue;
        const state = other.getState();
        if (["offline", "skipped", "error"].includes(state.status)) continue;
        if (steamId && steamId === state.steamId) return state.label;
        if (steamName && state.steamAccountName?.toLowerCase() === steamName.toLowerCase()) return state.label;
      }
      return null;
    };
    account = new SteamAccount(config, this.config.settings, claimCheck, id=>id&&id===this.desktopSteamId?this.runningAppId:0);
    account.network(this.online,0);
    return account;
  }
  private save(config: AppConfig = this.config): void {
    try {
      const accounts=config.accounts.map(account=>account.useEnvCredentials
        ? {...account,password:undefined,sharedSecret:undefined}
        : account);
      writeFileSync(this.configPath + ".tmp", JSON.stringify({...config,accounts}, null, 2));
      renameSync(this.configPath + ".tmp", this.configPath);
    } catch { throw new Error('CONFIG_SAVE_FAILED'); }
  }
  // Publish the saved change before yielding. Otherwise a concurrent save for
  // another account could write an older copy of this record back to disk.
  private saveAccount(account: AccountConfig, changes: Partial<AccountConfig>) {
    const next = {...account, ...changes};
    this.save({...this.config, accounts:this.config.accounts.map(item=>item===account?next:item)});
    Object.assign(account, changes);
  }
  private rollbackAccount(account: AccountConfig, previous: AccountConfig) {
    for (const key of Object.keys(account) as (keyof AccountConfig)[]) {
      if (!(key in previous)) delete account[key];
    }
    Object.assign(account, previous);
    this.save();
  }
  private scheduled=new Map<SteamAccount,ReturnType<typeof setTimeout>>();
  private unschedule(account:SteamAccount){
    clearTimeout(this.scheduled.get(account));
    this.scheduled.delete(account);
  }
  schedule(name:string,blocked:boolean){this.find(name).schedule(blocked);}
  async startAll(delay=0): Promise<void> {
    if(this.shuttingDown)throw new Error('APP_SHUTTING_DOWN');
    if(this.restoring)throw new Error('REQUEST_BUSY');
    const enabled=this.accounts.filter(account=>this.config.accounts.find(c=>c.name===account.getState().name)?.enabled);
    if(!delay){await Promise.all(enabled.map(account=>account.start()));return;}
    enabled.forEach((account,i)=>{
      this.unschedule(account);
      const launch=()=>{
        this.scheduled.delete(account);
        const name=account.getState().name;
        if(this.shuttingDown||!this.accounts.includes(account)||this.lifecycleBusy.has(name)||this.pendingLogins.has(name)||
           !this.config.accounts.some(c=>c.name===name&&c.enabled))return;
        void account.start().catch(()=>log.warn('Could not start account'));
      };
      if(i===0)launch();
      else this.scheduled.set(account,setTimeout(launch,delay*i));
    });
  }
  async stopAll(): Promise<void> {
    this.shuttingDown=true;
    for(const account of this.scheduled.keys())this.unschedule(account);
    const results=await Promise.allSettled(this.accounts.map(account=>account.shutdown()));
    if(results.some(result=>result.status==='rejected'))throw new Error('ACCOUNT_SHUTDOWN_FAILED');
  }
  network(up:boolean){this.online=up;this.accounts.forEach((a,i)=>a.network(up,i*2000));}
  getStates(): Readonly<AccountState>[] { return this.accounts.map(account => account.getState()); }
  tokenStorage(name: string): TokenStorage {
    const account = this.accounts.find(item => item.getState().name === name);
    if (!account) throw new Error("ACCOUNT_NOT_FOUND");
    return tokenVault.status(join(this.config.settings.dataDirectory, "tokens", name + ".txt"));
  }
  setTokenProtection(name: string, enabled: boolean, confirmed: boolean): TokenStorage {
    const account = this.find(name);
    const state = account.getState();
    if (state.samBusy || state.authPhase !== "idle" || this.pendingLogins.has(name) ||
        state.status === "connecting" || state.status === "reconnecting") throw new Error("REQUEST_BUSY");
    return tokenVault.migrate(join(this.config.settings.dataDirectory, "tokens", name + ".txt"), enabled, confirmed);
  }
  private find(name: string): SteamAccount {
    if(this.shuttingDown)throw new Error('APP_SHUTTING_DOWN');
    if(this.restoring)throw new Error('REQUEST_BUSY');
    if(this.lifecycleBusy.has(name))throw new Error('REQUEST_BUSY');
    const account = this.accounts.find(item => item.getState().name === name);
    if (!account) throw new Error("ACCOUNT_NOT_FOUND");
    return account;
  }
  addAccount(label: string): string {
    if(this.shuttingDown)throw new Error('APP_SHUTTING_DOWN');
    if(this.restoring)throw new Error('REQUEST_BUSY');
    const parsed = AccountPreferencesSchema.shape.label.parse(label);
    if (this.accounts.length >= 20) throw new Error("ACCOUNT_LIMIT");
    if (this.accounts.some(account => account.getState().label.toLowerCase() === parsed.toLowerCase())) throw new Error("LABEL_EXISTS");
    const config = AccountSchema.parse({ name: "account-" + randomUUID().slice(0, 8), label: parsed, games: ["ALL"], loginMethod: "credentials", farmingMode: "hours" });
    const account = this.createAccount(config);
    this.save({...this.config, accounts:[...this.config.accounts,config]});
    this.config.accounts.push(config);
    this.accounts.push(account);
    void account.start().catch(() => log.warn({ account: config.name }, "Could not start account"));
    return config.name;
  }
  async removeAccount(name:string):Promise<void>{
    const account=this.find(name);
    if(account.getState().samBusy)throw new Error('REQUEST_BUSY');
    this.lifecycleBusy.add(name);
    const index=this.config.accounts.findIndex(item=>item.name===name);
    const config=this.config.accounts[index]!;
    const before=structuredClone(config);
    try{
      const next={...this.config,accounts:this.config.accounts.filter(item=>item.name!==name)};
      this.save(next);
      this.config.accounts=next.accounts;
      await account.logout();
      clearRuntime(this.config.settings.dataDirectory,name);
      this.sam.invalidate(name);
      this.accounts=this.accounts.filter(item=>item!==account);account.removeAllListeners();
    }catch(error){
      if(!this.config.accounts.includes(config)){
        this.config.accounts.splice(index,0,config);
        this.rollbackAccount(config,before);
      }
      throw error;
    }finally{this.lifecycleBusy.delete(name);}
  }
  updatePreferences(name: string, input: unknown): void {
    const preferences = AccountPreferencesSchema.parse(input);
    if (this.accounts.some(account => account.getState().name !== name && account.getState().label.toLowerCase() === preferences.label.toLowerCase())) throw new Error("LABEL_EXISTS");
    this.find(name).setPreferences(preferences, next => {
      this.save({...this.config, accounts:this.config.accounts.map(account=>account.name===name?next:account)});
    });
  }
  async lookupProfile(name: string, profile: string) { return this.find(name).lookupProfile(profile); }
  async login(name:string,input:unknown){
    const account=this.find(name);
    const data=input as Record<string,unknown>;
    if(data.method!=='credentials'&&data.method!=='qr')throw new Error('INVALID_SETTINGS');
    if(data.method==='credentials'){
      if(typeof data.accountName!=='string'||!data.accountName.trim()||data.accountName.length>64||/[\x00-\x1f]/.test(data.accountName)||typeof data.password!=='string'||!data.password||data.password.length>256)throw new Error('AUTH_INVALID_INPUT');
      const normalized=data.accountName.trim().toLowerCase();
      const configured=this.config.accounts.some(item=>item.name!==name&&item.accountName?.toLowerCase()===normalized);
      const starting=[...this.pendingLogins].some(([other,user])=>other!==name&&user===normalized);
      const authenticating=this.accounts.some(other=>other!==account&&other.pendingLoginName?.toLowerCase()===normalized);
      if(configured||starting||authenticating)throw new Error('ACCOUNT_LOGIN_EXISTS');
      this.pendingLogins.set(name,normalized);
    }
    try{account.assertCanLogin();this.unschedule(account);}catch(error){this.pendingLogins.delete(name);throw error;}
    this.lifecycleBusy.add(name);
    const config=this.config.accounts.find(item=>item.name===name)!;
    try{
      const credentials=data.method==='credentials'
        ? {accountName:(data.accountName as string).trim(),password:data.password as string}
        : undefined;
      await account.beginLogin(data.method,credentials,(settings,saveToken)=>{
        const resolved=settings.accountName?.toLowerCase();
        if(resolved&&this.config.accounts.some(a=>a!==config&&a.accountName?.toLowerCase()===resolved))throw new Error('ACCOUNT_LOGIN_EXISTS');
        const before=structuredClone(config);
        this.saveAccount(config,settings);
        try{saveToken();}catch(error){
          this.rollbackAccount(config,before);
          if(error instanceof Error && error.message === "TOKEN_UNAVAILABLE") throw error;
          throw new Error('CONFIG_SAVE_FAILED');
        }
      });
    }finally{this.pendingLogins.delete(name);this.lifecycleBusy.delete(name);}
  }
  async guard(name:string,code:unknown){if(typeof code!=='string'||! /^[a-zA-Z0-9]{5,8}$/.test(code))throw new Error('AUTH_GUARD_INVALID');await this.find(name).submitGuardCode(code);}
  async addGame(name:string,appid:number){await this.find(name).addGame(appid,next=>{
    this.save({...this.config,accounts:this.config.accounts.map(account=>account.name===name?next:account)});
  });}
  backup(){return exportSettings(this.config.accounts);}
  previewBackup(input:unknown){
    const entries=this.checkedBackup(input);
    const accounts=entries.map(item=>({
      name:item.name, label:item.label??this.config.accounts.find(a=>a.name===item.name)?.label??item.name,
      exists:this.config.accounts.some(a=>a.name===item.name),
      games:item.games.length, allGames:item.games.includes('ALL'), priorities:item.priorityGames.length,
      manualGames:item.manualGames.length, goals:Object.keys(item.hourGoals).length,
      rotationMinutes:item.rotationMinutes, balancedRotation:item.balancedRotation, manualPaused:item.manualPaused, mode:item.farmingMode
    }));
    return {accounts,count:accounts.length};
  }
  private checkedBackup(input:unknown){
    const entries=resolveBackup(input,this.config.accounts);
    const combined=new Map(this.config.accounts.map(a=>[a.name,a.label??a.name]));
    for (const entry of entries) combined.set(entry.name, entry.label??combined.get(entry.name)??entry.name);
    if(combined.size>20)throw new Error('ACCOUNT_LIMIT');
    if(new Set([...combined.keys()].map(id=>id.toLowerCase())).size!==combined.size)throw new Error('BACKUP_INVALID');
    if(new Set([...combined.values()].map(label=>label.toLowerCase())).size!==combined.size)throw new Error('LABEL_EXISTS');
    return entries;
  }
  async restoreBackup(input:unknown,confirmed:boolean){
    if(!confirmed)throw new Error('BACKUP_CONFIRM_REQUIRED');if(this.shuttingDown)throw new Error('APP_SHUTTING_DOWN');
    if(this.restoring)throw new Error('REQUEST_BUSY');
    const entries=this.checkedBackup(input);
    const targets=new Set(entries.map(a=>a.name));
    if(this.accounts.some(a=>targets.has(a.getState().name)&&a.getState().samBusy))throw new Error('REQUEST_BUSY');
    if(this.lifecycleBusy.size||this.pendingLogins.size||this.accounts.some(a=>targets.has(a.getState().name)&&!['offline','error','skipped'].includes(a.getState().status)))throw new Error('BACKUP_DISCONNECT_REQUIRED');
    const accounts=this.config.accounts.map(item=>{const entry=entries.find(a=>a.name===item.name);return entry?AccountSchema.parse({...item,...entry,label:entry.label??item.label}):item;});
    for(const entry of entries)if(!accounts.some(a=>a.name===entry.name))accounts.push(AccountSchema.parse({...entry,enabled:false,loginMethod:'credentials'}));
    const next={...this.config,accounts};
    this.restoring=true;
    try{
      this.save(next);
      const replaced=this.accounts.filter(a=>targets.has(a.getState().name));
      for(const old of replaced)await old.stop({preservePause:true});
      const updated=accounts.map(item=>targets.has(item.name)?this.createAccount(item):this.accounts.find(a=>a.getState().name===item.name)!);
      for(const old of replaced){this.sam.invalidate(old.getState().name);old.removeAllListeners();}
      this.config.accounts=accounts;
      this.accounts=updated;
    }catch(error){try{this.save(this.config);}catch{throw new Error('CONFIG_SAVE_FAILED');}throw error;}
    finally{this.restoring=false;}
  }
  setGoals(name:string,ids:number[],minutes:number|null){
    this.find(name).setGoals(ids,minutes,next=>this.save({...this.config,accounts:this.config.accounts.map(item=>item.name===name?next:item)}));
  }
  setGoal(name:string,appid:number,minutes:number|null,dailyMinutes?:number){this.find(name).setGoal(appid,minutes,next=>this.save({...this.config,accounts:this.config.accounts.map(item=>item.name===name?next:item)}),dailyMinutes);}
  applyProfile(name:string,profile:unknown){
    this.find(name).applyProfile(profile,next=>this.save({...this.config,accounts:this.config.accounts.map(item=>item.name===name?next:item)}));
  }
  localGame(userId:number,appId:number){
    const steamId=(76561197960265728n+BigInt(userId)).toString();
    this.desktopSteamId=userId>0?steamId:null;
    this.runningAppId=appId;
    for(const account of this.accounts)account.localGameChanged(userId>0&&account.getState().steamId===steamId?appId:0);
  }
  async achievements(name:string,appid:number){
    const account=this.find(name);
    if(process.platform!=='win32')return account.achievementsFor(appid);
    try{return await account.desktopAchievements(appid,steamId=>this.sam.inspect(steamId,appid));}catch(error){
      const code=error instanceof Error?error.message:'';
      if(!['SAM_STEAM_OFFLINE','SAM_UNAVAILABLE','SAM_ACCOUNT_MISMATCH'].includes(code))throw error;
      try{return await account.achievementsFor(appid);}catch{throw error;}
    }
  }
  async previewAchievements(name:string,appid:number){return this.find(name).desktopAchievements(appid,steamId=>this.sam.preview(name,steamId,appid));}
  async completeAchievements(name:string,appid:number,nonce:string,confirmed:boolean,ids?:string[]){return this.find(name).desktopAchievements(appid,steamId=>this.sam.complete(name,steamId,appid,nonce,confirmed,ids));}
  async control(name: string, action: string): Promise<void> {
    if(this.shuttingDown)throw new Error('APP_SHUTTING_DOWN');
    if(this.restoring)throw new Error('REQUEST_BUSY');
    if (name === "*") {
      if (!["pause", "resume"].includes(action)) throw new Error("INVALID_ACTION");
      if (this.lifecycleBusy.size) throw new Error("REQUEST_BUSY");
      const paused=action==='pause';
      this.save({...this.config,accounts:this.config.accounts.map(item=>({...item,manualPaused:paused}))});
      for (const account of this.accounts) paused ? account.pause() : account.resume();
      return;
    }
    const account = this.find(name);
    const config = this.config.accounts.find(item => item.name === name)!;
    const lifecycleAction=['stop','logout','start'].includes(action);
    const before=lifecycleAction?structuredClone(config):null;
    if(lifecycleAction){
      this.unschedule(account);
      if(account.getState().samBusy)throw new Error('REQUEST_BUSY');
      this.sam.invalidate(name);
      this.lifecycleBusy.add(name);
    }
    try{
    switch (action) {
      case "pause": this.save({...this.config,accounts:this.config.accounts.map(item=>item.name===name?{...item,manualPaused:true}:item)});account.pause(); break;
      case "resume": this.save({...this.config,accounts:this.config.accounts.map(item=>item.name===name?{...item,manualPaused:false}:item)});account.resume(); break;
      case "next": account.nextBatch(); break;
      case "refreshCards": await account.checkCards(); break;
      case "refreshLibrary": await account.refreshLibrary(); break;
      case "stop":
        this.saveAccount(config,{enabled:false});
        await account.stop({preservePause:true});break;
      case "logout":
        this.saveAccount(config,{enabled:false,password:undefined,sharedSecret:undefined,accountName:undefined,useEnvCredentials:undefined,loginMethod:'credentials'});
        await account.logout();break;
      case "start":
        if(!['offline','error','skipped'].includes(account.getState().status))return;
        this.saveAccount(config,{enabled:true});
        await account.stop({preservePause:true});
        void account.start().catch(() => log.warn({ account: name }, "Could not start account")); break;
      case "hours": case "cards": case "fixed":
        this.save({...this.config,accounts:this.config.accounts.map(item=>item.name===name?{...item,farmingMode:action}:item)});
        account.setMode(action); break;
      default: throw new Error("INVALID_ACTION");
    }
    }catch(error){
      if(before)this.rollbackAccount(config,before);
      throw error;
    }finally{if(lifecycleAction)this.lifecycleBusy.delete(name);}
  }
  onStateChange(handler: (state: AccountState) => void): void { for (const account of this.accounts) account.on("stateChange", handler); }
  get count(): number { return this.accounts.length; }
}
