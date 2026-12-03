@echo off
cd /d "%~dp0"
powershell -NoProfile -Sta -ExecutionPolicy Bypass -File "%~dp0test_bgsend.ps1"
pause
