# 관리 도구: 전환(설치) / 중지 / 되돌리기 / 점검
#   powershell -Sta -ExecutionPolicy Bypass -File manage.ps1 install   → 옛 자동시작을 빼고 새 버전을 자동시작에 등록한 뒤 시작
#   ... manage.ps1 stop       → 새 버전(워치독+감시+입고알림) 모두 끄기
#   ... manage.ps1 rollback   → 새 버전 끄고 자동시작에서 빼고, 옛 자동시작 파일을 되돌려 놓기
#   ... manage.ps1 check      → 카톡 창·시트·엑셀 연결 점검 (아무것도 바꾸지 않음)
param([Parameter(Mandatory = $true)][ValidateSet('install', 'stop', 'rollback', 'check')][string]$Action)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
$C = $Config
Initialize-App 'manage' $C.DataDir 'log.txt'

$Startup  = [Environment]::GetFolderPath('Startup')
$NewVbs   = Join-Path $Here '시작.vbs'
$NewLink  = Join-Path $Startup '세차방감시_v3_시작.vbs'
$Parked   = Join-Path $Here '원본백업\자동시작_옛파일'
$OldVbsNames = @('세차방감시_v2_시작.vbs', '세차방자동체크_시작.vbs', '입고알림_시작.vbs')
$NewScripts  = @('guard.ps1', 'wash_watch.ps1', 'ipgo_alert.ps1')

function Stop-New {
  # 워치독을 먼저 꺼야 감시를 다시 살리지 않음
  Stop-ScriptProcessesIn @('guard.ps1') $Here '새 워치독'   # 이 폴더 워치독만 (03 도장완료 워치독도 이름이 guard.ps1)
  Start-Sleep -Seconds 1
  Stop-ScriptProcesses @('wash_watch.ps1', 'ipgo_alert.ps1') '새 감시'
}

switch ($Action) {
  'install' {
    if (-not (Test-Path -LiteralPath $C.DataDir)) { Write-Host "데이터 폴더가 없습니다: $($C.DataDir)  → config.ps1 확인"; break }
    # 1) 새 자동시작을 먼저 만들고 확인 → 중간에 끊겨도 자동시작이 비는 순간이 없음
    #    (자동시작에는 이 폴더의 시작.vbs 를 부르는 작은 파일을 둠)
    try { Write-StartupLink $NewLink $NewVbs; Write-Host "자동시작 등록: $NewLink" }
    catch { Write-Host "자동시작 등록 실패 → 아무것도 바꾸지 않았습니다: $($_.Exception.Message)"; break }
    # 2) 옛 자동시작은 그다음에 원본백업으로 옮김 (옮긴 목록은 parked.json 에 기록 → 되돌리기 때 그대로 복구)
    $old = @($OldVbsNames | ForEach-Object { Join-Path $Startup $_ } | Where-Object { Test-Path -LiteralPath $_ })
    Park-StartupItems $old $Parked
    Stop-New
    Start-Process wscript.exe -ArgumentList "`"$NewVbs`""
    Log "새 버전(v3)으로 전환 - 자동시작 등록 후 시작"
    Write-Host "시작했습니다. 1~2분 뒤 '$($C.DataDir)\log.txt' 에 '감시 시작 v3' 줄이 생기면 정상입니다."
  }
  'stop' {
    Stop-New
    Log "새 버전(v3) 중지"
    Write-Host '새 버전을 껐습니다. (자동시작은 그대로라 PC를 다시 켜면 다시 시작됩니다)'
  }
  'rollback' {
    Stop-New
    # 옛 자동시작을 먼저 되돌린 뒤에 새 자동시작을 뺌 (중간에 끊겨도 자동시작이 비지 않게)
    $res = Restore-StartupItems $Parked $Startup
    $already = @($OldVbsNames | Where-Object { Test-Path -LiteralPath (Join-Path $Startup $_) }).Count
    if ($res.Failed -gt 0) {
      # 옛 자동시작을 다 못 되돌렸으면 새 자동시작을 남겨 둠 (PC를 다시 켰을 때 아무것도 안 켜지는 일 방지)
      Write-Host "※ 되돌리기 일부 실패: 옛 자동시작 $($res.Failed)개를 되돌리지 못해 새 버전 자동시작은 그대로 둡니다."
      Write-Host '  지금은 옛 버전이 켜지지만, PC를 다시 켜면 새 버전이 켜집니다. 9번을 다시 실행하거나 Claude 에게 알려 주세요.'
      Log "되돌리기 일부 실패 - 옛 자동시작 $($res.Failed)개 복구 못 함, 새 자동시작 유지"
    } elseif (Test-Path -LiteralPath $NewLink) { Remove-Item -LiteralPath $NewLink -Force; Write-Host '새 버전 자동시작 뺌' }
    if ($res.Restored -eq 0 -and $already -eq 0 -and $res.Failed -eq 0) {
      Write-Host '※ 옛 자동시작 파일을 찾지 못했습니다. 이대로면 PC를 다시 켰을 때 세차방 감시가 자동으로 켜지지 않습니다.'
      Write-Host "  '$($C.DataDir)' 폴더의 '자동시작_등록.bat' 을 실행해 옛 자동시작을 다시 등록해 주세요."
    }
    $oldStart = Join-Path $C.DataDir '세차방감시_v2_시작.vbs'
    if (Test-Path -LiteralPath $oldStart) { Start-Process wscript.exe -ArgumentList "`"$oldStart`""; Write-Host '옛 세차방 감시(v2) 다시 시작' }
    $oldIpgo = Join-Path $C.DataDir 'ipgo_notify.ps1'
    if (Test-Path -LiteralPath $oldIpgo) {
      Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', "`"$oldIpgo`"")
      Write-Host '옛 입고 알림 다시 시작'
    }
    Log "옛 버전으로 되돌림"
  }
  'check' {
    Write-Host '=== 세차방 감시 점검 ==='
    & powershell -NoProfile -Sta -ExecutionPolicy Bypass -File (Join-Path $Here 'wash_watch.ps1') -CheckOnly
    Write-Host ''
    Write-Host '=== 입고 알림 점검 ==='
    & powershell -NoProfile -Sta -ExecutionPolicy Bypass -File (Join-Path $Here 'ipgo_alert.ps1') -CheckOnly
    Write-Host ''
    Write-Host '=== 실행 중인 프로그램 ==='
    foreach ($p in (Get-ScriptProcesses ($NewScripts + $C.OldScripts + @('sechabang_watchdog.ps1')))) { Write-Host ("  PID {0}  {1}" -f $p.ProcessId, [regex]::Match($p.CommandLine, '[^\\/"]+\.ps1').Value) }
    foreach ($n in @('wash', 'ipgo')) {
      $b = Read-Beat (Join-Path $C.DataDir "heartbeat_$n.txt")
      if ($b) { Write-Host ("  {0} 마지막 신호: {1:HH:mm:ss} ({2})" -f $n, $b.Time, $b.Stage) }
    }
  }
}
