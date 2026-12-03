@echo off
chcp 65001 >nul
echo Node.js LTS check/install (for Claude PDF plugin)
where npx >/dev/null 2>/dev/null && (echo npx already installed: & where npx & goto end)
where winget >/dev/null 2>/dev/null || (echo winget not found. Install Node.js LTS manually from nodejs.org & goto end)
winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
:end
echo.
echo DONE. Fully quit Claude app (tray icon - Quit) and start it again. Then tell Claude: done
pause
