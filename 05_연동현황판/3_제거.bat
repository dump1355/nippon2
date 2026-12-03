@echo off
chcp 65001 >nul
schtasks /delete /tn "GyeyangBP_StatusSender" /f
echo 연동현황판 신호 전송 예약을 지웠습니다.
pause
