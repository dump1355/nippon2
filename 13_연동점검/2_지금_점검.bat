@echo off
chcp 65001 >nul
echo 지금 한 번 점검합니다 (카톡은 보내지 않고 화면에만 표시)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0check.ps1" -Force
pause
