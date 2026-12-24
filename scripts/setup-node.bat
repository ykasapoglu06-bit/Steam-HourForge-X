@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0.." || exit /b 1
set "NODE_DIST=node-v26.15.1-win-x64"
set "NODE_SHA=d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e"
if /i not "%PROCESSOR_ARCHITECTURE%"=="AMD64" if /i not "%PROCESSOR_ARCHITEW6432%"=="AMD64" exit /b 1
if exist ".runtime\%NODE_DIST%" (
  echo Existing local Node.js installation is incomplete. No files were replaced.
  exit /b 1
)
if exist ".runtime\%NODE_DIST%.zip" goto verify
if /i "%~1"=="--check" exit /b 1
echo Node.js with npm is missing or incompatible.
echo Download Node.js 26.15.1 from nodejs.org into this folder only?
echo Node.js sadece bu klasore indirilsin mi? Y = Evet, N = Hayir
choice.exe /c YN /n /m "[Y/N] "
if not "%errorlevel%"=="1" exit /b 1
if not exist ".runtime" mkdir ".runtime"
if not exist ".runtime" exit /b 1
curl.exe --fail --show-error --silent --max-time 180 --output ".runtime\%NODE_DIST%.zip.part" "https://nodejs.org/dist/v26.15.1/%NODE_DIST%.zip"
if errorlevel 1 exit /b 1
ren ".runtime\%NODE_DIST%.zip.part" "%NODE_DIST%.zip"
if errorlevel 1 exit /b 1
:verify
powershell.exe -NoProfile -NonInteractive -Command "$ErrorActionPreference='Stop'; $file=[IO.File]::OpenRead('.runtime\%NODE_DIST%.zip'); $hash=[Security.Cryptography.SHA256]::Create(); try { if ([BitConverter]::ToString($hash.ComputeHash($file)).Replace('-','') -ne $env:NODE_SHA) { exit 1 } } finally { $file.Dispose(); $hash.Dispose() }"
if errorlevel 1 (
  echo Node.js archive could not be verified. Nothing was installed.
  echo Check .runtime\%NODE_DIST%.zip and retry with a verified archive.
  exit /b 1
)
echo Extracting verified Node.js...
tar.exe -xf ".runtime\%NODE_DIST%.zip" -C ".runtime"
exit /b %errorlevel%
