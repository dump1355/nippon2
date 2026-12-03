' Paint-done KakaoTalk alert v3 - start watchdog (guard.ps1) hidden
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
CreateObject("WScript.Shell").Run "powershell -NoProfile -Sta -WindowStyle Hidden -ExecutionPolicy Bypass -File """ & dir & "\guard.ps1""", 0, False
