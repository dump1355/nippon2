# 워치독 v3: 세차방 감시(wash_watch.ps1) 와 입고 알림(ipgo_alert.ps1) 을 함께 지켜봄
# - 1분마다 각 프로그램이 살아 있는지(하트비트) 확인, 꺼졌거나 StaleMin 분 넘게 멈추면 강제 종료 후 다시 시작
# - 엑셀 입력 중이면 2배까지 기다림
# - 30분 안에 3번 넘게 재시작되면 15분 쉬고 로그에 '확인 필요'
# - 처음 시작할 때 옛 프로그램(옛 워치독 포함)을 끄고 새 버전만 돌게 함

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
$C = $Config
Initialize-App 'guard' $C.DataDir 'log.txt'

$mutex = Get-SingleInstance 'SechabangGuardV3' 3000
if (-not $mutex) { Write-Host '워치독이 이미 실행 중입니다.'; exit 0 }

# 옛 워치독이 옛 감시를 다시 살리지 않게 먼저 끄고, 옛 감시·입고알림도 끔
Stop-ScriptProcesses @('sechabang_watchdog.ps1') '옛 워치독'
Stop-ScriptProcesses $C.OldScripts '옛 프로그램'

$Workers = @(
  @{ Name = 'wash'; File = 'wash_watch.ps1'; Log = 'log.txt';      Restarts = @(); LastStart = [datetime]::MinValue; PauseUntil = [datetime]::MinValue },
  @{ Name = 'ipgo'; File = 'ipgo_alert.ps1'; Log = 'ipgo_log.txt'; Restarts = @(); LastStart = [datetime]::MinValue; PauseUntil = [datetime]::MinValue }
)

# (12/2) config.ps1 의 IpgoEnabled = $false 이면 입고 알림은 켜지 않고 되살리지도 않음 (세차방 감시만 동작)
if ($C.IpgoEnabled -eq $false) { $Workers = @($Workers | Where-Object { $_.Name -ne 'ipgo' }) }

function Start-Worker($w) {
  $path = Join-Path $Here $w.File
  Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', "`"$path`"")
  $w.LastStart = Get-Date
  $w.Restarts += (Get-Date)
}

Log "워치독 v3 시작 (60 초마다 확인, $($C.StaleMin) 분 멈추면 재시작) - 세차방 감시 + 입고 알림"
foreach ($w in $Workers) {
  if ((Get-ScriptProcesses @($w.File)).Count -eq 0) { Start-Worker $w } else { $w.LastStart = Get-Date }
}

while ($true) {
  Start-Sleep -Seconds 60
  # 재부팅 때 옛 자동시작이 남아 있어도 옛 프로그램이 같이 돌지 않게 매번 확인
  try { Stop-ScriptProcesses (@('sechabang_watchdog.ps1') + $C.OldScripts) '옛 프로그램' } catch {}
  foreach ($w in $Workers) {
    try {
      $now = Get-Date
      if ($now -lt $w.PauseUntil) { continue }
      $w.Restarts = @($w.Restarts | Where-Object { $_ -gt $now.AddMinutes(-30) })
      if ($w.Restarts.Count -gt 3) {
        Log "워치독: $($w.File) 30분 안에 $($w.Restarts.Count)번 재시작됨 → 확인 필요 (카톡 창, 엑셀 확인창 등). 15분 뒤 다시 확인"
        $w.Restarts = @(); $w.PauseUntil = $now.AddMinutes(15)
        continue
      }
      if (($now - $w.LastStart).TotalMinutes -lt 2) { continue }   # 막 시작한 직후는 건너뜀

      $procs = @(Get-ScriptProcesses @($w.File))
      if ($procs.Count -eq 0) { Log "워치독: $($w.File) 꺼져 있어 다시 시작"; Start-Worker $w; continue }
      if ($procs.Count -gt 1) {
        # 두 개 이상이면 중복 알림 위험 → 모두 끄고 하나만 다시
        Log "워치독: $($w.File) 가 $($procs.Count)개 실행 중 → 정리 후 하나만 다시 시작"
        foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Seconds 3; Start-Worker $w; continue
      }

      $beat = Read-Beat (Join-Path $C.DataDir ("heartbeat_{0}.txt" -f $w.Name))
      if ($beat -and $beat.Time -ge $w.LastStart.AddSeconds(-5)) { $w.LastBeat = $beat }
      elseif ($w.LastBeat -and $w.LastBeat.Time -ge $w.LastStart.AddSeconds(-5)) { $beat = $w.LastBeat }   # 이번에 못 읽으면 마지막으로 읽은 신호로 판단
      if (-not $beat -or $beat.Time -lt $w.LastStart.AddSeconds(-5)) { $age = ($now - $w.LastStart).TotalMinutes; $stage = '기록 없음' }
      else { $age = ($now - $beat.Time).TotalMinutes; $stage = $beat.Stage }
      $limit = $C.StaleMin
      if ($stage -like '엑셀*') { $limit = $C.StaleMin * 2 }
      if ($age -ge $limit) {
        $hint = ''
        if ($stage -like '엑셀*') { $hint = ' - 엑셀에 확인창/편집 중인 셀이 있는지 확인' }
        elseif ($stage -like '카톡*') { $hint = ' - 카톡 응답 없음 의심' }
        Log ("워치독: {0} 응답 없음 {1:N0}분 (마지막 단계: {2}) → 강제 종료 후 재시작{3}" -f $w.File, $age, $stage, $hint)
        foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
        Start-Sleep -Seconds 3
        Start-Worker $w
      }
    } catch {
      Log "워치독 오류($($w.File)): $($_.Exception.Message)"
    }
  }
}
