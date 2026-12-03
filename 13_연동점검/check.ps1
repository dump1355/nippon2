# 연동 점검 (12/03 시작, 평일 1시간마다, 1주일) - 읽기만 하는 점검. 카톡 창·시트·다른 프로그램을 건드리지 않음.
# 결과: data\report.json (Claude 예약작업이 읽어 카톡 '나와의 채팅'으로 보냄), data\check_log.txt
# 사용: check.ps1          (평일·기간 안일 때만 점검)
#       check.ps1 -Force   (주말·기간 밖이어도 지금 한 번 점검, 시험용)
param([switch]$Force)
$ErrorActionPreference = 'Continue'
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Root = Split-Path -Parent $Here
$Data = Join-Path $Here 'data'
if (-not (Test-Path $Data)) { New-Item -ItemType Directory -Path $Data | Out-Null }

# ===== 설정 =====
$EndDate   = [datetime]'2026-12-10'     # 이 날짜까지 점검 (시작 12/03, 1주일)
$TaskName  = 'GyeyangBP_HealthCheck'
$ProblemWords = '오류|실패|수동 확인 필요|확인 필요|포기|불확실|응답 없음|꺼져 있어|중복|못 찾음|못 보냄'
$DOW = @('일','월','화','수','목','금','토')
# =================

$now = Get-Date
$utf8 = New-Object Text.UTF8Encoding($false)
function Write-Atomic([string]$path, [string]$text) {
  $tmp = $path + '.tmp'
  [IO.File]::WriteAllText($tmp, $text, $utf8)
  Move-Item -LiteralPath $tmp -Destination $path -Force
}
function CLog([string]$m) {
  $p = Join-Path $Data 'check_log.txt'
  try { if ((Test-Path $p) -and (Get-Item $p).Length -gt 500KB) { Move-Item $p ($p + '.old') -Force } } catch {}
  try { [IO.File]::AppendAllText($p, ("[{0:MM-dd HH:mm:ss}] {1}`r`n" -f (Get-Date), $m), $utf8) } catch {}
}

if (-not $Force) {
  if ($now.Date -gt $EndDate) {
    Write-Atomic (Join-Path $Data 'report.json') (@{ id = $now.ToString('yyyyMMddHHmmss'); time = $now.ToString('yyyy-MM-dd HH:mm:ss'); status = 'END'; parts = @('🩺 연동점검 1주일 기간이 끝나 점검을 종료합니다.') } | ConvertTo-Json -Depth 4)
    CLog '기간 끝 - 점검 종료, 예약 해제'
    try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction Stop } catch {}
    exit 0
  }
  if ($now.DayOfWeek -eq 'Saturday' -or $now.DayOfWeek -eq 'Sunday') { exit 0 }
}

# 이번 점검에서 볼 로그 구간: 지난 점검 이후 (최소 20분 ~ 최대 75분)
$lastFile = Join-Path $Data 'last_check.txt'
$since = $now.AddMinutes(-65)
try {
  $lt = [datetime]::ParseExact(([IO.File]::ReadAllText($lastFile)).Trim(), 'yyyy-MM-dd HH:mm:ss', $null)
  if ($lt -gt $now.AddMinutes(-75) -and $lt -lt $now.AddMinutes(-20)) { $since = $lt } elseif ($lt -ge $now.AddMinutes(-20)) { $since = $now.AddMinutes(-20) }
} catch {}

$issues = New-Object System.Collections.ArrayList   # @{lvl; key; msg}
function Add-Issue([string]$lvl, [string]$key, [string]$msg) { [void]$issues.Add(@{ lvl = $lvl; key = $key; msg = $msg }) }
$okParts = New-Object System.Collections.ArrayList

