#!/usr/bin/env node
import {Hub} from './hub.js';
import {monitor} from './performance.js';
import { Smart } from './smart.js';
import { startupExitCode } from "./startup.js";
import { createInterface } from "node:readline";
import { ConfigSchema, loadConfig } from "./config.js";
import { AccountManager } from "./manager.js";
import { log } from "./logger.js";
import { APP_VERSION, startDashboard } from "./dashboard.js";
import { createShutdown } from "./shutdown.js";
import { stopSamHelpers } from "./sam.js";

async function main(): Promise<void> {
  log.info(`Steam HourForge X ${APP_VERSION} — Your games. Your control.`);
  const desktop=process.env.HOURFORGE_DESKTOP==='1';
  const check=desktop && ['1','demo'].includes(process.env.HOURFORGE_CHECK??'');
  const config=check?ConfigSchema.parse({accounts:[]}):loadConfig();
  const manager = new AccountManager(config, "config.json", !check);
  let shutdown!: ReturnType<typeof createShutdown>;
  if(check && process.env.HOURFORGE_CHECK==='demo'){
    const {sampleAccounts}=await import('./sample.js');
    const samples=sampleAccounts();
    manager.getStates=()=>samples;
  }
  const smart=new Smart(manager,config.settings.dataDirectory);
  const hub=check?undefined:new Hub(config.settings.dataDirectory,manager,smart);
  const dashboard = await startDashboard(manager, check||desktop&&process.env.HOURFORGE_DYNAMIC==='1' ? 0 : 17321, () => { void shutdown('dashboard'); },check?undefined:a=>smart.action(a),hub);
  hub?.start();
  if(!check)smart.start();
  shutdown = createShutdown({
    stopAccounts: () => manager.stopAll(),
    stopHelpers: stopSamHelpers,
    closeServer: () => { dashboard.close(); dashboard.closeAllConnections();hub?.close(); },
    exit: code => process.exit(code),
    report: message => log.info(message),
  });
  process.on('SIGINT', () => { void shutdown('SIGINT'); });
  process.on('SIGTERM', () => { void shutdown('SIGTERM'); });
  process.on('uncaughtException', error => { log.fatal({err:error},'Uncaught exception'); void shutdown('uncaughtException',1); });
  process.on('unhandledRejection', reason => { log.fatal({reason},'Unhandled rejection'); void shutdown('unhandledRejection',1); });
  const address=dashboard.address();
  if(!address||typeof address==='string')throw Error('NO_PORT');
  if(desktop){
    const channel=createInterface({input:process.stdin});
    const panel=check?()=>{}:monitor(line=>process.stdout.write(line+'\n'));
    let launched=false;
    let launchTimer:ReturnType<typeof setTimeout>|undefined;
    channel.on('close',()=>void shutdown('desktop'));
    channel.on('line',line=>{
      if(!check&&/^update \d+\.\d+\.\d+$/.test(line)){
        void hub!.run({action:'pre-update'}).then(()=>smart.install(line.slice(7))).catch(()=>false).then(ok=>ok?void shutdown('desktop'):process.stdout.write('UPDATE_FAILED\n'));
      }
      if(!check&&(line==='network-up'||line==='network-down'))manager.network(line==='network-up');
      if(line==='panel-on'||line==='panel-off')panel(line==='panel-on');
      if(!check&&line==='panel-off'&&hub?.protected()){hub.lock();process.stdout.write('PANEL_LOCKED\n');}
      if(!check&&line==='resume-network'){manager.network(false);manager.network(true);}
      if(!check&&!hub?.protected()&&/^tray (pause|resume)$/.test(line))void manager.control('*',line.slice(5)).catch(()=>{});
      if(line==='shutdown'){clearTimeout(launchTimer);void shutdown('desktop');}
      if(line==='launch' && !check && !launched){
        launched=true;
        const delay=Number(process.env.HOURFORGE_DELAY);
        const launch=()=>void manager.startAll(1800).catch(()=>shutdown('startup',1));
        if([15,30,60,120].includes(delay))launchTimer=setTimeout(launch,delay*1000).unref();else launch();
      }
      const match=/^game (\d{1,10}) (\d{1,10})$/.exec(line);
      if(match && !check)manager.localGame(Number(match[1]),Number(match[2]));
    });
    process.stdout.write('HOURFORGE_READY:'+address.port+'\n');
  }
  log.info("Steam HourForge X dashboard: http://127.0.0.1:"+address.port);
  if(!desktop)await manager.startAll();
}

main().catch(err => {
  if(process.env.HOURFORGE_DESKTOP==='1')process.exit(startupExitCode(err));
  log.fatal({err},'Fatal startup error');
  process.exit(1);
});
