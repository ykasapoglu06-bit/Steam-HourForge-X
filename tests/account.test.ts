import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SteamUser from 'steam-user';
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
vi.mock('../src/runtime-state.js',async(importOriginal)=>{const actual=await importOriginal<typeof import('../src/runtime-state.js')>();return {...actual,readRuntime:(dir:string,name:string)=>dir==='data'?null:actual.readRuntime(dir,name),saveRuntime:(dir:string,name:string,value:any)=>{if(dir!=='data')actual.saveRuntime(dir,name,value);}};});
vi.mock('../src/profile-cache.js',async(importOriginal)=>({...await importOriginal<typeof import('../src/profile-cache.js')>(),readProfile:()=>({steamId:null,avatarUrl:null,displayName:null,vanityUrl:null}),saveProfile:vi.fn(),clearProfile:vi.fn()}));

const { authenticateMock, readSavedTokenMock, persistTokenMock } = vi.hoisted(() => ({
  authenticateMock: vi.fn(),
  readSavedTokenMock: vi.fn(),
  persistTokenMock: vi.fn(),
}));

vi.mock("../src/auth.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/auth.js")>()),
  authenticate: authenticateMock,
  readSavedToken: readSavedTokenMock,
  persistToken: persistTokenMock,
}));

import { QRLoginTimeoutError } from "../src/auth.js";
import { SteamAccount } from "../src/account.js";
import { ConfigSchema } from "../src/config.js";

