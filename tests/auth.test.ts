import {EventEmitter} from 'node:events';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {mkdtempSync,rmSync,existsSync,readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
const mock=vi.hoisted(()=>({session:null as any,start:vi.fn(),submit:vi.fn(),cancel:vi.fn()}));
vi.mock('steam-session',async(importOriginal)=>{
 const original=await importOriginal<typeof import('steam-session')>();
 return {...original,LoginSession:class extends EventEmitter{
   refreshToken='';accountName='test-user';loginTimeout=0;
   constructor(){super();mock.session=this;}
   startWithCredentials=mock.start;startWithQR=mock.start;submitSteamGuardCode=mock.submit;cancelLoginAttempt=mock.cancel;
 }};
});
import {authenticate,clearSavedToken,loginError,persistToken,readSavedToken} from '../src/auth.js';
import {tokenVault} from '../src/token-vault.js';
import {AccountSchema} from '../src/config.js';
const folders:string[]=[];
const directory=()=>{const d=mkdtempSync(join(tmpdir(),'hourforge-auth-'));folders.push(d);return d;};
const account=()=>AccountSchema.parse({name:'test',games:['ALL'],loginMethod:'credentials',accountName:'test-user',password:'private-password'});
afterEach(()=>{vi.clearAllMocks();for(const f of folders.splice(0))rmSync(f,{recursive:true,force:true});});
describe('saved authentication', () => {
  it('never starts another login automatically when the saved entry is unreadable', async () => {
    const dir = directory(), path = join(dir,'tokens','test.txt');
    mkdirSync(join(dir,'tokens'));
    writeFileSync(path, '{"format":"invalid","data":"sensitive"}');
    await expect(authenticate(account(), dir)).rejects.toThrow('TOKEN_UNAVAILABLE');
    expect(loginError(new Error('TOKEN_UNAVAILABLE'))).toBe('TOKEN_UNAVAILABLE');
    expect(mock.start).not.toHaveBeenCalled();
    expect(readFileSync(path, 'utf8')).toContain('sensitive');
  });

  it.runIf(process.platform === 'win32')('round-trips a saved login through Windows CurrentUser DPAPI', async () => {
    const dir = directory(), path = join(dir, 'tokens', 'test.txt');
    const saved = { refreshToken: 'synthetic-token', accountName: 'Örnek' };
    persistToken(path, saved.refreshToken, saved.accountName);
    expect(tokenVault.migrate(path, true, true)).toBe('protected');
    expect(readFileSync(path,'utf8')).not.toMatch(/synthetic-token|Örnek/);
    expect(await authenticate(account(), dir)).toEqual(saved);
    expect(mock.start).not.toHaveBeenCalled();
    persistToken(path, 'renewed-token', saved.accountName);
    expect(readFileSync(path, 'utf8')).not.toContain('renewed-token');
    const protectedSource = readFileSync(path, 'utf8');
    const damaged = JSON.stringify({
      ...JSON.parse(protectedSource), data: Buffer.from('damaged test record').toString('base64'),
    });
    writeFileSync(path, damaged);
    expect(tokenVault.status(path)).toBe('unavailable');
    expect(() => persistToken(path, 'replacement')).toThrow(/^TOKEN_UNAVAILABLE$/);
    expect(() => tokenVault.migrate(path, false, true)).toThrow(/^TOKEN_UNAVAILABLE$/);
    expect(readFileSync(path, 'utf8')).toBe(damaged);
    writeFileSync(path, protectedSource);
    expect(tokenVault.migrate(path, false, true)).toBe('available');
    expect(readSavedToken(path)).toEqual({ ...saved, refreshToken: 'renewed-token' });
    clearSavedToken('test', dir);
    expect(readSavedToken(path)).toBeNull();
  }, 30_000);
});
describe('credential login lifecycle',()=>{
 it('keeps the QR challenge out of redirected terminal output',async()=>{
   const qr=await import('qrcode-terminal');
   const generate=vi.spyOn(qr.default,'generate').mockImplementation(()=>{});
   const tty=Object.getOwnPropertyDescriptor(process.stdout,'isTTY');
   Object.defineProperty(process.stdout,'isTTY',{configurable:true,value:false});
   mock.start.mockResolvedValue({qrChallengeUrl:'example'});
   const abort=new AbortController(),onQR=vi.fn(()=>abort.abort());
   try {
     await expect(authenticate({...account(),loginMethod:'qr'},directory(),1000,{signal:abort.signal,onQR})).rejects.toThrow('LOGIN_CANCELLED');
     expect(onQR).toHaveBeenCalledWith('example');
     expect(generate).not.toHaveBeenCalled();
   } finally {
     generate.mockRestore();
     if(tty)Object.defineProperty(process.stdout,'isTTY',tty);
     else Reflect.deleteProperty(process.stdout,'isTTY');
   }
 });
 it('does not persist a session if cancellation arrives just after approval',async()=>{
   const dir=directory(),abort=new AbortController();
   mock.start.mockImplementation(async()=>{
     mock.session.refreshToken='cancelled-session';
     mock.session.emit('authenticated');
     abort.abort();
     return {actionRequired:false};
   });
   await expect(authenticate(account(),dir,120000,{signal:abort.signal})).rejects.toThrow();
   expect(existsSync(join(dir,'tokens','test.txt'))).toBe(false);
 });
 it('handles an immediate no-Guard authentication event and saves only the session token',async()=>{
   const dir=directory();mock.start.mockImplementation(async()=>{mock.session.refreshToken='saved-session';mock.session.emit('authenticated');return {actionRequired:false};});
   const result=await authenticate(account(),dir);
   expect(result.refreshToken).toBe('saved-session');
   const saved=readFileSync(join(dir,'tokens','test.txt'),'utf8');expect(saved).toContain('saved-session');expect(saved).not.toContain('private-password');
 });
 it('keeps one session while a Guard code is retried',async()=>{
   mock.start.mockResolvedValue({actionRequired:true,validActions:[{type:2}]});
   mock.submit.mockRejectedValueOnce(Object.assign(new Error('Invalid code'),{eresult:65})).mockImplementationOnce(async()=>{mock.session.refreshToken='verified-session';mock.session.emit('authenticated');});
   let submit:any;const onGuard=vi.fn((_challenge,send)=>{submit=send;});
   const task=authenticate(account(),directory(),120000,{onGuard});
   await vi.waitFor(()=>expect(onGuard).toHaveBeenCalled());
   expect(onGuard.mock.calls[0]![0].methods).toEqual(['email']);
   await expect(submit('WRONG')).rejects.toThrow();await submit('ABCDE');
   expect((await task).refreshToken).toBe('verified-session');expect(mock.start).toHaveBeenCalledOnce();
 });
 it('cancels a pending login without saving a token',async()=>{
   const dir=directory(),abort=new AbortController();mock.start.mockResolvedValue({actionRequired:true,validActions:[{type:3}]});
   const task=authenticate(account(),dir,120000,{signal:abort.signal});const rejected=expect(task).rejects.toThrow('LOGIN_CANCELLED');
   await new Promise(resolve=>setImmediate(resolve));abort.abort();await rejected;
   expect(mock.cancel).toHaveBeenCalled();expect(existsSync(join(dir,'tokens','test.txt'))).toBe(false);
 });
});
