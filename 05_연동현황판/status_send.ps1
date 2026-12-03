param([switch]$Once)
# 연동 현황 전송 v1
# 1분마다 회사 PC 연동프로그램의 가동 신호(하트비트)와 최근 문제를 모아
# IWS_CarStock 스프레드시트 '연동현황' 탭으로 보냅니다.
# 읽기만 합니다. 다른 프로그램의 파일은 고치지 않고, 카톡 창도 건드리지 않습니다.

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
$C = $Config
$DataDir = Join-Path $Here 'data'
if (-not (Test-Path -LiteralPath $DataDir)) { New-Item -ItemType Directory -Path $DataDir | Out-Null }
$LogFile = Join-Path $DataDir 'send_log.txt'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

function Write-SendLog([string]$msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $msg
  if ($Once) { Write-Host $line }
  try {
    if ((Test-Path -LiteralPath $LogFile) -and ((Get-Item -LiteralPath $LogFile).Length -gt 200KB)) {
      $keep = Get-Content -LiteralPath $LogFile -Tail 300 -Encoding UTF8
      [IO.File]::WriteAllLines($LogFile, $keep, (New-Object Text.UTF8Encoding($true)))
    }
    [IO.File]::AppendAllText($LogFile, $line + "`r`n", (New-Object Text.UTF8Encoding($true)))
  } catch {}
}

# 하트비트 파일 형식: "2026-11-14 22:17:27|대기|17748"
function Read-BeatFile([string]$file) {
  if (-not (Test-Path -LiteralPath $file)) { return $null }
  for ($i = 0; $i -lt 3; $i++) {
    try {
      $parts = ([IO.File]::ReadAllText($file)).Trim() -split '\|'
      if ($parts.Count -ge 2 -and $parts[0] -match '^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$') {
        return @{ beat = $parts[0]; stage = $parts[1] }
      }
    } catch {}
    Start-Sleep -Milliseconds 300
  }
  return $null
}

