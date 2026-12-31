import {cpus} from 'node:os';
import {readdir,stat} from 'node:fs/promises';
import {join} from 'node:path';

export class ResourceTrend {
  private previous?:{total:number,idle:number};
  private samples:number[]=[];
  high=false;
  growth=false;
  cpu=0;
  memory=0;
  sample(total:number,idle:number,mb?:number){
    const prev=this.previous;
    this.previous={total,idle};
    if(prev&&total>prev.total&&idle>=prev.idle){
      this.cpu=Math.max(0,Math.round(100*(1-(idle-prev.idle)/(total-prev.total))));
      this.high=this.cpu>=(this.high?65:82);
    }
    if(mb!==undefined){
      this.memory=mb;
      this.samples.push(mb);
      if(this.samples.length>30)this.samples.shift();
      if(this.samples.length===30){
        const first=Math.max(...this.samples.slice(0,5));
        this.growth=Math.min(...this.samples.slice(-5))>first+64 &&
          Math.min(...this.samples.slice(10,15))>first+16;
      }
    }
  }
}

// Inspect only the browser HTTP cache. WebView2 performs all eviction.
export async function exceeds(folder:string,limit:number):Promise<boolean>{
  const pending=[folder];
  while(pending.length){
    const dir=pending.pop()!;
    try{
      for(const entry of await readdir(dir,{withFileTypes:true})){
        const file=join(dir,entry.name);
        if(entry.isDirectory())pending.push(file);
        if(entry.isFile()){
          try{limit-=(await stat(file)).size;}catch{continue;}
          if(limit<0)return true;
        }
      }
    }catch{/* Cache entries are transient. */}
  }
  return false;
}

export function monitor(send:(line:string)=>void){
  const trend=new ResourceTrend();
  let count=0,panel=false,scanning=false,nextScan=0;
  const sample=()=>{
    const times=cpus().reduce((sum,{times:t})=>{
      sum.total+=t.idle+t.irq+t.sys+t.user+t.nice;
      sum.idle+=t.idle;return sum;
    },{total:0,idle:0});
    const old=trend.high;
    trend.sample(times.total,times.idle,count++%6===0?Math.round(process.memoryUsage.rss()/1048576):undefined);
    if(panel&&(old!==trend.high||count%6===1))report();
    if(panel&&!scanning&&Date.now()>=nextScan){
      scanning=true;nextScan=Date.now()+15*60000;
      void exceeds(join('data','desktop','EBWebView','Default','Cache'),128*1048576)
        .then(over=>{if(panel&&over)send('CACHE_LIMIT');}).finally(()=>{scanning=false;});
    }
  };
  const report=()=>send('LOAD:'+[+trend.high,trend.cpu,trend.memory,+trend.growth].join(':'));
  sample();
  setInterval(sample,10000).unref();
  return (visible:boolean)=>{panel=visible;if(panel)report();};
}
