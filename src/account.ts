import SteamUser from "steam-user";
import {readRuntime,saveRuntime} from "./runtime-state.js";
import { readProfile, saveProfile, clearProfile, safeAvatar, safeVanity } from './profile-cache.js';
import { gameRotation, MAX_SIMULTANEOUS_GAMES } from "./all-games.js";
import QRCode from "qrcode";
import { resolveProfile } from "./profiles.js";
import { readAchievements } from "./achievements.js";
import { readCardQueue, type CardGame } from "./cards.js";
import { EventEmitter } from "events";
import { join } from "path";
import type { AccountConfig, AccountPreferences, AppConfig } from "./config.js";
import {
  authenticate,
  clearSavedToken,
  QRLoginTimeoutError,
  readSavedToken,
  persistToken,
  loginError,
  type AuthChallenge,
  type AuthResult,
} from "./auth.js";
import { log as rootLog } from "./logger.js";

export type AccountStatus =
  | "offline"
  | "connecting"
  | "online"
  | "farming"
  | "paused"
  | "reconnecting"
  | "rate_limited"
  | "skipped"
  | "error";

// Three missed five-minute checks invalidate a comparison. Cached totals can
// still be shown and used for goals, but are never treated as fresh samples.
const PLAYTIME_MAX_AGE = 15 * 60_000;
const TOKEN_ERROR = "TOKEN_UNAVAILABLE";

export interface LibraryGame {
  appid: number;
  name: string;
  playtimeMinutes: number;
  playtimeKnown?: boolean;
  genre?:string;
  waitReason: "active" | "paused" | "offline" | "goal" | "cards" | "full" | "unselected" | "group";
  /** One-based queue position, including the current group. */
  waitGroup?: number;
  playtimeDeltaMinutes: number | null;
  /** Unix milliseconds at the second successful measurement. */
  measuredAt: number | null;
}

export function orderedGames(ids:number[], order:number[]) {
  if(!order?.length)return ids;
  const remaining=new Set(ids);
  const sorted=order.filter(id=>remaining.delete(id));
  return sorted.concat([...remaining]);
}

export interface AccountState {
  gameOrder:number[];
  goalPace:Record<string,number>;
  hasCustomProfile:boolean;
  refreshMicros?:number;
  sessionUntil?:number;
  schedulePaused?:boolean;
  pauseReason:'manual'|'local'|'steam'|null;
  playingAppId:number|null;
  name: string;
  label: string;
  enabled: boolean;
  priorityGames: number[];
  rotationMinutes: number;
  balancedRotation: boolean;
  qrCode: string | null;
  qrExpiresAt: number | null;
  libraryRefreshing: boolean;
  libraryCheckedAt: number | null;
  libraryError: string | null;
  steamAccountName: string | null;
  status: AccountStatus;
  steamId: string | null;
  gamesPlaying: (number | string)[];
  isPaused: boolean;
  lastError: string | null;
  connectedSince: Date | null;
  mode: "hours" | "cards" | "fixed";
  manualPaused: boolean;
  library: LibraryGame[];
  cardStatus: "waiting" | "checking" | "ready" | "error";
  cardQueue: CardGame[];
  cardCheckedAt: number | null;
  cardError: string | null;
  batchIndex: number;
  batchCount: number;
  nextBatchAt: number | null;
  lastReportedAt: number | null;
  queue: number[][];
  nextGames: number[];
  manualGames: number[];
  achievements: Record<number,{unlocked:number;total:number;checkedAt:number}>;
  samBusy: boolean;
  avatarUrl: string | null;
  displayName: string | null;
  vanityUrl: string | null;
  loginMethod: 'credentials'|'qr';
  needsSignIn?: boolean;
  authPhase: 'idle'|'credentials'|'qr'|'guard'|'steam';
  authChallenge: AuthChallenge|null;
  authError: string|null;
  eligibleGameCount:number;
  completedGoalIds:number[];
  eligiblePriorityCount:number;
  eligibleCardQueue:CardGame[];
  hourGoals:Record<string,number>;
  events:{at:number;kind:string;detail:string}[];
  runtimeError:string|null;
  cardSessionDrops:number;
  cardStartedAt:number|null;
}

export type ClaimConflictCheck = (
  steamId: string | null,
  steamAccountName: string | null,
) => string | null;

type LoginAttempt = {
  method: AccountConfig['loginMethod'];
  credentials?: {accountName:string; password:string};
  commit?: (settings:Partial<AccountConfig>,saveToken:()=>void)=>void;
};

export class SteamAccount extends EventEmitter {
  private client: SteamUser;
  private log: ReturnType<typeof rootLog.child>;
  private state: AccountState;
  private settings: AppConfig["settings"];
  private config: AccountConfig;
  private claimCheck?: ClaimConflictCheck;

  private lastLogOnTime = 0;
  private isAuthenticating = false;
  private wasSkipped = false;
  private rateLimitedUntil = 0;
  private backoffMs = 5_000;
  private logOnTimer: ReturnType<typeof setInterval> | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private allGames: number[] = [];
  private ownershipReady = false;
  private libraryRefreshTask: Promise<void> | null = null;
  private libraryTimer: ReturnType<typeof setInterval> | null = null;
  private lastLibraryAttempt = 0;
  private sampledAt: number | null = null;
  private playtimeSamples = new Map<number, number>();
  private batchIndex = 0;
  private rotatingOrder: number[] = [];
  private batchStartedAt = 0;
  private rotationTimer: ReturnType<typeof setTimeout> | null = null;
  private suspendedAt:number|null=null;
  private savedRemainingMs:number|null=null;
  private checkpointTimer:ReturnType<typeof setInterval>|null=null;
  private lastSnapshot?:{group:number;cursorAppid?:number;remainingMs:number;manualPaused:boolean;events:AccountState['events']};
  private steamBlocked = false;
  private localGame=0;
  private otherGame=0;
  private webCookies: string[] = [];
  private scanningCards = false;
  private lastCardAttempt = 0;
  private stopped = false;
  private shuttingDown = false;
  private started = false;
  private authAbort: AbortController | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionGeneration = 0;
  private loginPromise:Promise<void>|null=null;
  private loginAttempt:LoginAttempt|null=null;
  private guardSubmit:((code:string)=>Promise<void>)|null=null;
  private guardBusy=false;
  private samFinishedAt=0;
  private lastCardCounts=new Map<number,number>();
  private currentCardAppid:number|null=null;
  private completedGoals=new Set<number>();
  private achievementsPending = new Map<number,Promise<unknown>>();

  private static readonly MAX_BACKOFF_MS = 600_000;

