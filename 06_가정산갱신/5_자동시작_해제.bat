@echo off
cd /d "%~dp0"
set PY="%LocalAppData%\Programs\Python\Python312\python.exe"
if not exist %PY% set PY=py -3
%PY% dms_refresh.py --autostart-off
echo.
pause
