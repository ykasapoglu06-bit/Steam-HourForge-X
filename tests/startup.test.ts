import { expect, it } from 'vitest';
import { startDashboard } from '../src/dashboard.js';
import { startupExitCode } from '../src/startup.js';

it('distinguishes a real busy dashboard port and allows retry when it is free',async()=>{
  const manager={getStates:()=>[]} as any;
  const first=await startDashboard(manager,0);
  const port=(first.address() as {port:number}).port;
  try{
    const fault=await startDashboard(manager,port).catch(error=>error);
    expect(fault.code).toBe('EADDRINUSE');
    expect(startupExitCode(fault)).toBe(41);
    expect(first.listening).toBe(true);
  }finally{first.close();}
  const next=await startDashboard(manager,port);
  try{expect(next.listening).toBe(true);}finally{next.close();}
});
it('never labels permissions, malformed settings or other errors as a busy port',()=>{
  expect(startupExitCode({syscall:'listen',code:'EACCES'})).toBe(42);
  expect(startupExitCode(new SyntaxError('bad JSON'))).toBe(43);
  expect(startupExitCode({name:'ZodError'})).toBe(43);
  expect(startupExitCode(new Error('CONFIG_SAVE_FAILED'))).toBe(44);
  expect(startupExitCode({syscall:'open',code:'EACCES'})).toBe(44);
  expect(startupExitCode({syscall:'connect',code:'EADDRINUSE'})).toBe(1);
  expect(startupExitCode(new Error('failure'))).toBe(1);
  expect(startupExitCode(null)).toBe(1);
});
