@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Installing/updating packages...
call npm install --no-audit --no-fund
echo Downloading and normalizing authority logos...
call npm run logos -- %*
pause
