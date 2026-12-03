# DMS RO 리포트(RoReport*.xlsx) → [계양] SA 통합 입고리스트 'DMS_RO' 탭
# 원본 파일은 열지 않고 data\tmp 에 복사본을 만들어 읽기 전용으로 읽습니다.
# 고객 휴대폰 번호는 올리지 않습니다.
# 사용: ro_import.ps1                 → 감시 폴더에서 가장 새 RoReport 파일
#       ro_import.ps1 -File <경로>    → 그 파일
#       ro_import.ps1 -DryRun         → 올리지 않고 읽은 결과만 보여 줌
param([string]$File = '', [switch]$DryRun, [switch]$Force)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
$C = $Config
New-Item -ItemType Directory -Force $C.DataDir | Out-Null
$LogFile = Join-Path $C.DataDir 'ro_import_log.txt'
$LastFile = Join-Path $C.DataDir 'ro_last.txt'
function Log([string]$m) { $line = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $m; Add-Content -Path $LogFile -Value $line -Encoding UTF8; Write-Host $line }

# 시트 DMS_RO 칸 ← RO 리포트 머리글 (2행, 앞뒤 공백 무시)
$Map = [ordered]@{
  'RO번호' = 'RO번호'; '차량번호' = '차량번호'; '담당SA' = '담당SA'; '테크니션' = '테크니션'
  '최초입고목적' = '최초입고목적'; '서비스타입' = '서비스타입'; 'RO상태' = 'RO상태'; '차량접수일시' = '차량접수일시'
  '출고예정일시' = '출고예정일시'; '정산상태' = '정산상태'; '정산유형' = '정산유형'; '가정산일자' = '가정산일자'
  '정산완료일시' = '정산완료일시'; '시리즈' = '시리즈'; '모델' = '모델'; '고객형태' = '고객형태'; '고객명' = '고객명'
  '고객의견' = '고객의견'; '작업지시서의견' = '작업지시서의견'; '노트의견' = '노트의견'; '내부의견' = '내부의견'
  'RO갱신일시' = 'RO갱신일시'
}

if (-not $File) {
  $cands = foreach ($d in $C.WatchDirs) { if (Test-Path $d) { Get-ChildItem -Path $d -Filter $C.FilePattern -File -ErrorAction SilentlyContinue } }
  $pick = $cands | Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if (-not $pick) { Log "RO 리포트 파일 없음 (찾은 폴더: $($C.WatchDirs -join ', '))"; exit 1 }
  $File = $pick.FullName
}
if (-not (Test-Path $File)) { Log "파일 없음: $File"; exit 1 }
$fi = Get-Item $File
$sig = "$($fi.FullName)|$($fi.LastWriteTime.ToString('s'))|$($fi.Length)"
if (-not $Force -and -not $DryRun -and (Test-Path $LastFile) -and ((Get-Content $LastFile -Raw -Encoding UTF8).Trim() -eq $sig)) {
  Log "이미 올린 파일이라 건너뜀: $($fi.Name) (다시 올리려면 -Force)"; exit 0
}

$tmpDir = Join-Path $C.DataDir 'tmp'; New-Item -ItemType Directory -Force $tmpDir | Out-Null
$tmp = Join-Path $tmpDir 'roreport_copy.xlsx'
Copy-Item $File $tmp -Force

