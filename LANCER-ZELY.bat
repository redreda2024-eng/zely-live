@echo off
title Zely Live
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 ou plus est necessaire : https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules\web-push (
  echo Premiere installation, patientez...
  call npm ci
  if errorlevel 1 (
    echo Echec de l installation. Verifiez la connexion internet.
    pause
    exit /b 1
  )
)
if "%PORT%"=="" set PORT=8765
start "" /min cmd /c "ping -n 4 127.0.0.1 >nul & start http://localhost:%PORT%"
echo Zely Live : http://localhost:%PORT%  (fermez cette fenetre pour arreter)
node server.js
pause
