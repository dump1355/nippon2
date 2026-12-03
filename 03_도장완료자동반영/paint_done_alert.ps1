# 도장완료 카톡 알림 v3
# 도장부 시트 작업상태가 '광택완료'로 바뀌면 Apps Script 가 '카톡발송대기' 시트에 메시지를 쌓고,
# 이 프로그램이 그걸 읽어 카카오톡 PC '계양 B/P 작업진행방'으로 보낸 뒤 '보냄' 표시를 합니다.
# 카톡에서 '계양 B/P 작업진행방'을 별도 창으로 열어두세요 (최소화 OK). 실행은 '1_전환설치.bat' / 시작.vbs 로.
#
# 옛 버전(kakao_paint_done.ps1, 보이는 창)에서 달라진 점
#  - 창 없이 뒤에서 실행 + 워치독이 멈춤을 감지해 재시작, 로그 파일(data\paint_log.txt) 남김
#  - 보낸 기록을 PC에도 남김 → 카톡은 보냈는데 시트에 '보냄' 표시가 실패해도 다시 보내지 않고 표시만 다시 시도
#  - 보내기 직전 '보내는 중' 기록 → 보내다 꺼져도 중복 전송 안 함
#  - 입고 알림과 같은 전송 잠금 사용 (동시에 키를 누르지 않음), 맨 앞 창이 맞을 때만 Enter
#  - '세차방'에는 절대 보내지 않음, 오래 실패한 메시지는 포기하고 기록
#  - (11/13) 보냈는지 모르는 건(unknown)·포기한 건(gaveup)은 시트에 '보냄' 표시를 하지 않음 → 카톡방 확인 후 사람이 처리
#            엔터는 눌렀는데 보내졌는지 확인이 안 되면(UNSURE) 다시 보내지 않고 unknown 으로 둠
#  - (11/30) 창 안 꺼내고 보내면 방에 안 올라가도 '보냄'이 되는 일이 있어(17:32 09보6469), 입고 알림처럼 창을 꺼내 실제 엔터로 보내고
#            방 화면에서 알림이 올라온 것을 확인해야 '보냄'. PC를 쓰는 중이면 입력이 잠깐 멈춘 틈에 보냄
param([switch]$CheckOnly)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
$script:BackgroundSend = $false
$script:ConfirmInRoom = $true

