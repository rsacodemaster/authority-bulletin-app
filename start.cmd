@echo off
chcp 65001 >nul
cd /d "%~dp0"
call npm install --no-audit --no-fund
start "" /b cmd /c "timeout /t 8 >nul & start http://localhost:3000"
call npm start
