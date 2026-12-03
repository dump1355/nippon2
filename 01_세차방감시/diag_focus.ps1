# 카톡 알림이 '다른 창이 앞에 있음'으로 미뤄지는 원인 진단
# - 메시지를 보내지 않습니다. 세차방 창은 건드리지 않습니다(작업진행방만 시험).
# - 작업진행방 창을 잠깐 앞으로 꺼내 보는 시험을 한 번 하고, 원래 앞에 있던 창으로 되돌립니다.
# - 입력칸에 '진단중' 글자를 넣었다가 바로 지우는 시험을 합니다(엔터 없음, 전송 안 됨).
# 결과: 이 폴더의 진단결과_포커스.txt
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
$C = $Config
$out = New-Object System.Collections.Generic.List[string]
function W([string]$s) { $out.Add($s); Write-Host $s }

if (-not ('KkDiag' -as [type])) {
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class KkDiag {
  public delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, StringBuilder l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, string l);
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, uint b, ref uint v, uint c);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  public static string Cls(IntPtr h) { var s = new StringBuilder(256); GetClassName(h, s, 256); return s.ToString(); }
  public static string Title(IntPtr h) { var s = new StringBuilder(512); GetWindowText(h, s, 512); return s.ToString(); }
  public static List<IntPtr> Children(IntPtr parent) {
    var l = new List<IntPtr>();
    EnumChildWindows(parent, (h, p) => { l.Add(h); return true; }, IntPtr.Zero);
    return l;
  }
  public static List<IntPtr> TopVisible() {
    var l = new List<IntPtr>();
    EnumWindows((h, p) => { if (IsWindowVisible(h) && Title(h).Length > 0) l.Add(h); return true; }, IntPtr.Zero);
    return l;
  }
  public static string GetText(IntPtr h) {
    int n = (int)SendMessage(h, 0x000E, IntPtr.Zero, IntPtr.Zero);   // WM_GETTEXTLENGTH
    var s = new StringBuilder(n + 2);
    SendMessage(h, 0x000D, (IntPtr)(n + 1), s);                         // WM_GETTEXT
    return s.ToString();
  }
}
"@
}

function Desc([IntPtr]$h) {
  if ($h -eq [IntPtr]::Zero) { return '(없음 - 화면 잠금/절전일 수 있음)' }
  $procId = [uint32]0; [void][KkDiag]::GetWindowThreadProcessId($h, [ref]$procId)
  $path = ''; try { $path = (Get-Process -Id $procId -ErrorAction Stop).Path } catch {}
  "'{0}' [{1}] pid={2} {3}" -f [KkDiag]::Title($h), [KkDiag]::Cls($h), $procId, $path
}

W ("진단 시각: " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
try { W ("카카오톡 버전: " + (Get-Item 'C:\Program Files\Kakao\KakaoTalk\KakaoTalk.exe').VersionInfo.FileVersion) } catch {}
$fgStart = [KkDiag]::GetForegroundWindow()
W ("지금 맨 앞 창: " + (Desc $fgStart))
try { $v = [uint32]0; [void][KkDiag]::SystemParametersInfo(0x2000, 0, [ref]$v, 0); W "ForegroundLockTimeout(ms): $v" } catch {}
try { $q = query user 2>$null; if ($q) { W '로그인 세션:'; $q | ForEach-Object { W ('  ' + $_) } } } catch {}

W ''
W '===== 크롬 창들 (진짜 크롬 / Playwright 구분) ====='
foreach ($w in [KkDiag]::TopVisible()) {
  $d = Desc $w
  if ($d -match 'chrome\.exe|Chrome_WidgetWin') { W ('  ' + $d) }
}

W ''
W "===== 작업진행방 창 구조 (방: $($C.IpgoRoom)) ====="
$lock = New-Object System.Threading.Mutex($false, 'Global\KakaoSendLock')
$got = $false
try { $got = $lock.WaitOne(90000) } catch [System.Threading.AbandonedMutexException] { $got = $true }
if (-not $got) { W '알림 프로그램이 보내는 중이라 90초 기다려도 잠금을 못 얻음 → 잠시 뒤 다시 실행해 주세요' }
try {
  $h = [KkWin]::FindRoom($C.IpgoRoom)
  if ($h -eq [IntPtr]::Zero) { W '작업진행방 창을 못 찾음' }
  else {
    W ("창: " + (Desc $h) + "  최소화: " + [KkWin]::IsIconic($h))
    $edit = [IntPtr]::Zero
    foreach ($c in [KkDiag]::Children($h)) {
      $cls = [KkDiag]::Cls($c)
      W ("  자식 창: {0} [{1}]" -f $c, $cls)
      if ($cls -like 'RICHEDIT*' -and $edit -eq [IntPtr]::Zero) { $edit = $c }
    }
    if ($edit -eq [IntPtr]::Zero) { W '입력칸(RICHEDIT) 자식 창 없음 → 창을 앞으로 꺼내지 않고 보내는 방법은 못 씀' }
    elseif ($got) {
      $orig = [KkDiag]::GetText($edit)
      W ("입력칸 지금 글자: '" + $orig + "'")
      if ($orig.Length -eq 0) {
        [void][KkDiag]::SendMessage($edit, 0x000C, [IntPtr]::Zero, '진단중')   # WM_SETTEXT (엔터 없음)
        Start-Sleep -Milliseconds 300
        $back = [KkDiag]::GetText($edit)
        [void][KkDiag]::SendMessage($edit, 0x000C, [IntPtr]::Zero, '')        # 바로 지움
        Start-Sleep -Milliseconds 200
        W ("앞으로 꺼내지 않고 입력칸에 쓰기 시험: 넣은 뒤 읽은 글자 '" + $back + "' → " + $(if ($back -eq '진단중') { '가능' } else { '안 됨' }))
        W ("지운 뒤 입력칸: '" + [KkDiag]::GetText($edit) + "'")
      } else { W '입력칸에 누가 쓰던 글자가 있어 쓰기 시험은 건너뜀' }
    }

    if ($got) {
      W ''
      W '===== 창 앞으로 꺼내기 시험 (지금 프로그램과 같은 방법) ====='
      $prev = [KkDiag]::GetForegroundWindow()
      W ("시험 전 맨 앞: " + (Desc $prev))
      $sw = [Diagnostics.Stopwatch]::StartNew()
      $ok = [KkWin]::Activate($h)
      $after = [KkDiag]::GetForegroundWindow()
      W ("Activate 결과: {0} ({1}ms)  직후 맨 앞: {2}" -f $ok, $sw.ElapsedMilliseconds, (Desc $after))
      $samples = @()
      for ($i = 0; $i -lt 6; $i++) { Start-Sleep -Milliseconds 250; $samples += [KkDiag]::Cls([KkDiag]::GetForegroundWindow()) }
      W ("그 뒤 1.5초 동안 맨 앞 창 종류: " + ($samples -join ', '))
      if ($prev -ne [IntPtr]::Zero) { [KkWin]::Restore($prev) }
      W ("되돌린 뒤 맨 앞: " + (Desc ([KkDiag]::GetForegroundWindow())))
    }
  }
} finally {
  if ($got) { try { $lock.ReleaseMutex() } catch {} }
  $lock.Dispose()
}

$dest = Join-Path $Here '진단결과_포커스.txt'
[IO.File]::WriteAllLines($dest, $out, (New-Object Text.UTF8Encoding($true)))
W ''
W "저장: $dest"
