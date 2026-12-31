// Exercise the actual WebView2 engine in an isolated sample build.
// Never start accounts or add diagnostic handlers to the distributed launcher.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
if(process.platform!=='win32')throw Error('Build on Windows first.');
const root=path.resolve(__dirname,'..');
const benchmark=process.argv.includes('--benchmark');
const dir=fs.mkdtempSync(path.join(root,'.runtime','theme-test-'));
try {
  const libs=['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'];
  for(const item of [...libs,'WebView2Loader.dll','ui','dist','package.json']){
    fs.cpSync(path.join(root,item),path.join(dir,item),{recursive:true});
  }
  fs.appendFileSync(path.join(dir,'ui/desktop.css'),'\n*, *::before, *::after{transition:none!important;animation:none!important}');
  // Give the synthetic account enough games to exercise full and partial groups.
  const sample=path.join(dir,'dist/sample.js');
  const fixture=fs.readFileSync(sample,'utf8').replace('export function sampleAccounts()', 'function defaults()');
  fs.writeFileSync(sample,fixture+`
import { gameRotation } from './all-games.js';
export function sampleAccounts(){
  const accounts=defaults(),a=accounts[0];
  for(let i=0;i<${benchmark?4993:58};i++)a.library.push({appid:200+i,name:'Demo '+(i+1),playtimeMinutes:0});
  const ids=a.library.map(g=>g.appid).filter(id=>id!==102);
  a.priorityGames=${benchmark?'ids.slice(0,31)':'[100,101,105,107]'};
  const rotation=gameRotation(ids,a.priorityGames);
  a.queue=Array.from({length:rotation.count},(_,index)=>rotation.group(index));
  Object.assign(a,{gamesPlaying:a.queue[0],nextGames:a.queue[1],batchCount:rotation.count,
    eligiblePriorityCount:a.priorityGames.length,eligibleGameCount:ids.length});
  const positions=new Map();
  a.queue.forEach((g,i)=>{for(const id of g)if(!positions.has(id))positions.set(id,i+1);});
  for(const game of a.library){
    const group=positions.get(game.appid)||0;
    game.waitReason=group===1?'active':group?'group':'goal';game.waitGroup=group;
  }
  return accounts;
}
`);
  const narrow=process.argv.includes('--narrow');
  const source=fs.readFileSync(path.join(root,'native/Start.cs'),'utf8')
   .replace('new Size(1280,820)',narrow?'new Size(760,525)':'new Size(1280,820)');
  const hook='if(message=="ready"){';
  if(!source.includes(hook))throw Error('Missing WebView2 startup hook');
  fs.writeFileSync(path.join(dir,'ThemeTest.cs'),source.replace(hook,
    'if(demo && message.StartsWith("audit:")){File.WriteAllText("report.json",message.Substring(6));return;} '+hook)
    .replace('core.PostWebMessageAsString("sample-insights");','core.PostWebMessageAsString("audit-all");')
    .replace('core.PostWebMessageAsString("sample-library");','core.PostWebMessageAsString("audit-dialog");')
    .replace('Restore(true);await CaptureSample("mini");','core.PostWebMessageAsString("audit-queue");await CaptureSample("mini");'));
  fs.appendFileSync(path.join(dir,'ui/desktop.js'),'\n'+fs.readFileSync(path.join(root,benchmark?'tests/performance.browser.js':'tests/contrast.browser.js'),'utf8'));
  const opts={cwd:dir,stdio:'inherit',windowsHide:true,timeout:45000};
  const exe=path.join(dir,'Test.exe');
  execFileSync(path.join(process.env.WINDIR,'Microsoft.NET','Framework','v4.0.30319','csc.exe'),
   ['/nologo','/target:winexe','/platform:x64','/codepage:65001','/out:'+exe,
   ...['System.Management.dll','System.Drawing.dll','System.Windows.Forms.dll',...libs].map(f=>'/reference:'+f),'ThemeTest.cs'],opts);
  execFileSync(exe,['--check-demo'],opts);
  const report=JSON.parse(fs.readFileSync(path.join(dir,'report.json'),'utf8'));
  if(process.argv.includes('--keep-samples'))console.log(dir);
  for(const [key,item] of Object.entries(report))console.log(key,JSON.stringify(item).slice(0,480));
  if(benchmark){
    if(report.groups!==4969||report.mounted!==40||!report.found||report.cards!==60)process.exitCode=1;
    return;
  }
  const expected=['system','light','dark','oled','forest','violet','contrast','custom','compact'];
  if(expected.some(key=>!report[key])||Object.values(report).some(r=>r.count<100||r.about.length<8||r.failures.length||r.overflow.length))process.exitCode=1;
} finally {
  if(!process.argv.includes('--keep-samples')){
    fs.rmSync(dir,{recursive:true,force:true,maxRetries:8,retryDelay:300});
  }
}
