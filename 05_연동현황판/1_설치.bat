@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo [연동현황판] 1분마다 신호를 보내는 예약을 등록합니다...
schtasks /create /tn "GyeyangBP_StatusSender" /sc minute /mo 1 /tr "wscript.exe \"%~dp0run_hidden.vbs\"" /f
if errorlevel 1 (
  echo 등록 실패. 이 파일을 마우스 오른쪽 - 관리자 권한으로 실행 해 보세요.
  pause
  exit /b 1
)
echo 지금 한 번 보내 봅니다...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0sender.ps1"
type "%~dp0last_send.txt"
echo.
echo 완료. 구글시트 IWS_CarStock 의 '연동현황' 탭에서 7번 '현황 전송'이 초록이면 정상입니다.
pause
