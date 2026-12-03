@echo off
echo Searching... (1-2 min)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0find_logs.ps1"
echo.
echo DONE - tell Claude: done
pause
