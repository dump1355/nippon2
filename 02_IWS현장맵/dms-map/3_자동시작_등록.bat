@echo off
chcp 65001 >nul
rem PC가 켜질 때 현장맵 서버가 창 없이 자동으로 켜지게 시작프로그램에 등록한다.
set "SRC=%~dp0현장맵서버_창없이시작.vbs"
set "DST=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\현장맵서버_창없이시작.vbs"
if not exist "%SRC%" (
  echo 현장맵서버_창없이시작.vbs 파일을 찾을 수 없습니다.
  goto :end
)
copy /y "%SRC%" "%DST%" >nul
if exist "%DST%" (
  echo 등록했습니다. 다음에 PC를 켤 때부터 현장맵 서버가 자동으로 켜집니다.
  echo 지금 바로 켜려면 현장맵서버_창없이시작.vbs 를 더블클릭하세요.
) else (
  echo 등록에 실패했습니다.
)
:end
pause