  constructor(
    config: AccountConfig,
    settings: AppConfig["settings"],
    claimCheck?: ClaimConflictCheck,
    private readonly currentGame?:(steamId:string|null)=>number,
  ) {
    super();
    this.config = config;
    this.settings = settings;
    this.claimCheck = claimCheck;
    this.log = rootLog.child({ account: config.name });

    const tokenPath = join(settings.dataDirectory, "tokens", `${config.name}.txt`);
    let saved: AuthResult | null = null;
    let tokenError = false;
    try { saved = readSavedToken(tokenPath); }
    catch { tokenError = true; }

    this.client = new SteamUser({
      machineIdType: SteamUser.EMachineIDType.PersistentRandom,
      dataDirectory: `${settings.dataDirectory}/steam/${config.name}`,
      enablePicsCache: true,
      renewRefreshTokens: true,
      // A second retry loop bypasses network and rate-limit delays.
      autoRelogin: false,
    });

    this.state = {
      name: config.name,
      label: config.label ?? config.name,
      enabled: config.enabled,
      priorityGames: [...config.priorityGames],
      rotationMinutes: config.rotationMinutes,
      balancedRotation: config.balancedRotation,
      gameOrder:[...(config.gameOrder??[])],goalPace:{...config.goalPace},hasCustomProfile:!!config.customProfile,
      pauseReason:null,playingAppId:null,
      qrCode: null,
      qrExpiresAt: null,
      libraryRefreshing: false,
      libraryCheckedAt: null,
      libraryError: null,
      steamAccountName: saved?.accountName ?? null,
      needsSignIn: !tokenError && !saved && !config.password,
      status: tokenError ? "error" : "offline",
      steamId: null,
      gamesPlaying: config.games.includes("ALL") ? [] : config.games.slice(0, MAX_SIMULTANEOUS_GAMES),
      isPaused: false,
      lastError: tokenError ? TOKEN_ERROR : null,
      connectedSince: null,
      mode: config.farmingMode,
      manualPaused: config.manualPaused,
      hourGoals:{...config.hourGoals},eligibleGameCount:0,completedGoalIds:[],eligiblePriorityCount:0,eligibleCardQueue:[],events:[],runtimeError:null,
      library: [],
      cardStatus: "waiting",
      cardQueue: [],
      cardCheckedAt: null,
      cardError: null,
      batchIndex: 0,
      batchCount: 0,
      nextBatchAt: null,
      lastReportedAt: null,
      queue: [], nextGames: [], manualGames: config.manualGames.map(game=>game.appid), achievements: {}, samBusy:false,avatarUrl:null,displayName:null,vanityUrl:null,
      loginMethod:config.loginMethod,authPhase:'idle',authChallenge:null,authError:tokenError ? TOKEN_ERROR : null,
      cardSessionDrops:0,cardStartedAt:null,
    };

    if(saved?.refreshToken)this.expiry(saved.refreshToken);
    const savedRuntime=readRuntime(settings.dataDirectory,config.name);
    if(savedRuntime){this.batchIndex=savedRuntime.group;this.savedRemainingMs=Math.min(savedRuntime.remainingMs,this.state.rotationMinutes*60000);this.state.events=savedRuntime.events;}
    if (config.balancedRotation && savedRuntime?.cursorAppid) this.rotatingOrder = [savedRuntime.cursorAppid];
    this.state.isPaused=this.state.manualPaused;
    Object.assign(this.state,readProfile(settings.dataDirectory,config.name));
    this.client.on('vanityURL',(value:string)=>{if(!this.stopped){this.state.vanityUrl=safeVanity(value);this.cacheProfile();}});
    this.bindEvents();
  }

  getState(): Readonly<AccountState> {
    if (this.sampledAt !== null && !this.samplesFresh(Date.now())) this.resetSamples();
    this.state.pauseReason=this.state.manualPaused?'manual':this.localGame?'local':this.steamBlocked?'steam':null;
    this.state.playingAppId=this.localGame||this.otherGame||null;
    return this.state;
  }

  get pendingLoginName(): string | undefined {
    return this.loginAttempt?.credentials?.accountName;
  }

  assertCanLogin(){
    if(this.state.samBusy)throw new Error('REQUEST_BUSY');
    if(Date.now()<this.rateLimitedUntil)throw new Error('AUTH_RATE_LIMIT');
    if(this.state.connectedSince&&['farming','paused','online'].includes(this.state.status))throw new Error('ACCOUNT_ALREADY_CONNECTED');
  }
  async beginLogin(method:LoginAttempt['method'],credentials?:LoginAttempt['credentials'],commit?:LoginAttempt['commit']):Promise<void>{
    this.assertCanLogin();
    await this.stop();
    this.loginAttempt={method,credentials,commit};
    this.state.loginMethod=method;this.state.authError=null;this.state.lastError=null;
    void this.start().catch(()=>{this.state.authError='AUTH_UNAVAILABLE';});
  }

  async submitGuardCode(code:string):Promise<void>{
    if(Date.now()<this.rateLimitedUntil)throw new Error('AUTH_RATE_LIMIT');
    if(this.state.authPhase!=='guard'||!this.guardSubmit)throw new Error('AUTH_EXPIRED');
    if(this.guardBusy)throw new Error('REQUEST_BUSY');
    this.guardBusy=true;
    try{await this.guardSubmit(code);this.state.authError=null;}catch(error){
      const reason=loginError(error);
      if(reason==='AUTH_RATE_LIMIT'){this.rateLimitedUntil=Date.now()+31*60_000;this.state.authError=reason;}
      throw new Error(reason);
    }finally{this.guardBusy=false;}
  }

  setPreferences(preferences: AccountPreferences, persist?: (next: AccountConfig) => void): void {
    const priorities = [...new Set(preferences.priorityGames)];
    if (priorities.some(id => !this.state.library.some(game => game.appid === id))) throw new Error("PRIORITY_NOT_OWNED");
    const balancedRotation = preferences.balancedRotation ?? this.config.balancedRotation;
    const switched = balancedRotation !== this.config.balancedRotation;
    const pinsChanged = JSON.stringify(priorities) !== JSON.stringify(this.config.priorityGames);
    const reordered = preferences.gameOrder !== undefined;
    if(reordered){
      const owned=new Set(this.state.library.map(game=>game.appid));
      if(preferences.gameOrder!.some(id=>!owned.has(id)))throw new Error("PRIORITY_NOT_OWNED");
    }
    const reset = reordered || switched || (!balancedRotation && pinsChanged) || preferences.rotationMinutes !== this.config.rotationMinutes;
    const changes = { ...preferences, priorityGames: priorities, balancedRotation, gameOrder:[...new Set(preferences.gameOrder??this.state.gameOrder)] };
    persist?.({...this.config, ...changes});
    Object.assign(this.config, changes);
    this.state.priorityGames = priorities;
    this.state.rotationMinutes = preferences.rotationMinutes;
    this.state.balancedRotation = balancedRotation;
    this.state.gameOrder=changes.gameOrder;
    if (switched||reordered) this.rotatingOrder = [];
    this.state.label = preferences.label;
    if(reset){this.batchIndex=0;this.batchStartedAt=Date.now();this.suspendedAt=this.state.isPaused?Date.now():null;this.savedRemainingMs=null;}
    this.refreshGames();this.checkpoint();
  }

  private licensedGames(): {appid:number;name:string}[] {
    if(!this.ownershipReady)return [];
    try{return this.client.getOwnedApps().flatMap(appid=>{
      const common=this.client.picsCache.apps[appid]?.appinfo?.common;
      if(!Number.isSafeInteger(appid)||appid<1||appid>2147483647||!['game','application','demo','mod'].includes(String(common?.type).toLowerCase()))return [];
      return [{appid,name:typeof common?.name==='string'&&common.name.trim()?common.name:`App ${appid}`}];
    });}catch{return [];}
  }

  async refreshLibrary(): Promise<void> {
    if (!this.state.steamId || this.stopped) throw new Error("ACCOUNT_OFFLINE");
    if(this.libraryRefreshTask)return this.libraryRefreshTask;
    const generation=this.sessionGeneration;
    this.state.libraryRefreshing=true;this.state.libraryError=null;this.lastLibraryAttempt=Date.now();
    const task=this.loadLibrary(generation).finally(()=>{
      if(this.libraryRefreshTask===task){this.libraryRefreshTask=null;this.state.libraryRefreshing=false;}
    });
    this.libraryRefreshTask=task;return task;
  }

  private samplesFresh(now: number): boolean {
    return this.sampledAt !== null && now >= this.sampledAt && now - this.sampledAt < PLAYTIME_MAX_AGE;
  }

  private resetSamples(): void {
    if (this.sampledAt === null) return;
    this.sampledAt = null;
    this.playtimeSamples.clear();
    this.state.library = this.state.library.map(game => game.measuredAt == null ? game
      : { ...game, playtimeDeltaMinutes: null, measuredAt: null });
  }

