# 세차방 메시지에서 차량번호 뽑기 (화면·시트 없이 시험할 수 있는 순수 함수들)

$script:PlateRe = '(?<!\d)(\d{2,3})\s?([가-힣])\s?(\d{4})(?!\d)'
# 뒤 4자리만 쓴 경우: 앞뒤가 숫자/콜론/점이 아닌 4자리 (시각 10:30, 금액 1,500, 날짜 2026.11 등 제외)
$script:Last4Re = '(?<![\d:.,/\-])(\d{4})(?![\d:.,/\-]|\s?(원|km|키로|개|대|년|시|분))'

function Get-FullPlates([string]$text) {
  $out = @()
  foreach ($m in [regex]::Matches([string]$text, $script:PlateRe)) {
    $p = $m.Groups[1].Value + $m.Groups[2].Value + $m.Groups[3].Value
    if ($out -notcontains $p) { $out += $p }
  }
  return ,$out
}

# 전체 번호가 하나도 없고, 짧은 메시지에 4자리 숫자가 딱 하나 있을 때만 그 4자리를 돌려줌
function Get-Last4([string]$text) {
  $t = [string]$text
  if ((Get-FullPlates $t).Count -gt 0) { return $null }
  if ($t.Trim().Length -gt 40) { return $null }
  $ms = [regex]::Matches($t, $script:Last4Re)
  if ($ms.Count -ne 1) { return $null }
  $d = $ms[0].Groups[1].Value
  if ($d -match '^(19|20)\d\d$' -and $t -match '년') { return $null }
  return $d
}

# 입고리스트 행 목록(시트 action=list 결과)에서 뒤 4자리가 같은 차량 찾기
# 최근 $window 행 안에서 서로 다른 차량번호가 딱 1개일 때만 그 번호, 아니면 $null 과 이유
function Resolve-Last4([string]$last4, $rows, [int]$window = 250) {
  $list = @($rows | Where-Object { $_ -and $_.plate })
  if ($list.Count -eq 0) { return [pscustomobject]@{ Plate = $null; Reason = '입고 목록을 못 읽음' } }
  $sorted = @($list | Sort-Object { [int]$_.row })
  $recent = @($sorted | Select-Object -Last $window)
  $cands = @()
  foreach ($r in $recent) {
    $p = ([string]$r.plate) -replace '\s', ''
    if ($p -match ('(?<!\d)' + $last4 + '$') -and $cands -notcontains $p) { $cands += $p }
  }
  if ($cands.Count -eq 1) { return [pscustomobject]@{ Plate = $cands[0]; Reason = '' } }
  if ($cands.Count -eq 0) { return [pscustomobject]@{ Plate = $null; Reason = "최근 입고에 뒤 4자리 $last4 차량 없음" } }
  return [pscustomobject]@{ Plate = $null; Reason = ("뒤 4자리 $last4 차량이 여러 대: " + ($cands -join ', ')) }
}

# (11/13) 화면 글자 인식이 한글 한 글자를 잘못 읽은 번호 보정 (예: '10이0591' → '10머0591')
# 앞 숫자와 뒤 4자리가 똑같고 한글만 다른 차가 최근 $window 행 안에 딱 1대 있을 때만 그 번호, 아니면 $null 과 이유
function Resolve-PlateFix([string]$plate, $rows, [int]$window = 250) {
  $p = ([string]$plate) -replace '\s', ''
  if ($p -notmatch '^(\d{2,3})([가-힣])(\d{4})$') { return [pscustomobject]@{ Plate = $null; Reason = '번호 형식 아님' } }
  $front = $matches[1]; $hangul = $matches[2]; $last4 = $matches[3]
  $list = @($rows | Where-Object { $_ -and $_.plate })
  if ($list.Count -eq 0) { return [pscustomobject]@{ Plate = $null; Reason = '입고 목록을 못 읽음' } }
  $recent = @(@($list | Sort-Object { [int]$_.row }) | Select-Object -Last $window)
  $cands = @()
  foreach ($r in $recent) {
    $q = ([string]$r.plate) -replace '\s', ''
    if ($q -match ('^' + $front + '[가-힣]' + $last4 + '$') -and $q -ne $p -and $cands -notcontains $q) { $cands += $q }
  }
  if ($cands.Count -eq 1) { return [pscustomobject]@{ Plate = $cands[0]; Reason = '' } }
  if ($cands.Count -eq 0) { return [pscustomobject]@{ Plate = $null; Reason = "앞 숫자·뒤 4자리가 같은 최근 입고 차량 없음" } }
  return [pscustomobject]@{ Plate = $null; Reason = ("비슷한 차량이 여러 대: " + ($cands -join ', ')) }
}

