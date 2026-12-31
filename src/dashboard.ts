import type {Hub} from './hub.js';
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { createStatusReader } from "./dashboard-status.js";
import type { AccountManager } from "./manager.js";

export const APP_VERSION: string = JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8')).version;

export async function startDashboard(manager: Pick<AccountManager, "getStates" | "control" | "addAccount" | "updatePreferences" | "lookupProfile" | "addGame" | "achievements" | "previewAchievements" | "completeAchievements" | "login" | "guard" | "removeAccount" | "setGoal" | "backup" | "previewBackup" | "restoreBackup" | "tokenStorage" | "setTokenProtection" | "applyProfile">, port = 17321, onShutdown?: () => void, smart?: (action:unknown)=>Promise<unknown>,hub?:Hub) {
  let closing=false;
  const readStatus = createStatusReader();
  let diskVersion: string | null = APP_VERSION;
  let nextCheck = 0;
  function installedVersion() {
    if (Date.now() < nextCheck) return diskVersion;
    nextCheck = Date.now() + 5000;
    try {
      const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
      diskVersion = typeof version === "string" && /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(version) ? version : null;
    } catch { diskVersion = null; }
    return diskVersion;
  }
  const assetPaths=["/studio.js","/studio.css","/smart.js","/smart.css","/app.js","/desktop.js","/desktop.css","/de.js","/labels.js", "/style.css", "/refinement.css", "/i18n.js", "/icon.svg", "/logo.png", "/flags/tr.svg", "/flags/en.svg", "/logos/steamidcheck.svg", "/avatar.svg", "/logos/steam.ico", "/logos/vaclist.ico", "/logos/csrep.ico", "/logos/csstats.ico", "/logos/cswatch.png"];
  // Keep HTML, JS and CSS from the same launch, even when files are updated on disk.
  const assets=new Map(['/',...assetPaths].map(path=>[path,readFileSync(new URL('../ui/'+(path==='/'?'index.html':path.slice(1)),import.meta.url))]));
  const server = createServer(async (req, res) => {
    const address = server.address();
    const actualPort = typeof address === "object" && address ? address.port : port;
    const origin = `http://127.0.0.1:${actualPort}`;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: https://cdn.akamai.steamstatic.com https://steamcdn-a.akamaihd.net https://avatars.steamstatic.com https://avatars.fastly.steamstatic.com https://avatars.akamai.steamstatic.com; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    const json = (code: number, data: unknown) => { res.writeHead(code, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify(data)); };
    if (req.headers.host !== `127.0.0.1:${actualPort}`) return json(403, { error: "LOCAL_ONLY" });
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(assets.get("/")); return;
    }
    if (req.method === "GET" && assetPaths.includes(req.url ?? "")) {
      const file = req.url!.slice(1);
      const contentType = file.endsWith('.js') ? 'text/javascript' : file.endsWith('.svg') ? 'image/svg+xml' : file.endsWith('.ico') ? 'image/x-icon' : file.endsWith('.png') ? 'image/png' : 'text/css';
      res.writeHead(200, { 'Content-Type': contentType + '; charset=utf-8' });
      res.end(assets.get(req.url!)); return;
    }
    if(hub&&req.url!=='/api/unlock'&&!hub.allowed(req.headers['x-hourforge-panel']))return json(423,{error:'LOCKED'});
    if (req.method === "GET" && (req.url === "/api/status" || req.url?.startsWith("/api/status?"))) {
      const params = new URL(req.url, origin).searchParams;
      return json(200, { app: "Steam HourForge X", version: APP_VERSION, diskVersion: installedVersion(),
        shuttingDown: closing, serverTime: Date.now(), ...readStatus(manager.getStates(), params) });
    }
    if(closing&&req.method==='POST'&&req.url!=='/api/shutdown')return json(503,{error:'APP_SHUTTING_DOWN'});
    if (req.method === "POST" && ["/api/unlock","/api/studio","/api/smart","/api/work-profile", "/api/token-storage", "/api/backup", "/api/backup-preview", "/api/backup-restore", "/api/goal", "/api/shutdown", "/api/control", "/api/accounts", "/api/preferences", "/api/profile", "/api/games", "/api/achievements", "/api/achievement-preview", "/api/achievement-complete", "/api/login", "/api/guard", "/api/remove-account"].includes(req.url ?? "")) {
      const mediaType = req.headers["content-type"]?.split(";", 1)[0]?.trim().toLowerCase();
      if (req.headers.origin !== origin || mediaType !== "application/json") return json(403, { error: "LOCAL_ONLY" });
      try {
        const chunks: Buffer[] = [];
        // Allow the settings file plus the JSON envelope for a restore request.
        const importsBackup = req.url === '/api/backup-preview' || req.url === '/api/backup-restore';
        const limit = req.url==='/api/studio'?16*1024*1024:req.url === '/api/achievement-complete' || req.url === '/api/preferences' ? 1024 * 1024 : importsBackup ? 8*1024*1024+128 : 8192;
        let bytes = 0;
        for await (const part of req) {
          const chunk = Buffer.isBuffer(part) ? part : Buffer.from(part);
          bytes += chunk.length;
          if (bytes > limit) return json(413, { error: "REQUEST_TOO_LARGE" });
          chunks.push(chunk);
        }
        if(closing && req.url !== '/api/shutdown')return json(503,{error:'APP_SHUTTING_DOWN'});
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, { error: "INVALID_SETTINGS" });
        if(req.url==='/api/unlock'&&hub)return json(200,hub.unlock(data.pin));
        if(req.url==='/api/studio'&&hub)return json(200,await hub.run(data));
        if(req.url==='/api/smart'&&smart)return json(200,await smart(data.action));
        if(req.url==='/api/backup')return json(200,manager.backup());
        if(req.url==='/api/backup-preview')return json(200,manager.previewBackup(data.backup));
        if(req.url==='/api/backup-restore'){await manager.restoreBackup(data.backup,data.confirmed===true);return json(200,{ok:true});}
        if(req.url==='/api/goal'){
          if(typeof data.name!=='string'||!Number.isSafeInteger(data.appid)||data.appid<1||data.appid>2147483647||!(data.minutes===null||(Number.isSafeInteger(data.minutes)&&data.minutes>0&&data.minutes<=60000000)))return json(400,{error:'INVALID_SETTINGS'});
          if(data.dailyMinutes!==undefined && (!Number.isSafeInteger(data.dailyMinutes)||data.dailyMinutes<1||data.dailyMinutes>1440))return json(400,{error:'INVALID_SETTINGS'});
          if(data.dailyMinutes===undefined)manager.setGoal(data.name,data.appid,data.minutes);
          else manager.setGoal(data.name,data.appid,data.minutes,data.dailyMinutes);
          return json(200,{ok:true});
        }
        if(req.url==='/api/shutdown'){
          if(data?.confirmed!==true)return json(400,{error:'SHUTDOWN_CONFIRMATION_REQUIRED'});
          if(!onShutdown)return json(503,{error:'SHUTDOWN_UNAVAILABLE'});
          if(!closing){
            if(manager.getStates().some(account=>account.samBusy))return json(409,{error:'REQUEST_BUSY'});
            closing=true;
            res.once('finish',()=>{setTimeout(onShutdown,100);});
          }
          return json(202,{ok:true});
        }
        if (req.url === "/api/accounts") {
          if (typeof data.label !== "string") return json(400, { error: "INVALID_SETTINGS" });
          return json(201, { ok: true, name: manager.addAccount(data.label) });
        }
        if (typeof data.name !== "string") return json(400, { error: "INVALID_SETTINGS" });
        if (req.url === '/api/work-profile') {
          manager.applyProfile(data.name,data.profile);
          return json(200,{ok:true});
        }
        if (req.url === '/api/token-storage') {
          if (!('enabled' in data)) return json(200, { storage: manager.tokenStorage(data.name) });
          if (typeof data.enabled !== 'boolean' || data.confirmed !== true) return json(400, {error:'TOKEN_CONFIRM_REQUIRED'});
          return json(200, {storage: await manager.setTokenProtection(data.name, data.enabled, true)});
        }
        if(req.url==='/api/remove-account'){if(data.confirmed!==true)return json(400,{error:'REMOVAL_CONFIRMATION_REQUIRED'});await manager.removeAccount(data.name);return json(200,{ok:true});}
        if(req.url==='/api/login'){await manager.login(data.name,data);return json(202,{ok:true});}
        if(req.url==='/api/guard'){await manager.guard(data.name,data.code);return json(200,{ok:true});}
        if(['/api/games','/api/achievements','/api/achievement-preview','/api/achievement-complete'].includes(req.url!)){
          if(!Number.isSafeInteger(data.appid)||data.appid<1||data.appid>2147483647)return json(400,{error:'INVALID_APPID'});
          if(req.url==='/api/games'){await manager.addGame(data.name,data.appid);return json(200,{ok:true});}
          if(req.url==='/api/achievement-preview')return json(200,await manager.previewAchievements(data.name,data.appid));
          if(req.url==='/api/achievement-complete'){
            if(typeof data.nonce!=='string'||!/^[a-f0-9]{48}$/.test(data.nonce)||data.confirmed!==true)return json(400,{error:'SAM_PREVIEW_EXPIRED'});
            if(data.ids!==undefined&&(!Array.isArray(data.ids)||data.ids.length>10000||data.ids.some((id:unknown)=>typeof id!=='string'||id.length>1024)))return json(400,{error:'SAM_PREVIEW_CHANGED'});
            return json(200,await manager.completeAchievements(data.name,data.appid,data.nonce,true,data.ids));
          }
          return json(200,await manager.achievements(data.name,data.appid));
        }
        if (req.url === "/api/preferences") { manager.updatePreferences(data.name, data.preferences); return json(200, { ok: true }); }
        if (req.url === "/api/profile") {
          if (typeof data.profile !== "string" || data.profile.length > 300) return json(400, { error: "PROFILE_INVALID" });
          return json(200, await manager.lookupProfile(data.name, data.profile));
        }
        if (!["pause", "resume", "next", "refreshCards", "refreshLibrary", "hours", "cards", "fixed", "start", "stop", "logout"].includes(data.action)) return json(400, { error: "INVALID_ACTION" });
        await manager.control(data.name, data.action); return json(200, { ok: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        return json(400, { error: err instanceof Error && err.name === 'ZodError' ? "INVALID_SETTINGS" : /^[A-Z_]{3,40}$/.test(message) ? message : "OPERATION_FAILED" });
      }
    }
    json(404, { error: "Sayfa bulunamadı." });
  });
  const bindHost=process.env.HOURFORGE_DESKTOP!=='1' && process.env.DASHBOARD_HOST==='0.0.0.0'?'0.0.0.0':'127.0.0.1';
  await new Promise<void>((resolve, reject) => { server.once("error", reject); server.listen(port, bindHost, resolve); });
  return server;
}