# ---------- 1) 프로세스 ----------
$ps = @()
try { $ps = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine }) } catch { Add-Issue 'WARN' 'procread' '프로세스 목록을 못 읽음' }
function Count-Proc([string[]]$names, [string]$pat) {
  @($ps | Where-Object { $names -contains $_.Name -and $_.CommandLine -like $pat -and $_.CommandLine -notmatch 'CheckOnly' -and $_.CommandLine -notmatch 'check\.ps1' }).Count
}
$procDefs = @(
  @{ n = '세차방 감시';      names = @('powershell.exe');              pat = '*01_세차방감시*wash_watch.ps1*'; dup = $true },
  @{ n = '세차방 워치독';    names = @('powershell.exe');              pat = '*01_세차방감시*guard.ps1*';      dup = $false },
  @{ n = '도장완료 알림';    names = @('powershell.exe');              pat = '*03_도장완료자동반영*paint_done_alert.ps1*'; dup = $true },
  @{ n = '도장 워치독';      names = @('powershell.exe');              pat = '*03_도장완료자동반영*guard.ps1*'; dup = $false },
  @{ n = 'SA 카톡 전송';     names = @('powershell.exe');              pat = '*10_SA통합입고리스트*sa_kakao_send.ps1*'; dup = $true },
  @{ n = 'SA 카톡 워치독';   names = @('powershell.exe');              pat = '*10_SA통합입고리스트*sa_guard.ps1*'; dup = $false },
  @{ n = 'DMS 갱신(06)';     names = @('pythonw.exe', 'python.exe');   pat = '*dms_refresh.py*--run*'; dup = $true }
)
$procOk = 0
foreach ($d in $procDefs) {
  $c = Count-Proc $d.names $d.pat
  if ($c -eq 0) { Add-Issue 'BAD' ('proc_' + $d.n) ($d.n + ' 꺼져 있음') }
  elseif ($c -gt 1 -and $d.dup) { Add-Issue 'BAD' ('dup_' + $d.n) ($d.n + " $c" + '개 중복 실행(중복 전송 위험)') }
  elseif ($c -gt 1) { Add-Issue 'WARN' ('dup_' + $d.n) ($d.n + " $c" + '개 실행 중') }
  else { $procOk++ }
}
$total = $procDefs.Count
try {
  if (@(Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction Stop).Count -gt 0) { $procOk++ } else { Add-Issue 'WARN' 'map8765' 'DMS 현장맵 서버(8765) 꺼져 있음' }
} catch { Add-Issue 'WARN' 'map8765' 'DMS 현장맵 서버(8765) 꺼져 있음' }
$total++
if (@(Get-Process -Name KakaoTalk -ErrorAction SilentlyContinue).Count -gt 0) { $procOk++ } else { Add-Issue 'BAD' 'kakao' '카카오톡 PC가 꺼져 있음(세차방·전송 불가)' }
$total++

# ---------- 2) 하트비트 ----------
function Check-HB([string]$label, [string]$file, [double]$warn, [double]$bad) {
  if (-not (Test-Path -LiteralPath $file)) { Add-Issue 'WARN' ('hb_' + $label) "$label 하트비트 파일 없음"; return }
  $raw = $null
  for ($i = 0; $i -lt 3 -and -not $raw; $i++) { try { $raw = [IO.File]::ReadAllText($file) } catch { Start-Sleep -Milliseconds 300 } }
  $parts = "$raw".Trim() -split '\|'
  try { $t = [datetime]::ParseExact($parts[0], 'yyyy-MM-dd HH:mm:ss', $null) } catch { $t = (Get-Item -LiteralPath $file).LastWriteTime }
  $age = [math]::Round(($now - $t).TotalMinutes, 0)
  $stage = ''; if ($parts.Count -gt 1) { $stage = $parts[1] }
  if ($stage -like '엑셀*') { $warn = $warn * 2; $bad = $bad * 2 }
  if ($age -ge $bad) { Add-Issue 'BAD' ('hb_' + $label) "$label 신호 ${age}분째 없음(단계:$stage)" }
  elseif ($age -ge $warn) { Add-Issue 'WARN' ('hb_' + $label) "$label 신호 ${age}분 지연(단계:$stage)" }
}
Check-HB '세차방' (Join-Path $Root '01_세차방감시\data\heartbeat_wash.txt') 6 15
Check-HB '도장알림' (Join-Path $Root '03_도장완료자동반영\data\heartbeat_paint.txt') 6 15
Check-HB 'SA카톡' (Join-Path $Root '10_SA통합입고리스트\data\heartbeat_sa_kakao.txt') 6 15
Check-HB 'DMS프로그램' (Join-Path $Root '06_가정산갱신\data\heartbeat_dms.txt') 6 20