# 실행 중인 powershell 중 명령줄에 $leaf (그리고 $folder) 가 들어 있는 것의 개수
function Get-ScriptCount([string]$leaf, [string]$folder) {
  $n = 0
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction Stop
  } catch { return -1 }
  foreach ($p in $procs) {
    if (-not $p.CommandLine) { continue }
    if ($p.CommandLine.IndexOf($leaf, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
    if ($folder -and $p.CommandLine.IndexOf($folder, [StringComparison]::OrdinalIgnoreCase) -lt 0) { continue }
    $n++
  }
  return $n
}

# 로그에서 최근 $minutes 분 안의 문제 줄만 고름. 로그 줄 형식: "[11-14 09:38:47] 내용"
function Get-RecentProblems([string]$file, [int]$minutes) {
  $out = @{ count = 0; last = '' }
  if (-not (Test-Path -LiteralPath $file)) { return $out }
  try { $lines = Get-Content -LiteralPath $file -Tail 300 -Encoding UTF8 -ErrorAction Stop } catch { return $out }
  $now = Get-Date
  foreach ($line in $lines) {
    if ($line -notmatch '^\[(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\] (.*)$') { continue }
    $text = $Matches[6]
    try {
      $t = Get-Date -Year $now.Year -Month ([int]$Matches[1]) -Day ([int]$Matches[2]) -Hour ([int]$Matches[3]) -Minute ([int]$Matches[4]) -Second ([int]$Matches[5])
    } catch { continue }
    if ($t -gt $now.AddDays(1)) { $t = $t.AddYears(-1) }
    if ($t -lt $now.AddMinutes(-$minutes)) { continue }
    if ($text -match $C.ProblemPattern) {
      $out.count++
      if ($text.Length -gt 90) { $text = $text.Substring(0, 90) + '...' }
      $out.last = ("{0:HH:mm} {1}" -f $t, $text)
    }
  }
  return $out
}

function Get-Item1([string]$beatFile, [string]$logFile, [string]$leaf, [string]$folder) {
  $b = Read-BeatFile $beatFile
  $p = Get-RecentProblems $logFile $C.ProblemMinutes
  $item = @{ alive = (Get-ScriptCount $leaf $folder); errCount = $p.count; lastErr = $p.last; beat = ''; stage = '' }
  if ($b) { $item.beat = $b.beat; $item.stage = $b.stage }
  return $item
}

function Get-Payload {
  $items = @{}
  $items.wash  = Get-Item1 (Join-Path $C.WashDataDir 'heartbeat_wash.txt') (Join-Path $C.WashDataDir 'log.txt')      'wash_watch.ps1'       ''
  $items.ipgo  = Get-Item1 (Join-Path $C.WashDataDir 'heartbeat_ipgo.txt') (Join-Path $C.WashDataDir 'ipgo_log.txt') 'ipgo_alert.ps1'       ''
  $items.paint = Get-Item1 (Join-Path $C.PaintDataDir 'heartbeat_paint.txt') (Join-Path $C.PaintDataDir 'paint_log.txt') 'paint_done_alert.ps1' ''
  $items.guard01 = @{ alive = (Get-ScriptCount 'guard.ps1' $C.WashFolderName) }
  $items.guard03 = @{ alive = (Get-ScriptCount 'guard.ps1' $C.PaintFolderName) }

  # 업무현황 엑셀에 못 넣은 차량 (excel_failed.json)
  $plates = @()
  $failFile = Join-Path $C.WashDataDir 'excel_failed.json'
  if (Test-Path -LiteralPath $failFile) {
    try {
      $txt = [IO.File]::ReadAllText($failFile, [Text.Encoding]::UTF8)
      if ($txt.Trim()) {
        foreach ($row in @($txt | ConvertFrom-Json)) {
          if ($row -and $row.info -and $row.info.plate) { $plates += [string]$row.info.plate }
        }
      }
    } catch {}
  }
  $items.excel = @{ failed = $plates.Count; plates = ($plates -join ', ') }
  $items.sender = @{ alive = 1 }

  return @{
    token = $C.Token
    pc    = $env:COMPUTERNAME
    sent  = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
    items = $items
  }
}

function Send-Status {
  $payload = Get-Payload
  $json = $payload | ConvertTo-Json -Depth 6 -Compress
  if ($Once) { Write-Host ''; Write-Host '--- 보낼 내용 ---'; Write-Host ($payload | ConvertTo-Json -Depth 6); Write-Host '' }
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  $res = Invoke-RestMethod -Uri $C.Url -Method Post -Body $bytes -ContentType 'application/json; charset=utf-8' -TimeoutSec 30
  if ($res -and $res.ok) { return $true }
  $why = ''
  if ($res -and $res.err) { $why = [string]$res.err } else { $why = [string]$res }
  if ($why.Length -gt 200) { $why = $why.Substring(0, 200) }
  throw ("시트가 거절함: " + $why)
}

if (-not $C.Url -or $C.Url -notmatch '^https://script\.google\.com/') {
  Write-SendLog 'config.ps1 의 Url 이 비어 있습니다. Apps Script 웹 앱 주소를 넣은 뒤 다시 실행하세요.'
  if ($Once) { exit 1 } else { exit 0 }
}

if ($Once) {
  try { [void](Send-Status); Write-SendLog '전송 성공. 시트의 연동현황 탭을 확인하세요.' }
  catch { Write-SendLog ("전송 실패: " + $_.Exception.Message) }
  exit 0
}

$created = $false
$mutex = New-Object Threading.Mutex($true, 'Global\BPStatusSenderV1', [ref]$created)
if (-not $created) { exit 0 }

Write-SendLog ("현황 전송 시작 ({0}초마다)" -f $C.IntervalSec)
$lastOk = $true
while ($true) {
  try {
    [void](Send-Status)
    if (-not $lastOk) { Write-SendLog '전송 다시 성공' }
    $lastOk = $true
  } catch {
    if ($lastOk) { Write-SendLog ("전송 실패: " + $_.Exception.Message) }
    $lastOk = $false
  }
  Start-Sleep -Seconds $C.IntervalSec
}
