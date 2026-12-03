' SA kakao send - start watchdog (sa_guard.ps1) hidden. config.ps1 KakaoEnabled = $true 일 때만 동작
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell -NoProfile -Sta -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & dir & "\sa_guard.ps1""", 0, False