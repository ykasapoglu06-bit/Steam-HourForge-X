// Windows builds and integration tests use the same .NET Framework helper.
if(process.platform!=='win32')process.exit(0);
const {execFileSync}=require('node:child_process');
const {mkdirSync}=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const compiler=path.join(process.env.WINDIR||'C:\\Windows','Microsoft.NET','Framework','v4.0.30319','csc.exe');
mkdirSync(path.join(root,'dist'),{recursive:true});
execFileSync(compiler,['/nologo','/target:exe','/platform:anycpu','/optimize+',
  '/out:'+path.join(root,'dist','HourForge.SessionProtection.exe'),'/reference:System.Security.dll',
  path.join(root,'native','SessionProtection.cs')],{windowsHide:true,stdio:'inherit'});