# ---------- 3) DMS 갱신 / RO 업로드 ----------
$dmsAgeTxt = ''
try {
  $st = Get-Content -LiteralPath (Join-Path $Root '06_가정산갱신\data\state.json') -Raw -Encoding UTF8 | ConvertFrom-Json
  $lo = [datetime]::ParseExact($st.last_ok, 'yyyy-MM-dd HH:mm:ss', $null)
  $a = [math]::Round(($now - $lo).TotalMinutes, 0)
  $dmsAgeTxt = "RO업로드 ${a}분 전"
  if ($a -ge 150) { Add-Issue 'BAD' 'dms_ok' "가정산/RO 업로드 ${a}분째 성공 기록 없음(매시 44분이 정상)" }
  elseif ($a -ge 80) { Add-Issue 'WARN' 'dms_ok' "가정산/RO 업로드 ${a}분 전이 마지막(매시 44분이 정상)" }
  if ("$($st.last_msg)" -match '실패|오류|로그인|못') { Add-Issue 'WARN' 'dms_msg' ('DMS 마지막 결과: ' + $st.last_msg) }
} catch { Add-Issue 'WARN' 'dms_state' 'DMS state.json 못 읽음' }

$dmsLog = Join-Path $Root '06_가정산갱신\data\dms_log.txt'
try {
  $lines = Get-Content -LiteralPath $dmsLog -Tail 150 -Encoding UTF8
  $lastWork = $null
  foreach ($ln in $lines) {
    if ($ln -match '^\[(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\] 작업현황 갱신') {
      $lastWork = Get-Date -Year $now.Year -Month ([int]$Matches[1]) -Day ([int]$Matches[2]) -Hour ([int]$Matches[3]) -Minute ([int]$Matches[4]) -Second ([int]$Matches[5])
    }
  }
  if (-not $lastWork) { Add-Issue 'WARN' 'dms_work' 'DMS 작업현황 갱신 기록 없음(최근 로그)' }
  else {
    $a = [math]::Round(($now - $lastWork).TotalMinutes, 0)
    $dmsAgeTxt = "작업현황 ${a}분 전 · " + $dmsAgeTxt
    if ($a -ge 70) { Add-Issue 'BAD' 'dms_work' "DMS 작업현황 ${a}분째 갱신 없음(15분마다가 정상)" }
    elseif ($a -ge 40) { Add-Issue 'WARN' 'dms_work' "DMS 작업현황 ${a}분 전이 마지막(15분마다가 정상)" }
  }
} catch { Add-Issue 'WARN' 'dms_log' 'DMS 로그 못 읽음' }

# ---------- 4) 연동현황판 신호(05) ----------
$ssTxt = ''
try {
  $ls = ''; for ($k = 0; $k -lt 3; $k++) { try { $ls = [IO.File]::ReadAllText((Join-Path $Root '05_연동현황판\last_send.txt')) } catch {}; if ($ls -match '"ok"\s*:\s*true') { break }; Start-Sleep -Seconds 2 }
  if ($ls -match '^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)') {
    $t = [datetime]::ParseExact($Matches[1], 'yyyy-MM-dd HH:mm:ss', $null)
    $a = [math]::Round(($now - $t).TotalMinutes, 0)
    $ssTxt = "현황판신호 ${a}분 전"
    if ($ls -notmatch '"ok"\s*:\s*true' -and $ls -notmatch 'BUSY') { Add-Issue 'WARN' 'sender_ok' '연동현황판 마지막 전송이 ok 아님' }
    if ($a -ge 15) { Add-Issue 'BAD' 'sender_age' "연동현황판 신호 ${a}분째 없음(1분마다가 정상)" }
    elseif ($a -ge 5) { Add-Issue 'WARN' 'sender_age' "연동현황판 신호 ${a}분 지연" }
  }
  $ti = Get-ScheduledTask -TaskName 'GyeyangBP_StatusSender' -ErrorAction Stop | Get-ScheduledTaskInfo
  if ($ti.LastTaskResult -notin @(0, 267009, 267011)) { Add-Issue 'WARN' 'sender_task' ('현황판 작업 스케줄러 마지막 결과 코드 ' + $ti.LastTaskResult) }
} catch { Add-Issue 'WARN' 'sender' '연동현황판(05) 상태 못 읽음' }

