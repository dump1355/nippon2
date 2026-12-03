# 연동점검 결과를 카톡 '나와의 채팅'으로 보냄 (12/03, PC 카톡 창 사용)
# - 기존 전송기(01_세차방감시\lib\KakaoUi.ps1)의 전송 잠금(Global\KakaoSendLock)과 '맨 앞 창이 맞는 방인지 확인' 절차를 그대로 씀.
# - '나와의 채팅' 방 하나에만 보냄. 세차방·작업진행방 등 다른 방 이름이면 보내지 않음.
# - 중복 방지: 같은 점검 결과(report id)·같은 글(-Key)은 두 번 보내지 않음. 보냈는지 불확실(UNSURE)하면 다시 보내지 않고 로그에 '수동 확인 필요'.
# 사용: send.ps1                       report.json 의 parts 를 아직 안 보냈으면 보냄 (check.ps1 이 부름)
#       send.ps1 -Text "글" -Key 키   글 하나를 보냄 (Claude 예약작업의 시트 점검 알림용). 같은 키는 한 번만.
#       send.ps1 -DryRun              보내지 않고 보낼 글만 화면에 표시
param([string]$Text = '', [string]$Key = '', [switch]$DryRun)

# ===== 설정 =====
$Room = 'clooney78' # 카톡 '나와의 채팅' 창 제목 (카톡에서 나와의 채팅을 더블클릭해 별도 창으로 열어 둘 것). 비어 있으면 보내지 않음
$Never = @('세차방', '계양 B/P 작업진행방', '계양b/p작업진행방', '강기목')   # 이 이름이면 절대 보내지 않음
# =================

$ErrorActionPreference = 'Continue'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $Here
$Data = Join-Path $Here 'data'
$utf8 = New-Object Text.UTF8Encoding($false)
function SLog([string]$m) {
  $p = Join-Path $Data 'send_log.txt'
  try { if ((Test-Path $p) -and (Get-Item $p).Length -gt 500KB) { Move-Item $p ($p + '.old') -Force } } catch {}
  try { [IO.File]::AppendAllText($p, ("[{0:MM-dd HH:mm:ss}] {1}`r`n" -f (Get-Date), $m), $utf8) } catch {}
  Write-Host $m
}
function Write-Atomic([string]$path, [string]$t) { $tmp = $path + '.tmp'; [IO.File]::WriteAllText($tmp, $t, $utf8); Move-Item -LiteralPath $tmp -Destination $path -Force }
function Read-Txt([string]$path) { try { return ([IO.File]::ReadAllText($path, [Text.Encoding]::UTF8)).Trim() } catch { return '' } }

# 이 프로그램끼리 동시에 돌지 않게 (점검 프로그램과 Claude 예약작업이 겹칠 때)
$me = New-Object System.Threading.Mutex($false, 'Global\GyeyangBP_HealthSend')
$gotMe = $false
try { $gotMe = $me.WaitOne(60000) } catch [System.Threading.AbandonedMutexException] { $gotMe = $true }
if (-not $gotMe) { SLog '다른 점검 전송이 1분 넘게 진행 중 - 이번엔 건너뜀'; exit 1 }

