# 11/13 수동 체크 때 업무현황 엑셀 입력이 빠진 2대를 다시 엑셀 대기열에 넣기
# (첫 수동 체크 때 감시 프로그램이 대기열을 처리하는 도중에 이 차들을 넣어서 대기열에서 지워졌음)
# 웹 앱이 이미 체크된 차의 정보는 주지 않아서, Claude 가 시트에서 두 차의 작업완료 체크를 잠깐 풀어 두었습니다.
# 이 프로그램이 웹 앱으로 다시 체크하고(감시 프로그램과 같은 방식), 받은 정보를 엑셀 대기열에 한 번에 넣습니다.
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
$C = $Config
Initialize-App 'manual' $C.DataDir 'log.txt'
$PendFile = Join-Path $C.DataDir 'excel_pending.json'
$Items = @(
  @{ plate = '26부9249';  done = '2026-11-12' },
  @{ plate = '336다9760'; done = '2026-11-12' }
)

$add = @()
foreach ($it in $Items) {
  $plate = $it.plate
  try { $res = Invoke-WebApp ($C.WebAppUrl + '?plate=' + [uri]::EscapeDataString($plate)) 30 1 }
  catch { Write-Host "응답 없음: $plate - $($_.Exception.Message)"; continue }
  if ($res.ok) { Log "수동 체크 완료(다시): $plate → $($res.row)행 (업무현황 입력용)"; Write-Host "체크 완료: $plate → $($res.row)행" }
  if ($res.info) {
    $add += [pscustomobject]@{ info = $res.info; doneDate = $it.done; inProgress = $false; hangs = 0; tries = 0 }
    Write-Host "  정보 받음 → 엑셀 대기열에 넣을 예정"
  } else {
    Write-Host "정보 없음: $plate ($($res.reason)$($res.error)) → 웹 앱이 이미 체크된 차의 정보를 주지 않음"
  }
}
if ($add.Count -eq 0) { Write-Host ''; Write-Host '엑셀 대기열에 넣을 차가 없습니다. 이 창 내용을 Claude 에게 알려 주세요.'; return }

# 감시 프로그램이 대기열을 처리 중이면 끝날 때까지 기다렸다가 한 번에 넣음 (처리 중에 넣으면 지워질 수 있음)
for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath $PendFile); $i++) { Start-Sleep -Seconds 2 }
$pend = @(Read-JsonFile $PendFile @() | Where-Object { $_ })
foreach ($a in $add) {
  $dup = $false
  foreach ($p in $pend) { if (([string]$p.info.plate -replace '\s', '') -eq ([string]$a.info.plate -replace '\s', '')) { $dup = $true } }
  if (-not $dup) { $pend += $a }
}
Write-JsonFile $PendFile $pend
Log ("수동 엑셀 대기열 추가: " + (($add | ForEach-Object { $_.info.plate }) -join ', ') + " (11/13 수동 체크 때 빠진 업무현황 입력)")
Write-Host ''
Write-Host '엑셀 대기열에 넣었습니다. 1분쯤 뒤 log.txt 에 "업무현황 입력" 줄이 생기면 끝입니다.'
