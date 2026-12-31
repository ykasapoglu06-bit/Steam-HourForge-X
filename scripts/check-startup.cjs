// Windows-only integration test. No connection to Steam or running HourForge instances.
const {execFileSync}=require('node:child_process');
const path=require('node:path');
if(process.platform!=='win32')throw Error('Run the native checks on Windows.');
const root=path.resolve(__dirname,'..');
const compiler=path.join(process.env.WINDIR,'Microsoft.NET','Framework','v4.0.30319','csc.exe');
const file=path.join(root,'.runtime','StartupChecks.exe');
const options={cwd:root,windowsHide:true,stdio:'inherit'};
execFileSync(compiler,['/nologo','/platform:x64','/codepage:65001','/main:StartupChecks','/out:'+file,
  ...['System.Management.dll','System.Drawing.dll','System.Windows.Forms.dll','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll'].map(name=>'/reference:'+name),
  path.join(root,'native','Start.cs'),path.join(root,'tests','StartupChecks.cs')],options);
execFileSync(file,[],options);
if(process.argv.includes('--zero')){
  execFileSync(path.join(root,'Start.exe'),['--check-zero'],{...options,timeout:65000});
  console.log('Zero UI boot and WebView restore passed');
}
