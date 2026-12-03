@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo [연동현황판] 지금 한 번 보내고 결과를 보여 줍니다...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sender.ps1"
type "%~dp0last_send.txt"
echo.
schtasks /query /tn "GyeyangBP_StatusSender" /fo list | findstr /i "Status 상태 Next 다음"
pause
