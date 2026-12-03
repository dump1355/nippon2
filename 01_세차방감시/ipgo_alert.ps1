# 입고 알림 v3
# [계양]26년 사고 입고리스트에 새 차량이 입력되면 카톡 '계양 B/P 작업진행방'에 알림
# 카톡에서 '계양 B/P 작업진행방'을 더블클릭해 별도 창으로 열어두세요 (최소화해도 됨)
# 혼자 실행하지 말고 '시작.vbs'(워치독)로 실행하세요.
#
# 옛 버전(ipgo_notify.ps1)에서 달라진 점
#  - 입력칸을 못 찾으면 창 아래쪽을 눌러 입력 (새 카톡 화면에서도 동작), 보내기 전마다 맨 앞 창이 맞는지 확인
#  - 보내기 직전 '보내는 중'을 먼저 기록 → 보내다 꺼져도 다시 켜졌을 때 같은 알림을 두 번 보내지 않음
#  - 꺼져 있던 동안 밀린 입고가 많으면(설정 MaxCatchUp) 한꺼번에 보내지 않고 로그에만 남김
#  - 같은 차 전송이 GiveUpHours 넘게 실패하면 포기하고 '수동 확인 필요' 기록 (오래된 알림이 뒤늦게 가지 않게)
#  - (11/13) 엔터는 눌렀는데 보내졌는지 확인이 안 되면(UNSURE) 다시 보내지 않고 '전송 여부 불확실 → 수동 확인 필요' 기록
#  - 하트비트 기록 → 워치독이 멈춤을 감지해 재시작, 도장완료 알림 프로그램과 전송 잠금 공유
param([switch]$CheckOnly, [switch]$Test)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
. (Join-Path $Here 'lib\IpgoLogic.ps1')

# (11/20) 창 안 꺼내고 보내는 방식(bg)은 입력칸만 비고 방에는 안 올라가는 경우가 있어 9대 중 5대가 누락됨 → 입고 알림은 창을 꺼내 실제 엔터로 보냄 (이 프로그램에만 적용)
$script:BackgroundSend = $false
# (11/30) LOST_FOCUS 때 창 안 꺼내고 보내는 보조 전송(bg)은 방에 올라갔는지 확인할 수 없어 UNSURE(누락)가 늘어 끔 → 포커스를 뺏기면 보내지 않고 다음 회차에 다시 시도
$script:IpgoBgFallback = $false
# (12/1) 12/1 10~11시 UNSURE 3대, 11/30 UNSURE 8대 → 사람이 확인할 때까지 방에 안 올라가 누락됨. 중복 알림은 눈에 띄고 해롭지 않지만 누락은 큰 문제라
# UNSURE 가 나오면 같은 차를 '한 번만' 더 보냄 (두 번째도 UNSURE 면 예전처럼 멈추고 '카톡방 확인 필요'). 끄려면 $false
$script:IpgoRetryUnsureOnce = $true
$script:UnsureTried = @{}

$C = $Config
Initialize-App 'ipgo' $C.DataDir 'ipgo_log.txt'
$SeenFile    = Join-Path $C.DataDir 'ipgo_seen_v3.json'
$OldSeenFile = Join-Path $C.DataDir 'ipgo_seen.json'
$RetryFile   = Join-Path $C.DataDir 'ipgo_retry.json'

