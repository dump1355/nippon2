# 세차방 감시 v3
# 카톡 '세차방'에 차량번호가 올라오면 → SA 통합입고리스트 '세차완료' 탭 체크(작업완료 칸에 반영) → 업무현황 엑셀 '○월' 시트 입력 (12/03 입고리스트에서 전환)
# 카톡에서 '세차방'을 더블클릭해 별도 창으로 열어두세요 (최소화 X, 다른 창 뒤에 가려지는 건 OK)
# (11/13) 카톡 26.x 대응: 메시지를 화면 글자 인식(OCR)으로 읽음 — 창을 너무 작게 줄이지 마세요
# 혼자 실행하지 말고 '시작.vbs'(워치독)로 실행하세요. 워치독이 멈추면 다시 켜 줍니다.
#
# v2 에서 달라진 점
#  - 뒤 4자리만 올라와도(예: '8210 지하2층주차') 최근 입고리스트에서 차량을 찾아 처리 (여러 대면 '수동 확인 필요')
#  - 카톡 창을 창 핸들로 바로 찾음 (전체 창 목록을 UI Automation 으로 뒤지지 않아 덜 멈춤)
#  - 기록 파일이 깨져도 멈추지 않고 새로 시작, 저장은 임시 파일 → 교체
#  - 시트 호출 시간 제한 + 재시도, 로그 1MB 넘으면 자동 정리
#  - (11/13) 시트 체크 요청의 응답을 못 받은 차는 기록해 둠 → 다음 시도에서 '이미 체크됨'이 오면
#            (지난번 요청이 실제로는 체크된 것) 업무현황 엑셀 입력이 빠지지 않게 처리하거나 '수동 입력 필요'로 남김
param([switch]$CheckOnly)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
. (Join-Path $Here 'lib\WashLogic.ps1')
. (Join-Path $Here 'lib\ExcelWriter.ps1')

$C = $Config
Initialize-App 'wash' $C.DataDir 'log.txt'
# (12/03) 세차방 체크는 입고리스트 대신 SA 통합입고리스트 웹 앱('세차완료' 탭)으로. 주소·토큰은 10_SA통합입고리스트\config.ps1 에서만 읽고 여기에 옮기지 않음
$SaCfg = & { . $C.SaConfigPath; $Config }
function Get-SaUrl([string]$action, [string]$extra = '') { return $SaCfg.WebAppUrl + '?action=' + $action + '&token=' + [uri]::EscapeDataString($SaCfg.Token) + $extra }
$SeenFile = Join-Path $C.DataDir 'seen.json'
$PendFile = Join-Path $C.DataDir 'excel_pending.json'
$FailFile = Join-Path $C.DataDir 'excel_failed.json'
$UncFile  = Join-Path $C.DataDir 'wash_uncertain.json'   # 시트 체크 요청을 보냈지만 응답을 못 받은 차 → 차량번호: 시각

# ---------- 점검 모드 ----------
if ($CheckOnly) {
  $h = [KkWin]::FindRoom($C.WashRoom)
  if ($h -eq [IntPtr]::Zero) { Write-Host "세차방 창: 못 찾음 (카톡에서 세차방을 별도 창으로 열어두세요)" }
  else {
    Write-Host ("세차방 창: 찾음 (창 {0}개)" -f [KkWin]::CountRoom($C.WashRoom))
    try {
      $ls = Get-RoomOcrLines $C.WashRoom 30
      $sc = Get-ScreenCounts $ls $C.Last4Enabled
      Write-Host "화면 글자 인식: $(@($ls).Count)줄, 보이는 번호: $(@($sc.Counts.Keys) -join ', ')"
      if (@($sc.Counts.Keys).Count -eq 0) { Write-Host '  ※ 번호를 하나도 못 읽음 → 세차방 창이 최소화돼 있지 않은지, 차량번호 메시지가 화면에 보이는지 확인' }
    } catch { Write-Host "화면 글자 인식 실패: $($_.Exception.Message)" }
  }
  try { $r = Invoke-WebApp (Get-SaUrl 'wash_plates') 30 1; Write-Host "SA 통합시트 연결: $(if ($r.ok) { 'OK (사고수리 ' + @($r.rows).Count + '대)' } else { '실패 ' + $r.error })" }
  catch { Write-Host "SA 통합시트 연결 실패: $($_.Exception.Message)" }
  Write-Host "엑셀 파일: $(if (Test-Path -LiteralPath $C.ExcelPath) { '있음' } else { '없음 → config.ps1 ExcelPath 확인' })"
  return
}

# ---------- 하나만 실행 ----------
$mutex = Get-SingleInstance 'SechabangWatchV3' 15000
if (-not $mutex) { Log "세차방 감시 v3 시작 안 함: 이미 실행 중"; exit 0 }
Stop-ScriptProcesses @('sechabang_watch.ps1', 'sechabang_watch_v2.ps1') '옛 세차방 감시'