describe("SteamAccount", () => {
  it('reserves the pending username until Guard finishes and commits only the approved login',async()=>{
    const dir=mkdtempSync(join(tmpdir(),'hourforge-login-'));
    const config=ConfigSchema.parse({accounts:[{name:'one',games:[440],enabled:false},{name:'two',games:[620],enabled:false}],settings:{dataDirectory:dir}});
    const {AccountManager}=await import('../src/manager.js');
    const file=join(dir,'config.json'),manager=new AccountManager(config,file);
    const a=(manager as any).accounts[0];
    const before=readFileSync(file,'utf8');
    vi.spyOn(SteamUser.prototype,'logOn').mockImplementation(()=>{});
    vi.spyOn(SteamUser.prototype,'logOff').mockImplementation(()=>{});
    vi.spyOn(SteamUser.prototype,'gamesPlayed').mockImplementation(()=>{});
    let approve!:()=>void;
    authenticateMock.mockImplementationOnce(async(_c,_dir,_time,options)=>{
      options.onGuard({methods:['approval']},vi.fn());
      return new Promise(resolve=>{approve=()=>resolve({accountName:'demo',refreshToken:'approved'});});
    });
    authenticateMock.mockRejectedValueOnce(new Error('Unexpected duplicate'));
    try {
      await manager.login('one',{method:'credentials',accountName:'demo',password:'ephemeral'});
      expect(a.state.authPhase).toBe('guard');
      expect(readFileSync(file,'utf8')).toBe(before);
      await expect(manager.login('two',{method:'credentials',accountName:'DEMO',password:'other'})).rejects.toThrow('ACCOUNT_LOGIN_EXISTS');
      approve();
      await vi.waitFor(()=>expect(a.client.logOn).toHaveBeenCalledWith({refreshToken:'approved'}));
      const saved=JSON.parse(readFileSync(file,'utf8')).accounts[0];
      expect(saved).toMatchObject({enabled:true,accountName:'demo'});
      expect(saved.password).toBeUndefined();
      expect(persistTokenMock).toHaveBeenCalledWith(join(dir,'tokens','one.txt'),'approved','demo');
    } finally {approve?.();await manager.stopAll();authenticateMock.mockReset();rmSync(dir,{recursive:true,force:true});}
  });
  it('holds pending reconnects while offline and staggers one retry after recovery',async()=>{
    vi.useFakeTimers();
    const cfg=ConfigSchema.parse({accounts:[{name:'network',games:[440]}]});
    const account=new SteamAccount(cfg.accounts[0]!,cfg.settings),a=account as any;
    a.state.needsSignIn=false;
    const login=vi.spyOn(a,'logOn').mockResolvedValue();
    a.scheduleReconnect();account.network(false,0);
    await vi.advanceTimersByTimeAsync(120000);
    expect(login).not.toHaveBeenCalled();
    account.network(true,4000);account.network(true,4000);
    await vi.advanceTimersByTimeAsync(5499);
    expect(login).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(login).toHaveBeenCalledOnce();
  });
  it('respects the minimum request gap when scheduling a reconnect',async()=>{
    vi.useFakeTimers();
    const config=ConfigSchema.parse({accounts:[{name:'gap',games:[440]}],settings:{minRequestGapMs:60000}});
    const account=new SteamAccount(config.accounts[0]!,config.settings),a=account as any;
    const logOn=vi.spyOn(a,'logOn').mockResolvedValue();
    a.lastLogOnTime=Date.now();
    a.scheduleReconnect();
    await vi.advanceTimersByTimeAsync(59999);
    expect(logOn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(logOn).toHaveBeenCalledOnce();
  });
  it('keeps the saved login and group after the replacement password is rejected',async()=>{
    const dir=mkdtempSync(join(tmpdir(),'hourforge-failed-login-'));
    const {mkdirSync,writeFileSync}=await import('node:fs');
    const token=join(dir,'tokens','example.txt');
    mkdirSync(join(dir,'tokens'));
    writeFileSync(token,'previous-session');
    const config=ConfigSchema.parse({accounts:[{name:'example',games:['ALL'],accountName:'previous',enabled:false}],settings:{dataDirectory:dir}});
    const {AccountManager}=await import('../src/manager.js');
    const file=join(dir,'config.json'),manager=new AccountManager(config,file);
    const a=(manager as any).accounts[0];
    a.batchIndex=3;
    const saved=readFileSync(file,'utf8');
    authenticateMock.mockRejectedValueOnce(Object.assign(new Error('Rejected'),{eresult:5}));
    vi.spyOn(a.client,'logOff').mockImplementation(()=>{});
    vi.spyOn(a.client,'gamesPlayed').mockImplementation(()=>{});
    try {
      await manager.login('example',{method:'credentials',accountName:'other',password:'incorrect'});
      await vi.waitFor(()=>expect(a.state.authError).toBe('AUTH_INVALID_CREDENTIALS'));
      expect(readFileSync(token,'utf8')).toBe('previous-session');
      expect(readFileSync(file,'utf8')).toBe(saved);
      expect(a.batchIndex).toBe(3);
    } finally {await manager.stopAll();rmSync(dir,{recursive:true,force:true});}
  });
  it('keeps only selected games running without rotation and waits on an empty selection',()=>{
    const config=ConfigSchema.parse({accounts:[{name:'fixed',games:['ALL'],priorityGames:[730],farmingMode:'fixed'}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
    Object.assign(internal.state,{status:'farming',connectedSince:new Date(),library:[{appid:730,name:'One'},{appid:440,name:'Two'}],cardQueue:[{appid:440,name:'Card game',remaining:2}]});
    internal.allGames=[730,440,620];internal.batchStartedAt=0;
    const report=vi.spyOn(internal.client,'gamesPlayed').mockImplementation(()=>{});
    internal.refreshGames();expect(report).toHaveBeenLastCalledWith([730]);expect(internal.state.queue).toEqual([[730]]);expect(internal.state.nextBatchAt).toBeNull();expect(internal.state.nextGames).toEqual([]);
    expect(()=>account.nextBatch()).toThrow('FIXED_MODE_NO_ROTATION');
    account.setPreferences({label:'Fixed',priorityGames:[730,440],rotationMinutes:5});expect(report).toHaveBeenLastCalledWith([730,440]);
    account.setPreferences({label:'Fixed',priorityGames:[],rotationMinutes:5});expect(report).toHaveBeenLastCalledWith([]);expect(internal.state.queue).toEqual([]);
    expect(config.accounts[0]!.farmingMode).toBe('fixed');
  });
  it.each([false,true])('keeps the latest pause preference during native handoff (initial %s)',async(initial)=>{
    const config=ConfigSchema.parse({accounts:[{name:'pause-handoff',games:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
    Object.assign(internal.state,{steamId:'76561198000000000',connectedSince:new Date(),status:'farming',manualPaused:initial,library:[{appid:730,name:'Fixture',playtimeMinutes:0}]});
    internal.started=true;vi.spyOn(internal.client,'gamesPlayed').mockImplementation(()=>{});
    vi.spyOn(account,'start').mockImplementation(async()=>{internal.stopped=false;Object.assign(internal.state,{connectedSince:new Date(),status:internal.state.manualPaused?'paused':'farming'});});
    let finish!:(value:{unlocked:number;total:number})=>void;
    const task=account.desktopAchievements(730,()=>new Promise(resolve=>finish=resolve));
    await vi.waitFor(()=>expect(finish).toBeTypeOf('function'));
    initial?account.resume():account.pause();finish({unlocked:0,total:1});await task;
    expect(account.getState().manualPaused).toBe(!initial);expect(account.getState().status).toBe(initial?'farming':'paused');
  });
  it('cleans up native release listeners if stopping fails',async()=>{
    vi.useFakeTimers();
    const config=ConfigSchema.parse({accounts:[{name:'release-failure',games:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
    Object.assign(internal.state,{steamId:'76561198000000000',connectedSince:new Date(),status:'farming',library:[{appid:730,name:'Fixture',playtimeMinutes:0}]});
    internal.client.steamID={getSteamID64:()=> '76561198000000000'};
    const listeners=internal.client.listenerCount('disconnected'),timers=vi.getTimerCount();
    vi.spyOn(account,'stop').mockRejectedValue(new Error('STOP_FAILED'));
    vi.spyOn(internal,'refreshGames').mockImplementation(()=>{});
    await expect(account.desktopAchievements(730,async()=>({unlocked:0,total:1}))).rejects.toThrow('STOP_FAILED');
    expect(internal.client.listenerCount('disconnected')).toBe(listeners);expect(vi.getTimerCount()).toBe(timers);
  });
  it('handles release timeout while stop is still pending without an unhandled rejection',async()=>{
    vi.useFakeTimers();
    const config=ConfigSchema.parse({accounts:[{name:'slow-stop',games:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
    Object.assign(internal.state,{steamId:'76561198000000000',connectedSince:new Date(),status:'farming',library:[{appid:730,name:'Fixture',playtimeMinutes:0}]});
    internal.client.steamID={getSteamID64:()=> '76561198000000000'};
    let finish!:()=>void;vi.spyOn(account,'stop').mockImplementation(()=>new Promise(resolve=>finish=resolve));
    vi.spyOn(internal,'refreshGames').mockImplementation(()=>{});const operation=vi.fn(async()=>({unlocked:0,total:1}));
    const task=account.desktopAchievements(730,operation).catch(error=>error.message);
    await vi.advanceTimersByTimeAsync(9000);finish();
    expect(await task).toBe('SAM_SESSION_RELEASE_FAILED');expect(operation).not.toHaveBeenCalled();expect(internal.state.samBusy).toBe(false);
  });
  it('plays one eligible card game and returns to the priority hours queue when cards run out',()=>{
    const config=ConfigSchema.parse({accounts:[{name:'card-return',games:['ALL'],priorityGames:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
    internal.allGames=[730,440];Object.assign(internal.state,{status:'farming',connectedSince:new Date(),steamId:'76561198000000000',mode:'cards',cardQueue:[{appid:440,name:'TF2',remaining:2}]});
    vi.spyOn(internal.client,'gamesPlayed').mockImplementation(()=>{});internal.refreshGames();
    expect(account.getState().gamesPlaying).toEqual([440]);expect(account.getState().cardStartedAt).toBeTypeOf('number');
    internal.state.cardQueue=[];internal.refreshGames();
    expect(account.getState().gamesPlaying).toEqual([730,440]);expect(account.getState().cardStartedAt).toBeNull();
    expect(()=>account.nextBatch()).not.toThrow();
  });
  it('switches a pending QR attempt to credentials without storing the password in configuration or status',async()=>{
    const config=ConfigSchema.parse({accounts:[{name:'login-switch',games:['ALL'],loginMethod:'qr'}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),client=(account as any).client;
    vi.spyOn(client,'logOff').mockImplementation(()=>{});vi.spyOn(client,'gamesPlayed').mockImplementation(()=>{});vi.spyOn(client,'logOn').mockImplementation(()=>{});
    authenticateMock.mockImplementationOnce(async(_c,_d,_t,options)=>new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('LOGIN_CANCELLED')),{once:true})));
    const qr=account.start();await vi.waitFor(()=>expect(authenticateMock).toHaveBeenCalled());
    let finish:any;authenticateMock.mockImplementationOnce(async()=>new Promise(resolve=>{finish=resolve;}));
    await account.beginLogin('credentials',{accountName:'test-user',password:'secret-password'});await qr;
    await vi.waitFor(()=>expect(authenticateMock).toHaveBeenCalledTimes(2));
    expect(authenticateMock.mock.calls[1]![0].password).toBe('secret-password');
    expect(JSON.stringify(config)).not.toContain('secret-password');expect(JSON.stringify(account.getState())).not.toContain('secret-password');
    finish({refreshToken:'test-session',accountName:'test-user'});
    await vi.waitFor(()=>expect(client.logOn).toHaveBeenCalledWith({refreshToken:'test-session'}));await account.stop();
  });
  beforeEach(()=>{vi.spyOn(SteamUser.prototype,'getPersonas').mockResolvedValue({personas:{}});});
  it('loads the Steam photo and display name and rejects non-Steam avatar URLs',async()=>{
    const config=ConfigSchema.parse({accounts:[{name:'photo',games:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),client=(account as any).client;
    const steamId='76561198000000000';client.steamID={getSteamID64:()=>steamId};
    client.getPersonas.mockResolvedValue({personas:{[steamId]:{player_name:'Player',avatar_url_full:'https://steamcdn-a.akamaihd.net/steamcommunity/public/images/avatars/ab/abcdef_full.jpg'}}});
    vi.spyOn(client,'setPersona').mockImplementation(()=>{});vi.spyOn(client,'gamesPlayed').mockImplementation(()=>{});
    client.emit('loggedOn');await new Promise(resolve=>setImmediate(resolve));
    expect(account.getState().displayName).toBe('Player');expect(account.getState().avatarUrl).toContain('abcdef_full.jpg');
    (account as any).state.avatarUrl=null;
    client.getPersonas.mockResolvedValue({personas:{[steamId]:{player_name:'Player',avatar_url_full:'https://example.com/track.png'}}});
    await (account as any).loadPersona(steamId);expect(account.getState().avatarUrl).toBeNull();
  });
  it('restores farming after a native achievement operation fails and preserves a manual pause',async()=>{
    const config=ConfigSchema.parse({accounts:[{name:'native',games:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),client=(account as any).client;
    Object.assign((account as any).state,{steamId:'76561198000000000',connectedSince:new Date(),status:'farming',library:[{appid:730,name:'CS2',playtimeMinutes:0}]});
    vi.spyOn(client,'gamesPlayed').mockImplementation(()=>{});
    (account as any).started=true;
    vi.spyOn(account,'start').mockImplementation(async()=>{(account as any).started=true;(account as any).stopped=false;Object.assign((account as any).state,{connectedSince:new Date(),status:account.getState().manualPaused?'paused':'farming'});});
    await expect(account.desktopAchievements(730,async()=>{expect(account.getState().samBusy).toBe(true);throw new Error('SAM_STEAM_OFFLINE');})).rejects.toThrow('SAM_STEAM_OFFLINE');
    expect(account.getState().samBusy).toBe(false);expect(account.getState().lastReportedAt).toBeTypeOf('number');
    account.pause();
    await account.desktopAchievements(730,async()=>({unlocked:1,total:1}));
    expect(account.getState().manualPaused).toBe(true);expect(account.getState().status).toBe('paused');
    expect(account.getState().achievements[730]?.unlocked).toBe(1);
  });
  it('locks native handoff before waiting for the Steam cooldown',async()=>{
    vi.useFakeTimers();
    const config=ConfigSchema.parse({accounts:[{name:'cooldown',games:[730]}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
    Object.assign(internal.state,{steamId:'76561198000000000',connectedSince:new Date(),status:'farming',library:[{appid:730,name:'CS2',playtimeMinutes:0}]});
    internal.steamBlocked=true;internal.samFinishedAt=Date.now();
    vi.spyOn(internal.client,'gamesPlayed').mockImplementation(()=>{});
    const operation=vi.fn(async()=>({unlocked:0,total:1}));
    const first=account.desktopAchievements(730,operation);
    const second=expect(account.desktopAchievements(730,operation)).rejects.toThrow('REQUEST_BUSY');
    internal.steamBlocked=false;await vi.advanceTimersByTimeAsync(100);
    await first;await second;expect(operation).toHaveBeenCalledOnce();expect(account.getState().samBusy).toBe(false);
  });
  it("verifies a manually added app and includes it in the queue",async()=>{
    const config=ConfigSchema.parse({accounts:[{name:'manual',games:['ALL']}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings);const client=(account as any).client;
    (account as any).state.connectedSince=new Date();(account as any).state.status='farming';
    vi.spyOn(client,'getProductInfo').mockResolvedValue({apps:{620:{appinfo:{common:{name:'Portal 2'}}}}} as any);
    vi.spyOn(client,'gamesPlayed').mockImplementation(()=>{});
    await account.addGame(620);
    expect(account.getState().library).toEqual([{
      appid: 620, name: 'Portal 2', playtimeMinutes: 0, waitReason: 'active',
      playtimeDeltaMinutes: null, measuredAt: null
    }]);
    expect(account.getState().queue).toEqual([[620]]);
    expect(config.accounts[0]!.manualGames).toEqual([{appid:620,name:'Portal 2'}]);
    await expect(account.addGame(620)).rejects.toThrow('GAME_EXISTS');
    client.getProductInfo.mockResolvedValue({apps:{}});
    await expect(account.addGame(999999)).rejects.toThrow('GAME_NOT_FOUND');
    expect(account.getState().library).toHaveLength(1);
  });
  it("signs out, clears saved credentials and ignores late refresh tokens",async()=>{
    const directory=mkdtempSync(join(tmpdir(),'hourforge-logout-'));
    try{
      const config=ConfigSchema.parse({accounts:[{name:'logout',games:[730],accountName:'user',password:'secret',sharedSecret:'shared'}],settings:{dataDirectory:directory}});
      const account=new SteamAccount(config.accounts[0]!,config.settings),client=(account as any).client;
      vi.spyOn(client,'gamesPlayed').mockImplementation(()=>{});vi.spyOn(client,'logOff').mockImplementation(()=>{});
      await account.logout();client.emit('refreshToken','late-sensitive-token');
      expect(account.getState().status).toBe('offline');expect(account.getState().steamId).toBeNull();
      expect(config.accounts[0]!.password).toBeUndefined();expect(config.accounts[0]!.sharedSecret).toBeUndefined();
      expect(config.accounts[0]!.loginMethod).toBe('credentials');
      const token=join(directory,'tokens','logout.txt');
      expect(!existsSync(token)||readFileSync(token,'utf8')==='').toBe(true);
      expect(persistTokenMock).not.toHaveBeenCalledWith(expect.anything(),'late-sensitive-token',expect.anything());
    }finally{rmSync(directory,{recursive:true,force:true});}
  });
  it("keeps priority games running across rotations", async () => {
    const config = ConfigSchema.parse({ accounts: [{ name: "priority", games: ["ALL"], priorityGames: [730, 271590], loginMethod: "qr" }] });
    const account = new SteamAccount(config.accounts[0]!, config.settings);
    const client = (account as any).client;
    client.steamID = { getSteamID64: () => "76561198000000000" };
    vi.spyOn(client, "getUserOwnedApps").mockResolvedValue({ apps: [730,271590,...Array.from({length:35},(_,i)=>i+1)].map(appid=>({appid})), app_count:37 });
    vi.spyOn(client,"setPersona").mockImplementation(()=>{});
    vi.spyOn(client,"gamesPlayed").mockImplementation(()=>{});
    client.emit("loggedOn");await new Promise(resolve=>setImmediate(resolve));
    expect(account.getState().gamesPlaying).toHaveLength(32);
    expect(account.getState().gamesPlaying.slice(0,2)).toEqual([730,271590]);
    expect(account.getState().nextGames).toEqual([730,271590,31,32,33,34,35,...Array.from({length:25},(_,i)=>i+1)]);
    account.nextBatch();
    expect(account.getState().gamesPlaying).toEqual([730,271590,31,32,33,34,35,...Array.from({length:25},(_,i)=>i+1)]);
    expect(()=>account.setPreferences({label:'Main',priorityGames:[999999],rotationMinutes:30})).toThrow('PRIORITY_NOT_OWNED');
  });
  it("shows a QR image and cancels a pending login when disconnected",async()=>{
    const config=ConfigSchema.parse({accounts:[{name:'qr',games:['ALL'],loginMethod:'qr'}]});
    const account=new SteamAccount(config.accounts[0]!,config.settings);
    const client=(account as any).client;
    vi.spyOn(client,'gamesPlayed').mockImplementation(()=>{});vi.spyOn(client,'logOff').mockImplementation(()=>{});
    authenticateMock.mockImplementationOnce(async(_config,_data,_timeout,options)=>{
      await options.onQR('https://s.team/q/test');
      return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(new Error('LOGIN_CANCELLED')),{once:true}));
    });
    const starting=account.start();
    await vi.waitFor(()=>expect(account.getState().qrCode).toMatch(/^data:image\/png;base64,/));
    await account.stop();await starting;client.emit('disconnected',0,'Stopped');
    expect(account.getState().status).toBe('offline');expect(account.getState().qrCode).toBeNull();
    expect(account.getState().enabled).toBe(false);
  });
  it("keeps a manual pause when Steam reports that another game has closed", () => {
    const config = ConfigSchema.parse({ accounts: [{ name: "main", games: [730], loginMethod: "qr" }] });
    const account = new SteamAccount(config.accounts[0]!, config.settings);
    const client = (account as any).client;
    vi.spyOn(client, "gamesPlayed").mockImplementation(() => {});
    Object.assign((account as any).state,{status:"farming",connectedSince:new Date()});
    account.pause();
    client.emit("playingState", false);
    expect(account.getState().manualPaused).toBe(true);
    expect(account.getState().status).toBe("paused");
    expect(account.getState().isPaused).toBe(true);
    account.resume();
    expect(account.getState().isPaused).toBe(false);
  });
  it("does not resume farming while another Steam session is playing", () => {
    const config = ConfigSchema.parse({ accounts: [{ name: "main", games: [730], loginMethod: "qr" }] });
    const account = new SteamAccount(config.accounts[0]!, config.settings);
    const client = (account as any).client;
    vi.spyOn(client, "gamesPlayed").mockImplementation(() => {});
    Object.assign((account as any).state,{status:"farming",connectedSince:new Date()});
    client.emit("playingState", true);
    account.pause();
    account.resume();
    expect(account.getState().status).toBe("paused");
    expect(account.getState().isPaused).toBe(true);
    expect(account.getState().manualPaused).toBe(false);
  });
  it("loads the owned library before farming in ALL mode", async () => {
    const config = ConfigSchema.parse({ accounts: [{ name: "all", games: [730, "ALL"], loginMethod: "qr" }] });
    const account = new SteamAccount(config.accounts[0]!, config.settings);
    const client = (account as any).client;
    client.steamID = { getSteamID64: () => "76561198000000000" };
    vi.spyOn(client, "getUserOwnedApps").mockResolvedValue({ apps: [{ appid: 440 }, { appid: 730 }], app_count: 2 });
    vi.spyOn(client, "setPersona").mockImplementation(() => {});
    vi.spyOn(client, "gamesPlayed").mockImplementation(() => {});
    client.emit("loggedOn");
    await new Promise(resolve => setImmediate(resolve));
    expect(account.getState().gamesPlaying).toEqual([730, 440]);
    expect(account.getState().status).toBe("farming");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("skips a timed-out QR account for the rest of the run", async () => {
    vi.useFakeTimers();
    const config = ConfigSchema.parse({
      accounts: [{ name: "main", games: [440], loginMethod: "qr" }],
      settings: { logOnIntervalMs: 10, qrLoginTimeoutMs: 1_000 },
    });
    const account = new SteamAccount(config.accounts[0]!, config.settings);
    authenticateMock.mockRejectedValue(new QRLoginTimeoutError(config.settings.qrLoginTimeoutMs));

    await account.start();

    expect(authenticateMock).toHaveBeenCalledOnce();
    expect(authenticateMock).toHaveBeenCalledWith(
      config.accounts[0],
      config.settings.dataDirectory,
      1_000,
      expect.objectContaining({ signal: expect.any(AbortSignal), onQR: expect.any(Function) }),
    );
    expect(account.getState().status).toBe("skipped");

    await vi.advanceTimersByTimeAsync(100);

    expect(authenticateMock).toHaveBeenCalledOnce();
    await account.stop();
  });

  it("initializes steamAccountName from saved token while preserving configured account name", () => {
    readSavedTokenMock.mockReturnValue({
      refreshToken: "token-abc",
      accountName: "FixtureUser",
    });

    const config = ConfigSchema.parse({
      accounts: [{ name: "main", games: [1623730], loginMethod: "qr" }],
    });
    const account = new SteamAccount(config.accounts[0]!, config.settings);

    const state = account.getState();
    expect(state.name).toBe("main");
    expect(state.steamAccountName).toBe("FixtureUser");
  });

  it("does not attempt a new sign-in or write a session if a stored token cannot be read", async () => {
    const config = ConfigSchema.parse({accounts: [{name: 'unreadable', games: [1], loginMethod: 'qr'}]});
    const unavailable = () => { throw new Error('TOKEN_UNAVAILABLE'); };
    readSavedTokenMock.mockImplementationOnce(unavailable).mockImplementationOnce(unavailable);
    const account = new SteamAccount(config.accounts[0]!, config.settings);
    const expected = {status: 'error', authPhase: 'idle', authError: 'TOKEN_UNAVAILABLE', lastError: 'TOKEN_UNAVAILABLE'};
    expect(account.getState()).toMatchObject(expected);
    vi.spyOn((account as any).client, 'gamesPlayed').mockImplementation(() => {});
    vi.spyOn((account as any).client, 'logOff').mockImplementation(() => {});
    try {
      await account.start();
      expect(account.getState()).toMatchObject(expected);
      expect(authenticateMock).not.toHaveBeenCalled();
      expect(persistTokenMock).not.toHaveBeenCalled();
    } finally { await account.stop(); }
  });

  it("reports a failed renewal without disrupting the active session", () => {
    const config = ConfigSchema.parse({accounts: [{name: 'renewal', games: [1]}]});
    const account = new SteamAccount(config.accounts[0]!, config.settings), internal = account as any;
    Object.assign(internal.state, {status: 'farming', connectedSince: new Date()});
    persistTokenMock.mockImplementationOnce(() => { throw new Error('TOKEN_UNAVAILABLE'); });
    internal.client.emit('refreshToken', 'fake-session');
    expect(account.getState()).toMatchObject({status: 'farming', lastError: 'TOKEN_UNAVAILABLE'});
    expect(JSON.stringify(account.getState())).not.toContain('fake-session');
    internal.client.emit('refreshToken', 'fake-retry');
    expect(account.getState()).toMatchObject({status: 'farming', lastError: null});
  });

  it("leaves an unreadable session intact after an authentication rejection", () => {
    const config = ConfigSchema.parse({accounts: [{name: 'invalid-session', games: [1]}]});
    const account = new SteamAccount(config.accounts[0]!, config.settings), internal = account as any;
    readSavedTokenMock.mockImplementationOnce(() => { throw new Error('TOKEN_UNAVAILABLE'); });
    internal.client.emit('error', Object.assign(new Error('Rejected'), {eresult: SteamUser.EResult.InvalidPassword}));
    expect(account.getState()).toMatchObject({status: 'error', authError: 'TOKEN_UNAVAILABLE', lastError: 'TOKEN_UNAVAILABLE'});
    expect(internal.reconnectTimer).toBeNull();
  });

  it("keeps a display name separate from the real Steam login name", () => {
    const config = ConfigSchema.parse({
      accounts: [{ name: "alt", games: [1623730], loginMethod: "qr" }],
    });
    const account = new SteamAccount(config.accounts[0]!, config.settings);

    // Simulate client accountInfo event
    (account as unknown as { client: { emit: (event: string, ...args: unknown[]) => void } }).client.emit(
      "accountInfo",
      "TestAcc",
    );

    const state = account.getState();
    expect(state.name).toBe("alt");
    expect(state.steamAccountName).toBe("FixtureUser");
    expect(state.displayName).toBe("TestAcc");
  });

  it("skips logon when claimCheck detects duplicate active Steam account", async () => {
    readSavedTokenMock.mockReturnValue({
      refreshToken: "token-abc",
      accountName: "FixtureUser",
    });

    const config = ConfigSchema.parse({
      accounts: [{ name: "alt", games: [1623730], loginMethod: "qr" }],
    });

    const claimCheck = vi.fn((_id: string | null, name: string | null) =>
      name === "FixtureUser" ? "main" : null,
    );
    const account = new SteamAccount(config.accounts[0]!, config.settings, claimCheck);

    await account.start();

    expect(account.getState().status).toBe("skipped");
    expect(account.getState().lastError).toContain("Duplicate session of [main]");
    await account.stop();
  });
});

it('backs off after a steam-session rate-limit error as well as SteamUser errors',async()=>{
 vi.useFakeTimers();
 const config=ConfigSchema.parse({accounts:[{name:'limited',games:[620],loginMethod:'qr'}]});
 const account=new SteamAccount(config.accounts[0]!,config.settings);
 authenticateMock.mockRejectedValue(Object.assign(new Error('Rate limited'),{eresult:84}));
 try{
  await account.start();expect(account.getState()).toMatchObject({status:'rate_limited',authError:'AUTH_RATE_LIMIT'});
  await expect(account.beginLogin('credentials',{accountName:'demo',password:'fixture'})).rejects.toThrow('AUTH_RATE_LIMIT');
  await vi.advanceTimersByTimeAsync(600000);expect(authenticateMock).toHaveBeenCalledOnce();
 }finally{await account.stop();vi.useRealTimers();vi.restoreAllMocks();}
});

it('also blocks Guard retries after Steam rate-limits a submitted code',async()=>{
 const config=ConfigSchema.parse({accounts:[{name:'guard-limited',games:[620]}]});const account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
 internal.state.authPhase='guard';internal.guardSubmit=vi.fn().mockRejectedValue(Object.assign(new Error('Rate limited'),{eresult:84}));
 await expect(account.submitGuardCode('ABCDE')).rejects.toThrow('AUTH_RATE_LIMIT');expect(account.getState().authError).toBe('AUTH_RATE_LIMIT');
 await expect(account.submitGuardCode('FGHIJ')).rejects.toThrow('AUTH_RATE_LIMIT');expect(internal.guardSubmit).toHaveBeenCalledOnce();
 await expect(account.beginLogin('credentials',{accountName:'demo',password:'fixture'})).rejects.toThrow('AUTH_RATE_LIMIT');
});

describe('library synchronization',()=>{
 function fixture(){
  const config=ConfigSchema.parse({accounts:[{name:'new-games',games:['ALL']}],settings:{refreshGamesIntervalMs:1000}}),account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
  Object.assign(internal.state,{steamId:'76561198000000000',connectedSince:new Date(),status:'paused',isPaused:true,manualPaused:true});
  vi.spyOn(internal.client,'gamesPlayed').mockImplementation(()=>{});return {account,internal,config};
 }
 it.each([0, 1, 31, 32])('keeps the account queue and next preview consistent over 35 rounds with %i pins', pins => {
   vi.useFakeTimers();
   const {account, internal} = fixture();
   const games = Array.from({length: 35}, (_, i) => i + 1);
   const counts = games.map(() => 0);
   internal.allGames = games;
   internal.state.library = games.map(appid => ({appid, name: String(appid), playtimeMinutes: 0}));
   try {
     const priorities = games.slice(0, pins);
     account.setPreferences({label: 'Balanced', priorityGames: priorities, rotationMinutes: 5, balancedRotation: true});
     account.resume();
     for (let round = 0; round < games.length; round++) {
       const {gamesPlaying, nextGames} = account.getState();
       expect(gamesPlaying.slice(0, pins)).toEqual(priorities);
       expect(new Set(gamesPlaying).size).toBe(32);
       for (const id of gamesPlaying) counts[Number(id) - 1]++;
       const rotating = counts.slice(pins);
       expect(Math.max(...rotating) - Math.min(...rotating)).toBeLessThanOrEqual(1);
       if (pins < 32) {
         account.nextBatch();
         expect(account.getState().gamesPlaying).toEqual(nextGames);
       } else {
         expect(account.getState().nextBatchAt).toBeNull();
         expect(nextGames).toEqual([]);
       }
     }
     if (!pins) expect(new Set(counts)).toEqual(new Set([32]));
     expect(counts.slice(0, pins).every(count => count === 35)).toBe(true);
   } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
 });
 it('measures only adjacent valid Steam totals, including unchanged zeroes', async () => {
   vi.useFakeTimers();
   const {account, internal} = fixture();
   const read = vi.spyOn(internal.client, 'getUserOwnedApps');
   const refresh = async (values: (number | null | undefined)[]) => {
     vi.setSystemTime(Date.now() + 5 * 60_000);
     read.mockResolvedValueOnce({apps: values.map((playtime_forever, i) => ({appid: i + 1, playtime_forever}))});
     await account.refreshLibrary();
     return account.getState().library;
   };
   try {
     const first = await refresh([100, 0, undefined, 40, 20]);
     expect(first.every(game => game.measuredAt === null && game.playtimeDeltaMinutes === null)).toBe(true);
     const second = await refresh([106, 0, 5, null, 10]);
     expect(second.map(game => game.playtimeDeltaMinutes)).toEqual([6, 0, null, null, null]);
     expect(second.map(game => game.measuredAt)).toEqual([Date.now(), Date.now(), null, null, null]);
     expect(second[3]!.playtimeMinutes).toBe(40);
     const third = await refresh([109, 5, 9, 44, 12]);
     expect(third.map(game => game.playtimeDeltaMinutes)).toEqual([3, 5, 4, null, 2]);
     vi.setSystemTime(Date.now() + 15 * 60_000);
     expect(account.getState().library.every(game => game.measuredAt === null && game.playtimeDeltaMinutes === null)).toBe(true);
     expect((await refresh([109]))[0]?.playtimeDeltaMinutes).toBeNull();
     vi.setSystemTime(Date.now() + 20 * 60_000);
     expect((await refresh([112]))[0]?.playtimeDeltaMinutes).toBeNull();
   } finally { vi.useRealTimers(); vi.restoreAllMocks(); }
 });
 it('clears measurements on failures, license-only fallback and disconnect', async () => {
   const {account, internal} = fixture();
   const read = vi.spyOn(internal.client, 'getUserOwnedApps').mockResolvedValue({apps: [{appid: 1, playtime_forever: 54}]});
   const game = () => account.getState().library[0];
   const waiting = {playtimeMinutes: 54, playtimeDeltaMinutes: null, measuredAt: null};
   try {
     await account.refreshLibrary();
     await account.refreshLibrary();
     expect(game()?.playtimeDeltaMinutes).toBe(0);
     read.mockRejectedValueOnce(new Error('Unavailable'));
     await expect(account.refreshLibrary()).rejects.toThrow('Unavailable');
     expect(game()).toMatchObject(waiting);
     await account.refreshLibrary();
     expect(game()).toMatchObject(waiting);
     await account.refreshLibrary();
     expect(game()?.playtimeDeltaMinutes).toBe(0);
     vi.spyOn(internal, 'licensedGames').mockReturnValue([{appid: 1, name: 'Licensed'}]);
     read.mockRejectedValueOnce(new Error('Unavailable'));
     await account.refreshLibrary();
     expect(account.getState().libraryError).toBe('LIBRARY_PLAYTIME_UNAVAILABLE');
     expect(game()).toMatchObject(waiting);
     await account.refreshLibrary();
     expect(game()).toMatchObject(waiting);
     await account.refreshLibrary();
     expect(game()?.playtimeDeltaMinutes).toBe(0);
     internal.client.emit('disconnected', 0, 'test');
     expect(game()).toMatchObject({...waiting, waitReason: 'offline'});
   } finally { vi.restoreAllMocks(); }
 });
 it('merges newly licensed unplayed games and software, excluding DLC and tools',async()=>{
  const {account,internal}=fixture();
  vi.spyOn(internal.client,'getUserOwnedApps').mockResolvedValue({apps:[{appid:620,name:'Portal 2',playtime_forever:123}]});
  vi.spyOn(internal.client,'getOwnedApps').mockReturnValue([620,900001,900002,900003,900004]);
  internal.client.picsCache.apps={900001:{appinfo:{common:{name:'Brand new free game',type:'Game'}}},900002:{appinfo:{common:{name:'DLC',type:'DLC'}}},900003:{appinfo:{common:{name:'Dedicated server',type:'Tool'}}},900004:{appinfo:{common:{name:'New software',type:'Application'}}}};
  internal.client.emit('ownershipCached');
  await vi.waitFor(()=>expect(account.getState().library.some(g=>g.appid===900001)).toBe(true));
  expect(account.getState().library.map(g=>g.appid)).toEqual([620,900001,900004]);
  expect(account.getState().library.find(g=>g.appid===900001)).toMatchObject({name:'Brand new free game',playtimeMinutes:0});expect(account.getState().manualPaused).toBe(true);
 });
 it('shares an in-flight refresh and does not reset rotation on refresh',async()=>{
  const {account,internal}=fixture();let finish!:(r:any)=>void;
  const read=vi.spyOn(internal.client,'getUserOwnedApps').mockImplementation(()=>new Promise(resolve=>finish=resolve));
  internal.batchIndex=2;internal.batchStartedAt=Date.now()-60000;const began=internal.batchStartedAt;
  const first=account.refreshLibrary(),second=account.refreshLibrary();let secondDone=false;void second.then(()=>secondDone=true);
  await Promise.resolve();expect(secondDone).toBe(false);expect(read).toHaveBeenCalledOnce();finish({apps:[{appid:620,name:'Demo',playtime_forever:0}]});await Promise.all([first,second]);
  expect(internal.batchIndex).toBe(2);expect(internal.batchStartedAt).toBe(began);
 });
 it('periodically checks for additions even while farming is paused',async()=>{
  vi.useFakeTimers();const {account,internal}=fixture();vi.spyOn(internal,'logOn').mockResolvedValue();
  const read=vi.spyOn(internal.client,'getUserOwnedApps').mockResolvedValueOnce({apps:[{appid:620,name:'First',playtime_forever:0}]}).mockResolvedValue({apps:[{appid:620,name:'First',playtime_forever:0},{appid:900001,name:'New game',playtime_forever:0}]});
  try{await account.start();await account.refreshLibrary();await vi.advanceTimersByTimeAsync(300000);expect(read).toHaveBeenCalledTimes(2);expect(account.getState().library.map(g=>g.appid)).toContain(900001);}finally{await account.stop();vi.useRealTimers();vi.restoreAllMocks();}
 });
 it('recovers from an initial library failure when license data arrives later',async()=>{
  const {account,internal}=fixture();internal.client.steamID={getSteamID64:()=> '76561198000000000'};vi.spyOn(internal.client,'setPersona').mockImplementation(()=>{});
  vi.spyOn(internal.client,'getUserOwnedApps').mockRejectedValue(new Error('Unavailable'));vi.spyOn(internal.client,'getOwnedApps').mockReturnValue([900001]);
  internal.client.emit('loggedOn');await vi.waitFor(()=>expect(account.getState().connectedSince).not.toBeNull());
  internal.client.picsCache.apps={900001:{appinfo:{common:{name:'Recovered game',type:'Game'}}}};internal.client.emit('ownershipCached');
  await vi.waitFor(()=>expect(account.getState().library.map(g=>g.appid)).toEqual([900001]));expect(account.getState().status).toBe('paused');expect(account.getState().manualPaused).toBe(true);
 });
 it('does not overwrite a new session with an older refresh result',async()=>{
  const {account,internal}=fixture();let finish!:(r:any)=>void;
  const read=vi.spyOn(internal.client,'getUserOwnedApps').mockImplementationOnce(()=>new Promise(resolve=>finish=resolve)).mockResolvedValue({apps:[{appid:730,name:'Current session game',playtime_forever:1}]});
  vi.spyOn(internal.client,'logOff').mockImplementation(()=>{});const old=account.refreshLibrary();await account.stop();
  internal.stopped=false;Object.assign(internal.state,{steamId:'76561198000000001',connectedSince:new Date(),status:'paused'});await account.refreshLibrary();finish({apps:[{appid:620,name:'Old session game',playtime_forever:1}]});await old;
  expect(read).toHaveBeenCalledTimes(2);expect(account.getState().library.map(g=>g.appid)).toEqual([730]);expect(account.getState().libraryRefreshing).toBe(false);
 });
 it('keeps licensed games usable if the profile library endpoint is unavailable',async()=>{
  const {account,internal}=fixture();vi.spyOn(internal.client,'getUserOwnedApps').mockRejectedValue(new Error('Profile unavailable'));vi.spyOn(internal.client,'getOwnedApps').mockReturnValue([900001]);
  internal.client.picsCache.apps={900001:{appinfo:{common:{name:'Licensed game',type:'Game'}}}};
  internal.client.emit('ownershipCached');await vi.waitFor(()=>expect(account.getState().library.map(g=>g.appid)).toEqual([900001]));
 });
});

it('keeps 32 reported games when the rotation timer reaches the final partial group',()=>{
 vi.useFakeTimers();try{
  const config=ConfigSchema.parse({accounts:[{name:'full-groups',games:['ALL'],rotationMinutes:15}]}),account=new SteamAccount(config.accounts[0]!,config.settings),internal=account as any;
  internal.allGames=Array.from({length:35},(_,i)=>i+1);internal.batchStartedAt=Date.now();Object.assign(internal.state,{status:'farming',connectedSince:new Date(),isPaused:false});
  const report=vi.spyOn(internal.client,'gamesPlayed').mockImplementation(()=>{});
  internal.refreshGames();expect(report.mock.calls.at(-1)![0]).toHaveLength(32);
  vi.setSystemTime(Date.now()+15*60000);internal.refreshGames();
  expect(account.getState().gamesPlaying).toHaveLength(32);expect(account.getState().gamesPlaying).toEqual([33,34,35,...Array.from({length:29},(_,i)=>i+1)]);
  expect(report.mock.calls.at(-1)![0]).toHaveLength(32);expect(account.getState().queue.every(group=>group.length===32)).toBe(true);expect(account.getState().nextGames).toHaveLength(32);
 }finally{vi.useRealTimers();vi.restoreAllMocks();}
});

describe('saved playtime state and goals',()=>{
 it('advances the balanced ring at exact deadlines and preserves it across pauses and a restart', async () => {
   vi.useFakeTimers();
   const {dir, account, config, a} = setup('balanced-resume');
   try {
     account.setPreferences({label: 'Test', priorityGames: [], rotationMinutes: 5, balancedRotation: true});
     expect(account.getState().gamesPlaying[0]).toBe(1);
     await vi.advanceTimersByTimeAsync(5 * 60_000);
     expect(account.getState().gamesPlaying[0]).toBe(33);
     expect(account.getState().nextGames[0]).toBe(30);
     await vi.advanceTimersByTimeAsync(2 * 60_000);
     account.pause();
     const saved = [...account.getState().gamesPlaying];
     await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
     const again = new SteamAccount(config.accounts[0]!, config.settings), b = again as any;
     vi.spyOn(b.client, 'gamesPlayed').mockImplementation(() => {});
     vi.spyOn(b.client, 'getUserOwnedApps').mockResolvedValue({apps: a.state.library.map((g:any) => ({appid: g.appid, playtime_forever: 0}))});
     Object.assign(b.state, {status: 'paused', steamId: '76561198000000000', connectedSince: new Date()});
     await again.refreshLibrary();
     expect(again.getState()).toMatchObject({gamesPlaying: saved, manualPaused: true, nextBatchAt: null});
     again.resume();
     expect(again.getState().nextBatchAt).toBe(Date.now() + 3 * 60_000);
     await vi.advanceTimersByTimeAsync(3 * 60_000);
     expect(again.getState().gamesPlaying[0]).toBe(30);
     expect(again.getState().nextGames[0]).toBe(27);
     again.setMode('fixed');
     await vi.advanceTimersByTimeAsync(6 * 60_000);
     again.setMode('hours');
     expect(again.getState().gamesPlaying[0]).toBe(30);
     again.nextBatch();
     expect(again.getState().gamesPlaying[0]).toBe(27);
   } finally { vi.useRealTimers(); vi.restoreAllMocks(); rmSync(dir, {recursive:true, force:true}); }
 });
 it('anchors balanced groups by App ID as priorities, goals, cards and ownership change', async () => {
   vi.useFakeTimers();
   const {dir, account, a} = setup('balanced-changes');
   const preferences = {label: 'Test', priorityGames: [] as number[], rotationMinutes: 5};
   try {
     account.setPreferences({...preferences, balancedRotation: true});
     account.nextBatch();
     expect(account.getState().gamesPlaying[0]).toBe(33);
     const end = account.getState().nextBatchAt;
     vi.setSystemTime(Date.now() + 60_000);
     account.setPreferences({...preferences, priorityGames: [33]});
     expect(account.getState().balancedRotation).toBe(true);
     expect(account.getState().gamesPlaying.slice(0, 3)).toEqual([33, 34, 35]);
     expect(account.getState().nextBatchAt).toBe(end);
     a.state.steamId = '76561198000000000';
     const apps = a.allGames.filter((id:number) => id !== 34).map((appid:number) => ({appid, playtime_forever: 5}));
     apps.push({appid: 36, playtime_forever: 0});
     vi.spyOn(a.client, 'getUserOwnedApps').mockResolvedValue({apps});
     await account.refreshLibrary();
     expect(account.getState().gamesPlaying.slice(0, 3)).toEqual([33, 35, 36]);
     account.setGoal(35, 5);
     expect(account.getState().gamesPlaying.slice(0, 3)).toEqual([33, 36, 1]);
     a.state.cardQueue = [{appid: 19, remaining: 2, name: 'Card'}];
     account.setMode('cards');
     expect(account.getState().gamesPlaying).toEqual([19]);
     vi.setSystemTime(Date.now() + 40 * 60_000);
     account.setMode('hours');
     expect(account.getState().gamesPlaying.slice(0, 3)).toEqual([33, 36, 1]);
     expect(account.getState().nextBatchAt).toBe(Date.now() + 4 * 60_000);
     expect(() => account.setPreferences({...preferences, balancedRotation: false}, () => { throw new Error('disk'); })).toThrow('disk');
     expect(account.getState().balancedRotation).toBe(true);
     account.setPreferences({...preferences, balancedRotation: false});
     expect(account.getState().gamesPlaying[0]).toBe(1);
     account.nextBatch();
     account.nextBatch();
     expect(account.getState().gamesPlaying[0]).toBe(1);
   } finally { vi.useRealTimers(); vi.restoreAllMocks(); rmSync(dir, {recursive:true, force:true}); }
 });
 it('identifies the first upcoming group, active session state, full pins, completed goals and mode exclusions', () => {
   vi.useFakeTimers();
   const {dir, account, a} = setup('reasons');
   const game = (id: number) => account.getState().library.find(g => g.appid === id)!;
   const pin = (n: number) => account.setPreferences({label: 'Test', priorityGames: a.allGames.slice(0,n), rotationMinutes: 5});
   try {
     pin(31);
     expect(game(32).waitReason).toBe('active');
     expect(game(34)).toMatchObject({waitReason:'group', waitGroup:3});
     account.nextBatch();
     expect(game(34)).toMatchObject({waitReason:'group', waitGroup:2});
     expect(game(33).waitReason).toBe('active');
     account.pause();
     expect(game(33).waitReason).toBe('paused');
     account.resume();
     a.client.emit('playingState', true);
     expect(game(33).waitReason).toBe('paused');
     a.client.emit('playingState', false);
     expect(game(33).waitReason).toBe('active');
     pin(32);
     expect(game(33).waitReason).toBe('full');
     expect(game(33).waitGroup).toBeUndefined();
     account.setMode('fixed');
     expect(game(33).waitReason).toBe('unselected');
     a.state.cardQueue = [{appid: 33, remaining: 2}, {appid: 34, remaining: 1}];
     account.setMode('cards');
     expect(game(33).waitReason).toBe('active');
     expect(game(34).waitReason).toBe('cards');
     expect(game(2).waitReason).toBe('cards');
     account.setGoal(1, 100);
     expect(game(1).waitReason).toBe('goal');
     account.setMode('hours');
     expect(game(1).waitReason).toBe('goal');
     expect(game(33).waitReason).toBe('active');
     a.client.emit('disconnected', 0, 'test');
     expect(game(33).waitReason).toBe('offline');
   } finally { vi.useRealTimers(); vi.restoreAllMocks(); rmSync(dir, {recursive:true, force:true}); }
 });
 it('reports the group immediately after a short pause and after a Steam block',()=>{
  vi.useFakeTimers();
  const {dir,account,a}=setup('quick-resume');
  try {
   a.refreshGames();
   const expected=[...a.state.gamesPlaying];
   account.pause();
   expect(a.client.gamesPlayed).toHaveBeenLastCalledWith([]);
   account.resume();
   expect(a.client.gamesPlayed).toHaveBeenLastCalledWith(expected);
   a.client.gamesPlayed.mockClear();
   a.client.emit('playingState',true);
   a.client.emit('playingState',false);
   expect(a.client.gamesPlayed).toHaveBeenCalledWith(expected);
  } finally {vi.useRealTimers();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('rotates on the exact active minute even between refresh ticks',async()=>{
  vi.useFakeTimers();
  const {dir,account,a}=setup('rotation-deadline');
  try {
   vi.spyOn(a,'logOn').mockResolvedValue();
   vi.spyOn(a.client,'logOff').mockImplementation(()=>{});
   await account.start();
   account.setPreferences({label:'Seven',priorityGames:[],rotationMinutes:7});
   await vi.advanceTimersByTimeAsync(2*60000);
   account.pause();
   await vi.advanceTimersByTimeAsync(6*60000);
   account.resume();
   await vi.advanceTimersByTimeAsync(5*60000-1);
   expect(a.state.batchIndex).toBe(0);
   await vi.advanceTimersByTimeAsync(1);
   expect(a.state.batchIndex).toBe(1);
   expect(a.state.gamesPlaying[0]).toBe(33);
  } finally {await account.stop();vi.useRealTimers();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('keeps the hours clock frozen during selected-only mode and offline resume',async()=>{
  vi.useFakeTimers();
  const {dir,account,a}=setup('fixed-pause');
  try {
   a.refreshGames();
   account.setMode('fixed');
   vi.setSystemTime(Date.now()+3600000);
   account.setMode('hours');
   expect(a.state.nextBatchAt-Date.now()).toBe(1200000);
   a.client.emit('disconnected',0);
   account.resume();
   vi.setSystemTime(Date.now()+3600000);
   Object.assign(a.state,{connectedSince:new Date(),status:'farming'});
   a.refreshGames();
   expect(a.state.nextBatchAt-Date.now()).toBe(1200000);
  } finally {vi.useRealTimers();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('clears the previous library, goal results and card state on logout',async()=>{
  const {dir,account,a}=setup('clear-login');
  try {
   vi.spyOn(a.client,'logOff').mockImplementation(()=>{});
   Object.assign(a.state,{cardQueue:[{appid:2,name:'Old',remaining:2}],libraryCheckedAt:123,libraryError:'LIBRARY_UNAVAILABLE'});
   account.setGoal(1,120);
   await account.logout();
   a.client.emit('accountInfo','Late profile');
   expect(account.getState()).toMatchObject({
    library:[],libraryCheckedAt:null,libraryError:null,eligibleCardQueue:[],completedGoalIds:[],
    displayName:null,eligibleGameCount:0,hourGoals:{1:120}
   });
  } finally {vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('ignores a delayed loggedOn continuation after disconnecting mid-refresh',async()=>{
  const {dir,account,a}=setup('disconnect');
  try {
   a.client.steamID={getSteamID64:()=> '76561198000000000'};
   vi.spyOn(a.client,'setPersona').mockImplementation(()=>{});
   vi.spyOn(a.client,'getPersonas').mockResolvedValue({personas:{}});
   let finish!:(value:unknown)=>void;
   vi.spyOn(a.client,'getUserOwnedApps').mockImplementation(()=>new Promise(resolve=>finish=resolve));
   a.client.emit('loggedOn');
   a.client.emit('disconnected',0);
   finish({apps:[{appid:99999}]});
   await new Promise(resolve=>setImmediate(resolve));
   expect(account.getState()).toMatchObject({status:'reconnecting',connectedSince:null,libraryRefreshing:false});
   expect(a.client.gamesPlayed).not.toHaveBeenCalled();
   expect(a.state.library).toHaveLength(35);
  } finally {vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('previews all saved IDs without exceeding 32 games per group or report',async()=>{
   const ids=Array.from({length:65},(_,i)=>i+1);
   const {dir,account,a}=setup('large-list',ids);
   try{
     expect(account.getState().gamesPlaying).toHaveLength(32);
     a.refreshGames();
     const groups=account.getState().queue;
     expect(groups).toHaveLength(3);
     expect(groups.every(group=>group.length<=32 && new Set(group).size===group.length)).toBe(true);
     expect(new Set(groups.flat())).toEqual(new Set(ids));
     expect(a.client.gamesPlayed).toHaveBeenLastCalledWith(ids.slice(0,32));
     a.state.priorityGames=ids.slice(0,32);
     a.refreshGames();
     expect(account.getState().queue).toEqual([ids.slice(0,32)]);
     expect(account.getState().library.find(game=>game.appid===33)?.waitReason).toBe('full');
   }finally{await account.stop();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 function setup(name:string,games:(number|string)[]=['ALL']){const dir=mkdtempSync(join(tmpdir(),'hourforge-resume-'));const config=ConfigSchema.parse({accounts:[{name,games}],settings:{dataDirectory:dir}});const account=new SteamAccount(config.accounts[0]!,config.settings),a=account as any;a.allGames=Array.from({length:35},(_,i)=>i+1);Object.assign(a.state,{status:'farming',connectedSince:new Date(),library:a.allGames.map((appid:number)=>({appid,name:'Demo '+appid,playtimeMinutes:appid===1?120:0}))});vi.spyOn(a.client,'gamesPlayed').mockImplementation(()=>{});a.batchStartedAt=Date.now()-600000;return {dir,config,account,a};}
 it('skips identical periodic checkpoints and retries after a failed save', async()=>{
   const runtime=await import('../src/runtime-state.js');
   const save=vi.spyOn(runtime,'saveRuntime');
   const {dir,account,a}=setup('idle-snapshot');
   try {
     a.suspendedAt=Date.now();
     account.checkpoint();
     account.checkpoint(true);
     expect(save).toHaveBeenCalledTimes(1);
     a.record('paused');
     save.mockImplementationOnce(()=>{throw Error('full');});
     account.checkpoint(true);
     expect(account.getState().runtimeError).toBe('CONFIG_SAVE_FAILED');
     account.checkpoint(true);
     expect(account.getState().runtimeError).toBeNull();
     expect(save).toHaveBeenCalledTimes(3);
     account.checkpoint();
     expect(save).toHaveBeenCalledTimes(4);
   } finally {save.mockRestore();rmSync(dir,{recursive:true,force:true});}
 });
 it('combines desktop detection and Steam blocking without overriding a manual pause',()=>{
   vi.useFakeTimers();
   const {dir,account,a}=setup('desktop-mixed');
   try{
     a.refreshGames();
     const deadline=a.state.nextBatchAt;
     account.localGameChanged(730);
     expect(account.getState()).toMatchObject({pauseReason:'local',playingAppId:730,status:'paused',nextBatchAt:null});
     expect(a.client.gamesPlayed).toHaveBeenLastCalledWith([]);
     a.client.emit('playingState',true,440);
     account.localGameChanged(0);
     expect(account.getState()).toMatchObject({pauseReason:'steam',playingAppId:440,status:'paused'});
     vi.setSystemTime(Date.now()+300000);
     a.client.emit('playingState',false);
     expect(account.getState()).toMatchObject({pauseReason:null,status:'farming',nextBatchAt:deadline+300000});
     account.localGameChanged(730);
     account.pause();
     account.localGameChanged(0);
     expect(account.getState()).toMatchObject({manualPaused:true,pauseReason:'manual',status:'paused'});
     account.resume();
     expect(account.getState().status).toBe('farming');
   }finally{vi.useRealTimers();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('saves custom order, pins and mode, applies one-click presets and rejects failed writes atomically',()=>{
   const {dir,account,a}=setup('desktop-profile');
   try{
     const save=vi.fn();
     account.setPreferences({label:'Desktop',rotationMinutes:45,priorityGames:[2],gameOrder:[34,33,1]});
     expect(account.getState().gamesPlaying.slice(0,4)).toEqual([2,34,33,1]);
     account.applyProfile('save',save);
     account.applyProfile('balanced',save);
     expect(account.getState().balancedRotation).toBe(true);
     account.applyProfile('selected',save);
     expect(account.getState().gamesPlaying).toEqual([2]);
     account.setPreferences({label:'Desktop',rotationMinutes:20,priorityGames:[],gameOrder:[5]});
     account.applyProfile('custom',save);
     expect(account.getState()).toMatchObject({mode:'hours',hasCustomProfile:true,rotationMinutes:45,priorityGames:[2],gameOrder:[34,33,1]});
     expect(()=>account.applyProfile('cards',()=>{throw Error('disk');})).toThrow('disk');
     expect(account.getState().mode).toBe('hours');
     expect(()=>account.setPreferences({label:'Desktop',rotationMinutes:20,priorityGames:[],gameOrder:[999]})).toThrow('PRIORITY_NOT_OWNED');
     account.setGoal(1,600,save,35);
     expect(account.getState().goalPace[1]).toBe(35);
     expect(()=>account.setGoal(1,600,save,1441)).toThrow('INVALID_SETTINGS');
     account.setGoal(1,null,save);
     expect(account.getState().goalPace[1]).toBeUndefined();
     a.state.cardStatus='ready';a.state.cardQueue=[{appid:2,name:'Check',remaining:1}];
     a.refreshGames();a.state.cardQueue=[];a.refreshGames();a.refreshGames();
     expect(a.state.events.filter((e:any)=>e.kind==='cardsEmpty')).toHaveLength(1);
     a.client.emit('disconnected',0,'test');
     expect(a.state.events.filter((e:any)=>e.kind==='disconnected')).toHaveLength(1);
   }finally{vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('freezes remaining time while paused and preserves a label-only change',()=>{vi.useFakeTimers();const {dir,account,a}=setup('freeze');try{a.batchIndex=1;account.pause();const start=a.batchStartedAt;vi.setSystemTime(Date.now()+3600000);account.setPreferences({label:'Renamed',priorityGames:[],rotationMinutes:30});expect(a.batchIndex).toBe(1);account.resume();expect(a.batchIndex).toBe(1);expect(a.state.nextBatchAt-Date.now()).toBe(1200000);expect(a.batchStartedAt).toBeGreaterThan(start);}finally{vi.useRealTimers();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}});
 it('restores group, remaining time and pause after recreation',()=>{const {dir,config,account,a}=setup('recreate');try{a.batchIndex=1;account.pause();const again=new SteamAccount(config.accounts[0]!,config.settings),b=again as any;expect(again.getState().manualPaused).toBe(true);expect(b.batchIndex).toBe(1);expect(b.savedRemainingMs).toBeGreaterThan(1199000);expect(b.savedRemainingMs).toBeLessThanOrEqual(1200000);}finally{rmSync(dir,{recursive:true,force:true});vi.restoreAllMocks();}});
 it('restores a running group without counting the time the application was closed',async()=>{
  vi.useFakeTimers();const {dir,config,account,a}=setup('offline-time');try{a.batchIndex=1;account.checkpoint();const at=Date.now();vi.setSystemTime(at+86400000);const again=new SteamAccount(config.accounts[0]!,config.settings),b=again as any;b.state.steamId='76561198000000000';b.state.status='online';b.state.connectedSince=null;vi.spyOn(b.client,'getUserOwnedApps').mockResolvedValue({apps:a.state.library.map((g:any)=>({...g,playtime_forever:0}))});vi.spyOn(b.client,'gamesPlayed').mockImplementation(()=>{});await again.refreshLibrary();Object.assign(b.state,{status:'farming',connectedSince:new Date()});b.refreshGames();expect(b.batchIndex).toBe(1);expect(b.state.nextBatchAt-Date.now()).toBe(1200000);}finally{vi.useRealTimers();vi.restoreAllMocks();rmSync(dir,{recursive:true,force:true});}
 });
 it('keeps the full library visible but reports only explicit game scope', () => {
   const {dir, account, a} = setup('scope', [1]);
   try {
     a.refreshGames();
     expect(account.getState().library).toHaveLength(35);
     expect(account.getState().gamesPlaying).toEqual([1]);
     expect(account.getState().library.slice(1).every(game => game.waitReason === 'unselected')).toBe(true);
   } finally { rmSync(dir, {recursive:true, force:true}); vi.restoreAllMocks(); }
 });
 it('removes a goal-completed game only after refreshed Steam totals confirm it',async()=>{
  const {dir,account,a}=setup('confirmed-goal');try{a.state.steamId='76561198000000000';account.setGoal(1,600);a.refreshGames();expect(account.getState().gamesPlaying).toContain(1);vi.spyOn(a.client,'getUserOwnedApps').mockResolvedValue({apps:a.state.library.map((g:any)=>({...g,playtime_forever:g.appid===1?600:0}))});await account.refreshLibrary();expect(account.getState().gamesPlaying).not.toContain(1);expect(account.getState().completedGoalIds).toContain(1);expect(account.getState().events.some(e=>e.kind==='goalReached')).toBe(true);expect(account.getState().gamesPlaying).toHaveLength(32);}finally{rmSync(dir,{recursive:true,force:true});vi.restoreAllMocks();}
 });
 it('excludes completed hour goals from priority, card and hours queues without deleting games',()=>{const {dir,account,a}=setup('goals');try{account.setGoal(1,120);a.state.priorityGames=[1];a.state.cardQueue=[{appid:1,name:'Done',remaining:1},{appid:2,name:'Next',remaining:2}];account.setMode('cards');expect(account.getState().gamesPlaying).toEqual([2]);account.setMode('hours');expect(account.getState().gamesPlaying).not.toContain(1);expect(account.getState().gamesPlaying).toHaveLength(32);expect(account.getState().library).toHaveLength(35);account.setGoal(1,null);expect(a.config.hourGoals['1']).toBeUndefined();}finally{rmSync(dir,{recursive:true,force:true});vi.restoreAllMocks();}});
});

it('keeps an explicit configured game active before metadata has loaded',()=>{
 const config=ConfigSchema.parse({accounts:[{name:'explicit-start',games:[730]}]}),account=new SteamAccount(config.accounts[0]!,config.settings),a=account as any;Object.assign(a.state,{status:'farming',connectedSince:new Date()});const report=vi.spyOn(a.client,'gamesPlayed').mockImplementation(()=>{});a.refreshGames();expect(report).toHaveBeenLastCalledWith([730]);vi.restoreAllMocks();
});
