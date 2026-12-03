@echo off
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0ro_import.ps1" %*
pause