# ---------- 기록 ----------
function Load-Seen { return (ConvertTo-Hashtable (Read-JsonFile $SeenFile $null)) }
function Save-Seen($h) {
  $limit = (Get-Date).AddDays(-7).ToString('yyyy-MM-dd')
  foreach ($k in @($h.Keys)) { if ([string]$h[$k] -lt $limit) { $h.Remove($k) } }
  Write-JsonFile $SeenFile $h
}
function Set-Prop($o, $name, $val) { $o | Add-Member -NotePropertyName $name -NotePropertyValue $val -Force }
function Load-Pending { $a = Read-JsonFile $PendFile @(); return @($a | Where-Object { $_ }) }
function Save-Pending($arr) {
  $arr = @($arr | Where-Object { $_ })
  if ($arr.Count -eq 0) { if (Test-Path -LiteralPath $PendFile) { Remove-Item -LiteralPath $PendFile -Force }; return }
  Write-JsonFile $PendFile $arr
}
function Add-Failed($p) {
  $arr = @(Read-JsonFile $FailFile @())
  Set-Prop $p 'failedAt' (Get-Date).ToString('yyyy-MM-dd HH:mm:ss')
  Write-JsonFile $FailFile (@($arr) + @($p))
}
function Queue-Excel($info) {
  $pend = @(Load-Pending)
  foreach ($p in $pend) { if (([string]$p.info.plate -replace '\s', '') -eq ([string]$info.plate -replace '\s', '') -and [string]$p.info.inDate -eq [string]$info.inDate) { return } }   # 같은 차 중복 방지
  $pend += [pscustomobject]@{ info = $info; doneDate = (Get-Date).ToString('yyyy-MM-dd'); inProgress = $false; hangs = 0; tries = 0 }
  Save-Pending $pend
}

function Process-Pending {
  $pend = @(Load-Pending)
  if ($pend.Count -eq 0) { return }
  $left = @()
  for ($i = 0; $i -lt $pend.Count; $i++) {
    $p = $pend[$i]
    if ($p.inProgress) { Set-Prop $p 'hangs' ([int]$p.hangs + 1); Set-Prop $p 'inProgress' $false }   # 지난번 입력 중 멈춤
    if ([int]$p.hangs -ge 2 -or [int]$p.tries -ge 40) {
      Log "업무현황 입력 포기(멈춤 $([int]$p.hangs)번, 시도 $([int]$p.tries)번) → 수동 입력 필요: $($p.info.plate) (excel_failed.json 에 보관)"
      Add-Failed $p
      continue
    }
    Set-Prop $p 'inProgress' $true
    Set-Prop $p 'tries' ([int]$p.tries + 1)
    Save-Pending (@($left) + @($pend[$i..($pend.Count - 1)]))   # 여기서 멈추면 다음 실행 때 알 수 있게 먼저 저장
    Beat "엑셀 입력 $($p.info.plate)"
    try {
      $msg = Write-Excel $p.info ([datetime]$p.doneDate) $C.ExcelPath
      Log "업무현황 입력: $($p.info.plate) → $msg"
    } catch {
      Set-Prop $p 'inProgress' $false
      $left += $p
      Log "업무현황 입력 대기(다음에 재시도): $($p.info.plate) - $($_.Exception.Message)"
    }
  }
  Save-Pending $left
}

# ---------- 입고 목록 (뒤 4자리 찾기용, 5분 캐시) ----------
$script:rowsCache = $null; $script:rowsAt = [datetime]::MinValue
function Get-IntakeRows {
  if ($script:rowsCache -and ((Get-Date) - $script:rowsAt).TotalMinutes -lt 5) { return $script:rowsCache }
  $res = Invoke-WebApp (Get-SaUrl 'wash_plates') 60 2
  if (-not $res.ok) { throw "SA 시트 번호 목록 응답 오류: $($res.error)" }
  $script:rowsCache = @($res.rows); $script:rowsAt = Get-Date
  return $script:rowsCache
}

# ---------- 시트 체크 ----------
function Load-Unc {
  $h = ConvertTo-Hashtable (Read-JsonFile $UncFile $null)
  $limit = (Get-Date).AddDays(-3).ToString('yyyy-MM-dd')
  foreach ($k in @($h.Keys)) { if ([string]$h[$k] -lt $limit) { $h.Remove($k) } }
  return $h
}
function Save-Unc($h) {
  if ($h.Count -eq 0) { if (Test-Path -LiteralPath $UncFile) { Remove-Item -LiteralPath $UncFile -Force }; return }
  Write-JsonFile $UncFile $h
}

