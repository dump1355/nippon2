# SA 카톡 전송 워치독 (12/02): sa_kakao_send.ps1 이 살아 있는지 1분마다 확인, 꺼졌거나 멈추면 다시 시작
# - 01_세차방감시 의 guard.ps1 과 같은 방식이지만 서로 따로 돎 (한쪽이 문제 나도 다른 쪽에 영향 없음)
# - config.ps1 KakaoEnabled = $false 이면 아무것도 시작하지 않고 종료
# - 하트비트(data\heartbeat_sa_kakao.txt)가 StaleMin 분 넘게 멈추면 강제 종료 후 재시작
# - 30분 안에 3번 넘게 재시작되면 15분 쉬고 로그에 '확인 필요'
# - 중복 실행이 보이면(2개 이상) 모두 끄고 하나만 다시 시작 (중복 전송 방지)
# - '2_카톡전송_점검.bat'(-CheckOnly)로 따로 돌린 것은 세지 않음
param([switch]$Once)   # $Once: 시험용. 한 번 확인하고 종료

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Lib  = Join-Path (Split-Path -Parent $Here) '01_세차방감시\lib'
. (Join-Path $Here 'config.ps1')
. (Join-Path $Lib 'Common.ps1')
$C = $Config
Initialize-App 'sa_kakao' $C.DataDir 'kakao_log.txt'   # sender 와 같은 이름 → 같은 하트비트·로그 파일
$StaleMin = 5

if (-not $C.KakaoEnabled) { Log 'SA 카톡 워치독: 꺼져 있음 (config.ps1 KakaoEnabled = $false) → 종료'; exit 0 }
$mutex = Get-SingleInstance 'SaKakaoGuard' 3000
if (-not $mutex) { Write-Host 'SA 카톡 워치독이 이미 실행 중입니다.'; exit 0 }

$File = 'sa_kakao_send.ps1'
$w = @{ LastStart = [datetime]::MinValue; Restarts = @(); PauseUntil = [datetime]::MinValue; LastBeat = $null }
function Get-Senders { @(Get-ScriptProcesses @($File) | Where-Object { $_.CommandLine -notmatch 'CheckOnly' }) }
function Start-Sender {
  $path = Join-Path $Here $File
  Start-Process powershell -WindowStyle Hidden -ArgumentList @('-NoProfile', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', "`"$path`"")
  $w.LastStart = Get-Date
  $w.Restarts += (Get-Date)
}

Log "SA 카톡 워치독 시작 (60 초마다 확인, $StaleMin 분 멈추면 재시작)"
if ((Get-Senders).Count -eq 0) { Start-Sender } else { $w.LastStart = Get-Date }

while ($true) {
  if ($Once) { break }
  Start-Sleep -Seconds 60
  try {
    $now = Get-Date
    if ($now -lt $w.PauseUntil) { continue }
    $w.Restarts = @($w.Restarts | Where-Object { $_ -gt $now.AddMinutes(-30) })
    if ($w.Restarts.Count -gt 3) {
      Log "SA 카톡 워치독: $File 30분 안에 $($w.Restarts.Count)번 재시작됨 → 확인 필요 (카톡 창 등). 15분 뒤 다시 확인"
      $w.Restarts = @(); $w.PauseUntil = $now.AddMinutes(15)
      continue
    }
    if (($now - $w.LastStart).TotalMinutes -lt 2) { continue }

    $procs = Get-Senders
    if ($procs.Count -eq 0) { Log "SA 카톡 워치독: $File 꺼져 있어 다시 시작"; Start-Sender; continue }
    if ($procs.Count -gt 1) {
      Log "SA 카톡 워치독: $File 가 $($procs.Count)개 실행 중 → 정리 후 하나만 다시 시작"
      foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
      Start-Sleep -Seconds 3; Start-Sender; continue
    }

    $beat = Read-Beat $script:BeatFile
    if ($beat -and $beat.Time -ge $w.LastStart.AddSeconds(-5)) { $w.LastBeat = $beat }
    elseif ($w.LastBeat -and $w.LastBeat.Time -ge $w.LastStart.AddSeconds(-5)) { $beat = $w.LastBeat }
    if (-not $beat -or $beat.Time -lt $w.LastStart.AddSeconds(-5)) { $age = ($now - $w.LastStart).TotalMinutes; $stage = '기록 없음' }
    else { $age = ($now - $beat.Time).TotalMinutes; $stage = $beat.Stage }
    if ($age -ge $StaleMin) {
      Log ("SA 카톡 워치독: {0} 응답 없음 {1:N0}분 (마지막 단계: {2}) → 강제 종료 후 재시작" -f $File, $age, $stage)
      foreach ($p in $procs) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
      Start-Sleep -Seconds 3
      Start-Sender
    }
  } catch {
    Log "SA 카톡 워치독 오류: $($_.Exception.Message)"
  }
}
