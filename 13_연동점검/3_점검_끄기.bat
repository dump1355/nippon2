@echo off
chcp 65001 >nul
echo 연동 점검을 끕니다 (작업 스케줄러 해제)...
schtasks /Delete /TN GyeyangBP_HealthCheck /F
echo.
echo 이제 PC 점검은 멈췄습니다. 카톡 알림은 Claude 앱의 예약작업 '[연동점검] 평일 매시간'도 꺼야 완전히 멈춥니다.
echo (Claude에게 "연동점검 예약작업 꺼줘"라고 말하면 됩니다)
pause