$rows = New-Object System.Collections.ArrayList
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false; $xl.DisplayAlerts = $false; $xl.AutomationSecurity = 3
try {
  $wb = $xl.Workbooks.Open($tmp, 0, $true)
  $ws = $wb.Worksheets.Item(1)
  $u = $ws.UsedRange
  $nr = $u.Rows.Count; $nc = $u.Columns.Count
  $v = $ws.Range($ws.Cells.Item(1, 1), $ws.Cells.Item($nr, $nc)).Value2
  $hdr = @{}
  for ($ci = 1; $ci -le $nc; $ci++) { $h = ([string]$v[2, $ci]).Trim(); if ($h -and -not $hdr.ContainsKey($h)) { $hdr[$h] = $ci } }
  $missing = @($Map.Values | Where-Object { -not $hdr.ContainsKey($_) })
  if (-not $hdr.ContainsKey('RO번호')) { throw "RO 리포트 형식이 다름 (2행에 'RO번호' 머리글 없음)" }
  if ($missing.Count) { Log "머리글 없는 칸(빈칸으로 올림): $($missing -join ', ')" }
  $dateCols = @('차량접수일시', '출고예정일시', '가정산일자', '정산완료일시', 'RO갱신일시')
  for ($r = 3; $r -le $nr; $r++) {
    $ro = ([string]$v[$r, $hdr['RO번호']]).Trim()
    if (-not $ro) { continue }
    $o = [ordered]@{}
    foreach ($k in $Map.Keys) {
      $src = $Map[$k]; $val = ''
      if ($hdr.ContainsKey($src)) {
        $raw = $v[$r, $hdr[$src]]
        if ($raw -is [double] -and $dateCols -contains $k) { $val = [DateTime]::FromOADate($raw).ToString('yyyy-MM-dd HH:mm') }
        elseif ($null -ne $raw) { $val = ([string]$raw).Trim() }
      }
      $o[$k] = $val
    }
    [void]$rows.Add($o)
  }
} finally {
  try { $wb.Close($false) } catch {}
  $xl.Quit(); [void][Runtime.InteropServices.Marshal]::ReleaseComObject($xl)
  Remove-Item $tmp -Force -ErrorAction SilentlyContinue
}

$acc = @($rows | Where-Object { $_['최초입고목적'] -eq '사고수리' -or $_['서비스타입'] -eq '사고수리' }).Count
Log "읽음: $($fi.Name) - RO $($rows.Count)개 (사고수리 $acc 개)"
if ($DryRun) {
  $rows | Where-Object { $_['최초입고목적'] -eq '사고수리' } | Select-Object -First 5 | ForEach-Object { Write-Host ("  {0} {1} {2} | 노트: {3}" -f $_['RO번호'], $_['차량번호'], $_['담당SA'], $_['노트의견']) }
  exit 0
}
if (-not $C.Token) { Log "config.ps1 의 Token 이 비어 있음 (시트 '설정' 탭 '웹앱 토큰' 값을 넣어 주세요)"; exit 1 }

$sent = 0; $added = 0; $changed = 0
for ($i = 0; $i -lt $rows.Count; $i += $C.ChunkRows) {
  $part = $rows[$i..([Math]::Min($i + $C.ChunkRows, $rows.Count) - 1)]
  $isLast = ($i + $C.ChunkRows -ge $rows.Count)
  $body = @{ token = $C.Token; action = 'ro_upload'; last = $isLast; rows = @($part) } | ConvertTo-Json -Depth 4 -Compress
  $ok = $false
  for ($t = 1; $t -le 3 -and -not $ok; $t++) {
    try {
      $res = Invoke-RestMethod -Uri $C.WebAppUrl -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec 120
      if ($res.ok) { $ok = $true; $added += [int]$res.added; $changed += [int]$res.changed }
      else { Log "웹앱 오류: $($res | ConvertTo-Json -Compress)"; Start-Sleep -Seconds (5 * $t) }
    } catch { Log "보내기 실패($t/3): $($_.Exception.Message)"; Start-Sleep -Seconds (5 * $t) }
  }
  if (-not $ok) { Log "중단: $sent 줄까지만 올림 (다음에 같은 파일을 -Force 로 다시 올리면 됨, 같은 RO는 덮어써서 중복 없음)"; exit 1 }
  $sent += $part.Count
}
Set-Content -Path $LastFile -Value $sig -Encoding UTF8
Log "올림 완료: $sent 줄 (새 RO $added, 바뀐 RO $changed) → 통합목록 갱신"
