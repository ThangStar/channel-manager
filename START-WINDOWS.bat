@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul || (echo Cai Node.js 24 LTS truoc khi chay. & pause & exit /b 1)
if not exist "node_modules\vinext\dist\cli.js" (
  call npm run install:ci
  if errorlevel 1 goto :failed
)
call npm run dev -- --hostname 127.0.0.1
if errorlevel 1 goto :failed
exit /b 0
:failed
pause
exit /b 1
