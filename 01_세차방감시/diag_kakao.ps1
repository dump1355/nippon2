# 카톡 창 읽기 진단 (읽기만 함: 클릭·키 입력·창 이동 없음)
# 세차방 / 작업진행방 창을 UI Automation 으로 어떻게 보이는지 적고, 옛 감시 로그 끝부분을 같이 적습니다.
# 결과: 이 폴더의 진단결과.txt
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$C = $Config
$out = New-Object System.Collections.Generic.List[string]
function W([string]$s) { $out.Add($s); Write-Host $s }
function Cut([string]$s, [int]$n = 40) { $t = ([string]$s -replace '\s+', ' ').Trim(); if ($t.Length -gt $n) { $t.Substring(0, $n) + '…' } else { $t } }

W ("진단 시각: " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
try { $kv = (Get-Item 'C:\Program Files\Kakao\KakaoTalk\KakaoTalk.exe').VersionInfo.FileVersion; W "카카오톡 버전: $kv" } catch { W "카카오톡 버전: 확인 못 함" }

$AE = [System.Windows.Automation.AutomationElement]
$Walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
foreach ($room in @($C.WashRoom, $C.IpgoRoom)) {
  W ''
  W "===== 방: $room ====="
  $h = [KkWin]::FindRoom($room)
  if ($h -eq [IntPtr]::Zero) { W '창 못 찾음'; continue }
  W ("창 핸들: {0}  클래스: {1}  최소화: {2}  같은 이름 창 수: {3}" -f $h, [KkWin]::Cls($h), [KkWin]::IsIconic($h), [KkWin]::CountRoom($room))
  try {
    $root = $AE::FromHandle($h)
    $byClass = @{}
    $lines = New-Object System.Collections.Generic.List[string]
    $stack = New-Object System.Collections.Stack
    $stack.Push(@($root, 0))
    $n = 0
    while ($stack.Count -gt 0 -and $n -lt 600) {
      $item = $stack.Pop(); $e = $item[0]; $d = [int]$item[1]; $n++
      $ct = $e.Current.ControlType.ProgrammaticName -replace '^ControlType\.', ''
      $cls = [string]$e.Current.ClassName
      $key = "$ct / $cls"
      if ($byClass.ContainsKey($key)) { $byClass[$key]++ } else { $byClass[$key] = 1 }
      $val = ''
      try { $val = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}
      if ($lines.Count -lt 250) { $lines.Add(('  ' * [Math]::Min($d, 15)) + "[$ct] class=$cls name=" + (Cut $e.Current.Name) + $(if ($val) { ' value=' + (Cut $val) } else { '' })) }
      if ($d -lt 25) {
        $kids = @(); $c = $Walker.GetFirstChild($e)
        while ($c -ne $null) { $kids += $c; $c = $Walker.GetNextSibling($c) }
        for ($i = $kids.Count - 1; $i -ge 0; $i--) { $stack.Push(@($kids[$i], $d + 1)) }
      }
    }
    W "요소 수(최대 600까지 셈): $n"
    W '--- 종류별 개수 ---'
    foreach ($k in ($byClass.Keys | Sort-Object)) { W ("  {0}: {1}" -f $k, $byClass[$k]) }
    W '--- 트리 (앞 250줄) ---'
    foreach ($l in $lines) { W $l }
    $edits = @($root.FindAll([System.Windows.Automation.TreeScope]::Descendants, (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit))))
    W ("Edit 개수: {0}, 그중 TalkObjectText: {1}" -f $edits.Count, @($edits | Where-Object { $_.Current.ClassName -like 'TalkObjectText*' }).Count)
  } catch { W "읽기 오류: $($_.Exception.Message)" }
  try { $m = Get-RoomMessages $room 15; W ("프로그램 방식으로 읽은 메시지: {0}개" -f @($m).Count) } catch { W "프로그램 방식 읽기 오류: $($_.Exception.Message)" }
}

W ''
W '===== 지금 돌고 있는 PowerShell 프로그램 ====='
try {
  foreach ($p in @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction Stop)) {
    if ($p.ProcessId -eq $PID) { continue }
    W ("  PID {0}  {1}" -f $p.ProcessId, [regex]::Match([string]$p.CommandLine, '[^\\/"]+\.ps1').Value)
  }
} catch { W "  확인 못 함: $($_.Exception.Message)" }

foreach ($f in @('log.txt', 'ipgo_log.txt')) {
  W ''
  W "===== $f 마지막 25줄 ====="
  $p = Join-Path $C.DataDir $f
  if (-not (Test-Path -LiteralPath $p)) { W '  파일 없음'; continue }
  try {
    $raw = [IO.File]::ReadAllBytes($p)
    $txt = if ($raw.Length -ge 2 -and $raw[0] -eq 0xFF -and $raw[1] -eq 0xFE) { [Text.Encoding]::Unicode.GetString($raw) } else { [Text.Encoding]::UTF8.GetString($raw) }
    $ls = @($txt -split "`r?`n" | Where-Object { $_ })
    foreach ($l in ($ls | Select-Object -Last 25)) { W ('  ' + $l) }
  } catch { W "  읽기 오류: $($_.Exception.Message)" }
}

$res = Join-Path $Here '진단결과.txt'
[IO.File]::WriteAllLines($res, $out, (New-Object Text.UTF8Encoding($true)))
Write-Host ''
Write-Host "저장했습니다: $res"
