@echo off
rem Copy recent Claude app logs into this folder\_logs
set "DST=%~dp0_logs"
if not exist "%DST%" mkdir "%DST%"
set "S1=%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache\Roaming\Claude\logs"
set "S2=%APPDATA%\Claude\logs"
if exist "%S1%" robocopy "%S1%" "%DST%\store" /E /MAXAGE:14 /R:0 /W:0 /NP /NJH /NJS
if exist "%S2%" robocopy "%S2%" "%DST%\roaming" /E /MAXAGE:14 /R:0 /W:0 /NP /NJH /NJS
dir /s /b "%LOCALAPPDATA%\Packages\Claude_pzs8sxrjxfjjc\LocalCache" 2>nul | findstr /i "\.log$" > "%DST%\all_log_files.txt"
echo.
echo DONE - tell Claude: copied
pause
