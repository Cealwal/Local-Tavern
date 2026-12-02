@echo off
title Local Tavern - Central AI Hub (Port 3030)
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo [ERROR] Node.js 20+ not found! Download from https://nodejs.org/
  pause
  exit /b 1
)

echo Stopping any previous instance on port 3030...
powershell -NoProfile -Command "$conns = Get-NetTCPConnection -LocalPort 3030 -State Listen -ErrorAction SilentlyContinue; foreach ($c in $conns) { Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue }"

timeout /t 1 /nobreak >nul
start "" "http://127.0.0.1:3030"
node server.mjs
pause