# (11/23) 사용자가 PC를 쓰는 중이면(크롬 등이 앞에 있으면) 카톡 창을 앞으로 꺼내지 못하고 실패가 계속됨 → 키보드·마우스 입력이 잠깐 멈춘 틈에 보냄
# (창 안 꺼내고 보내는 방식은 방에 안 올라가는 경우가 있어 쓰지 않음)
try {
  if (-not ('IpgoIdle' -as [type])) {
    Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class IpgoIdle {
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
    $idle = -1; try { $idle = [IpgoIdle]::IdleMs() } catch {}
    if ($idle -lt 0 -or $idle -ge $needMs) { return $true }   # 못 읽으면 기다리지 않고 보냄
    if (((Get-Date) - $t0).TotalSeconds -ge $maxSec) { return $false }
    Start-Sleep -Milliseconds 400
  }
}

function Get-Rows {
  $res = Invoke-WebApp ($C.WebAppUrl + '?action=list&key=' + $C.ListKey) 60 2
  if (-not $res.ok) { throw "시트 응답 오류: $($res.error)" }
  return @($res.rows)
}

# ---------- 점검 / 테스트 ----------
if ($CheckOnly) {
  try { $rows = Get-Rows; Write-Host "입고리스트 연결: OK ($($rows.Count)행)" } catch { Write-Host "입고리스트 연결 실패: $($_.Exception.Message)" }
  $h = [KkWin]::FindRoom($C.IpgoRoom)
  if ($h -eq [IntPtr]::Zero) { Write-Host "'$($C.IpgoRoom)' 창: 못 찾음" }
  else {
    Write-Host ("'{0}' 창: 찾음 (창 {1}개)" -f $C.IpgoRoom, [KkWin]::CountRoom($C.IpgoRoom))
    $box = Get-InputBox $h
    if ($box) { Write-Host "입력칸: 찾음 ($($box.X),$($box.Y))" } else { Write-Host "입력칸: UI Automation 으로 못 찾음 → 창 아래쪽을 눌러 입력하는 방식으로 보냅니다" }
    # 보낸 뒤 확인에 쓰는 '방 말풍선 읽기'가 되는지 (안 되면 알림이 '확인 필요'로만 남음)
    try {
      $ms = Get-RoomMessages $C.IpgoRoom 10
      $ms = @($ms | Where-Object { $_ })
      if ($ms.Count -eq 0) { Write-Host "방 말풍선 읽기: 0개 (이 카톡 버전은 말풍선을 읽을 수 없음 → 보낸 뒤 확인은 입력칸이 비었는지로만 하고, 확인이 안 되면 다시 보내지 않고 '확인 필요'로 남김)" }
      else {
        Write-Host "방 말풍선 읽기: $($ms.Count)개 (보낸 뒤 확인에 씀). 마지막 2개:"
        $ms | Select-Object -Last 2 | ForEach-Object { $t = ([string]$_.Text -replace '\s+', ' ').Trim(); if ($t.Length -gt 40) { $t = $t.Substring(0, 40) + '…' }; Write-Host "  $t" }
      }
    } catch { Write-Host "방 말풍선 읽기 실패: $($_.Exception.Message) → 보낸 뒤 확인이 안 돼 알림이 '확인 필요'로 남을 수 있음" }
  }
  Write-Host "STA 모드: $([Threading.Thread]::CurrentThread.ApartmentState)"
  return
}
if ($Test) {
  try {
    $r = @(Get-Rows)[-1]
    $err = Send-KakaoMessage $C.IpgoRoom (New-IpgoMessage $r $C.IpgoFirstLine)
    if ($err) { Log "테스트 실패: $(Describe-SendError $err $C.IpgoRoom)" } else { Log "테스트 전송 완료: $($r.plate) ($($r.row)행)" }
  } catch { Log "테스트 실패: $($_.Exception.Message)" }
  return
}

# ---------- 하나만 실행 ----------
$mutex = Get-SingleInstance 'IpgoAlertV3' 15000
if (-not $mutex) { Log "입고 알림 v3 시작 안 함: 이미 실행 중"; exit 0 }
Stop-ScriptProcesses @('ipgo_notify.ps1') '옛 입고 알림'

# ---------- 기록 ----------
function Save-Seen($h) {
  $limit = (Get-Date).AddDays(-40).ToString('yyyy-MM-dd')
  foreach ($k in @($h.Keys)) { if ([string]$h[$k].d -lt $limit) { $h.Remove($k) } }
  Write-JsonFile $SeenFile $h
}
function Mark($seen, $key, $state) { $seen[$key] = @{ d = (Get-Date -Format 'yyyy-MM-dd'); s = $state }; Save-Seen $seen }

$firstRun = $false
if (Test-Path -LiteralPath $SeenFile) { $seen = ConvertTo-SeenTable (Read-JsonFile $SeenFile $null) }
elseif (Test-Path -LiteralPath $OldSeenFile) {
  $seen = ConvertTo-SeenTable (Read-JsonFile $OldSeenFile $null)
  Log "옛 입고 알림 기록(ipgo_seen.json) $($seen.Count)건을 가져옴"
  Save-Seen $seen
} else { $seen = @{}; $firstRun = $true }

# 지난번에 '보내는 중'에서 끊긴 건: 보냈는지 알 수 없으니 다시 보내지 않음
foreach ($k in @($seen.Keys)) {
  if ($seen[$k].s -eq 'sending') { $seen[$k].s = 'unknown'; Log "전송 여부 불확실(지난번 보내는 중 종료) → 수동 확인 필요: $k" }
}
if (-not $firstRun) { Save-Seen $seen }
$retry = ConvertTo-Hashtable (Read-JsonFile $RetryFile $null)   # 키 → 처음 실패한 시각
$pending = @{}
$roomMissingAt = [datetime]::MinValue
$startCheckDone = $false

Log "사고 입고리스트 감시 시작 v3 ($($C.IpgoInterval) 초 간격, PID $PID) → '$($C.IpgoRoom)'"
Beat '시작'

while ($true) {
  try {
    Beat '시트 읽기'
    $rows = Get-Rows
    if ($firstRun) {
      foreach ($r in $rows) { $seen[(Get-RowKey $r)] = @{ d = (Get-Date -Format 'yyyy-MM-dd'); s = 'skipped' } }
      Save-Seen $seen
      Log "처음 실행: 기존 $($rows.Count)건은 건너뛰고, 이후 새로 입력되는 차량만 알립니다"
      $firstRun = $false; $startCheckDone = $true
    } else {
      $new = Get-NewRows $rows $seen
      # 켜진 직후 밀린 입고가 너무 많으면 몰아서 보내지 않음
      if (-not $startCheckDone) {
        $startCheckDone = $true
        if ($new.Count -gt $C.MaxCatchUp) {
          foreach ($r in $new) { $seen[(Get-RowKey $r)] = @{ d = (Get-Date -Format 'yyyy-MM-dd'); s = 'skipped' } }
          Save-Seen $seen
          Log ("꺼져 있던 동안 밀린 입고 {0}건은 알림 생략 → 필요하면 수동 안내: {1}" -f $new.Count, (($new | ForEach-Object { "$($_.plate)($($_.row)행)" }) -join ', '))
          $new = @()
        }
      }
      foreach ($r in $new) {
        $k = Get-RowKey $r
        if (-not (Test-Stable $r $pending)) { continue }      # 입력 중일 수 있으니 다음 확인 때 보냄

        if ($retry.ContainsKey($k)) {
          $first = [datetime]::ParseExact([string]$retry[$k], 'yyyy-MM-dd HH:mm:ss', $null)
          if (((Get-Date) - $first).TotalHours -ge $C.GiveUpHours) {
            Mark $seen $k 'gaveup'; $retry.Remove($k); Write-JsonFile $RetryFile $retry
            Log "전송 포기($($C.GiveUpHours)시간 넘게 실패) → 수동 확인 필요: $($r.plate) ($($r.row)행)"
            continue
          }
        }

        Beat "입력 멈출 때까지 대기 $($r.plate)"
        if (-not (Wait-UserIdle)) {
          # 계속 작업 중 → 실패로 세지 않고 다음 회차에 다시 (안 보낸 게 확실함)
          if ($null -eq $script:DeferSince) { $script:DeferSince = Get-Date }
          if (((Get-Date) - $script:LastDeferLog).TotalMinutes -ge 10) {
            $script:LastDeferLog = Get-Date
            Log ("PC를 계속 쓰는 중이라 카톡 보내기를 미룸 ({0}분째, 대기 중: {1} 등) - 오래 계속되면 작업진행방에서 알림이 왔는지 확인 필요" -f [int]((Get-Date) - $script:DeferSince).TotalMinutes, $r.plate)
          }
          break
        }
        Beat "카톡 전송 $($r.plate)"
        Mark $seen $k 'sending'
        $err = ''
        try { $err = Send-KakaoMessage $C.IpgoRoom (New-IpgoMessage $r $C.IpgoFirstLine) } catch { $err = $_.Exception.Message }
        # (11/23) 크롬 등이 맨 앞을 잡고 놓지 않아 창을 못 꺼냈을 때(LOST_FOCUS)만, 창 안 꺼내고 보내는 방식으로 한 번 더 시도.
        # 보내졌는지 확실하지 않으면(UNSURE) 아래에서 다시 보내지 않고 '카톡방 확인 필요'로 기록함
        if ($err -eq 'LOST_FOCUS' -and $script:IpgoBgFallback) {
          $script:BackgroundSend = $true
          try { $err = Send-KakaoMessage $C.IpgoRoom (New-IpgoMessage $r $C.IpgoFirstLine) } catch { $err = $_.Exception.Message }
          $script:BackgroundSend = $false
        }


        if ($err -eq 'UNSURE' -and $script:IpgoRetryUnsureOnce -and -not $script:UnsureTried.ContainsKey($k)) {
          # (12/1) 첫 UNSURE: 다음 회차에 한 번만 더 보냄 (이미 보내졌다면 같은 알림이 두 번 갈 수 있음)
          $script:UnsureTried[$k] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')
          $seen.Remove($k); Save-Seen $seen
          if (-not $retry.ContainsKey($k)) { $retry[$k] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); Write-JsonFile $RetryFile $retry }
          Log "전송 여부 불확실 → 다음 회차에 1회 다시 보냄 (이미 올라갔으면 알림이 두 번 보일 수 있음): $($r.plate) ($($r.row)행) / 이유: $($script:UnsureWhy)"
          break
        }

        if ($err -eq 'UNSURE') {
          # 보냈을 수도 있음 → 다시 보내면 같은 알림이 두 번 갈 수 있으니 여기서 멈추고 사람이 확인
          Mark $seen $k 'unknown'
          if ($retry.ContainsKey($k)) { $retry.Remove($k); Write-JsonFile $RetryFile $retry }
          $pending.Remove($k)
          Log "전송 여부 불확실($(Describe-SendError $err $C.IpgoRoom)) [전송방식: $($script:LastSendMethod) $($script:LastBgNote)] (이유: $($script:UnsureWhy)) → 다시 보내지 않음, 카톡방 확인 필요: $($r.plate) ($($r.row)행)"
          break
        }

        if (-not $err) {
          Mark $seen $k 'sent'
          if ($retry.ContainsKey($k)) { $retry.Remove($k); Write-JsonFile $RetryFile $retry }
          $pending.Remove($k)
          Log ("알림 보냄: $($r.plate) / $($r.work)  ($($r.row)행)" + $(if ($script:LastSendMethod -eq 'fg') { " [창 꺼내서 보냄: $($script:LastBgNote)]" } elseif ($script:LastSendMethod -eq 'bg') { ' [창 안 꺼내고 보냄]' } else { '' }))
          $script:DeferSince = $null
          Start-Sleep -Seconds 2
          continue
        }

        # 실패: 엔터 전에 멈췄거나(NO_ROOM, LOST_FOCUS 등) 3초 넘게 글이 그대로 남은 경우(NOT_SENT) → 안 보낸 게 확실하므로 다음에 재시도
        $seen.Remove($k); Save-Seen $seen
        if (-not $retry.ContainsKey($k)) { $retry[$k] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); Write-JsonFile $RetryFile $retry }
        if ($err -eq 'NO_ROOM') {
          if (((Get-Date) - $roomMissingAt).TotalMinutes -ge 60) { Log (Describe-SendError $err $C.IpgoRoom); $roomMissingAt = Get-Date }
          break
        }
        if ($err -eq 'NOT_SENT') {
          # 입력칸에 글이 그대로 남은 경우: 같은 회차에는 더 보내지 않고 다음 회차에 다시 (Ctrl+A 로 덮어써서 보냄)
          Log "전송 실패(다음에 재시도): $($r.plate) - $(Describe-SendError $err $C.IpgoRoom)"
          break
        }
        Log "전송 실패(다음에 재시도): $($r.plate) - $(Describe-SendError $err $C.IpgoRoom)"
        break   # 한 대 실패하면 이번 회차는 멈춤 (같은 오류를 여러 줄 남기지 않게)
      }
    }
  } catch {
    Log "오류: $($_.Exception.Message)"
  }
  Log-Alive '정상'
  Beat '대기'
  Start-Sleep -Seconds $C.IpgoInterval
}
