const { execFileSync } = require('node:child_process');
const {existsSync,readFileSync,mkdirSync,copyFileSync} = require('node:fs');
const path = require('node:path');
if (process.platform !== 'win32') {
  console.log('SAM native bridge is Windows-only; the web dashboard remains available.');
  process.exit(0);
}
require('./build-vault.cjs');
const root=path.resolve(__dirname,'..');
const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework','v4.0.30319','csc.exe');
if(!existsSync(compiler))throw new Error('.NET Framework C# compiler is required for the SAM bridge.');
execFileSync(compiler,['/nologo','/target:exe','/platform:x86','/optimize+',
  '/out:'+path.join(root,'native','sam','HourForge.Achievements.exe'),
  '/reference:'+path.join(root,'native','sam','SAM.API.dll'),'/reference:System.Web.Extensions.dll',
  path.join(root,'native','AchievementBridge.cs')],{windowsHide:true,stdio:'inherit'});
const version='1.0.4443.33';
const cache=path.join(root,'.runtime','webview2');
mkdirSync(cache,{recursive:true});
const file='microsoft.web.webview2.'+version+'.nupkg';
const pkg=path.join(cache,file);
if(!existsSync(pkg))execFileSync('curl.exe',['-fsSL','--retry','2','--remove-on-error','--max-time','150','--output',pkg,'https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'+version+'/'+file],{windowsHide:true});
if(require('node:crypto').createHash('sha256').update(readFileSync(pkg)).digest('hex')!=='a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b')
  throw Error('WebView2 package hash mismatch. Re-download the official NuGet file.');
const libs=['Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'];
const files=[...libs.map(n=>'lib/net462/'+n),'runtimes/win-x64/native/WebView2Loader.dll','LICENSE.txt'];
execFileSync('tar.exe',['-xf',pkg,'-C',cache,...files],{windowsHide:true});
for(const f of files)copyFileSync(path.join(cache,f),path.join(root,f==='LICENSE.txt'?'WebView2-LICENSE.txt':path.basename(f)));
execFileSync(compiler,['/nologo','/target:winexe','/platform:x64','/optimize+','/codepage:65001',
  '/reference:System.Drawing.dll','/reference:System.Management.dll',...libs.map(n=>'/reference:'+path.join(root,n)),
  '/out:'+path.join(root,'Start.exe'),'/win32icon:'+path.join(root,'ui','steam-hourforge-x.ico'),
  '/reference:System.Windows.Forms.dll',path.join(root,'native','Start.cs')],{windowsHide:true,stdio:'inherit'});
console.log('Start.exe and SAM achievement bridge built.');
