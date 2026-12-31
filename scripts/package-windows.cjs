// Run on Windows x64 from a clean checkout with npm ci already complete.
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const { version } = require('../package.json');
const sha = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex');
if (process.platform !== 'win32' || process.arch !== 'x64' || !process.env.npm_execpath)
  throw new Error('Run npm run package:windows on Windows x64.');
if (process.version !== 'v26.15.1' || sha(process.execPath) !== 'b1ace379282a421fdd144e7b4b6870bec23daba268f8919e3405b307d7c5500e')
  throw new Error('Use the official Node.js 26.15.1 Windows x64 distribution.');
if (process.env.GITHUB_REF_TYPE === 'tag' && process.env.GITHUB_REF_NAME !== 'v' + version)
  throw new Error('The tag must match package.json.');

const windowsOnly=process.argv.includes('--windows-only');
const output = path.resolve(process.argv.slice(2).find(arg=>arg!=='--windows-only') || path.join(root, 'artifacts', 'release-' + version));
if (fs.existsSync(output)) throw new Error('Choose a new output folder.');
const prefix = 'steam-hourforge-x-' + version;
const stage = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hourforge-build-'));
const source = path.join(stage, prefix + '-source');
const win = path.join(stage, prefix + '-win-x64');
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit', windowsHide: true });
function sign(file){
  const cert=process.env.HOURFORGE_SIGN_SHA1;
  if(!cert)return;
  if(!/^[0-9a-f]{40}$/i.test(cert)||!path.isAbsolute(process.env.HOURFORGE_SIGNTOOL||''))throw Error('Supply a certificate thumbprint and an absolute SignTool path.');
  const tool=process.env.HOURFORGE_SIGNTOOL;
  run(tool,['sign','/sha1',cert,'/fd','SHA256',file],stage);
  run(tool,['verify','/pa',file],stage);
}
function checksum(file) {
  fs.writeFileSync(file + '.sha256', sha(file) + '  ' + path.basename(file) + '\n');
}
function archive(folder) {
  const file = path.join(output, path.basename(folder) + '.zip');
  run('tar.exe', ['-a', '-cf', file, path.basename(folder)], stage);
  checksum(file);
}
const npm = (args, cwd) => run(process.execPath, [process.env.npm_execpath, ...args], cwd);
try {
  run(process.execPath, ['scripts/package-source.cjs', source], root);
  fs.mkdirSync(output, { recursive: true });
  if(!windowsOnly)archive(source);
  // Build the exact snapshot we just archived. No local dist, account or
  // node_modules files are carried over from the developer's installation.
  npm(['ci', '--ignore-scripts', '--no-fund', '--no-audit'], source);
  npm(['ls','long','--all'],source);
  npm(['run', 'build'], source);
  fs.mkdirSync(win);
  for (const file of ['Start.exe', 'Start.bat', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll',
    'WebView2Loader.dll', 'WebView2-LICENSE.txt', 'start-ui.vbs', 'scripts/create-shortcuts.vbs',
    'package.json', 'package-lock.json', 'README.md', 'README.tr.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
    'SECURITY.md', 'native/sam/SAM.API.dll', 'native/sam/LICENSE.txt', 'native/sam/HourForge.Achievements.exe',
    'dist', 'ui', 'docs']) {
    fs.cpSync(path.join(source, file), path.join(win, file), { recursive: true });
  }
  const runtime = path.join(win, '.runtime', 'node-' + process.version + '-win-x64');
  fs.mkdirSync(runtime, { recursive: true });
  for (const file of ['node.exe', 'LICENSE']) {
    fs.copyFileSync(path.join(path.dirname(process.execPath), file), path.join(runtime, file));
  }
  fs.writeFileSync(path.join(win, '.runtime', 'portable.txt'), version + '\n');
  npm(['ci', '--omit=dev', '--ignore-scripts', '--no-fund', '--no-audit'], win);
  npm(['ls','long','--omit=dev','--all'],win);
  for(const name of ['Start.exe','native/sam/HourForge.Achievements.exe'])sign(path.join(win,name));
  const integrity={};
  for(const folder of ['ui','dist','native']){
    for(const f of fs.readdirSync(path.join(win,folder),{recursive:true})){
      const file=path.join(win,folder,f);
      if(fs.statSync(file).isFile())integrity[folder+'/'+f.replaceAll('\\','/')]=sha(file);
    }
  }
  for(const f of ['Start.exe','WebView2Loader.dll'])integrity[f]=sha(path.join(win,f));
  fs.writeFileSync(path.join(win,'integrity.json'),JSON.stringify(integrity));
  archive(win);
  if(process.env.HOURFORGE_ISCC){
    run(process.env.HOURFORGE_ISCC,['/Qp','/DSourceRoot='+win,'/DProductVersion='+version,'/O'+output,path.join(source,'scripts/installer.iss')],source);
    sign(path.join(output,'Setup.exe'));
    checksum(path.join(output,'Setup.exe'));
  }
  if(!windowsOnly){
    const demo = path.join(output, prefix + '-demo.html');
    fs.copyFileSync(path.join(source, 'docs/demo.html'), demo);
    checksum(demo);
  }
  const notes = fs.readFileSync(path.join(source, 'docs/CHANGELOG.md'), 'utf8').split(/^## /m)[1];
  if (!notes?.startsWith(version + ' ') || !notes.includes('### English') || !notes.includes('### Türkçe'))
    throw new Error('Add bilingual release notes before packaging.');
  if(!windowsOnly)fs.writeFileSync(path.join(output, 'RELEASE.md'), '## ' + notes.trim() + '\n');
  console.log('Release ready:', output);
} finally {
  fs.rmSync(stage, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 });
}
