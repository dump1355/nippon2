@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo SA 카톡 전송 프로그램과 워치독을 끕니다.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Get-CimInstance Win32_Process -Filter \"Name='powershell.exe'\" | Where-Object { $_.CommandLine -match 'sa_guard\.ps1|sa_kakao_send\.ps1' -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host ('끔: ' + $_.ProcessId) }"
pause