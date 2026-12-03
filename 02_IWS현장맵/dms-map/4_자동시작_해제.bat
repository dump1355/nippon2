@echo off
chcp 65001 >nul
set "DST=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\현장맵서버_창없이시작.vbs"
if exist "%DST%" (
  del /f /q "%DST%"
  echo 자동 시작을 해제했습니다.
) else (
  echo 등록되어 있지 않습니다.
)
pause
