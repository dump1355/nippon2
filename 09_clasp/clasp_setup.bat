@echo off
chcp 65001 >nul
setlocal
set "BASE=%~dp0"
set "SID=1wS8ysA7b9kw96bzknExWvucBaWFT3ZLzzoR8_WqlhnVBK_t5JFMU8nzc"
echo ==== clasp 설치/연결 (IWS_CarStock 연동현황판) ====
where node >nul 2>nul
if errorlevel 1 (
  echo [오류] Node.js 가 없습니다. https://nodejs.org 에서 LTS 설치 후 다시 실행하세요.
  pause & exit /b 1
)
echo [1/4] clasp 설치
call npm install -g @google/clasp
if errorlevel 1 ( echo [오류] clasp 설치 실패 & pause & exit /b 1 )
echo [2/4] 구글 로그인 (브라우저 창에서 계정 선택)
call clasp login
if errorlevel 1 ( echo [오류] 로그인 실패 & pause & exit /b 1 )
echo [3/4] 프로젝트 내려받기 -> %BASE%연동현황판
if not exist "%BASE%연동현황판" mkdir "%BASE%연동현황판"
cd /d "%BASE%연동현황판"
call clasp clone %SID%
if errorlevel 1 (
  echo [오류] clone 실패. https://script.google.com/home/usersettings 에서 'Google Apps Script API' 를 켠 뒤 다시 실행하세요.
  pause & exit /b 1
)
echo [4/4] 완료. 내려받은 파일:
dir /b
echo.
echo 이후 수정 반영: 이 폴더에서  clasp push
pause
