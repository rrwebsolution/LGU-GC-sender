@echo off
setlocal
rem Sets up Multiple GC sender on this computer: checks Node.js, installs what the app needs,
rem and makes the app start by itself (hidden) each time you log in to Windows.
cd /d "%~dp0"
title Multiple GC sender setup
echo.
echo   Multiple GC sender - setup
echo   ==========================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo   Node.js is not installed on this computer.
  echo   The Node.js download page will open. Install the LTS version,
  echo   then double-click setup.bat again.
  start "" "https://nodejs.org/en/download"
  echo.
  pause
  exit /b 1
)
for /f "delims=" %%v in ('node -v') do echo   Node.js %%v found.

set "EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%EDGE%" set "EDGE=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  echo   Microsoft Edge found.
) else (
  echo   Microsoft Edge was not found. Send to all will try Google Chrome instead.
)
echo.

echo   Installing what the app needs...
call npm install --no-audit --no-fund
if errorlevel 1 (
  echo.
  echo   The install failed. Check the internet connection, then run setup.bat again.
  pause
  exit /b 1
)
echo.

call npm run autostart:on
if errorlevel 1 (
  echo.
  echo   Could not turn on auto-start.
  pause
  exit /b 1
)

echo.
echo   Done. You do not need to run anything again on this computer.
echo   Opening the app. The first time you use Send to all, log in to Facebook
echo   in the Edge window that opens. To move your GC list from another computer,
echo   use Export there and Import here.
echo.
timeout /t 2 /nobreak >nul
start "" "https://lgu-gc-sender.vercel.app"
pause
