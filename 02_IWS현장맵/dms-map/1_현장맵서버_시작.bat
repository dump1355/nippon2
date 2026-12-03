@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem 이미 켜져 있으면 다시 켜지 않음
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue) { exit 1 }"
if errorlevel 1 (
  echo 현장맵 서버가 이미 켜져 있습니다.
  goto :end
)
node build.js
start "현장맵서버" /min node serve.js
echo 시작했습니다. 회사 PC 크롬에서 아래 주소로 여세요.
powershell -NoProfile -Command "(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -match '^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.' }).IPAddress | ForEach-Object { '  http://' + $_ + ':8765' }"
:end
pause