  private async loadLibrary(generation:number):Promise<void>{
    try {
      let apps:SteamUser.UserOwnedApps['apps']=[],profileFailed=false;
      try{apps=(await this.client.getUserOwnedApps(this.state.steamId!, { includePlayedFreeGames: true, includeFreeSub: true, skipUnvettedApps: false } as SteamUser.GetUserOwnedAppsOptions)).apps;}
      catch(error){profileFailed=true;if(!this.licensedGames().length)throw error;}
      if(this.stopped||generation!==this.sessionGeneration)return;
      const licensed=this.licensedGames(),previous=new Map(this.state.library.map(game=>[game.appid,game]));
      const configured=this.config.games.filter((game):game is number=>typeof game==='number');
      this.allGames=[...new Set([...configured,...[...apps.map(game=>game.appid),...licensed.map(game=>game.appid)].sort((a,b)=>a-b),...this.config.manualGames.map(game=>game.appid)])].filter(id=>id>0);
      const info=new Map(apps.map(game=>[game.appid,game])),licenseNames=new Map(licensed.map(game=>[game.appid,game.name]));
      const names:Record<number,string>={730:'Counter-Strike 2',271590:'Grand Theft Auto V Legacy',1174180:'Red Dead Redemption 2',218:'Source SDK Base 2007'};
      const now = Date.now();
      const timely = !profileFailed && now >= this.lastLibraryAttempt && now - this.lastLibraryAttempt < PLAYTIME_MAX_AGE;
      const canCompare = timely && this.samplesFresh(now);
      const samples = new Map<number, number>();
      const manualNames = new Map(this.config.manualGames.map(game => [game.appid, game.name]));
      this.state.library = this.allGames.map(appid => {
        const app = info.get(appid);
        const raw = app?.playtime_forever;
        const minutes = typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 0 ? raw : null;
        if (timely && minutes !== null) samples.set(appid, minutes);
        const baseline = canCompare ? this.playtimeSamples.get(appid) : undefined;
        const delta = minutes !== null && baseline !== undefined && minutes >= baseline ? minutes - baseline : null;
        const old = previous.get(appid);
        return {
          appid,
          name: names[appid] || app?.name || licenseNames.get(appid) || manualNames.get(appid) || old?.name || `App ${appid}`,
          genre:String((this.client.picsCache?.apps?.[appid]?.appinfo?.common as any)?.primary_genre??''),
          playtimeKnown: minutes!==null,
          playtimeMinutes: minutes ?? old?.playtimeMinutes ?? 0,
          playtimeDeltaMinutes: delta, measuredAt: delta === null ? null : now,
          waitReason: "offline"
        };
      });
      this.playtimeSamples = samples;
      this.sampledAt = samples.size ? now : null;
      this.state.priorityGames=this.config.priorityGames.filter(id=>this.allGames.includes(id));
      this.state.libraryCheckedAt=now;this.state.libraryError=profileFailed?'LIBRARY_PLAYTIME_UNAVAILABLE':null;
      if(!this.batchStartedAt){this.batchStartedAt=Date.now()-(this.state.rotationMinutes*60000-(this.savedRemainingMs??this.state.rotationMinutes*60000));this.suspendedAt=Date.now();this.savedRemainingMs=null;}
      // Refreshing metadata must not restart the playtime rotation clock.
      this.record('library',String(this.allGames.length));this.refreshGames();this.log.info({totalGames:this.allGames.length},'Library refreshed');
    } catch (error) {
      if (!this.stopped && generation === this.sessionGeneration) {
        this.state.libraryError = 'LIBRARY_UNAVAILABLE';
        this.resetSamples();
      }
      throw error;
    }
  }

  async addGame(appid:number,persist?:(next:AccountConfig)=>void):Promise<void> {
    if(!this.state.connectedSince||this.stopped)throw new Error('ACCOUNT_OFFLINE');
    if(this.allGames.includes(appid))throw new Error('GAME_EXISTS');
    if(this.config.manualGames.length>=500)throw new Error('GAME_LIMIT');
    const generation=this.sessionGeneration;
    let info;
    try{info=await this.client.getProductInfo([appid],[],true);}catch{throw new Error('GAME_NOT_FOUND');}
    if(this.stopped||generation!==this.sessionGeneration)throw new Error('ACCOUNT_OFFLINE');
    const name=(info.apps[appid]?.appinfo as any)?.common?.name;
    if(typeof name!=='string'||!name.trim())throw new Error('GAME_NOT_FOUND');
    if(this.allGames.includes(appid))throw new Error('GAME_EXISTS');
    if(this.config.manualGames.length>=500)throw new Error('GAME_LIMIT');
    const game={appid,name:name.slice(0,200)};
    persist?.({...this.config,manualGames:[...this.config.manualGames,game]});
    this.config.manualGames.push(game);this.state.manualGames.push(appid);this.allGames.push(appid);
    this.state.library = [...this.state.library, { ...game, playtimeMinutes: 0,
      playtimeDeltaMinutes: null, measuredAt: null, waitReason: "offline" }];
    this.refreshGames();
  }

  async achievementsFor(appid:number) {
    if(!this.state.steamId||this.stopped||!this.state.library.some(game=>game.appid===appid))throw new Error('ACCOUNT_OFFLINE');
    const cached=this.state.achievements[appid];
    if(cached&&Date.now()-cached.checkedAt<10*60_000)return cached;
    const existing=this.achievementsPending.get(appid);if(existing)return existing;
    if(this.achievementsPending.size>=2)throw new Error('REQUEST_BUSY');
    const generation=this.sessionGeneration;
    const task=readAchievements(this.state.steamId,appid,this.webCookies).then(value=>{
      if(!this.stopped&&generation===this.sessionGeneration)this.state.achievements[appid]=value;
      return value;
    }).finally(()=>{if(this.achievementsPending.get(appid)===task)this.achievementsPending.delete(appid);});
    this.achievementsPending.set(appid,task);return task;
  }

