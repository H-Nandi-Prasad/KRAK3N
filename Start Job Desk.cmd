@echo off
setlocal
cd /d "%~dp0"
where node.exe >nul 2>nul
if errorlevel 1 (
  echo Job Desk needs Node.js 22 or newer. Install it from https://nodejs.org/
  pause
  exit /b 1
)
node.exe server.cjs --open
if errorlevel 1 pause
