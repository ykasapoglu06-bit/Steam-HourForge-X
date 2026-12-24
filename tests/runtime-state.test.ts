import {expect,it} from 'vitest';import {mkdtempSync,rmSync,writeFileSync,readdirSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {readRuntime,saveRuntime} from '../src/runtime-state.js';
it('keeps a validated rotation cursor separate from the legacy group counter', () => {
  const dir = mkdtempSync(join(tmpdir(), 'hourforge-cursor-'));
  try {
    const saved = {group: 4, cursorAppid: 30, remainingMs: 80000, manualPaused: true, events: []};
    saveRuntime(dir, 'first', saved);
    expect(() => saveRuntime(dir, 'first', {...saved, cursorAppid: 0})).toThrow();
    expect(readRuntime(dir, 'first')).toEqual(saved);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
it('isolates account snapshots, preserves pause/time/history and tolerates a corrupt snapshot',()=>{
 const dir=mkdtempSync(join(tmpdir(),'hourforge-runtime-'));try{const value={group:2,remainingMs:123456,manualPaused:true,events:[{at:123,kind:'paused',detail:''}]};saveRuntime(dir,'first',value);saveRuntime(dir,'second',{...value,group:4,manualPaused:false});expect(readRuntime(dir,'first')).toEqual(value);expect(readRuntime(dir,'second')?.group).toBe(4);expect(readRuntime(dir,'missing')).toBeNull();for(const file of readdirSync(join(dir,'runtime')))writeFileSync(join(dir,'runtime',file),'broken');expect(readRuntime(dir,'first')).toBeNull();}finally{rmSync(dir,{recursive:true,force:true});}
});