# ---------- 5) 로그의 오류 줄 (지난 점검 이후) ----------
function Get-LogProblems([string]$path, [string]$label) {
  if (-not (Test-Path -LiteralPath $path)) { return }
  try { $lines = Get-Content -LiteralPath $path -Tail 300 -Encoding UTF8 -ErrorAction Stop } catch { return }
  $hits = New-Object System.Collections.ArrayList
  foreach ($ln in $lines) {
    if ($ln -notmatch '^\[(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)\] (.*)$') { continue }
    $txt = $Matches[6]
    try { $t = Get-Date -Year $now.Year -Month ([int]$Matches[1]) -Day ([int]$Matches[2]) -Hour ([int]$Matches[3]) -Minute ([int]$Matches[4]) -Second ([int]$Matches[5]) } catch { continue }
    if ($t -gt $now.AddDays(1)) { $t = $t.AddYears(-1) }
    if ($t -lt $since) { continue }
    $probe = $txt -replace '실패\s*0', '' -replace '오류\s*0', ''
    if ($probe -match $ProblemWords) { [void]$hits.Add(('{0:HH:mm} {1}' -f $t, $txt)) }
  }
  if ($hits.Count -gt 0) {
    $last = $hits[$hits.Count - 1]
    if ($last.Length -gt 70) { $last = $last.Substring(0, 70) + '…' }
    $lvl = 'WARN'
    if (($hits -join ' ') -match '수동 확인 필요|포기|불확실') { $lvl = 'BAD' }
    Add-Issue $lvl ('log_' + $label) ("$label 로그 문제 $($hits.Count)건: $last")
  }
}
Get-LogProblems (Join-Path $Root '01_세차방감시\data\log.txt') '세차방'
Get-LogProblems (Join-Path $Root '03_도장완료자동반영\data\paint_log.txt') '도장알림'
Get-LogProblems (Join-Path $Root '10_SA통합입고리스트\data\kakao_log.txt') 'SA카톡'
Get-LogProblems $dmsLog 'DMS'

# ---------- 6) 전송·입력 대기 적체 ----------
try {
  $ef = [IO.File]::ReadAllText((Join-Path $Root '01_세차방감시\data\excel_failed.json')) | ConvertFrom-Json
  $efl = @($ef)
  if ($efl.Count -gt 0) {
    $pl = ($efl | ForEach-Object { $_.info.plate }) -join ','
    Add-Issue 'WARN' 'excel_failed' ("업무현황 엑셀 입력 못 한 차 $($efl.Count)대 대기: $pl")
  }
} catch {}
try {
  $pr = ([IO.File]::ReadAllText((Join-Path $Root '03_도장완료자동반영\data\paint_retry.json'))).Trim()
  if ($pr -and $pr -ne '[]' -and $pr -ne '{}') { Add-Issue 'WARN' 'paint_retry' '도장완료 알림 재전송 대기 있음(paint_retry.json)' }
} catch {}

# ---------- 7) 디스크 ----------
try {
  $free = [math]::Round((Get-PSDrive -Name C -ErrorAction Stop).Free / 1GB, 1)
  if ($free -lt 3) { Add-Issue 'WARN' 'disk' "C: 남은 공간 ${free}GB" }
} catch {}

# ---------- 알려진(계속되는) 경고는 6시간에 한 번만 자세히 ----------
$seenPath = Join-Path $Data 'seen_issue.json'
$seen = @{}
try { $o = [IO.File]::ReadAllText($seenPath) | ConvertFrom-Json; foreach ($p in $o.PSObject.Properties) { $seen[$p.Name] = [datetime]::ParseExact($p.Value, 'yyyy-MM-dd HH:mm:ss', $null) } } catch {}
$show = New-Object System.Collections.ArrayList
$quiet = New-Object System.Collections.ArrayList
foreach ($i in $issues) {
  $prev = $seen[$i.key]
  if ($i.lvl -eq 'WARN' -and $prev -and ($now - $prev).TotalHours -lt 6) { [void]$quiet.Add($i) }
  else { [void]$show.Add($i); $seen[$i.key] = $now }
}
$keys = @($seen.Keys)
foreach ($k in $keys) { if (-not ($issues | Where-Object { $_.key -eq $k })) { $seen.Remove($k) } }   # 풀린 문제는 잊음
$seenOut = @{}; foreach ($k in $seen.Keys) { $seenOut[$k] = $seen[$k].ToString('yyyy-MM-dd HH:mm:ss') }
Write-Atomic $seenPath ($seenOut | ConvertTo-Json)

