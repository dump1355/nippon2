# SA 전달사항 카톡 전송 — 여러 채팅방 (지금은 꺼져 있음)
# 시트 '카톡전달' 탭의 '대기' 줄을 읽어, 줄마다 적힌 방('보낼 방')으로 보내고 '보냄' 표시를 합니다.
# 방은 시트 '카톡방' 탭에 한 줄에 하나씩 적습니다 (사용 = 켬).
# 03_도장완료자동반영의 전송 방식(전송 잠금, 맨 앞 창 확인, 중복 전송 방지)을 그대로 씁니다.
# 한 방의 창이 없으면 그 방만 건너뛰고 다른 방은 계속 보냅니다.
# 켜는 법: 시트 '카톡방' 탭에 방 → config.ps1 KakaoEnabled = $true → 시트 '설정' 탭 '카톡 사용' = 켬
param([switch]$CheckOnly)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
# (12/02) 전송 라이브러리를 03(옛) 에서 01_세차방감시(최신: OCR 읽기·입력칸 확인 개선)로 바꿈. 같은 전송 잠금(Global\KakaoSendLock)을 씀
$Lib  = Join-Path (Split-Path -Parent $Here) '01_세차방감시\lib'
. (Join-Path $Here 'config.ps1')
. (Join-Path $Lib 'Common.ps1')
. (Join-Path $Lib 'KakaoUi.ps1')
. (Join-Path $Here 'lib\SendVerify.ps1')
# 입고 알림(ipgo_alert)과 같은 이유로 창 안 꺼내고 보내는 방식은 끔 (입력칸만 비고 방에는 안 올라가는 경우가 있었음)
$script:BackgroundSend = $false
$C = $Config
Initialize-App 'sa_kakao' $C.DataDir 'kakao_log.txt'
$SentFile  = Join-Path $C.DataDir 'kakao_sent.json'
$RetryFile = Join-Path $C.DataDir 'kakao_retry.json'

if (-not $CheckOnly -and -not $C.KakaoEnabled) { Log 'SA 전달 카톡: 꺼져 있음 (config.ps1 KakaoEnabled = $false) → 종료'; exit 0 }
if (-not $C.Token) { Log 'SA 전달 카톡: Token 이 비어 있음 → 종료'; exit 1 }

function Call-WebApp([hashtable]$params) {
  $q = ($params.GetEnumerator() | ForEach-Object { $_.Key + '=' + [uri]::EscapeDataString([string]$_.Value) }) -join '&'
  return Invoke-WebApp ("{0}?token={1}&{2}" -f $C.WebAppUrl, $C.Token, $q) 30 2
}
# 방·차·등록시각·내용이 같으면 같은 건 (시트에서 줄이 밀려도 다시 보내지 않게 줄 번호는 안 씀)
function Get-ItemKey($it) {
  $sha = [Security.Cryptography.SHA1]::Create()
  $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([string]$it.message))).Replace('-', '').Substring(0, 12)
  return "$(([string]$it.room) -replace '\s', '')|$($it.car)|$($it.at)|$($it.key)|$hash"
}
function Get-Target($it) {
  if ($C.TestRoom) { return [string]$C.TestRoom }
  return ([string]$it.room).Trim()
}
# 시트 '보냄' 표시. 시트가 거절하면 예외 (다음 회차에 다시)
function Set-SheetDone($it) {
  $res = Call-WebApp @{ action = 'kakao_done'; row = $it.row; car = $it.car; room = $it.room; key = $it.key; at = $it.at }
  if (-not $res.ok) { throw "시트 응답: $($res.error)" }
}

