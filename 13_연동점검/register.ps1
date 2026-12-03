# 작업 스케줄러에 점검 등록: 평일(월~금) 07:50부터 1시간마다 13번 (07:50 ~ 19:50)
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$name = 'GyeyangBP_HealthCheck'
$vbs = Join-Path $Here 'run_hidden.vbs'
$act = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('"' + $vbs + '"')
$trg = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday,Tuesday,Wednesday,Thursday,Friday -At '07:50'
$rep = (New-ScheduledTaskTrigger -Once -At '07:50' -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Hours 12 -Minutes 10)).Repetition
$trg.Repetition = $rep
$set = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$pri = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $name -Action $act -Trigger $trg -Settings $set -Principal $pri -Force | Out-Null
Write-Host "등록 완료: $name (평일 07:50~19:50 매시 50분, 12/10 이후 스스로 해제)"
