# SA 카톡 전송 확인: 방 화면(OCR)에서 방금 보낸 글이 올라왔는지 확인 (12/02)
# 배경: 카톡 26.x 는 말풍선을 UI Automation 으로 내주지 않아 Send-KakaoMessage 가 늘 UNSURE(보냈는지 확인 못 함)로 끝났음.
# 방 창을 그림으로 떠서 윈도우 OCR 로 읽는 Get-RoomOcrLines(01_세차방감시\lib\KakaoUi.ps1)를 이용해,
# 보내기 전과 후에 '이 차의 글' 줄 수를 세어 늘었으면 보내진 것으로 봅니다. 못 읽거나 안 늘었으면 예전처럼 UNSURE 그대로(다시 보내지 않음).

# (옛 입고알림 ipgo_alert.ps1 과 같은 방식) 사용자가 PC를 쓰는 중이면 카톡 창을 앞으로 꺼내지 못해 실패가 잦음 → 키보드·마우스 입력이 잠깐 멈춘 틈에 보냄
try {
  if (-not ('SaIdle' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class SaIdle {
  [StructLayout(LayoutKind.Sequential)] struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
  [DllImport("user32.dll")] static extern bool GetLastInputInfo(ref LASTINPUTINFO p);
  public static long IdleMs() {
    LASTINPUTINFO i = new LASTINPUTINFO(); i.cbSize = (uint)Marshal.SizeOf(i);
    if (!GetLastInputInfo(ref i)) return -1;
    return (long)unchecked((uint)Environment.TickCount - i.dwTime);
  }
}
"@
  }
} catch {}
# 입력이 needMs 이상 멈추면 $true, maxSec 안에 안 멈추면 $false (못 읽으면 기다리지 않고 $true)
function Wait-UserIdle([int]$needMs = 3000, [int]$maxSec = 25) {
  if ($env:SA_SKIP_IDLE_WAIT -eq '1') { return $true }   # 시험용
  $t0 = Get-Date
  while ($true) {
    $idle = -1; try { $idle = [SaIdle]::IdleMs() } catch {}
    if ($idle -lt 0 -or $idle -ge $needMs) { return $true }
    if (((Get-Date) - $t0).TotalSeconds -ge $maxSec) { return $false }
    Start-Sleep -Milliseconds 400
  }
}

# 보낼 글 → 찾을 표식. 'A' 같은 시험용 차량번호(끝 4자리 숫자 없음)는 표식 없음($null) → 확인 안 함
#  Head = 글 첫 줄이 차량번호 없는 문구(예: '차량이 입고되었습니다')일 때 그 줄도 같이 늘어야 보낸 것으로 봄 (같은 차량의 옛 글만 다르게 읽힌 경우 방지)
function Get-PlateMarker([string]$car, [string]$message = '') {
  $p = ($car -replace '\s', '')
  if ($p -notmatch '(\d{4})$') { return $null }
  $head = ''
  $first = (([string]$message -split "`r?`n")[0] -replace '\s', '')
  if ($first -and -not $first.Contains($p)) { $head = $first }
  return [pscustomobject]@{ Plate = $p; Last4 = $Matches[1]; Head = $head }
}

# OCR 로 읽은 줄 중 이 차의 글이 든 줄 수.
#  - 차량번호가 통째로 보이는 줄, 또는 끝 4자리 숫자가 있고 '차량번호'·'SA전달' 글자가 같이 있는 줄(OCR 이 한글 한 글자를 틀려도 잡히게)
function Get-MarkerCount($lines, $marker) {
  if (-not $marker) { return 0 }
  $n = 0
  foreach ($ln in @($lines)) {
    $t = ([string]$ln -replace '\s', '')
    if (-not $t) { continue }
    if ($t.Contains($marker.Plate)) { $n++; continue }
    if ($t.Contains($marker.Last4) -and ($t -match '차량번호|SA전달')) { $n++ }
  }
  return $n
}
# 첫 줄 문구가 든 줄 수 (Head 가 없으면 0)
function Get-HeadCount($lines, $marker) {
  if (-not $marker -or -not $marker.Head) { return 0 }
  $n = 0
  foreach ($ln in @($lines)) { if (([string]$ln -replace '\s', '').Contains($marker.Head)) { $n++ } }
  return $n
}

# 방 화면을 OCR 로 읽어 {Car, Head} 줄 수를 돌려줌. 못 읽으면 $null (창 없음·최소화·OCR 실패·시간 초과)
function Get-RoomMarkerCount([string]$room, $marker) {
  if (-not $marker) { return $null }
  try {
    $lines = Get-RoomOcrLines $room 20
    if ($null -eq $lines) { return $null }
    return [pscustomobject]@{ Car = (Get-MarkerCount $lines $marker); Head = (Get-HeadCount $lines $marker) }
  } catch { return $null }
}