# 보내고, 확인 못 한(UNSURE) 것은 방 화면(OCR)에서 새 글이 올라왔는지 다시 확인. 확인되면 보낸 것('')으로 처리
function Send-Verified([string]$target, $it) {
  $marker = Get-PlateMarker ([string]$it.car) ([string]$it.message)
  $before = $null
  if ($marker) { $before = Get-RoomMarkerCount $target $marker }   # 보내기 전 방 화면에 이 차의 글이 몇 줄 보이는지 (못 읽으면 $null)
  $err = ''
  try { $err = Send-KakaoMessage $target ([string]$it.message) } catch { $err = $_.Exception.Message }
  if ($err -ne 'UNSURE') { return $err }
  if ($null -eq $before) { Log "화면 확인 못 함(보내기 전 방 화면을 못 읽음): [$target] $($it.car)"; return $err }
  $after = $null
  for ($i = 0; $i -lt 3; $i++) {
    Start-Sleep -Seconds 2
    $after = Get-RoomMarkerCount $target $marker
    if ($null -ne $after -and $after.Car -gt $before.Car -and ((-not $marker.Head) -or $after.Head -gt $before.Head)) { Log "화면(OCR)으로 보내진 것 확인: [$target] $($it.car) (이 차 글 줄 $($before.Car) → $($after.Car), 첫 줄 $($before.Head) → $($after.Head))"; return '' }
  }
  Log "화면(OCR) 확인 실패: [$target] $($it.car) (이 차 글 줄 $($before.Car) → $(if ($null -eq $after) { '못 읽음' } else { $after.Car }), 첫 줄 $($before.Head) → $(if ($null -eq $after) { '못 읽음' } else { $after.Head })) → 불확실 유지"
  return $err
}

if ($CheckOnly) {
  Write-Host ("PC 설정 (config.ps1 KakaoEnabled): " + $(if ($C.KakaoEnabled) { '켬' } else { '끔' }))
  try {
    $r = Call-WebApp @{ action = 'kakao_rooms' }
    if (-not $r.ok) { Write-Host ("구글시트 연결 실패: " + ($r | ConvertTo-Json -Compress)); return }
    Write-Host ("구글시트 연결: OK / 시트 '설정' 탭 '카톡 사용': " + $(if ($r.off) { '끔' } else { '켬' }))
    if ($r.lastError) { Write-Host "시트 쪽 마지막 카톡 오류: $($r.lastError)" }
    $rooms = @($r.rooms | Where-Object { $_ })
    if (-not $rooms) { Write-Host "시트 '카톡방' 탭: 적힌 방이 없음" }
    foreach ($rm in $rooms) {
      $state = $(if ($rm.error) { "확인 필요: $($rm.error)" } elseif ($rm.on) { '켬' } else { '끔' })
      $win = ''
      if ($rm.name) {
        $n = [KkWin]::CountRoom([string]$rm.name)
        $win = $(if ($n -eq 0) { '카톡 창 못 찾음 (방을 별도 창으로 열어두세요)' } elseif ($n -eq 1) { '카톡 창 찾음' } else { "카톡 창 $n 개 (하나만 남겨 주세요)" })
      }
      Write-Host "- [$state] $($rm.name) : $win"
    }
    $q = Call-WebApp @{ action = 'kakao_list' }
    Write-Host ("지금 보낼 대기: {0}건" -f @($q.items | Where-Object { $_ }).Count)
  } catch { Write-Host ("구글시트 연결 실패: " + $_.Exception.Message) }
  if ($C.TestRoom) { Write-Host "시험 방 설정 중: 모든 글이 '$($C.TestRoom)' 방으로 갑니다 (config.ps1 TestRoom)" }
  return
}

$mutex = Get-SingleInstance 'SaKakaoSend' 15000
if (-not $mutex) { Log 'SA 전달 카톡 시작 안 함: 이미 실행 중'; exit 0 }

function Save-Sent($h) {
  $limit = (Get-Date).AddDays(-30).ToString('yyyy-MM-dd')
  foreach ($k in @($h.Keys)) { if ([string]$h[$k].d -lt $limit) { $h.Remove($k) } }
  Write-JsonFile $SentFile $h
}
function Mark($k, $state) { $sent[$k] = @{ d = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); s = $state }; Save-Sent $sent }

$sent = @{}
foreach ($p in (ConvertTo-Hashtable (Read-JsonFile $SentFile $null)).GetEnumerator()) { $sent[$p.Key] = @{ d = [string]$p.Value.d; s = [string]$p.Value.s } }
foreach ($k in @($sent.Keys)) { if ($sent[$k].s -eq 'sending') { $sent[$k].s = 'unknown'; Log "전송 여부 불확실(지난번 보내는 중 종료) → 다시 보내지 않음, 카톡방 확인 필요: $k" } }
Save-Sent $sent
$retry = ConvertTo-Hashtable (Read-JsonFile $RetryFile $null)
$warned = @{}
$roomWarnAt = @{}   # 방별 '창 없음' 같은 로그는 1시간에 한 번

