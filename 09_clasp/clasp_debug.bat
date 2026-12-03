@echo off
if "%~1"=="" (
  start "clasp" cmd /k ""%~f0" run"
  exit /b
)
cd /d "%~dp0"
echo Folder: %CD%
echo ---- node check ----
where node
node -v
where npm
npm -v
echo ---- write log ----
(echo node:& where node& node -v& echo npm:& where npm& npm -v) > check_log.txt 2>&1
echo log saved: %CD%\check_log.txt
echo.
echo ---- install clasp ----
call npm install -g @google/clasp
echo exit code: %errorlevel%
echo.
echo Press any key to continue to login...
pause >nul
call clasp login
echo login exit code: %errorlevel%
if not exist iws mkdir iws
cd iws
call clasp clone 1wS8ysA7b9kw96bzknExWvucBaWFT3ZLzzoR8_WqlhnVBK_t5JFMU8nzc
echo clone exit code: %errorlevel%
dir /b
echo DONE - this window stays open
