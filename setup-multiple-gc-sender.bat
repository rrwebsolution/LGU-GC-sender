@echo off
setlocal
rem One-file setup for Multiple GC sender, downloaded from the website.
rem Installs Node.js if needed, downloads the app into your user folder, and makes it start
rem by itself (hidden) each time you log in to Windows. Run it again later to update the app.
title Multiple GC sender setup
echo.
echo   Multiple GC sender - setup
echo   ==========================
echo.
set "APPDIR=%LOCALAPPDATA%\Multiple GC sender\app"
set "ZIPURL=https://github.com/rrwebsolution/LGU-GC-sender/archive/refs/heads/master.zip"
set "SITE=https://lgu-gc-sender.vercel.app"

rem 1. Node.js
set "NODE="
for /f "delims=" %%p in ('where node 2^>nul') do if not defined NODE set "NODE=%%p"
if not defined NODE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE (
  echo   Installing Node.js. Windows may ask for permission: click Yes.
  winget install --id OpenJS.NodeJS.LTS -e --silent --accept-source-agreements --accept-package-agreements
  if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
)
if not defined NODE (
  echo.
  echo   Node.js could not be installed by itself. Its download page will open:
  echo   install the LTS version, then open this setup file again.
  start "" "https://nodejs.org/en/download"
  pause
  exit /b 1
)
for %%d in ("%NODE%") do set "PATH=%%~dpd;%PATH%"
for /f "delims=" %%v in ('"%NODE%" -v') do echo   Node.js %%v ready.
echo.

rem 2. Stop the app if an older copy is running, then download the latest app.
if exist "%APPDIR%\autostart.js" (
  pushd "%APPDIR%"
  "%NODE%" autostart.js off >nul 2>nul
  popd
)
echo   Downloading the app...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference='Stop';" ^
  "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;" ^
  "$zip=Join-Path $env:TEMP 'multiple-gc-sender.zip'; $tmp=Join-Path $env:TEMP 'multiple-gc-sender-unzip';" ^
  "Invoke-WebRequest -UseBasicParsing $env:ZIPURL -OutFile $zip;" ^
  "if(Test-Path $tmp){Remove-Item $tmp -Recurse -Force}; Expand-Archive $zip $tmp;" ^
  "$src=(Get-ChildItem $tmp | Select-Object -First 1).FullName;" ^
  "New-Item -ItemType Directory -Force $env:APPDIR | Out-Null;" ^
  "Copy-Item (Join-Path $src '*') $env:APPDIR -Recurse -Force;" ^
  "Remove-Item $tmp -Recurse -Force; Remove-Item $zip -Force"
if errorlevel 1 (
  echo.
  echo   The download failed. Check the internet connection, then open this setup file again.
  pause
  exit /b 1
)
echo.

rem 3. Install what the app needs, and start it with Windows.
cd /d "%APPDIR%"
echo   Installing what the app needs...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo   The install failed. Check the internet connection, then open this setup file again.
  pause
  exit /b 1
)
"%NODE%" autostart.js on
if errorlevel 1 (
  echo.
  echo   Could not turn on auto-start.
  pause
  exit /b 1
)

echo.
echo   Done. You do not need to run anything again on this computer.
echo   Go back to the website: Send to all appears by itself.
echo   The first time you use it, log in to Facebook in the Edge window that opens.
echo.
timeout /t 8
