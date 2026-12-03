@echo off
chcp 65001 >nul
echo ==== 열 너비 줄이기 올리기 (SA 시트 + 작업현황) ====
cd /d "%~dp0..\10_SA통합입고리스트\apps_script"
echo [1/3] SA 스크립트 올리기
call clasp push
if errorlevel 1 ( echo [오류] 실패했습니다. 이 창 내용을 Claude에게 보여 주세요. & pause & exit /b 1 )
echo [2/3] SA 웹앱 배포 갱신 (주소 그대로)
call clasp update-deployment <웹앱ID_비공개> -d "열 너비 줄이기"
if errorlevel 1 ( echo [오류] 실패했습니다. 이 창 내용을 Claude에게 보여 주세요. & pause & exit /b 1 )
cd /d "%~dp0iws"
echo [3/3] 작업현황 스크립트 올리기
call clasp push
if errorlevel 1 ( echo [오류] 실패했습니다. 이 창 내용을 Claude에게 보여 주세요. & pause & exit /b 1 )
echo 끝났습니다.
pause