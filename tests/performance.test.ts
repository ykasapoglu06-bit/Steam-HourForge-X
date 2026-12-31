import {expect,it} from 'vitest';
import {mkdtempSync,rmSync,writeFileSync,mkdirSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ResourceTrend,exceeds} from '../src/performance.js';

it('uses separate entry and exit thresholds for load',()=>{
  const trend=new ResourceTrend();
  trend.sample(0,0);
  trend.sample(100,18);
  expect(trend.high).toBe(true);
  trend.sample(200,48);
  expect(trend.high).toBe(true);
  trend.sample(300,98);
  expect(trend.high).toBe(false);
  expect(trend.cpu).toBe(50);
});
it('does not flag a transient RSS spike and clears a sustained growth alert',()=>{
  const trend=new ResourceTrend();
  for(let i=0;i<30;i++)trend.sample(i,i,i===29?550:110);
  expect(trend.growth).toBe(false);
  for(let i=0;i<30;i++)trend.sample(i,i,110+i*4);
  expect(trend.growth).toBe(true);
  trend.sample(100,100,110);
  expect(trend.growth).toBe(false);
});
it('only inspects the specified cache and never deletes content',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'hf-cache-'));
  try{
    const root=join(dir,'Cache');
    mkdirSync(root);writeFileSync(join(dir,'unrelated'),'do not count');
    writeFileSync(join(root,'part'),'1234');
    expect(await exceeds(root,4)).toBe(false);
    expect(await exceeds(root,3)).toBe(true);
    expect(readFileSync(join(root,'part'),'utf8')).toBe('1234');
  }finally{rmSync(dir,{recursive:true,force:true});}
});