function Check-Plate([string]$plate, [string]$msgText, [bool]$allowFix = $true) {
  Beat "시트 전송 $plate"
  # 한 번만 요청한다. 응답 없이 끊긴 요청이 실제로는 체크됐을 수 있어서, 같은 호출 안에서 바로 다시 보내지 않고
  # '응답 못 받음'으로 기록한 뒤 다음 회차에 다시 확인한다.
  $unc = Load-Unc
  try {
    $res = Invoke-WebApp (Get-SaUrl 'wash_check' ('&plate=' + [uri]::EscapeDataString($plate) + '&msg=' + [uri]::EscapeDataString(("$msgText").Trim()))) 45 1
  } catch {
    if (-not $unc.ContainsKey($plate)) { $unc[$plate] = (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'); Save-Unc $unc }
    throw
  }
  if (-not $res.ok -and "$($res.error)" -eq 'busy') { throw 'SA 시트가 바쁨(다음에 다시 시도)' }   # 아무것도 안 쓴 상태이므로 '응답 못 받음' 기록 없이 재시도
  $wasUnsure = $unc.ContainsKey($plate)
  if ($wasUnsure) { $unc.Remove($plate); Save-Unc $unc }

  if ($res.ok) {
    Log "체크 완료: $plate → $($res.row)행  (메시지: $($msgText.Trim()))"
    if ($res.info) { Queue-Excel $res.info }
  } else {
    $reason = "$($res.reason)$($res.error)"
    if ($reason -match '이미 체크') {
      if (-not $wasUnsure) { Log "체크 안 함: $plate ($reason)" }
      elseif ($res.info) {
        # 지난번 요청이 응답 없이 끊겼지만 실제로는 체크된 경우 → 엑셀 입력은 이어서 진행 (엑셀은 같은 차가 있으면 다시 넣지 않음)
        Log "체크 안 함: $plate ($reason) - 지난번 응답을 못 받은 차라 업무현황 입력은 진행"
        Queue-Excel $res.info
      } else {
        Log "업무현황 입력 포기(지난번 시트 응답 못 받음, 체크는 된 것으로 보임) → 수동 입력 필요: $plate (excel_failed.json 에 보관)"
        Add-Failed ([pscustomobject]@{ info = [pscustomobject]@{ plate = $plate; work = '' }; doneDate = (Get-Date).ToString('yyyy-MM-dd'); note = '시트 응답 못 받음 - 작업내용은 입고리스트에서 확인' })
      }
    }
    elseif ($allowFix -and $reason -match '시트에 없') {
      # (11/13) 화면 글자 인식이 한글 한 글자를 잘못 읽었을 수 있음 → 앞 숫자·뒤 4자리가 같은 최근 입고 차가 딱 1대면 그 차로 처리
      $fix = $null
      try { $fix = Resolve-PlateFix $plate (Get-IntakeRows) $C.Last4Window } catch { $fix = [pscustomobject]@{ Plate = $null; Reason = "입고 목록 읽기 실패: $($_.Exception.Message)" } }
      if ($fix.Plate) {
        Log "번호 보정: '$plate' (시트에 없음) → $($fix.Plate) (앞 숫자·뒤 4자리가 같은 최근 입고 차 1대, 메시지: $($msgText.Trim()))"
        Check-Plate $fix.Plate $msgText $false
      } else {
        Log "체크 안 함: $plate ($reason, 보정 못 함: $($fix.Reason)) → 수동 확인 필요 (메시지: $($msgText.Trim()))"
      }
    }
    else { Log "체크 안 함: $plate ($reason) → 수동 확인 필요 (메시지: $($msgText.Trim()))" }
  }
}

# ---------- 감시 (화면 글자 인식) ----------
# 카톡 26.x 는 말풍선 글자를 UI Automation 으로 내주지 않아서(11/13 진단), 세차방 창을 그림으로 떠서 OCR 로 읽고
# 직전 화면보다 같은 번호가 늘었을 때만 새 메시지로 봅니다. 기록: wash_screen.json (2시간 안에 다시 켜지면 이어서 씀)
$ScreenFile = Join-Path $C.DataDir 'wash_screen.json'
Log "'$($C.WashRoom)' 감시 시작 v3 (화면 글자 인식, $($C.WashInterval) 초 간격, PID $PID)"
Beat '시작'
$base = @{}
$initBase = $true
if (Test-Path -LiteralPath $ScreenFile) {
  $age = (Get-Date) - (Get-Item -LiteralPath $ScreenFile).LastWriteTime
  if ($age.TotalHours -lt 2) {
    foreach ($e in (ConvertTo-Hashtable (Read-JsonFile $ScreenFile $null)).GetEnumerator()) {
      $base[$e.Key] = @{ n = [int]$e.Value.n; miss = [int]$e.Value.miss; low = [int]$e.Value.low; up = [int]$e.Value.up }
    }
    if ($base.Count -gt 0) { $initBase = $false; Log "지난 화면 기록을 이어서 씀 ($([int]$age.TotalMinutes)분 전, $($base.Count)건)" }
  }
}
$dropAfter = [Math]::Max(40, [int](3 * 3600 / [Math]::Max(5, [int]$C.WashInterval)))   # 약 3시간 안 보이면 잊음
$savedAt = [datetime]::MinValue
$dirty = $false
$missingLogged = $false
$unreadLogged = $false
$uiaTimeouts = 0

while ($true) {
  try {
    Beat '카톡 읽기'
    $lines = $null
    $skip = $false
    try {
      $lines = Get-RoomOcrLines $C.WashRoom ([Math]::Max(40, [int]$C.UiaTimeoutSec))   # 글자 인식은 가끔 20초를 넘겨서 40초까지 기다림
      $uiaTimeouts = 0
    } catch [System.TimeoutException] {
      $uiaTimeouts++
      Log "카톡 창 응답 없음($uiaTimeouts/3): $($_.Exception.Message)"
      if ($uiaTimeouts -ge 3) {
        Log "카톡 창이 계속 응답하지 않아 감시를 종료합니다 (워치독이 다시 시작)"
        Beat '종료(카톡 응답 없음)'
        exit 2
      }
      $skip = $true
    } catch {
      if (-not $unreadLogged) { Log "세차방 화면을 읽지 못함: $($_.Exception.Message)"; $unreadLogged = $true }
      $skip = $true
    }

    if (-not $skip) {
      if ($null -eq $lines) {
        if (-not $missingLogged) {
          Log "'$($C.WashRoom)' 창을 못 찾음 - 카톡에서 세차방을 별도 창으로 열어두세요"
          $missingLogged = $true
        }
      } elseif (@($lines).Count -lt 3) {
        # 화면이 잠겼거나 창이 비어 보이면 기록을 건드리지 않고 넘어감 (다시 읽힐 때 옛 메시지를 새것으로 착각하지 않게)
        if (-not $unreadLogged) { Log "세차방 화면 글자를 거의 못 읽음($(@($lines).Count)줄) - 화면 잠김/창 가림 여부 확인"; $unreadLogged = $true }
      } else {
        if ($missingLogged) { Log "'$($C.WashRoom)' 창 찾음 - 감시 재개"; $missingLogged = $false }
        if ($unreadLogged) { Log "세차방 화면 다시 읽힘 - 감시 재개"; $unreadLogged = $false }
        $sc = Get-ScreenCounts $lines $C.Last4Enabled
        if ($initBase) {
          [void](Update-ScreenBase $base $sc.Counts 6 $dropAfter 1)
          Log "처음 실행: 지금 화면에 보이는 번호 $($sc.Counts.Count)건은 건너뛰고, 이후 새로 올라오는 번호만 처리합니다"
          $initBase = $false; $dirty = $true
        } else {
          $newKeys = Update-ScreenBase $base $sc.Counts 6 $dropAfter 2
          foreach ($k in $newKeys) {
            $dirty = $true
            $txt = [string]$sc.Text[$k]
            try {
              if ($k.StartsWith('#')) {
                $last4 = $k.Substring(1)
                $r = Resolve-Last4 $last4 (Get-IntakeRows) $C.Last4Window
                if ($r.Plate) {
                  Log "뒤 4자리 인식: '$($txt.Trim())' → $($r.Plate)"
                  Check-Plate $r.Plate $txt
                } else {
                  Log "체크 안 함: $last4 ($($r.Reason)) → 수동 확인 필요 (메시지: $($txt.Trim()))"
                }
              } else {
                Check-Plate $k $txt
              }
            } catch {
              Log "전송 실패(다음에 재시도): $k - $($_.Exception.Message)"
              if ($base.ContainsKey($k)) { $base[$k].n = [int]$base[$k].n - 1 }   # 다음 회차에 다시 '새 번호'로 잡히게
            }
          }
        }
        if ($dirty -or ((Get-Date) - $savedAt).TotalMinutes -ge 10) {
          Write-JsonFile $ScreenFile $base
          $savedAt = Get-Date; $dirty = $false
        }
      }
    }
  } catch {
    Log "오류: $($_.Exception.Message)"
  }
  try { Process-Pending } catch { Log "업무현황 처리 오류: $($_.Exception.Message)" }

  $state = '정상'; if ($missingLogged) { $state = '세차방 창 없음' } elseif ($unreadLogged) { $state = '세차방 화면 못 읽음' }
  Log-Alive $state
  Beat '대기'
  Start-Sleep -Seconds $C.WashInterval
}