# 키보드·마우스 입력이 잠깐 멈춘 틈에 보냄 (입고 알림과 같음)
try {
  if (-not ('PaintIdle' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PaintIdle {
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
$script:DeferSince = $null
$script:LastDeferLog = [datetime]::MinValue
function Wait-UserIdle([int]$needMs = 3000, [int]$maxSec = 25) {
  $t0 = Get-Date
  while ($true) {
    $idle = -1; try { $idle = [PaintIdle]::IdleMs() } catch {}
    if ($idle -lt 0 -or $idle -ge $needMs) { return $true }   # 못 읽으면 기다리지 않고 보냄
    if (((Get-Date) - $t0).TotalSeconds -ge $maxSec) { return $false }
    Start-Sleep -Milliseconds 400
  }
}
$C = $Config
Initialize-App 'paint' $C.DataDir 'paint_log.txt'
$SentFile  = Join-Path $C.DataDir 'paint_sent.json'    # 키 → @{ d=시각; s=sending|sent|done|gaveup|unknown }
$RetryFile = Join-Path $C.DataDir 'paint_retry.json'   # 키 → 처음 실패 시각

function Call-WebApp([hashtable]$params) {
  $q = ($params.GetEnumerator() | ForEach-Object { $_.Key + '=' + [uri]::EscapeDataString([string]$_.Value) }) -join '&'
  return Invoke-WebApp ("{0}?token={1}&{2}" -f $C.WebAppUrl, $C.Token, $q) 30 2
}

# 같은 시트 행이라도 메시지가 바뀌면 다른 건으로 봄
function Get-ItemKey($it) {
  $sha = [Security.Cryptography.SHA1]::Create()
  $hash = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([string]$it.message))).Replace('-', '').Substring(0, 12)
  return "$($it.row)|$($it.car)|$hash"
}

if ($CheckOnly) {
  try { $r = Call-WebApp @{ action = 'list' }; Write-Host ("구글시트 연결: " + $(if ($r.ok) { "OK (대기 " + @($r.items).Count + "건)" } else { "실패 " + ($r | ConvertTo-Json -Compress) })) }
  catch { Write-Host ("구글시트 연결 실패: " + $_.Exception.Message) }
  $target = $(if ($C.TestRoom) { $C.TestRoom } else { $C.Room })
  $h = [KkWin]::FindRoom($target)
  if ($h -eq [IntPtr]::Zero) { Write-Host "카톡 방 '$target' 창: 못 찾음 (방을 열어두세요)" }
  else {
    Write-Host ("카톡 방 창: 찾음 (창 {0}개)" -f [KkWin]::CountRoom($target))
    $b = Get-InputBox $h
    if ($b) { Write-Host "입력칸: 찾음 ($($b.X),$($b.Y))" } else { Write-Host '입력칸: 못 찾음 → 창 아래쪽 클릭 방식으로 보냅니다' }
    # 보낸 뒤 확인에 쓰는 '방 화면 글자 인식'이 되는지 (안 되면 보낸 알림이 모두 '확인 필요'로 남음)
    try {
      $ls = Get-RoomOcrLines $target 20
      Write-Host "방 화면 글자 인식: $(@($ls).Count)줄 (보낸 뒤 확인에 씀)"
    } catch { Write-Host "방 화면 글자 인식 실패: $($_.Exception.Message) → 보낸 뒤 확인이 안 돼 알림이 '확인 필요'로 남음" }
  }
  Write-Host "STA 모드: $([Threading.Thread]::CurrentThread.ApartmentState)"
  return
}

$mutex = Get-SingleInstance 'PaintDoneAlertV3' 15000
if (-not $mutex) { Log '도장완료 알림 v3 시작 안 함: 이미 실행 중'; exit 0 }
Stop-ScriptProcesses $C.OldScripts '옛 도장완료 알림'

function Save-Sent($h) {
  $limit = (Get-Date).AddDays(-30).ToString('yyyy-MM-dd')
  foreach ($k in @($h.Keys)) { if ([string]$h[$k].d -lt $limit) { $h.Remove($k) } }
  Write-JsonFile $SentFile $h
}
function Mark($k, $state) { $sent[$k] = @{ d = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); s = $state }; Save-Sent $sent }

$sent = @{}
foreach ($p in (ConvertTo-Hashtable (Read-JsonFile $SentFile $null)).GetEnumerator()) { $sent[$p.Key] = @{ d = [string]$p.Value.d; s = [string]$p.Value.s } }
foreach ($k in @($sent.Keys)) {
  if ($sent[$k].s -eq 'sending') { $sent[$k].s = 'unknown'; Log "전송 여부 불확실(지난번 보내는 중 종료) → 다시 보내지 않음, 카톡방 확인 필요: $k" }
}
Save-Sent $sent
$retry = ConvertTo-Hashtable (Read-JsonFile $RetryFile $null)
$roomMissingAt = [datetime]::MinValue
$warned = @{}   # 수동 확인 필요 로그를 한 번만 남기려고

Log "도장완료 카톡 알림 시작 v3 ($($C.CheckEvery) 초마다, PID $PID)"
Beat '시작'

while ($true) {
  try {
    Beat '시트 읽기'
    $r = Call-WebApp @{ action = 'list' }
    if (-not $r.ok) { Log ("웹앱 오류: " + ($r | ConvertTo-Json -Compress)) }
    foreach ($it in @($r.items)) {
      if (-not $it -or -not $it.message) { continue }
      $k = Get-ItemKey $it
      $state = $(if ($sent.ContainsKey($k)) { $sent[$k].s } else { '' })

      # 보냈는지 모르는(unknown) 건, 포기한(gaveup) 건: 카톡도 다시 보내지 않고 시트 '보냄' 표시도 하지 않음
      # (안 보낸 알림이 '보냄'으로 바뀌어 묻히지 않게). 카톡방을 확인하고 시트에서 직접 처리해 주세요.
      if ($state -in @('unknown', 'gaveup')) {
        if (-not $warned.ContainsKey($k)) { $warned[$k] = $true; Log "수동 확인 필요(전송 여부 불확실/포기 - 시트 '보냄' 표시 안 함): [$state] $($it.message)" }
        # 기록이 30일 정리로 지워지면 다시 보내게 되므로, 시트 목록에 남아 있는 동안은 날짜를 새로 둠
        if ([string]$sent[$k].d -lt (Get-Date).AddDays(-7).ToString('yyyy-MM-dd')) { Mark $k $state }
        continue
      }
      # 이미 보낸(sent) 건: 카톡은 다시 보내지 않고 시트 표시만
      if ($state -in @('sent', 'done')) {
        try { $null = Call-WebApp @{ action = 'done'; row = $it.row; car = $it.car }; if ($state -ne 'done') { Mark $k 'done' } }
        catch { Log "시트 '보냄' 표시 실패(다음에 재시도): $($it.car) - $($_.Exception.Message)" }
        continue
      }

      if ($retry.ContainsKey($k)) {
        $first = [datetime]::ParseExact([string]$retry[$k], 'yyyy-MM-dd HH:mm:ss', $null)
        if (((Get-Date) - $first).TotalHours -ge $C.GiveUpHours) {
          Mark $k 'gaveup'; $retry.Remove($k); Write-JsonFile $RetryFile $retry
          Log "전송 포기($($C.GiveUpHours)시간 넘게 실패) → 수동 확인 필요: $($it.message)"
          continue
        }
      }

      $target = $(if ($C.TestRoom) { $C.TestRoom } elseif ($it.room) { [string]$it.room } else { $C.Room })
      Beat "입력 멈출 때까지 대기 $($it.car)"
      if (-not (Wait-UserIdle)) {
        # 계속 작업 중 → 실패로 세지 않고 다음 회차에 다시 (안 보낸 게 확실함)
        if ($null -eq $script:DeferSince) { $script:DeferSince = Get-Date }
        if (((Get-Date) - $script:LastDeferLog).TotalMinutes -ge 10) {
          $script:LastDeferLog = Get-Date
          Log ("PC를 계속 쓰는 중이라 카톡 보내기를 미룸 ({0}분째, 대기 중: {1} 등)" -f [int]((Get-Date) - $script:DeferSince).TotalMinutes, $it.car)
        }
        break
      }
      $script:DeferSince = $null
      Beat "카톡 전송 $($it.car)"
      Mark $k 'sending'
      $err = ''
      try { $err = Send-KakaoMessage $target ([string]$it.message) } catch { $err = $_.Exception.Message }

      if ($err -eq 'UNSURE') {
        Mark $k 'unknown'
        if ($retry.ContainsKey($k)) { $retry.Remove($k); Write-JsonFile $RetryFile $retry }
        Log "전송 여부 불확실($(Describe-SendError $err $target) - $($script:LastBgNote)) → 다시 보내지 않음, 카톡방 확인 필요: $($it.message)"
        break
      }

      if (-not $err) {
        Mark $k 'sent'
        if ($retry.ContainsKey($k)) { $retry.Remove($k); Write-JsonFile $RetryFile $retry }
        Log ("보냄 → [" + $target + "] " + $it.message + $(if ($script:LastSendMethod -eq 'fg') { " [창 꺼내서 보냄: $($script:LastBgNote)]" } else { '' }))
        try { $null = Call-WebApp @{ action = 'done'; row = $it.row; car = $it.car }; Mark $k 'done' }
        catch { Log "시트 '보냄' 표시 실패(다음에 재시도, 카톡은 다시 안 보냄): $($it.car) - $($_.Exception.Message)" }
        Start-Sleep -Seconds 1
        continue
      }

      $sent.Remove($k); Save-Sent $sent
      if (-not $retry.ContainsKey($k)) { $retry[$k] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); Write-JsonFile $RetryFile $retry }
      if ($err -eq 'NO_ROOM') {
        if (((Get-Date) - $roomMissingAt).TotalMinutes -ge 60) { Log (Describe-SendError $err $target); $roomMissingAt = Get-Date }
      } else {
        Log "전송 실패(다음에 재시도): $($it.car) - $(Describe-SendError $err $target)"
      }
      break
    }
  } catch {
    Log ("오류: " + $_.Exception.Message)
  }
  Log-Alive '정상'
  Beat '대기'
  Start-Sleep -Seconds $C.CheckEvery
}