try {
  # ---- 보낼 글 정하기 ----
  $items = @()        # @{ text; mark }  mark = 보낸 뒤 기록할 진행 표시
  $progFile = Join-Path $Data 'send_progress.txt'      # "reportId|보낸 조각 수"
  $lastFile = Join-Path $Data 'last_sent_id.txt'       # 다 보낸 report id
  $keyFile  = Join-Path $Data 'sent_keys.txt'          # -Key 로 보낸 글 키 (최근 200개)
  $reportId = ''
  $done = 0
  if ($Text) {
    if (-not $Key) { $Key = 'text_' + (Get-Date).ToString('yyyyMMddHHmm') }
    $keys = @(Read-Txt $keyFile -split "`r?`n" | Where-Object { $_ })
    if ($keys -contains $Key) { SLog "이미 보낸 글(키 $Key) - 보내지 않음"; exit 0 }
    $items = @($Text)
  } else {
    $rep = $null
    try { $rep = [IO.File]::ReadAllText((Join-Path $Data 'report.json'), [Text.Encoding]::UTF8) | ConvertFrom-Json } catch {}
    if (-not $rep) { SLog 'report.json 못 읽음 - 보내지 않음'; exit 1 }
    $reportId = [string]$rep.id
    if ((Read-Txt $lastFile) -eq $reportId) { SLog "이미 보낸 점검 결과($reportId) - 보내지 않음"; exit 0 }
    $pg = (Read-Txt $progFile) -split '\|'
    if ($pg.Count -eq 2 -and $pg[0] -eq $reportId) { $done = [int]$pg[1] }
    $items = @($rep.parts | ForEach-Object { [string]$_ })
    if ($items.Count -eq 0) { SLog "보낼 글 없음($reportId)"; exit 0 }
  }

  if ($DryRun) { SLog ('[시험-안 보냄] 방=' + $Room + ' / ' + (($items | Select-Object -Skip $done) -join ' || ' -replace "`n", ' / ')); exit 0 }

  # ---- 방 확인 ----
  $rn = ($Room -replace '\s', '')
  if (-not $rn) { SLog '보낼 방 이름이 설정되지 않음(send.ps1 의 $Room) - 보내지 않음'; exit 1 }
  foreach ($n in $Never) { if ($rn -eq ($n -replace '\s', '')) { SLog "'$Room' 은 보내면 안 되는 방 - 보내지 않음"; exit 1 } }

  $Old = Join-Path $Root '01_세차방감시'
  . (Join-Path $Old 'config.ps1')
  . (Join-Path $Old 'lib\Common.ps1')
  . (Join-Path $Old 'lib\KakaoUi.ps1')
  $script:BackgroundSend = $false   # 창 안 꺼내는 보조 전송은 확인이 안 돼 다른 전송기들처럼 끔

  # ---- 보내기 ----
  for ($i = $done; $i -lt $items.Count; $i++) {
    $msg = ($items[$i] -replace "`r?`n", "`n")
    $r = Send-KakaoMessage $Room $msg
    if ($r -ne '' -and $r -ne 'UNSURE') {
      SLog ('못 보냄, 20초 뒤 한 번 더: ' + (Describe-SendError $r $Room))
      Start-Sleep -Seconds 20
      $r = Send-KakaoMessage $Room $msg
    }
    if ($r -eq '' -or $r -eq 'UNSURE') {
      # 보냈거나 보냈을 수 있음 → 기록하고 다시 보내지 않음
      if ($Text) { Add-Content -LiteralPath $keyFile -Value $Key -Encoding UTF8 }
      else { Write-Atomic $progFile ($reportId + '|' + ($i + 1)) }
      $short = ($msg -replace "`n", ' / '); if ($short.Length -gt 60) { $short = $short.Substring(0, 60) + '…' }
      if ($r -eq 'UNSURE') { SLog ("보냈는지 불확실 - 다시 보내지 않음, 수동 확인 필요: $short " + $script:UnsureWhy) }
      else { SLog "보냄: $short" }
      if ($i -lt $items.Count - 1) { Start-Sleep -Seconds 3 }
    } else {
      SLog ('못 보냄(포기): ' + (Describe-SendError $r $Room) + " [$r]")
      exit 1
    }
  }
  if (-not $Text) { Write-Atomic $lastFile $reportId }
  else {
    $keys = @(Read-Txt $keyFile -split "`r?`n" | Where-Object { $_ })
    if ($keys.Count -gt 200) { Write-Atomic $keyFile (($keys | Select-Object -Last 200) -join "`r`n") }
  }
  exit 0
} catch {
  SLog ('오류: ' + $_.Exception.Message)
  exit 1
} finally {
  try { $me.ReleaseMutex() } catch {}
  $me.Dispose()
}