# ---------- 메시지 만들기 (카톡 나와의 채팅은 한 번에 200자) ----------
$stamp = '{0:M\/d}({1}) {0:HH:mm}' -f $now, $DOW[[int]$now.DayOfWeek]
$bads = @($show | Where-Object { $_.lvl -eq 'BAD' })
$warns = @($show | Where-Object { $_.lvl -eq 'WARN' })
$status = 'OK'
if ($bads.Count -gt 0) { $status = 'BAD' } elseif ($warns.Count -gt 0) { $status = 'WARN' }
$parts = @()
if ($status -eq 'OK') {
  $tail = @("프로그램 $procOk/$total", $dmsAgeTxt.Trim(' ·'), $ssTxt) | Where-Object { $_ }
  $line = "✅ 연동점검 $stamp 정상 · " + ($tail -join ' · ')
  if ($quiet.Count -gt 0) { $line += ' · 알려진 경고 ' + $quiet.Count + '건 계속(엑셀 대기 등)' }
  if ($line.Length -gt 195) { $line = $line.Substring(0, 195) }
  $parts = @($line)
} else {
  $icon = '⚠'; if ($status -eq 'BAD') { $icon = '🚨' }
  $head = "$icon 연동점검 $stamp 문제 $($show.Count)건 (프로그램 $procOk/$total)"
  $body = @()
  foreach ($i in ($bads + $warns)) {
    $m = $i.msg; if ($m.Length -gt 120) { $m = $m.Substring(0, 120) + '…' }
    $mark = '🟡'; if ($i.lvl -eq 'BAD') { $mark = '🔴' }
    $body += "$mark $m"
  }
  if ($quiet.Count -gt 0) { $body += '(알려진 경고 ' + $quiet.Count + '건 계속)' }
  $chunks = New-Object System.Collections.ArrayList
  $cur = $head
  foreach ($b in $body) {
    if (($cur.Length + 1 + $b.Length) -gt 185) { [void]$chunks.Add($cur); $cur = $b } else { $cur = $cur + "`n" + $b }
  }
  [void]$chunks.Add($cur)
  if ($chunks.Count -eq 1) { $parts = @($chunks[0]) }
  else { for ($n = 0; $n -lt $chunks.Count; $n++) { $parts += ('({0}/{1}) ' -f ($n + 1), $chunks.Count) + $chunks[$n] } }
}

$report = @{
  id = $now.ToString('yyyyMMddHHmmss'); time = $now.ToString('yyyy-MM-dd HH:mm:ss'); status = $status
  parts = @($parts); issues = @($issues | ForEach-Object { $_.lvl + ' ' + $_.msg }); procOk = $procOk; procTotal = $total
}
Write-Atomic (Join-Path $Data 'report.json') ($report | ConvertTo-Json -Depth 4)
Write-Atomic $lastFile $now.ToString('yyyy-MM-dd HH:mm:ss')
CLog ("점검 $status : " + ($parts -join ' | ' -replace "`n", ' / '))
Write-Host ($parts -join "`n")

# ---------- (12/03) 카톡 '나와의 채팅'으로 보내기 (PC 카톡 창, send.ps1) ----------
# Claude 앱 Code 탭에서는 카톡 연결(PlayMCP)을 못 써서 PC가 직접 보냄. -Force(시험 점검)일 때는 보내지 않음.
if (-not $Force) {
  try {
    $sp = Join-Path $Here 'send.ps1'
    & powershell.exe -NoProfile -Sta -ExecutionPolicy Bypass -WindowStyle Hidden -File $sp | Out-Null
    CLog ('카톡 전송 프로그램 종료 코드 ' + $LASTEXITCODE + ' (자세한 건 data\send_log.txt)')
  } catch { CLog ('카톡 전송 실행 오류: ' + $_.Exception.Message) }
}
