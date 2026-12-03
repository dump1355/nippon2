@echo off
powershell -NoProfile -STA -ExecutionPolicy Bypass -File "%~dp0sa_kakao_send.ps1" -CheckOnly
pause
