import {networkInterfaces} from 'node:os';
import {createServer,type Server} from 'node:https';
import {randomBytes,randomInt,X509Certificate} from 'node:crypto';
import type {AccountManager} from './manager.js';
import {readFileSync} from 'node:fs';

export const privateIP=(ip:string)=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip);
const token=()=>randomBytes(32).toString('hex');
export class Remote {
  private server?:Server;
  private ticket='';
  private expires=0;
  private pending?:{code:string,key:string};
  private devices=new Map<string,{code:string,until:number}>();
  private starting=false;
  private qr='';
  private fingerprint='';
  private generation=0;
  constructor(private manager:AccountManager){}
  stop(){
    this.generation++;this.server?.close();this.server?.closeAllConnections();this.server=undefined;
    this.pending=undefined;this.devices.clear();this.ticket='';this.qr='';this.fingerprint='';
  }
  state(){
    for(const [k,v] of this.devices)if(v.until<Date.now())this.devices.delete(k);
    if(this.expires<Date.now()){this.pending=undefined;this.qr='';this.ticket='';}
    return {enabled:!!this.server,qr:this.qr,fingerprint:this.fingerprint,pending:this.pending?.code,devices:[...this.devices.values()].map(x=>x.code)};
  }
  approve(code:string){
    this.state();
    if(!this.pending||this.pending.code!==code)throw Error('PAIR_EXPIRED');
    this.devices.set(this.pending.key,{code,until:Date.now()+8*3600000});this.pending=undefined;
    return this.state();
  }
  revoke(code:string){
    for(const [k,v] of this.devices)if(v.code===code)this.devices.delete(k);
    if(!this.devices.size&&!this.pending&&!this.ticket)this.stop();
    return this.state();
  }
  async start(){
    if(this.starting)throw Error('REQUEST_BUSY');
    this.starting=true;
    try{
      const generation=this.generation;
      if(!this.server){
        const ip=Object.values(networkInterfaces()).flat().find(i=>i&&!i.internal&&i.family==='IPv4'&&privateIP(i.address))?.address;
        if(!ip)throw Error('LAN_REQUIRED');
        const {generate}=await import('selfsigned');
        const pem=await generate([{name:'commonName',value:'HourForge LAN'}],{algorithm:'sha256',extensions:[{name:'subjectAltName',altNames:[{type:7,ip}]}]});
        if(generation!==this.generation)throw Error('CANCELLED');
        const page=readFileSync(new URL('../ui/phone.html',import.meta.url));
        this.fingerprint=new X509Certificate(pem.cert).fingerprint256;
        let origin='',last=0;
        const server=createServer({key:pem.private,cert:pem.cert,minVersion:'TLSv1.2',maxHeaderSize:4096},async(req,res)=>{
          const send=(code:number,value:unknown)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
          res.setHeader('Cache-Control','no-store');
          res.setHeader('Referrer-Policy','no-referrer');
          res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
          if(!origin||'https://'+req.headers.host!==origin||!privateIP(req.socket.remoteAddress||''))return send(403,{});
          if(req.method==='GET'&&req.url==='/'){res.setHeader('Content-Type','text/html; charset=utf-8');res.end(page);return;}
          if(req.method!=='POST'||req.headers.origin!==origin)return send(403,{});
          const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization||'');
          if(!match)return send(403,{});
          const key=match[1];
          this.state();
          if(req.url==='/pair'&&this.ticket&&key===this.ticket){
            this.ticket='';this.qr='';
            let code:string;
            do{code=String(randomInt(100000,1000000));}while([...this.devices.values()].some(d=>d.code===code));
            this.pending={code,key:token()};
            return send(200,this.pending);
          }
          if(!this.devices.has(key))return send(this.pending?.key===key?202:403,{});
          if(req.url==='/status'){
            const mem=Math.round(process.memoryUsage.rss()/1048576);
            const accounts=this.manager.getStates().map((a,i)=>({index:i+1,status:a.status,active:a.gamesPlaying.length,events:a.events.slice(-4).map(e=>({kind:e.kind,at:e.at}))}));
            return send(200,{accounts,mem});
          }
          if((req.url==='/pause'||req.url==='/resume')&&Date.now()-last>1500){
            last=Date.now();
            try{await this.manager.control('*',req.url.slice(1));return send(200,{ok:true});}catch{}
          }
          return send(400,{});
        });
        server.maxConnections=12;server.requestTimeout=10000;server.headersTimeout=6000;
        await new Promise<void>((ok,fail)=>{server.once('error',fail);server.listen(0,ip,ok);});
        if(generation!==this.generation){server.close();throw Error('CANCELLED');}
        this.server=server;
        const addr=server.address();if(!addr||typeof addr==='string')throw Error('LAN_REQUIRED');
        origin='https://'+ip+':'+addr.port;
        server.on('error',()=>this.stop());
        const timer=setInterval(()=>{this.state();if(!this.devices.size&&!this.ticket&&!this.pending)this.stop();},30000);
        timer.unref();server.once('close',()=>clearInterval(timer));
      }
      const addr=this.server.address();if(!addr||typeof addr==='string')throw Error('LAN_REQUIRED');
      this.ticket=token();this.pending=undefined;this.expires=Date.now()+120000;
      const QR=await import('qrcode');
      const image=await QR.default.toDataURL('https://'+addr.address+':'+addr.port+'/#'+this.ticket,{width:268});
      if(generation!==this.generation)throw Error('CANCELLED');
      this.qr=image;return this.state();
    }catch(error){
      if(!this.devices.size)this.stop();
      throw error;
    }finally{this.starting=false;}
  }
}
