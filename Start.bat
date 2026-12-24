@echo off
setlocal EnableExtensions DisableDelayedExpansion
cd /d "%~dp0" || exit /b 1
set "CHECK="
if /i "%~1"=="--check" set "CHECK=--check"
set "LOCAL_NODE=%~dp0.runtime\node-v26.15.1-win-x64"
set "PATH=%LOCAL_NODE%;%PATH%"
if not exist "package.json" goto incomplete
if exist ".runtime\portable.txt" goto portable
if not exist "package-lock.json" goto incomplete
call :check_node
if not errorlevel 1 goto build
call "scripts\setup-node.bat" %CHECK%
if errorlevel 1 goto missing
call :check_node
if errorlevel 1 goto missing

:build
call npm.cmd ls --depth=0 >nul 2>nul
if errorlevel 1 (
  echo Installing dependencies...
  call npm.cmd ci --no-fund --ignore-scripts
  if errorlevel 1 goto failed
)
call npm.cmd run build
if errorlevel 1 goto failed
goto launch

:check_node
where.exe node.exe >nul 2>nul || exit /b 1
where.exe npm.cmd >nul 2>nul || exit /b 1
node.exe -e "const [a,b,c]=process.versions.node.split('.').map(Number);process.exit(a>=26 || (a===24 && b>=15) || (a===22 && (b>22 || (b===22 && c>=2))) ? 0 : 1)" >nul 2>nul
if errorlevel 1 exit /b 1
call npm.cmd --version >nul 2>nul
exit /b %errorlevel%

:portable
if not exist "%LOCAL_NODE%\node.exe" goto incomplete
if not exist "node_modules\steam-user\package.json" goto incomplete

:launch
if not exist "dist\index.js" goto incomplete
if not exist "Start.exe" goto incomplete
if not defined CHECK cscript.exe //nologo scripts\create-shortcuts.vbs
if defined CHECK (
  start "" /wait "Start.exe" --check-webview
) else (
  start "" "Start.exe"
)
if errorlevel 1 goto failed
exit /b 0

:missing
echo This source build needs Node.js with npm. Use the Windows x64 portable ZIP
echo or install Node.js 22.22.2+ ^(22.x^), 24.15+ ^(24.x^) or 26+ from https://nodejs.org/.
echo Kurulum gerektirmeyen surum icin Windows x64 portable ZIP dosyasini kullanin.
goto failed

:incomplete
echo Missing files. Extract the entire ZIP to a writable folder, then open Start.bat.
echo ZIP dosyasinin tamamini bir klasore cikarin ve Start.bat dosyasini acin.
:failed
if not defined CHECK pause
exit /b 1
