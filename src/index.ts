#!/usr/bin/env node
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
  const dashboard = await startDashboard(manager, check ? 0 : 17321, () => { void shutdown('dashboard'); });
  shutdown = createShutdown({
    stopAccounts: () => manager.stopAll(),
    stopHelpers: stopSamHelpers,
    closeServer: () => { dashboard.close(); dashboard.closeAllConnections(); },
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
    let launched=false;
    channel.on('close',()=>void shutdown('desktop'));
    channel.on('line',line=>{
      if(line==='shutdown')void shutdown('desktop');
      if(line==='launch' && !check && !launched){
        launched=true;
        void manager.startAll().catch(()=>shutdown('startup',1));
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