# 처리 기록 키: 같은 번호라도 올라온 시각이 다르면 다른 메시지
function Get-SeenKey([string]$plate, [string]$time) { return "$plate|$time" }

# ---------- 화면 글자 인식(OCR) 방식용 (11/13) ----------
# OCR 은 메시지별 시각을 믿을 수 없어서, '직전 화면보다 같은 번호가 늘었는가'로 새 메시지를 찾습니다.

# OCR 줄 목록 → 화면에 보이는 번호별 개수(Counts)와 그 번호가 있던 줄(Text)
#   전체 번호는 그대로, 뒤 4자리만 있는 줄은 '#8210' 처럼 # 을 붙인 키
function Get-ScreenCounts($lines, [bool]$last4Enabled) {
  $counts = @{}; $text = @{}
  foreach ($ln in @($lines)) {
    $t = [string]$ln
    if (-not $t.Trim()) { continue }
    if ($t -match '^\s*(오전|오후)\s*\d') { continue }   # 보낸 시각 줄 (OCR 이 ':' 을 빼먹으면 '오후 1234' 처럼 읽힘)
    # Get-FullPlates 는 ,$out 으로 배열 하나를 돌려주므로 @( ) 로 감싸지 말고 변수에 받아서 씀 (감싸면 배열 안 배열이 됨)
    $ps = Get-FullPlates $t
    $ps2 = Get-FullPlates ($t -replace '\s', '')
    foreach ($p in $ps2) { if ($ps -notcontains $p) { $ps += $p } }
    foreach ($p in $ps) { $counts[$p] = 1 + [int]$counts[$p]; $text[$p] = $t }
    if ($ps.Count -eq 0 -and $last4Enabled) {
      $l4 = Get-Last4 $t
      if ($l4) { $k = '#' + $l4; $counts[$k] = 1 + [int]$counts[$k]; $text[$k] = $t }
    }
  }
  return [pscustomobject]@{ Counts = $counts; Text = $text }
}

# 직전 화면 기록($base: 번호 → @{ n=보인 개수; miss=안 보인 연속 횟수; low=더 적게 보인 연속 횟수; up=늘어난 채 보인 연속 횟수 })과
# 이번 화면($counts)을 비교해 새로 늘어난 번호 목록을 돌려주고 $base 를 고칩니다.
#  - 새 번호는 $confirm 번 연속(기본 2번 = 약 1분) 늘어난 채로 읽혀야 처리 → OCR 이 한 번 잘못 읽은 번호는 처리하지 않음
#  - OCR 이 잠깐 못 읽어 줄거나 사라져도 바로 잊지 않음 ($lowAfter 번 연속일 때만 개수를 낮춤)
#  - 화면에서 $dropAfter 번 연속 안 보이면 기록에서 지움 → 그 뒤 다시 올라오면 새 메시지 (감시 쪽에서 약 3시간으로 설정)
function Update-ScreenBase($base, $counts, [int]$lowAfter = 6, [int]$dropAfter = 360, [int]$confirm = 2) {
  $new = @()
  foreach ($k in @($counts.Keys)) {
    $c = [int]$counts[$k]
    if (-not $base.ContainsKey($k)) { $base[$k] = @{ n = 0; miss = 0; low = 0; up = 0 } }
    $b = $base[$k]
    $b.miss = 0
    if ($c -gt [int]$b.n) {
      $b.low = 0
      $b.up = [int]$b.up + 1
      if ($b.up -ge $confirm) { $new += $k; $b.n = $c; $b.up = 0 }
    } else {
      $b.up = 0
      if ($c -lt [int]$b.n) { $b.low = [int]$b.low + 1; if ($b.low -ge $lowAfter) { $b.n = $c; $b.low = 0 } }
      else { $b.low = 0 }
    }
  }
  foreach ($k in @($base.Keys)) {
    if (-not $counts.ContainsKey($k)) {
      $b = $base[$k]
      $b.up = 0
      $b.miss = [int]$b.miss + 1
      if ($b.miss -ge $dropAfter) { $base.Remove($k) }
      elseif ([int]$b.n -eq 0 -and $b.miss -ge 2) { $base.Remove($k) }   # 한 번 보였다 사라진 오인식 정리
    }
  }
  return ,$new
}
