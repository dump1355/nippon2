# sa_kakao_send.ps1 을 가짜 웹앱·가짜 카톡으로 돌려 보는 시험. 실제 전송·시트 접속 없음.
# 실행: powershell -STA -ExecutionPolicy Bypass -File pc_sim.ps1
$ErrorActionPreference = 'Stop'
$sa = Split-Path -Parent $PSScriptRoot
$root = Split-Path -Parent $sa
$sim = Join-Path $env:TEMP ('kksim_' + $PID)
$lib = Join-Path $sim '01_세차방감시\lib'
$app = Join-Path $sim '10'
New-Item -ItemType Directory -Force $lib, $app | Out-Null
Copy-Item -LiteralPath (Join-Path $sa 'sa_kakao_send.ps1') -Destination $app
Copy-Item -LiteralPath (Join-Path $root '01_세차방감시\lib\Common.ps1') -Destination $lib
New-Item -ItemType Directory -Force (Join-Path $app 'lib') | Out-Null
Copy-Item -LiteralPath (Join-Path $sa 'lib\SendVerify.ps1') -Destination (Join-Path $app 'lib')
$bom = New-Object Text.UTF8Encoding($true)
function Write-Sim($path, $text) { [IO.File]::WriteAllText($path, $text, $bom) }
Write-Sim (Join-Path $app 'config.ps1') @'
$Config = @{ WebAppUrl = 'http://fake'; Token = 't'; KakaoEnabled = ($env:SIM_ON -eq '1'); TestRoom = ''; CheckEvery = 999; GiveUpHours = 3; DataDir = (Join-Path $PSScriptRoot 'data') }
'@
Write-Sim (Join-Path $lib 'KakaoUi.ps1') @'
$global:pass = 0
function Get-SingleInstance($a, $b) { return $true }
function Trace-Sim($s) { Add-Content -LiteralPath (Join-Path $env:SIM_DIR 'trace.txt') -Value $s -Encoding UTF8 }
function Invoke-WebApp($url, $t, $n) {
  $q = @{}; foreach ($kv in ($url -split '\?')[1] -split '&') { $p = $kv -split '=', 2; $q[$p[0]] = [uri]::UnescapeDataString($p[1]) }
  if ($q.action -eq 'kakao_list') {
    $items = Get-Content -Raw -Encoding UTF8 (Join-Path $env:SIM_DIR 'items.json') | ConvertFrom-Json
    return [pscustomobject]@{ ok = $true; items = @($items | ForEach-Object { $_ }) }
  }
  if ($q.action -eq 'kakao_done') { Trace-Sim "done $($q.row) $($q.room) $($q.car) $($q.key)"; return [pscustomobject]@{ ok = ($env:SIM_DONE -ne 'fail'); error = 'busy' } }
  if ($q.action -eq 'kakao_rooms') { return [pscustomobject]@{ ok = $true; off = $true; rooms = @([pscustomobject]@{ name = '가방'; on = $true; error = '' }, [pscustomobject]@{ name = '세차방'; on = $true; error = '보내지 않음' }) } }
}
function Get-RoomOcrLines($room, $t) {
  if ($env:SIM_OCR -eq 'null') { return $null }
  if ($env:SIM_OCR -eq 'throw') { throw 'ocr' }
  $l = @('다른 글'); if (($env:SIM_OCR -eq 'confirm' -or $env:SIM_OCR -eq 'confirmhead') -and $global:sentOnce) { $l += '차량번호: 11가1234' }; if ($env:SIM_OCR -eq 'confirmhead' -and $global:sentOnce) { $l += '차량이 입고되었습니다' }
  return ,$l
}
function Send-KakaoMessage($room, $text) {
  $global:sentOnce = $true
  Trace-Sim "send $room $(($text -split "`n")[0])"
  if ($room -eq '없는방') { return 'NO_ROOM' }
  if ($room -eq '불확실방') { return 'UNSURE' }
  if ($room -eq '바쁨방') { return 'BUSY' }
  return ''
}
function Describe-SendError($c, $r) { "$c $r" }
function Start-Sleep { param([int]$Seconds, [int]$Milliseconds) if ($Seconds -eq 999) { $global:pass++; Trace-Sim "pass $global:pass"; if ($global:pass -ge [int]$env:SIM_PASSES) { exit 0 } } }
class KkWin { static [int] CountRoom([string]$r) { if ($r -eq '가방') { return 1 } return 0 } }
'@
$fail = 0
function Test-Eq($name, $got, $want) { if (($got -join "`n") -ceq ($want -join "`n")) { Write-Host "ok $name" } else { $script:fail++; Write-Host "FAIL $name`n  got : $($got -join ' | ')`n  want: $($want -join ' | ')" } }
function New-Item2($row, $car, $room) { [pscustomobject]@{ row = $row; car = $car; room = $room; key = "k$row"; at = '2026-12-01 10:00'; message = "[SA전달] $car" } }
function Invoke-Sim($items, [int]$passes = 1, [string]$on = '1', [string]$done = '', [switch]$Check, [switch]$Keep, [string]$ocr = '') {
  if (-not $Keep) { Remove-Item -LiteralPath (Join-Path $app 'data') -Recurse -Force -ErrorAction SilentlyContinue }
  Remove-Item -LiteralPath (Join-Path $sim 'trace.txt') -ErrorAction SilentlyContinue
  [IO.File]::WriteAllText((Join-Path $sim 'items.json'), (ConvertTo-Json -InputObject @($items)), $bom)
  $env:SIM_DIR = $sim; $env:SIM_ON = $on; $env:SIM_PASSES = $passes; $env:SIM_DONE = $done; $env:SIM_OCR = $ocr; $env:SA_SKIP_IDLE_WAIT = '1'
  $a = @('-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $app 'sa_kakao_send.ps1'))
  if ($Check) { $a += '-CheckOnly' }
  $script:out = & powershell.exe @a
  $t = Join-Path $sim 'trace.txt'
  if (Test-Path -LiteralPath $t) { return @(Get-Content -LiteralPath $t -Encoding UTF8) }
  return @()
}

$t = Invoke-Sim @((New-Item2 2 'A' '가방')) -on '0'
Test-Eq '꺼짐이면 아무것도 안 함' $t @()

$t = Invoke-Sim @((New-Item2 2 'A' '없는방'), (New-Item2 3 'A' '가방'), (New-Item2 4 'B' '없는방'), (New-Item2 5 'B' '나방'))
Test-Eq '창 없는 방은 건너뛰고 다른 방은 계속, 방별로 보냄 표시' $t @('send 없는방 [SA전달] A', 'send 가방 [SA전달] A', 'done 3 가방 A k3', 'send 나방 [SA전달] B', 'done 5 나방 B k5', 'pass 1')

$t = Invoke-Sim @((New-Item2 2 'A' '가방'), (New-Item2 3 'A' '나방')) -passes 2
Test-Eq '보낸 글은 목록에 남아 있어도 다시 안 보냄' @($t | Where-Object { $_ -like 'send*' }) @('send 가방 [SA전달] A', 'send 나방 [SA전달] A')
$moved = New-Item2 9 'A' '가방'; $moved.key = 'k2'     # 같은 글이 9번 줄로 밀림
$t = Invoke-Sim @($moved, (New-Item2 3 'A' '나방')) -Keep
Test-Eq '다시 켜도, 시트 줄이 밀려도 다시 안 보냄' @($t | Where-Object { $_ -like 'send*' }) @()

$t = Invoke-Sim @((New-Item2 2 'A' '가방')) -passes 2 -done 'fail'
Test-Eq '시트 표시 실패해도 카톡은 한 번, 표시만 다시' $t @('send 가방 [SA전달] A', 'done 2 가방 A k2', 'pass 1', 'done 2 가방 A k2', 'pass 2')

$t = Invoke-Sim @((New-Item2 2 'A' '불확실방'), (New-Item2 3 'A' '가방')) -passes 3
Test-Eq '불확실하면 다시 안 보내고 표시도 안 함, 다음 회차에 다른 방은 보냄' $t @('send 불확실방 [SA전달] A', 'pass 1', 'send 가방 [SA전달] A', 'done 3 가방 A k3', 'pass 2', 'done 3 가방 A k3', 'pass 3')

$t = Invoke-Sim @((New-Item2 2 '11가1234' '불확실방')) -passes 2 -ocr 'confirm'
Test-Eq '불확실이어도 방 화면(OCR)에서 새 글이 늘었으면 보낸 것으로 처리, 시트 표시, 다시 안 보냄' $t @('send 불확실방 [SA전달] 11가1234', 'done 2 불확실방 11가1234 k2', 'pass 1', 'done 2 불확실방 11가1234 k2', 'pass 2')
$t = Invoke-Sim @((New-Item2 2 '11가1234' '불확실방')) -passes 2 -ocr 'nochange'
Test-Eq 'OCR 로 안 늘면 불확실 그대로: 표시도 재전송도 없음' $t @('send 불확실방 [SA전달] 11가1234', 'pass 1', 'pass 2')
$t = Invoke-Sim @((New-Item2 2 '11가1234' '불확실방')) -passes 2 -ocr 'null'
Test-Eq '방 화면을 못 읽으면 불확실 그대로' $t @('send 불확실방 [SA전달] 11가1234', 'pass 1', 'pass 2')
$t = Invoke-Sim @((New-Item2 2 '11가1234' '불확실방')) -passes 2 -ocr 'throw'
Test-Eq 'OCR 오류도 불확실 그대로 (다시 안 보냄)' $t @('send 불확실방 [SA전달] 11가1234', 'pass 1', 'pass 2')

$ipgoItem = New-Item2 2 '11가1234' '불확실방'; $ipgoItem.message = "차량이 입고되었습니다`n차량번호: 11가1234`n차종: G30`n작업내용: 전범퍼"
$t = Invoke-Sim @($ipgoItem) -passes 2 -ocr 'confirmhead'
Test-Eq '입고 글: 차량번호 줄과 첫 줄이 모두 늘어야 보낸 것' $t @('send 불확실방 차량이 입고되었습니다', 'done 2 불확실방 11가1234 k2', 'pass 1', 'done 2 불확실방 11가1234 k2', 'pass 2')
$t = Invoke-Sim @($ipgoItem) -passes 2 -ocr 'confirm'
Test-Eq '입고 글: 차량번호 줄만 늘고 첫 줄이 안 늘면 불확실 유지' $t @('send 불확실방 차량이 입고되었습니다', 'pass 1', 'pass 2')
$t = Invoke-Sim @((New-Item2 2 'A' '바쁨방'), (New-Item2 3 'A' '가방'))
Test-Eq '전체 문제(전송 잠금 등)는 이번 회차 중단' $t @('send 바쁨방 [SA전달] A', 'pass 1')

$t = Invoke-Sim @((New-Item2 2 'A' ''))
Test-Eq '방 이름 없는 줄은 안 보냄' $t @('pass 1')

$null = Invoke-Sim @((New-Item2 2 'A' '가방')) -on '0' -Check
Write-Host '--- 점검 화면'; $out | ForEach-Object { Write-Host "  $_" }
Test-Eq '점검은 꺼져 있어도 방 목록을 보여 주고 보내지 않음' @(@($out | Where-Object { $_ -like '- *' }).Count, (Test-Path -LiteralPath (Join-Path $sim 'trace.txt'))) @(2, $false)

Remove-Item -LiteralPath $sim -Recurse -Force -ErrorAction SilentlyContinue
if ($fail) { Write-Host "실패 $fail 개"; exit 1 }
Write-Host '모두 통과'