Log "SA 전달 카톡 시작 ($($C.CheckEvery) 초마다, PID $PID)"
Beat '시작'
while ($true) {
  try {
    Beat '시트 읽기'
    $r = Call-WebApp @{ action = 'kakao_list' }
    if (-not $r.ok) { Log ("웹앱 오류: " + ($r | ConvertTo-Json -Compress)) }
    $blocked = @{}   # 이번 회차에 못 보낸 방: 그 방의 다음 글은 순서대로 다음 회차에
    foreach ($it in @($r.items)) {
      if (-not $it -or -not $it.message) { continue }
      $k = Get-ItemKey $it
      $state = $(if ($sent.ContainsKey($k)) { $sent[$k].s } else { '' })
      if ($state -in @('unknown', 'gaveup')) {
        if (-not $warned.ContainsKey($k)) { $warned[$k] = $true; Log "수동 확인 필요(시트 '보냄' 표시 안 함): [$state] [$($it.room)] $($it.car)" }
        if ([string]$sent[$k].d -lt (Get-Date).AddDays(-7).ToString('yyyy-MM-dd')) { Mark $k $state }
        continue
      }
      if ($state -in @('sent', 'done')) {
        try { Set-SheetDone $it; if ($state -ne 'done') { Mark $k 'done' } }
        catch { Log "시트 '보냄' 표시 실패(다음에 재시도): [$($it.room)] $($it.car) - $($_.Exception.Message)" }
        continue
      }
      $target = Get-Target $it
      if (-not $target) { if (-not $warned.ContainsKey($k)) { $warned[$k] = $true; Log "방 이름이 없는 줄 → 보내지 않음: $($it.car)" }; continue }
      $roomId = $target -replace '\s', ''
      if ($blocked.ContainsKey($roomId)) { continue }
      if ($retry.ContainsKey($k)) {
        $first = [datetime]::ParseExact([string]$retry[$k], 'yyyy-MM-dd HH:mm:ss', $null)
        if (((Get-Date) - $first).TotalHours -ge $C.GiveUpHours) { Mark $k 'gaveup'; $retry.Remove($k); Write-JsonFile $RetryFile $retry; Log "전송 포기 → 수동 확인 필요: [$target] $($it.car)"; continue }
      }
      Beat "입력 멈출 때까지 대기 $($it.car)"
      if (-not (Wait-UserIdle)) { Log "PC를 계속 쓰는 중이라 카톡 보내기를 미룸 (다음 회차에 다시): $($it.car)"; break }   # 안 보낸 게 확실함 → 실패로 세지 않음
      Beat "카톡 전송 $($it.car)"
      Mark $k 'sending'
      $err = Send-Verified $target $it
      if ($err -eq 'UNSURE') { Mark $k 'unknown'; if ($retry.ContainsKey($k)) { $retry.Remove($k); Write-JsonFile $RetryFile $retry }; Log "전송 여부 불확실 → 다시 보내지 않음, 카톡방 확인 필요: [$target] $($it.car)"; break }
      if (-not $err) {
        Mark $k 'sent'
        if ($retry.ContainsKey($k)) { $retry.Remove($k); Write-JsonFile $RetryFile $retry }
        Log "보냄 → [$target] $($it.car)"
        try { Set-SheetDone $it; Mark $k 'done' }
        catch { Log "시트 '보냄' 표시 실패(카톡은 다시 안 보냄): [$target] $($it.car) - $($_.Exception.Message)" }
        Start-Sleep -Seconds 1
        continue
      }
      $sent.Remove($k); Save-Sent $sent
      if (-not $retry.ContainsKey($k)) { $retry[$k] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); Write-JsonFile $RetryFile $retry }
      if ($err -in @('NO_ROOM', 'TWO_ROOMS', 'NO_EDIT', 'PROTECTED')) {
        # 그 방만의 문제 → 그 방은 건너뛰고 다른 방은 계속
        $blocked[$roomId] = $true
        $w = "$roomId|$err"
        if (-not $roomWarnAt.ContainsKey($w) -or ((Get-Date) - $roomWarnAt[$w]).TotalMinutes -ge 60) { Log (Describe-SendError $err $target); $roomWarnAt[$w] = Get-Date }
        continue
      }
      Log "전송 실패(다음에 재시도): [$target] $($it.car) - $(Describe-SendError $err $target)"
      break
    }
  } catch { Log ("오류: " + $_.Exception.Message) }
  Log-Alive '정상'
  Beat '대기'
  Start-Sleep -Seconds $C.CheckEvery
}
