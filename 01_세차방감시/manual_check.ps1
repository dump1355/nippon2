# 세차방에 올라왔지만 감시가 멈춰 있어 빠진 차량을 한 번만 처리 (2026-11-13, 11/12 오후분)
# 감시 프로그램과 같은 방식: 입고리스트 웹 앱으로 작업완료 체크 → 받은 정보로 업무현황 엑셀 대기열(excel_pending.json)에 넣음
# 엑셀 입력은 돌고 있는 세차방 감시가 30초 안에 이어서 함 (엑셀에 같은 차가 이미 있으면 넣지 않음)
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
$C = $Config
Initialize-App 'manual' $C.DataDir 'log.txt'
$PendFile = Join-Path $C.DataDir 'excel_pending.json'

# 차량번호, 세차방에 올라온 날(업무현황 완료일)
$Items = @(
  @{ plate = '383고1774'; done = '2026-11-12' },
  @{ plate = '26부9249';  done = '2026-11-12' },
  @{ plate = '336다9760'; done = '2026-11-12' }
)

foreach ($it in $Items) {
  $plate = $it.plate
  try {
    $res = Invoke-WebApp ($C.WebAppUrl + '?plate=' + [uri]::EscapeDataString($plate)) 30 1
  } catch {
    $m = "수동 체크 실패(응답 없음 - 시트에서 직접 확인 필요): $plate - $($_.Exception.Message)"
    Log $m; Write-Host $m; continue
  }
  if ($res.ok) {
    $m = "수동 체크 완료: $plate → $($res.row)행 (11/12 세차방, 감시 멈춤 동안 빠진 차)"
    Log $m; Write-Host $m
    if ($res.info) {
      $pend = @(Read-JsonFile $PendFile @() | Where-Object { $_ })
      $dup = $false
      foreach ($p in $pend) { if (([string]$p.info.plate -replace '\s', '') -eq ($plate -replace '\s', '')) { $dup = $true } }
      if (-not $dup) {
        $pend += [pscustomobject]@{ info = $res.info; doneDate = $it.done; inProgress = $false; hangs = 0; tries = 0 }
        Write-JsonFile $PendFile $pend
        Write-Host "  → 업무현황 엑셀 대기열에 넣음 (완료일 $($it.done))"
      } else { Write-Host '  → 이미 엑셀 대기열에 있음' }
    } else { Write-Host '  → 엑셀 입력 정보가 없어 업무현황은 직접 확인 필요' }
  } else {
    $m = "수동 체크 안 함: $plate ($($res.reason)$($res.error))"
    Log $m; Write-Host $m
  }
}
Write-Host ''
Write-Host '끝났습니다. 1분쯤 뒤 업무현황 엑셀 입력은 log.txt 의 "업무현황 입력" 줄로 확인할 수 있습니다.'