  async desktopAchievements<T extends {unlocked:number;total:number}>(appid:number,operation:(steamId:string)=>Promise<T>):Promise<T>{
    if(!this.state.steamId||!this.state.connectedSince||this.stopped)throw new Error('ACCOUNT_OFFLINE');
    if(!this.state.library.some(game=>game.appid===appid))throw new Error('SAM_NOT_OWNED');
    if(this.state.samBusy)throw new Error('REQUEST_BUSY');
    this.state.samBusy=true;
    try{
    if(this.steamBlocked&&Date.now()-this.samFinishedAt<3000){const until=Date.now()+3000;while(this.steamBlocked&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,100));}
    if(this.steamBlocked||this.localGame)throw new Error('SAM_GAME_RUNNING');
    const steamId=this.state.steamId,wasStarted=this.started;
    let cleanupRelease=()=>{};
    try{
      // Resolve timeout as a value: stop() may still be pending when it fires.
      const disconnected=this.client.steamID?new Promise<Error|null>(resolve=>{
        const done=()=>{cleanupRelease();resolve(null);};
        const timer=setTimeout(()=>{cleanupRelease();resolve(new Error('SAM_SESSION_RELEASE_FAILED'));},8000);
        cleanupRelease=()=>{clearTimeout(timer);this.client.removeListener('disconnected',done);};
        this.client.once('disconnected',done);
      }):Promise.resolve(null);
      await this.stop({preservePause:true});
      const releaseError=await disconnected;if(releaseError)throw releaseError;
      const result=await operation(steamId);
      this.state.achievements[appid]={unlocked:result.unlocked,total:result.total,checkedAt:Date.now()};
      return result;
    }finally{
      cleanupRelease();
      this.state.lastReportedAt=null;
      this.samFinishedAt=Date.now();
      this.state.isPaused=!!this.state.schedulePaused||this.state.manualPaused||this.steamBlocked||!!this.localGame;
      if(wasStarted&&!this.shuttingDown){await this.start();const until=Date.now()+10000;while(!this.state.connectedSince&&this.state.status==='connecting'&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,100));}
    }
    }finally{this.state.samBusy=false;this.refreshGames();}
  }

  async logout():Promise<void> {
    await this.stop();
    delete this.state.sessionUntil;
    clearSavedToken(this.config.name,this.settings.dataDirectory);
    this.state.needsSignIn=true;
    this.config.password=undefined;this.config.sharedSecret=undefined;this.config.accountName=undefined;this.config.loginMethod='credentials';this.state.loginMethod='credentials';
    this.config.useEnvCredentials=undefined;
    this.resetProfile();
  }

  private resetProfile(): void {
    this.resetSamples();
    this.rotatingOrder = [];
    this.state.steamId=null;this.state.steamAccountName=null;this.state.gamesPlaying=[];
    this.allGames=[];this.state.library=[];this.state.libraryCheckedAt=null;this.state.libraryError=null;
    this.state.eligibleCardQueue=[];this.state.eligibleGameCount=0;this.state.eligiblePriorityCount=0;
    this.state.completedGoalIds=[];this.completedGoals.clear();
    this.state.priorityGames=[...this.config.priorityGames];
    this.batchIndex=0;this.batchStartedAt=0;this.savedRemainingMs=null;this.suspendedAt=Date.now();
    this.state.cardQueue=[];this.state.cardCheckedAt=null;this.state.cardStatus='waiting';this.state.cardError=null;
    this.lastCardCounts.clear();this.state.cardSessionDrops=0;this.state.cardStartedAt=null;this.currentCardAppid=null;
    this.state.achievements={};this.state.lastError=null;this.state.lastReportedAt=null;
    this.state.queue=[];this.state.nextGames=[];this.state.nextBatchAt=null;
    this.state.batchCount=0;this.state.batchIndex=0;
    this.state.avatarUrl=null;this.state.displayName=null;this.state.vanityUrl=null;
    clearProfile(this.settings.dataDirectory,this.config.name);
    this.checkpoint();
  }

  async lookupProfile(profile: string) {
    if (!this.state.connectedSince || this.stopped) throw new Error("ACCOUNT_OFFLINE");
    const steamId = await resolveProfile(profile);
    let library;
    try { library = await this.client.getUserOwnedApps(steamId, { includePlayedFreeGames: true, includeFreeSub: true, skipUnvettedApps: false } as SteamUser.GetUserOwnedAppsOptions); }
    catch { throw new Error("PROFILE_PRIVATE"); }
    if (!library.apps?.length) throw new Error("PROFILE_PRIVATE");
    return { steamId, games: library.apps.map(game => ({ appid: game.appid, name: game.name || `App ${game.appid}`, playtimeMinutes: game.playtime_forever ?? 0, owned: this.allGames.includes(game.appid) })) };
  }

  applyProfile(profile:unknown, persist:(next: AccountConfig)=>void) {
    if (this.state.samBusy)throw new Error('REQUEST_BUSY');
    const {priorityGames,gameOrder,rotationMinutes,farmingMode,balancedRotation}=this.config;
    const settings={priorityGames:[...priorityGames],gameOrder:[...(gameOrder??[])],rotationMinutes,farmingMode,balancedRotation};
    if(profile==='save'){
      persist({...this.config,customProfile:settings});
      this.config.customProfile=settings;
      this.state.hasCustomProfile=true;
      return;
    }
    if(profile==='custom'){
      if(!this.config.customProfile)throw new Error('INVALID_SETTINGS');
      Object.assign(settings,this.config.customProfile);
    }else{
      if(!['hours','cards','balanced','selected'].includes(String(profile))||typeof profile!=='string')throw new Error('INVALID_SETTINGS');
      settings.balancedRotation=profile==='balanced';
      settings.farmingMode=profile==='selected'?'fixed':profile==='cards'?'cards':'hours';
    }
    const owned=new Set(this.state.library.map(g=>g.appid));
    if(settings.priorityGames.some(id=>!owned.has(id)))throw new Error('PRIORITY_NOT_OWNED');
    persist({...this.config,...settings});
    Object.assign(this.config,settings);
    this.state.gameOrder=[...settings.gameOrder];
    this.state.priorityGames=[...settings.priorityGames];
    this.state.rotationMinutes=settings.rotationMinutes;
    this.state.balancedRotation=settings.balancedRotation;
    this.batchIndex=0;this.rotatingOrder=[];this.savedRemainingMs=null;
    this.batchStartedAt=Date.now();this.suspendedAt=this.state.isPaused?Date.now():null;
    this.setMode(settings.farmingMode);this.checkpoint();
  }

  setMode(mode: "hours" | "cards" | "fixed"): void {
    this.state.mode = mode;
    this.config.farmingMode = mode;
    if (mode === "cards") void this.checkCards();
    this.refreshGames();
  }

  private freezeClock(){
    if(this.suspendedAt===null)this.suspendedAt=Date.now();
    this.scheduleRotation(null);
  }
  private scheduleRotation(deadline: number | null) {
    if (this.rotationTimer && this.state.nextBatchAt === deadline) return;
    if (this.rotationTimer) clearTimeout(this.rotationTimer);
    this.rotationTimer = null;
    this.state.nextBatchAt = deadline;
    if (deadline !== null) {
      this.rotationTimer = setTimeout(() => {
        this.rotationTimer = null;
        this.refreshGames();
        this.checkpoint();
      }, Math.max(0, deadline - Date.now()));
      this.rotationTimer.unref();
    }
  }
  private thawClock(){if(this.suspendedAt!==null){if(this.batchStartedAt)this.batchStartedAt+=Date.now()-this.suspendedAt;this.suspendedAt=null;}}
  private record(kind:string,detail=''){this.state.events.unshift({at:Date.now(),kind,detail:detail.slice(0,200)});this.state.events=this.state.events.slice(0,100);}
  checkpoint(periodic=false){
    const end=this.suspendedAt??Date.now();
    const remaining=this.batchStartedAt?Math.max(0,this.state.rotationMinutes*60000-(end-this.batchStartedAt)):(this.savedRemainingMs??this.state.rotationMinutes*60000);
    try {
      const snapshot={
        group: Math.max(0, this.batchIndex),
        cursorAppid: this.state.balancedRotation ? this.rotatingOrder[0] : undefined,
        remainingMs: Math.min(remaining, this.state.rotationMinutes * 60000),
        manualPaused: this.state.manualPaused,
        events: this.state.events
      };
      // record() replaces the event array. A paused account can otherwise
      // rewrite the same file every 30 seconds for the entire session.
      const previous=this.lastSnapshot;
      if(periodic && !this.state.runtimeError && previous &&
        previous.group===snapshot.group && previous.cursorAppid===snapshot.cursorAppid &&
        previous.remainingMs===snapshot.remainingMs && previous.manualPaused===snapshot.manualPaused &&
        previous.events===snapshot.events)return;
      saveRuntime(this.settings.dataDirectory,this.config.name,snapshot);
      this.lastSnapshot=snapshot;
      this.state.runtimeError = null;
    }
    catch{this.state.runtimeError='CONFIG_SAVE_FAILED';}
  }
  setGoal(appid:number,minutes:number|null,persist?:(next:AccountConfig)=>void,dailyMinutes?:number){
    if(!this.state.library.some(game=>game.appid===appid))throw new Error('PRIORITY_NOT_OWNED');
    if(minutes!==null&&(!Number.isSafeInteger(minutes)||minutes<1||minutes>60000000))throw new Error('INVALID_SETTINGS');
    const goals={...this.config.hourGoals};if(minutes===null)delete goals[String(appid)];else goals[String(appid)]=minutes;
    const pace={...this.config.goalPace};
    if(dailyMinutes!==undefined&&(!Number.isSafeInteger(dailyMinutes)||dailyMinutes<1||dailyMinutes>1440))throw new Error('INVALID_SETTINGS');
    if(minutes===null)delete pace[appid];else pace[appid]=dailyMinutes??pace[appid]??120;
    persist?.({...this.config,hourGoals:goals,goalPace:pace});this.config.goalPace=pace;this.state.goalPace=pace;
    this.config.hourGoals=goals;this.state.hourGoals={...goals};this.record('goal',String(appid));this.refreshGames();this.checkpoint();
  }
  setGoals(ids:number[],minutes:number|null,persist:(next:AccountConfig)=>void){
    if(this.state.samBusy)throw Error('REQUEST_BUSY');
    const owned=new Set(this.state.library.map(g=>g.appid));
    if(!ids.length||ids.some(id=>!owned.has(id)))throw Error('PRIORITY_NOT_OWNED');
    if(minutes!==null&&(!Number.isSafeInteger(minutes)||minutes<1||minutes>60000000))throw Error('INVALID_SETTINGS');
    const hourGoals={...this.config.hourGoals},goalPace={...this.config.goalPace};
    for(const id of ids){
      if(minutes===null){delete hourGoals[id];delete goalPace[id];}
      else{hourGoals[id]=minutes;goalPace[id]??=120;}
    }
    persist({...this.config,hourGoals,goalPace});
    Object.assign(this.config,{hourGoals,goalPace});Object.assign(this.state,{hourGoals,goalPace});
    this.refreshGames();this.checkpoint();
  }
  localGameChanged(appid:number) {
    if(this.localGame===appid||this.stopped)return;
    this.localGame=appid;
    this.syncPause();
  }

  private expiry(token:string){
    delete this.state.sessionUntil;
    try{
      const exp=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString()).exp;
      if(Number.isSafeInteger(exp)&&exp>0&&exp<1e11)this.state.sessionUntil=exp*1000;
    }catch{/* Opaque session tokens do not expose an expiry. */}
  }
  schedule(blocked:boolean){
    if(!!this.state.schedulePaused===blocked)return;
    if(blocked)this.freezeClock();
    this.state.schedulePaused=blocked;this.syncPause();
  }
  private syncPause(){
    const paused=!!this.state.schedulePaused||this.state.manualPaused||this.steamBlocked||!!this.localGame;
    this.state.isPaused=paused;
    if(!this.state.connectedSince||!['farming','paused'].includes(this.state.status)||this.state.samBusy)return;
    if(paused&&this.state.status==='farming'){
      this.updateState({status:'paused'});
      this.client.gamesPlayed([]);
    }else if(!paused&&this.state.status==='paused'){
      this.updateState({status:'farming'});
      this.refreshGames();
    }
  }

  pause(): void {
    this.freezeClock();this.config.manualPaused=true;
    this.state.manualPaused = true;
    this.state.isPaused = true;
    this.record('paused');this.checkpoint();
    if (this.state.connectedSince && ["farming", "paused", "online"].includes(this.state.status)) {
      this.client.gamesPlayed([]);
      this.updateState({ status: "paused" });
    }
  }

  resume(): void {
    this.config.manualPaused=false;
    this.state.manualPaused = false;
    this.state.isPaused = !!this.state.schedulePaused || this.steamBlocked || !!this.localGame;
    this.record('resumed');this.checkpoint();
    if (this.state.status === "paused" && !this.state.isPaused) {
      this.updateState({ status: "farming" });
      this.refreshGames();
    }
  }

  nextBatch(): void {
    if(this.state.mode==='fixed')throw new Error('FIXED_MODE_NO_ROTATION');
    if (this.state.mode !== "hours"&&this.state.eligibleCardQueue.length) throw new Error("Kartlar bitene kadar mevcut oyun açık kalır.");
    this.batchIndex++;
    this.batchStartedAt = Date.now();if(this.suspendedAt!==null)this.suspendedAt=Date.now();
    this.record('group',String(this.batchIndex));this.refreshGames(true);this.checkpoint();
  }

  async checkCards(): Promise<void> {
    if (this.scanningCards || !this.state.steamId || !this.webCookies.length) return;
    this.scanningCards = true;
    this.lastCardAttempt = Date.now();
    this.state.cardStatus = "checking";
    const generation=this.sessionGeneration;
    try {
      const queue=await readCardQueue(this.state.steamId, this.webCookies);
      if(this.stopped||generation!==this.sessionGeneration)return;
      for(const [appid,remaining] of this.lastCardCounts){const next=queue.find(game=>game.appid===appid)?.remaining??0;this.state.cardSessionDrops+=Math.max(0,remaining-next);}
      this.lastCardCounts=new Map(queue.map(game=>[game.appid,game.remaining]));
      this.state.cardQueue = queue;
      this.state.cardStatus = "ready";
      this.state.cardCheckedAt = Date.now();
      this.state.cardError = null;
      this.record('cards',String(queue.reduce((sum,g)=>sum+g.remaining,0)));
      this.log.info({ games: this.state.cardQueue.length, remaining: this.state.cardQueue.reduce((n, game) => n + game.remaining, 0) }, "Card drop queue refreshed");
      this.refreshGames();
    } catch (err) {
      if(this.stopped||generation!==this.sessionGeneration)return;
      this.state.cardStatus = "error";
      this.state.cardError = err instanceof Error ? err.message : String(err);
      this.log.warn("Card badge scan failed; see local dashboard for status");
    } finally {
      if(generation===this.sessionGeneration)this.scanningCards = false;
    }
  }

  async start(): Promise<void> {
    if(this.shuttingDown)throw new Error('APP_SHUTTING_DOWN');
    if (this.started) return;
    if(this.isAuthenticating)throw new Error('REQUEST_BUSY');
    this.started = true;
    this.stopped = false;
    const generation=++this.sessionGeneration;
    this.wasSkipped = false;
    this.lastLogOnTime = 0;
    this.state.enabled = true;
    this.state.lastReportedAt=null;
    this.lastSentGames=[];
    await this.logOn();
    if (generation !== this.sessionGeneration) return;
    if (this.wasSkipped || this.stopped || (this.state.status==='offline' && this.state.needsSignIn)) {
      this.started = false;
      return;
    }
    this.checkpointTimer=setInterval(()=>this.checkpoint(true),30000);
    this.logOnTimer = setInterval(() => this.logOn(), this.settings.logOnIntervalMs);
    this.refreshTimer = setInterval(() => this.refreshGames(), this.settings.refreshGamesIntervalMs);
    this.libraryTimer = setInterval(() => {
      if(!this.stopped&&!this.state.samBusy&&this.state.connectedSince&&Date.now()-this.lastLibraryAttempt>=5*60_000)void this.refreshLibrary().catch(()=>{});
    },5*60_000);
  }

  async shutdown():Promise<void>{
    this.shuttingDown=true;
    await this.stop({preservePause:true});
  }

  private invalidateSession(): void {
    this.sessionGeneration++;
    this.resetSamples();
    this.state.connectedSince=null;
    this.steamBlocked=false;this.otherGame=0;
    this.state.isPaused=!!this.state.schedulePaused||this.state.manualPaused||!!this.localGame;
    this.state.lastReportedAt=null;
    this.state.libraryRefreshing=false;
    this.ownershipReady=false;
    this.libraryRefreshTask=null;
    this.scanningCards=false;
    this.webCookies=[];
    if(this.state.cardStatus==='checking')this.state.cardStatus='waiting';
    this.achievementsPending.clear();
    this.freezeClock();
  }

  async stop(options:{preservePause?:boolean}={}): Promise<void> {
    this.freezeClock();this.checkpoint();
    if(this.checkpointTimer)clearInterval(this.checkpointTimer);this.checkpointTimer=null;
    this.invalidateSession();
    this.stopped = true;
    this.started = false;
    this.state.enabled = false;
    this.authAbort?.abort();
    if(this.loginPromise)await this.loginPromise;
    this.guardSubmit=null;this.guardBusy=false;this.loginAttempt=null;
    this.state.authPhase='idle';this.state.authChallenge=null;this.state.authError=null;
    this.state.qrCode = null;
    this.state.qrExpiresAt = null;
    this.state.lastReportedAt=null;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer=null;this.retryPending=false;
    if (this.logOnTimer) clearInterval(this.logOnTimer);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    if(this.libraryTimer)clearInterval(this.libraryTimer);
    this.libraryTimer=null;
    this.logOnTimer = null;
    this.refreshTimer = null;
    if(!options.preservePause)this.state.manualPaused=this.config.manualPaused;
    this.state.isPaused=this.state.manualPaused;this.steamBlocked=false;this.localGame=0;this.otherGame=0;
    if (this.state.status === "offline" || this.state.status === "skipped") { this.updateState({ status: "offline", connectedSince: null }); return; }

    this.client.gamesPlayed([]);
    this.client.logOff();
    this.updateState({ status: "offline", connectedSince: null });
    this.log.info("Logged off");
  }

  private logOn():Promise<void>{
    if(this.loginPromise)return this.loginPromise;
    const task=this.performLogOn();this.loginPromise=task;
    void task.finally(()=>{if(this.loginPromise===task)this.loginPromise=null;}).catch(()=>{});
    return task;
  }

  private async performLogOn(): Promise<void> {
    if (this.stopped) return;
    if (this.wasSkipped || this.isAuthenticating) return;
    if (["connecting","online","farming","paused"].includes(this.state.status)) return;
    if(!this.loginAttempt&&this.reconnectTimer)return;
    if(this.offlineNetwork&&!this.loginAttempt){
      if(!this.state.needsSignIn)this.retryPending=true;
      return;
    }
    if (Date.now() - this.lastLogOnTime < this.settings.minRequestGapMs) return;
    if (Date.now() < this.rateLimitedUntil) return;

    const attempt=this.loginAttempt;
    const login=attempt ? {...this.config,loginMethod:attempt.method,accountName:attempt.credentials?.accountName,
      password:attempt.credentials?.password,sharedSecret:undefined} : this.config;
    // The old identity is irrelevant while replacing a saved login.
    if (!attempt && this.state.steamAccountName && this.claimCheck) {
      const conflict = this.claimCheck(this.state.steamId, this.state.steamAccountName);
      if (conflict) {
        this.wasSkipped = true;
        this.log.warn(
          `Steam account "${this.state.steamAccountName}" is already active under [${conflict}]. Skipping this profile to prevent kick loop.`,
        );
        this.updateState({ status: "skipped", lastError: `Duplicate session of [${conflict}]` });
        return;
      }
    }

    const tokenPath=join(this.settings.dataDirectory,'tokens',`${this.config.name}.txt`);
    let saved: AuthResult | null;
    try { saved = attempt ? null : readSavedToken(tokenPath); }
    catch {
      this.updateState({ status: "error", lastError: TOKEN_ERROR, authError: TOKEN_ERROR, authPhase: "idle" });
      return;
    }
    if(login.loginMethod==='credentials'&&!login.password&&!saved){
      this.updateState({status:'offline',authPhase:'idle',needsSignIn:true});
      return;
    }
    this.updateState({ status: "connecting",lastError:null,authError:null,authPhase:saved?'steam':login.loginMethod });
    this.lastLogOnTime = Date.now();
    this.isAuthenticating = true;
    this.log.info("Connecting to Steam...");

    try {
      this.authAbort = new AbortController();
      const { refreshToken, accountName } = await authenticate(
        login,
        this.settings.dataDirectory,
        this.settings.qrLoginTimeoutMs,
        {
          signal: this.authAbort.signal,
          savedToken: saved,
          interactive: Boolean(attempt),
          onGuard:(challenge,submit)=>{if(!this.stopped){this.state.authPhase='guard';this.state.authChallenge=challenge;this.guardSubmit=submit;}},
          onQR: async url => {
            const image = await QRCode.toDataURL(url, { width: 300, margin: 4 });
            if (!this.stopped) {
              this.state.qrCode = image;
              this.state.qrExpiresAt = Date.now() + this.settings.qrLoginTimeoutMs;
            }
          },
        },
      );
      if (this.stopped) return;
      this.state.authPhase='steam';this.state.authChallenge=null;this.guardSubmit=null;

      const resolvedAccountName = accountName ?? (attempt ? login.accountName : this.state.steamAccountName);
      if (resolvedAccountName && this.claimCheck) {
        const conflict = this.claimCheck(null, resolvedAccountName);
        if (conflict) {
          this.wasSkipped = true;
          this.log.warn(
            `Authenticated Steam account "${resolvedAccountName}" is already active under [${conflict}]. Skipping to prevent kick loop.`,
          );
          this.updateState({ status: "skipped", lastError: `Duplicate session of [${conflict}]` });
          return;
        }
      }

      if(attempt){
        const settings:Partial<AccountConfig>={
          enabled:true,loginMethod:attempt.method,accountName:resolvedAccountName??undefined,
          password:undefined,sharedSecret:undefined,useEnvCredentials:undefined
        };
        const saveToken=()=>persistToken(tokenPath,refreshToken,settings.accountName);
        const previous=this.state.steamAccountName??this.config.accountName;
        if(attempt.commit)attempt.commit(settings,saveToken);
        else saveToken();
        Object.assign(this.config,settings);
        if(!previous||previous.toLowerCase()!==resolvedAccountName?.toLowerCase())this.resetProfile();
      }
      this.state.steamAccountName = resolvedAccountName??null;
      this.state.needsSignIn=false;
      this.lastLogOnTime=Date.now();
      this.expiry(refreshToken);
      this.client.logOn({ refreshToken });
    } catch (err) {
      if (this.stopped) return;
      const message = err instanceof Error ? err.message : String(err);
      if (err instanceof QRLoginTimeoutError) {
        this.wasSkipped = true;
        this.log.warn({ err: message }, "QR login timed out; skipping account for this run");
        this.updateState({ status: "skipped", lastError: message });
        this.state.authError='AUTH_TIMEOUT';
        return;
      }

      const code=['ACCOUNT_LOGIN_EXISTS','CONFIG_SAVE_FAILED'].includes(message)?message:loginError(err);
      this.log.warn({code}, "Authentication failed");
      if(code==='AUTH_RATE_LIMIT')this.rateLimitedUntil=Date.now()+31*60_000;
      this.updateState({ status: code==='AUTH_RATE_LIMIT'?'rate_limited':'error', lastError: code,authError:code });
    } finally {
      this.isAuthenticating = false;
      if(attempt&&(this.stopped||this.wasSkipped||this.state.authError)){
        this.wasSkipped=true;
        this.state.loginMethod=this.config.loginMethod;
        if(!this.stopped)this.state.enabled=this.config.enabled;
        this.state.authPhase='idle';
      }
      this.loginAttempt=null;this.guardSubmit=null;this.state.authChallenge=null;
      if(this.state.authPhase!=='steam')this.state.authPhase='idle';
      this.state.qrCode = null;
      this.state.qrExpiresAt = null;
    }
  }

  private bindEvents(): void {
    this.client.on('ownershipCached',()=>{
      if(this.stopped)return;
      this.ownershipReady=true;
      const generation=this.sessionGeneration;
      void (async()=>{
        if(this.libraryRefreshTask)await this.libraryRefreshTask.catch(()=>{});
        if(!this.stopped&&generation===this.sessionGeneration&&!this.state.samBusy&&this.state.steamId)await this.refreshLibrary();
      })().catch(()=>{});
    });
    this.client.on("accountInfo", (name: string) => {
      if (this.stopped || !name) return;
      this.state.displayName=name.slice(0,128);
    });

    this.client.on("loggedOn", async () => {
      if (this.stopped) { this.client.logOff(); return; }
      const generation=this.sessionGeneration;
      this.state.authPhase='idle';
      this.state.authError=null;
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer=null;this.retryPending=false;
      this.backoffMs = 5_000;
      const steamName = this.state.steamAccountName ?? this.config.accountName ?? null;
      const steamId = this.client.steamID?.getSteamID64() ?? null;

      if (this.claimCheck) {
        const conflict = this.claimCheck(steamId, steamName);
        if (conflict) {
          this.wasSkipped = true;
          this.log.warn(
            `Steam account "${steamName ?? steamId}" is already active under [${conflict}]. Stopping to prevent kick loop.`,
          );
          this.client.logOff();
          this.updateState({ status: "skipped", lastError: `Duplicate session of [${conflict}]` });
          return;
        }
      }

      if (this.config.games.includes("ALL")) {
        this.updateState({ status: "online", steamId, gamesPlaying: [] });
        try {
          await this.refreshLibrary();
        } catch {
          this.log.warn("Library unavailable; automatic synchronization will retry");
        }
      }
      if (this.stopped || generation!==this.sessionGeneration) return;
      if(this.currentGame)this.localGame=this.currentGame(steamId);
      this.updateState({
        status: this.state.schedulePaused || this.state.manualPaused || this.steamBlocked || this.localGame ? "paused" : "farming",
        isPaused:!!this.state.schedulePaused||this.state.manualPaused||this.steamBlocked||!!this.localGame,
        steamAccountName: steamName,
        steamId,
        lastError: null,
        connectedSince: new Date(),
      });
      const personaState = this.config.persona ?? SteamUser.EPersonaState.Online;
      this.client.setPersona(personaState);
      const steamInfo = this.state.steamAccountName ? ` (Steam: ${this.state.steamAccountName})` : "";
      const games = this.state.gamesPlaying.join(", ");
      this.log.info(`Farming active for [${games}]${steamInfo}`);
      this.refreshGames();
      if(steamId)void this.loadPersona(steamId);
    });

    this.client.on("webSession", (_sessionId, cookies) => {
      if (this.stopped) return;
      this.webCookies = cookies;
      void this.checkCards();
    });

    this.client.on("disconnected", (_eresult: number, msg?: string) => {
      if (this.stopped) { this.updateState({ status: "offline", connectedSince: null }); return; }
      this.invalidateSession();
      this.updateState({ status: "reconnecting", lastError: msg ?? "Disconnected" });
      this.log.warn(msg ? { reason: msg } : {}, "Disconnected");
    });

    this.client.on("error", (err: Error & { eresult?: number }) => {
      if (this.stopped) return;
      this.invalidateSession();
      if (err.eresult === SteamUser.EResult.LoggedInElsewhere) {
        this.updateState({ status: "reconnecting", lastError: "Kicked by other session" });
        this.log.warn(
          "Kicked by other session (ensure this Steam account is not also running under another profile or on your PC)",
        );
        this.scheduleReconnect();
        return;
      }

      if (err.eresult === SteamUser.EResult.RateLimitExceeded) {
        this.rateLimitedUntil = Date.now() + 31 * 60_000;
        this.updateState({ status: "rate_limited", lastError: "Rate limited",authPhase:'idle',authError:'AUTH_RATE_LIMIT' });
        this.log.warn("Rate limited - retrying in 31 minutes");
        return;
      }

      // Invalid refresh token - clear it and re-auth
      if (
        err.eresult === SteamUser.EResult.InvalidPassword ||
        err.eresult === SteamUser.EResult.Expired ||
        err.eresult === SteamUser.EResult.AccessDenied
      ) {
        try {
          // Only an explicit logout may clear a slot we can no longer read.
          const path = join(this.settings.dataDirectory, "tokens", `${this.config.name}.txt`);
          if (readSavedToken(path)) clearSavedToken(this.config.name, this.settings.dataDirectory);
          this.state.needsSignIn=!this.config.password;
        } catch {
          this.updateState({status: "error", lastError: TOKEN_ERROR, authError: TOKEN_ERROR, authPhase: "idle"});
          return;
        }
        this.log.warn("Refresh token rejected - will re-authenticate");
      }

      this.updateState({ status: "error", lastError: err.message,authPhase:'idle',authError:'AUTH_UNAVAILABLE' });
      this.log.error({ err: err.message, eresult: err.eresult }, "Steam error");
      this.scheduleReconnect();
    });

    this.client.on("playingState", (blocked: boolean, appid?:number) => {
      if (this.stopped || ['reconnecting','rate_limited','error','skipped'].includes(this.state.status)) return;
      this.steamBlocked = blocked;
      this.otherGame=blocked&&Number.isSafeInteger(appid)?appid!:0;
      this.syncPause();
    });

    this.client.on("refreshToken", (token: string) => {
      this.expiry(token);
      if (!token || this.stopped) return;
      try {
        persistToken(join(this.settings.dataDirectory, "tokens", `${this.config.name}.txt`), token, this.state.steamAccountName ?? undefined);
        this.state.needsSignIn=false;
      } catch {
        this.updateState({ lastError: TOKEN_ERROR });
        return;
      }
      if (this.state.lastError === TOKEN_ERROR) this.updateState({ lastError: null });
      this.log.debug("Refresh token renewed");
    });
  }

  private refreshWaitReasons(): void {
    if (!this.state.library.length) return;
    const { status, connectedSince, isPaused, samBusy, mode, eligibleCardQueue, eligiblePriorityCount, queue } = this.state;
    const selected = this.config.games.includes("ALL") ? null
      : new Set([...this.config.games, ...this.state.manualGames]);
    const cardActive = mode === "cards" && eligibleCardQueue.length > 0;
    const positions = new Map<number, number>();
    // Skip repeated pins in later groups. Games used to fill the last partial
    // group retain their earliest position.
    queue.forEach((group, index) => {
      const start = index > 0 && !cardActive ? eligiblePriorityCount : 0;
      for (let i = start; i < group.length; i++) {
        const id = group[i]!;
        if (!positions.has(id)) positions.set(id, index + 1);
      }
    });
    const reason = (appid: number, position?: number): LibraryGame["waitReason"] => {
      if (this.completedGoals.has(appid)) return "goal";
      if (selected && !selected.has(appid)) return "unselected";
      if (position === 1) {
        if (!connectedSince || this.stopped) return "offline";
        if (isPaused || samBusy || status === "paused") return "paused";
        return status === "farming" ? "active" : "offline";
      }
      if (mode === "fixed") return "unselected";
      if (cardActive) return "cards";
      if (position) return "group";
      return eligiblePriorityCount === MAX_SIMULTANEOUS_GAMES ? "full" : "unselected";
    };
    this.state.library = this.state.library.map(game => {
      const position = positions.get(game.appid);
      const waitReason = reason(game.appid, position);
      const waitGroup = waitReason === "group" ? position : undefined;
      if (game.waitReason === waitReason && game.waitGroup === waitGroup) return game;
      return { ...game, waitReason, waitGroup };
    });
  }

  private refreshGames(advance = false): void {
    const start=process.cpuUsage();
    try{this.syncGames(advance);}
    finally{
      const cpu=process.cpuUsage(start);
      this.state.refreshMicros=cpu.user+cpu.system;
    }
  }
  private syncGames(advance = false): void {
    const completed=new Set(this.state.library.filter(game=>this.config.hourGoals[String(game.appid)]&&game.playtimeMinutes>=this.config.hourGoals[String(game.appid)]!).map(game=>game.appid));
    for(const id of completed){
      if(this.completedGoals.has(id))continue;
      const previous=this.state.events.find(event=>event.detail===String(id)&&['goalReached','goal'].includes(event.kind));
      if(previous?.kind!=='goalReached')this.record('goalReached',String(id));
    }
    this.completedGoals=completed;
    const scope=this.config.games.includes('ALL')?this.allGames:[...new Set([...this.config.games.filter((id):id is number=>typeof id==='number'),...this.config.manualGames.map(game=>game.appid)])];
    const eligible=orderedGames(scope.filter(id=>!completed.has(id)),this.state.gameOrder);
    const allowed=new Set(eligible);
    const rotation = gameRotation(eligible, this.state.priorityGames, this.state.balancedRotation, this.rotatingOrder);
    const priorities=rotation.pins;
    const cards=this.state.cardQueue.filter(game=>allowed.has(game.appid));
    this.state.eligibleGameCount=eligible.length;this.state.completedGoalIds=[...completed];this.state.eligiblePriorityCount=priorities.length;
    if(this.state.eligibleCardQueue.length && !cards.length && this.state.cardStatus==='ready' && this.state.library.length)this.record('cardsEmpty');
    this.state.eligibleCardQueue=cards;
    const fixed=this.state.mode==='fixed';
    const count = fixed?(priorities.length?1:0):rotation.count;
    const rotationMs = this.state.rotationMinutes * 60_000;
    const cardActive = this.state.mode === "cards" && cards.length > 0;
    const canReport = this.state.status === "farming" && Boolean(this.state.connectedSince) && !this.stopped && !this.state.isPaused && !this.state.samBusy;
    const rotating = canReport && !cardActive && count > 1;
    if(rotating){
      if(!this.batchStartedAt){
        this.batchStartedAt=Date.now()-(rotationMs-(this.savedRemainingMs??rotationMs));
        this.savedRemainingMs=null;
        this.suspendedAt=null;
      }
      this.thawClock();
    }else this.freezeClock();
    if (canReport && this.webCookies.length && Date.now() - this.lastCardAttempt >= 5 * 60_000) void this.checkCards();
    if (rotating && Date.now() - this.batchStartedAt >= rotationMs) {
      advance = true;
      this.batchIndex++;this.record('group',String(this.batchIndex % count));
      this.batchStartedAt = Date.now();
      this.log.info({ games: this.state.gamesPlaying }, "Switched to next game batch");
    }
    const currentCard=cardActive?cards[0]!.appid:null;
    if(currentCard!==this.currentCardAppid){this.currentCardAppid=currentCard;this.state.cardStartedAt=currentCard?Date.now():null;}
    this.state.batchCount = count;
    this.state.batchIndex = this.state.batchCount ? this.batchIndex % this.state.batchCount : 0;
    if (rotating) this.scheduleRotation(this.batchStartedAt+rotationMs);
    // Balanced rotation is relative to the current cursor. A metadata refresh
    // or a detour through fixed/cards mode must not consume another group.
    const first = this.state.balancedRotation ? Number(advance) : this.batchIndex;
    if (this.state.balancedRotation && !fixed && !cardActive && eligible.length > priorities.length && priorities.length < MAX_SIMULTANEOUS_GAMES) {
      this.rotatingOrder = rotation.orderFrom(first);
    }
    this.state.queue = fixed ? (priorities.length?[[...priorities]]:[]) : cardActive ? cards.map(game=>[game.appid]) : Array.from({length:count},(_,index)=>rotation.group(first+index));
    this.state.gamesPlaying=(this.state.queue[0]??[]).slice(0, MAX_SIMULTANEOUS_GAMES);
    this.state.nextGames = this.state.queue.length>1 ? this.state.queue[1]! : [];
    this.refreshWaitReasons();
    if (!canReport) return;
    if(this.state.lastReportedAt && Date.now()-this.state.lastReportedAt<30_000 && JSON.stringify(this.lastSentGames)===JSON.stringify(this.state.gamesPlaying))return;
    this.client.gamesPlayed(this.state.gamesPlaying);
    this.lastSentGames=[...this.state.gamesPlaying];
    this.state.lastReportedAt = Date.now();
  }

  private lastSentGames:(number|string)[]=[];

  private async loadPersona(steamId:string):Promise<void>{
    const generation=this.sessionGeneration;
    try{
      const result=await this.client.getPersonas([steamId]);
      if(this.stopped||generation!==this.sessionGeneration||this.state.steamId!==steamId)return;
      const persona=result.personas[steamId];
      if(!persona)return;
      this.state.displayName=typeof persona.player_name==='string'?persona.player_name.slice(0,128):null;
      this.state.avatarUrl=safeAvatar(persona.avatar_url_full);
      this.state.vanityUrl=safeVanity(this.client.vanityURL);
      this.cacheProfile();
    }catch{/* An unavailable avatar must not interrupt the queue. */}
  }

  private cacheProfile():void {
    if(!this.state.steamId)return;
    try {saveProfile(this.settings.dataDirectory,this.config.name,this.state);}catch{this.log.warn('Public profile cache could not be saved');}
  }

  private offlineNetwork=false;
  private retryPending=false;
  network(up:boolean,stagger:number){
    if(this.offlineNetwork===!up)return;
    this.offlineNetwork=!up;
    if(!up&&this.reconnectTimer){
      clearTimeout(this.reconnectTimer);this.reconnectTimer=null;this.retryPending=true;
    }
    if(up&&this.retryPending){
      this.retryPending=false;
      if(!this.stopped&&!this.state.needsSignIn)this.scheduleReconnect(stagger+1500);
    }
  }
  private scheduleReconnect(restored?:number): void {
    if(this.offlineNetwork&&!this.stopped){this.retryPending=true;return;}
    if (this.stopped || this.reconnectTimer) return;
    this.backoffMs = Math.min(this.backoffMs * 2, SteamAccount.MAX_BACKOFF_MS);
    const delay=Math.max(restored??this.backoffMs,this.lastLogOnTime+this.settings.minRequestGapMs-Date.now(),this.rateLimitedUntil-Date.now());
    this.log.info({ retryInSec: Math.ceil(delay / 1000) }, "Reconnecting...");
    this.reconnectTimer = setTimeout(() => { this.reconnectTimer = null; void this.logOn(); }, delay);
  }

  private updateState(partial: Partial<AccountState>): void {
    const isStatusUnchanged = partial.status !== undefined && partial.status === this.state.status;
    const isErrorUnchanged = partial.lastError !== undefined && partial.lastError === this.state.lastError;
    if(partial.status&&partial.status!==this.state.status){
      if(["online","farming","paused"].includes(this.state.status)&&["error","reconnecting","offline","rate_limited"].includes(partial.status)&&!this.stopped&&!this.state.samBusy)this.record('disconnected');
      this.record('status',partial.status);
      if(partial.status!=='farming'){
        this.freezeClock();
        this.state.lastReportedAt=null;
      }
    }
    Object.assign(this.state, partial);
    if (partial.status && partial.status !== "farming") this.refreshWaitReasons();
    if (isStatusUnchanged && isErrorUnchanged) return;
    this.emit("stateChange", this.state);
  }
}
