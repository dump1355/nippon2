# 카카오톡 PC 창 다루기: 창 찾기, 메시지 읽기(제한 시간), 메시지 보내기(전송 잠금)
# - 메시지 보내기는 모든 프로그램이 같은 잠금(Global\KakaoSendLock)을 써서 동시에 키를 누르지 않게 합니다.
# - Esc, Ctrl+W, Alt+F4 는 절대 누르지 않습니다 (카톡 PC는 Esc만 눌러도 채팅 창이 닫힘).
# - '세차방' 창에는 절대 보내지 않습니다 (보호 목록).
# 클립보드를 쓰므로 powershell 을 -Sta 로 실행해야 합니다.

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

if (-not ('KkWin' -as [type])) {
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
public static class KkWin {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("kernel32.dll")] static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
  [DllImport("user32.dll")] static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  [StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }

  public static string Title(IntPtr h) { StringBuilder t = new StringBuilder(512); GetWindowText(h, t, 512); return t.ToString(); }
  public static string Cls(IntPtr h) { StringBuilder c = new StringBuilder(256); GetClassName(h, c, 256); return c.ToString(); }
  static string Norm(string s) { return System.Text.RegularExpressions.Regex.Replace(s ?? "", "\\s", ""); }

  // 제목(공백 무시)이 방 이름과 똑같은 최상위 창. 보이는 창 또는 최소화된 창만.
  public static IntPtr FindRoom(string room) {
    IntPtr found = IntPtr.Zero; string target = Norm(room); int count = 0;
    EnumWindows(delegate(IntPtr w, IntPtr p) {
      if ((IsWindowVisible(w) || IsIconic(w)) && Norm(Title(w)) == target) { if (found == IntPtr.Zero) found = w; count++; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  public static int CountRoom(string room) {
    string target = Norm(room); int count = 0;
    EnumWindows(delegate(IntPtr w, IntPtr p) {
      if ((IsWindowVisible(w) || IsIconic(w)) && Norm(Title(w)) == target) count++;
      return true;
    }, IntPtr.Zero);
    return count;
  }

  public static bool Activate(IntPtr h) {
    if (IsIconic(h)) { ShowWindow(h, 9); Thread.Sleep(350); }
    for (int i = 0; i < 3; i++) {
      IntPtr fg = GetForegroundWindow();
      uint me = GetCurrentThreadId(), other = GetWindowThreadProcessId(fg, IntPtr.Zero);
      if (other != me) AttachThreadInput(me, other, true);
      BringWindowToTop(h);
      SetForegroundWindow(h);
      if (other != me) AttachThreadInput(me, other, false);
      Thread.Sleep(250);
      if (GetForegroundWindow() == h) return true;
      keybd_event(0x12, 0, 0, UIntPtr.Zero); keybd_event(0x12, 0, 2, UIntPtr.Zero);   // Alt 한 번 (포커스 허용)
      SetForegroundWindow(h);
      Thread.Sleep(250);
      if (GetForegroundWindow() == h) return true;
    }
    return false;
  }

  public static void Restore(IntPtr prev) { if (prev != IntPtr.Zero && IsWindow(prev)) SetForegroundWindow(prev); }

  public static RECT Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return r; }

  public static void ClickAt(int x, int y) {
    POINT old; GetCursorPos(out old);
    SetCursorPos(x, y);
    mouse_event(0x02, 0, 0, 0, UIntPtr.Zero); mouse_event(0x04, 0, 0, 0, UIntPtr.Zero);
    Thread.Sleep(150);
    SetCursorPos(old.X, old.Y);
  }

  // 입력칸을 UI Automation 으로 못 찾을 때: 창 아래쪽(높이의 13%) 가운데를 클릭
  public static void ClickInputArea(IntPtr h) {
    RECT r = Rect(h);
    ClickAt(r.Left + (r.Right - r.Left) / 2, r.Bottom - (int)((r.Bottom - r.Top) * 0.13));
  }

  public static void CtrlKey(byte vk) {
    keybd_event(0x11, 0, 0, UIntPtr.Zero); keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero); keybd_event(0x11, 0, 2, UIntPtr.Zero);
  }
  public static void Enter() { keybd_event(0x0D, 0, 0, UIntPtr.Zero); keybd_event(0x0D, 0, 2, UIntPtr.Zero); }
}
"@
}

# ---------- 시간 제한이 있는 UI Automation 실행 ----------
# UI Automation 은 카톡이 바쁠 때 멈출 수 있어서, 별도 실행 공간에서 돌리고 제한 시간이 지나면 버립니다.
function Invoke-WithTimeout([scriptblock]$block, [object[]]$args2, [int]$timeoutSec) {
  $rs = [runspacefactory]::CreateRunspace()
  $rs.ApartmentState = 'STA'
  $rs.Open()
  $ps = [powershell]::Create()
  $ps.Runspace = $rs
  [void]$ps.AddScript($block)
  foreach ($a in $args2) { [void]$ps.AddArgument($a) }
  $h = $ps.BeginInvoke()
  if (-not $h.AsyncWaitHandle.WaitOne($timeoutSec * 1000)) {
    # 멈춘 실행 공간은 정리하지 않고 버림 (정리하다 같이 멈출 수 있음)
    throw (New-Object System.TimeoutException("카톡 창 읽기가 $timeoutSec 초 안에 끝나지 않음"))
  }
  try {
    $out = $ps.EndInvoke($h)
    if ($ps.Streams.Error.Count -gt 0 -and -not $out) { throw ("카톡 창 읽기 실패 " + $ps.Streams.Error[0].ToString()) }
    return $out
  } finally {
    try { $ps.Dispose() } catch {}
    try { $rs.Dispose() } catch {}
  }
}

# ---------- 메시지 읽기 (세차방) ----------
$script:ReadBlock = {
  param([long]$hwnd, $TimeRe)
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $AE = [System.Windows.Automation.AutomationElement]
  $TS = [System.Windows.Automation.TreeScope]
  $Walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
  $win = $AE::FromHandle([IntPtr]$hwnd)
  $editCond = New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  $msgs = New-Object System.Collections.ArrayList
  foreach ($e in $win.FindAll($TS::Descendants, $editCond)) {
    if ($e.Current.ClassName -notlike 'TalkObjectText*') { continue }
    $text = ''
    try { $text = $e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}
    if (-not $text) { continue }
    $time = ''
    $sib = $Walker.GetNextSibling($e); $k = 0
    while ($sib -ne $null -and $k -lt 4) {
      if ($sib.Current.Name -match $TimeRe) { $time = $sib.Current.Name; break }
      $sib = $Walker.GetNextSibling($sib); $k++
    }
    [void]$msgs.Add([pscustomobject]@{ Text = $text; Time = $time })
  }
  ,@($msgs)
}

# 창이 없으면 $null, 시간 초과면 TimeoutException
function Get-RoomMessages([string]$room, [int]$timeoutSec) {
  $h = [KkWin]::FindRoom($room)
  if ($h -eq [IntPtr]::Zero) { return $null }
  $out = Invoke-WithTimeout $script:ReadBlock @([long]$h, '^(오전|오후)\s?\d{1,2}:\d{2}$') $timeoutSec
  $list = @()
  foreach ($o in $out) { foreach ($m in @($o)) { if ($m -and $m.PSObject.Properties['Text']) { $list += $m } } }
  return ,$list
}

# ---------- 메시지 읽기 2: 화면 글자 인식(OCR) ----------
# 카톡 26.x 는 말풍선을 UI Automation 으로 보여 주지 않아서(진단 11/13), 창 화면을 그림으로 떠서
# 윈도우 내장 OCR(한국어)로 글자를 읽습니다. 클릭·키 입력·창 이동 없이 창 내용만 뜹니다.
# 창이 다른 창 뒤에 가려져도 되지만, 최소화돼 있으면 읽을 수 없습니다.
$script:OcrBlock = {
  param([long]$hwnd, [string]$tmpDir)
  Add-Type -AssemblyName System.Drawing
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  if (-not ('KkCap' -as [type])) {
    Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class KkCap {
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  public static Bitmap Capture(IntPtr h) {
    RECT r; GetWindowRect(h, out r);
    int w = r.Right - r.Left, ht = r.Bottom - r.Top;
    if (w <= 0 || ht <= 0) return null;
    Bitmap b = new Bitmap(w, ht);
    using (Graphics g = Graphics.FromImage(b)) {
      IntPtr dc = g.GetHdc();
      try { PrintWindow(h, dc, 2); } finally { g.ReleaseHdc(dc); }
    }
    return b;
  }
}
"@
  }
  $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
  $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
  $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
  $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
  $asTaskG = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  function Await($op, [type]$t) {
    $task = $asTaskG.MakeGenericMethod($t).Invoke($null, @($op))
    if (-not $task.Wait(15000)) { throw 'OCR 응답 시간 초과' }
    return $task.Result
  }

  $bmp = [KkCap]::Capture([IntPtr]$hwnd)
  if (-not $bmp) { throw '창 그림을 뜨지 못함' }
  $big = $null; $stream = $null
  $tmp = Join-Path $tmpDir ('kk_ocr_' + [Diagnostics.Process]::GetCurrentProcess().Id + '.png')
  try {
    # 글자가 작아서 2배로 키워 인식 (11/13 시험에서 차량번호 5대 모두 정확)
    $big = New-Object System.Drawing.Bitmap ($bmp.Width * 2), ($bmp.Height * 2)
    $g = [System.Drawing.Graphics]::FromImage($big)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.DrawImage($bmp, 0, 0, $big.Width, $big.Height)
    $g.Dispose()
    $big.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
    $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'ko'))
    if (-not $eng) { $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
    if (-not $eng) { throw '한국어 OCR 을 쓸 수 없음 (윈도우 한국어 언어팩 필요)' }
    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $res = Await ($eng.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
    $lines = New-Object System.Collections.ArrayList
    foreach ($ln in $res.Lines) { [void]$lines.Add([string]$ln.Text) }
    ,@($lines)
  } finally {
    if ($stream) { try { $stream.Dispose() } catch {} }
    if ($big) { $big.Dispose() }
    $bmp.Dispose()
    Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
  }
}

# 방 창을 OCR 로 읽은 줄 목록. 창이 없으면 $null, 최소화돼 있으면 예외, 시간 초과면 TimeoutException
function Get-RoomOcrLines([string]$room, [int]$timeoutSec) {
  $h = [KkWin]::FindRoom($room)
  if ($h -eq [IntPtr]::Zero) { return $null }
  if ([KkWin]::IsIconic($h)) { throw "'$room' 창이 최소화돼 있어 화면을 읽을 수 없음 (최소화하지 말고 다른 창 뒤에 두세요)" }
  $out = Invoke-WithTimeout $script:OcrBlock @([long]$h, [string]$env:TEMP) $timeoutSec
  $list = @()
  # 런스페이스 결과가 배열 안 배열로 올 수 있어 끝까지 풀어서 글자 줄만 모음
  $stack = New-Object System.Collections.Stack
  foreach ($o in $out) { $stack.Push($o) }
  $tmp = @()
  while ($stack.Count -gt 0) {
    $x = $stack.Pop()
    if ($null -eq $x) { continue }
    if ($x -is [string]) { $tmp += $x; continue }
    if ($x -is [System.Collections.IEnumerable]) { foreach ($y in $x) { $stack.Push($y) } ; continue }
    $tmp += [string]$x
  }
  [array]::Reverse($tmp)
  foreach ($t in $tmp) { if ("$t".Trim()) { $list += [string]$t } }
  return ,$list
}

# ---------- 입력칸 위치 찾기 (제한 시간) ----------
$script:InputBlock = {
  param([long]$hwnd)
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $AE = [System.Windows.Automation.AutomationElement]
  $CT = [System.Windows.Automation.ControlType]
  $root = $AE::FromHandle([IntPtr]$hwnd)
  $cond = New-Object System.Windows.Automation.OrCondition(
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Edit)),
    (New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty, $CT::Document)))
  $best = $null; $bestB = -1e9
  foreach ($e in $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)) {
    if ([string]$e.Current.ClassName -like 'TalkObjectText*') { continue }   # 말풍선은 제외
    $b = $e.Current.BoundingRectangle
    if ($b.IsEmpty -or $b.Width -lt 40) { continue }
    if ($b.Bottom -gt $bestB) { $best = $e; $bestB = $b.Bottom }
  }
  if (-not $best) { return $null }
  $b = $best.Current.BoundingRectangle
  $val = $null
  try { $val = $best.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}
  [pscustomobject]@{ X = [int]($b.X + $b.Width / 2); Y = [int]($b.Y + $b.Height / 2); Value = $val; HasValue = ($null -ne $val) }
}

function Get-InputBox([IntPtr]$h) {
  try {
    $out = Invoke-WithTimeout $script:InputBlock @([long]$h) 8
    foreach ($o in $out) { if ($o -and $o.PSObject.Properties['X']) { return $o } }
  } catch {}
  return $null
}

# ---------- (11/16) 창을 앞으로 꺼내지 않고 보내기 ----------
# 이 PC는 윈도우 설정(ForegroundLockTimeout)이 최대값이라, 다른 창(크롬 등)이 앞에 있으면 카톡 창을 앞으로 꺼낼 수 없음.
# 카톡 26.x 입력칸은 윈도우 기본 입력칸(RICHEDIT50W)이라 창을 꺼내지 않고 글을 넣고 엔터를 보낼 수 있음.
if (-not ('KkBg' -as [type])) {
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Threading;
using System.Runtime.InteropServices;
public static class KkBg {
  delegate bool EnumProc(IntPtr h, IntPtr p);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr parent, EnumProc cb, IntPtr p);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder sb, int max);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, StringBuilder l, uint flags, uint ms, out IntPtr res);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, string l, uint flags, uint ms, out IntPtr res);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint msg, IntPtr w, IntPtr l, uint flags, uint ms, out IntPtr res);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint msg, IntPtr w, IntPtr l);
  const uint SMTO = 0x0002;   // SMTO_ABORTIFHUNG
  public static IntPtr FindEdit(IntPtr h) {
    IntPtr found = IntPtr.Zero;
    EnumChildWindows(h, delegate(IntPtr c, IntPtr p) {
      StringBuilder sb = new StringBuilder(64); GetClassName(c, sb, 64);
      if (sb.ToString().StartsWith("RICHEDIT", StringComparison.OrdinalIgnoreCase)) { found = c; return false; }
      return true;
    }, IntPtr.Zero);
    return found;
  }
  // 못 읽으면 null
  public static string GetText(IntPtr e) {
    IntPtr n;
    if (SendMessageTimeout(e, 0x000E, IntPtr.Zero, IntPtr.Zero, SMTO, 2000, out n) == IntPtr.Zero) return null;   // WM_GETTEXTLENGTH
    StringBuilder sb = new StringBuilder(n.ToInt32() + 2); IntPtr r;
    if (SendMessageTimeout(e, 0x000D, (IntPtr)(n.ToInt32() + 1), sb, SMTO, 2000, out r) == IntPtr.Zero) return null;   // WM_GETTEXT
    return sb.ToString();
  }
  public static bool SetText(IntPtr e, string s) {
    IntPtr r;
    return SendMessageTimeout(e, 0x000C, IntPtr.Zero, s, SMTO, 2000, out r) != IntPtr.Zero;   // WM_SETTEXT
  }
  // (11/30) 입력칸 글 전체 선택 후 클립보드 붙여넣기를 그 입력칸에만 보냄 (키보드를 누르지 않아 다른 창에 들어갈 수 없음)
  public static bool PasteInto(IntPtr e) {
    IntPtr r;
    if (SendMessageTimeout(e, 0x00B1, IntPtr.Zero, (IntPtr)(-1), SMTO, 2000, out r) == IntPtr.Zero) return false;   // EM_SETSEL
    return SendMessageTimeout(e, 0x0302, IntPtr.Zero, IntPtr.Zero, SMTO, 3000, out r) != IntPtr.Zero;               // WM_PASTE
  }
  [StructLayout(LayoutKind.Sequential)] struct GUITHREADINFO { public int cbSize, flags; public IntPtr hwndActive, hwndFocus, hwndCapture, hwndMenuOwner, hwndMoveSize, hwndCaret; public int left, top, right, bottom; }
  [DllImport("user32.dll")] static extern bool GetGUIThreadInfo(uint tid, ref GUITHREADINFO i);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  // 방 창의 키보드 커서가 그 입력칸에 있는지 (엔터가 갈 곳 확인)
  public static bool HasCaret(IntPtr room, IntPtr e) {
    GUITHREADINFO g = new GUITHREADINFO(); g.cbSize = Marshal.SizeOf(typeof(GUITHREADINFO));
    return GetGUIThreadInfo(GetWindowThreadProcessId(room, IntPtr.Zero), ref g) && g.hwndFocus == e;
  }
  public static void PressEnter(IntPtr e, int mode) {
    IntPtr r;
    if (mode == 0) {   // 비동기 키 입력
      PostMessage(e, 0x0100, (IntPtr)0x0D, (IntPtr)0x001C0001);
      Thread.Sleep(40);
      PostMessage(e, 0x0101, (IntPtr)0x0D, unchecked((IntPtr)(int)0xC01C0001));
    } else {           // 동기 키 입력 + 글자(WM_CHAR) 입력
      SendMessageTimeout(e, 0x0100, (IntPtr)0x0D, (IntPtr)0x001C0001, SMTO, 2000, out r);
      SendMessageTimeout(e, 0x0102, (IntPtr)0x0D, (IntPtr)0x001C0001, SMTO, 2000, out r);
      SendMessageTimeout(e, 0x0101, (IntPtr)0x0D, unchecked((IntPtr)(int)0xC01C0001), SMTO, 2000, out r);
    }
  }
}
"@
}
$script:BackgroundOnly = $false     # $true 면 창을 꺼내는 예전 방식으로는 절대 보내지 않음
$script:BackgroundSend = $true     # $false 로 바꾸면 예전처럼 창을 앞으로 꺼내서만 보냄
$script:LastSendMethod = ''        # 마지막으로 보낸 방법: 'bg'(창 안 꺼냄) / 'fg'(창 꺼냄)
$script:LastBgNote = ''            # 창 안 꺼내기를 못 쓴 이유 (예전 방식으로 넘어간 경우)

# 결과: OK(보내짐) / UNSURE(엔터 뒤 확인 못 함 → 다시 보내면 안 됨)
#       NO_EDIT, DRAFT, NO_SET, NOT_ENTERED = 아무것도 안 보내짐 → 예전 방식으로 보내도 됨
function Send-Background([IntPtr]$h, [string]$text, [string]$room, [int]$before) {
  $e = [KkBg]::FindEdit($h)
  if ($e -eq [IntPtr]::Zero) { return 'NO_EDIT' }
  $cur = [KkBg]::GetText($e)
  if ($null -eq $cur) { return 'NO_SET' }
  if (-not ($script:InputPlaceholders -contains ($cur -replace '\s', ''))) { return 'DRAFT' }   # 사람이 쓰던 글이 있으면 덮어쓰지 않음
  $want = ($text -replace '\s', '')
  $norm = ($text -replace "`r?`n", "`r`n")
  if (-not [KkBg]::SetText($e, $norm)) { return 'NO_SET' }
  Start-Sleep -Milliseconds 200
  $back = [KkBg]::GetText($e)
  if ($null -eq $back -or ($back -replace '\s', '') -ne $want) {
    [void][KkBg]::SetText($e, '')
    return 'NO_SET'
  }
  $script:BgEntered = $true   # 여기부터는 보내졌을 수 있음
  foreach ($mode in 0, 1) {
    [KkBg]::PressEnter($e, $mode)
    $script:LastBgNote = "엔터방식$mode"
    for ($i = 0; $i -lt 4; $i++) {
      Start-Sleep -Milliseconds 400
      $v = [KkBg]::GetText($e)
      if ($null -eq $v) { return 'UNSURE' }
      $v = ($v -replace '\s', '')
      if ($script:InputPlaceholders -contains $v) {
        # (11/30) 입력칸이 비었다고 방에 올라갔다는 보장은 없음(11/24~11/30 bg 11건 중 7건이 방에 안 올라갔는데 '보냄'으로 기록됨)
        # → 방 말풍선이 실제로 늘었는지 확인. 읽을 수 없으면 UNSURE(수동 확인), 안 늘었으면 NOT_POSTED(예전 방식으로 다시 시도)
        if ($before -lt 0) { return 'UNSURE' }
        for ($j = 0; $j -lt 6; $j++) {
          $now = Get-SentCount $room $text
          if ($now -gt $before) { return 'OK' }
          Start-Sleep -Milliseconds 800
        }
        return 'NOT_POSTED'
      }
      if ($v -ne $want) { return 'UNSURE' }
    }
    if ($before -ge 0) { $now = Get-SentCount $room $text; if ($now -gt $before) { return 'OK' } }
  }
  # 2.4초 동안 글이 그대로 → 엔터가 안 먹음. 혹시 방에 올라갔는지 한 번 보고, 아니면 지우고 예전 방식으로
  if ($before -ge 0) { $now = Get-SentCount $room $text; if ($now -gt $before) { return 'OK' } }
  [void][KkBg]::SetText($e, '')
  Start-Sleep -Milliseconds 200
  $left = [KkBg]::GetText($e)
  if ($null -eq $left -or -not ($script:InputPlaceholders -contains ($left -replace '\s', ''))) { return 'UNSURE' }
  return 'NOT_ENTERED'
}

# ---------- 메시지 보내기 ----------
# 성공하면 '' , 실패하면 이유 코드: NO_ROOM, TWO_ROOMS, NO_FOCUS, LOST_FOCUS, NOT_SENT, BUSY, PROTECTED, NOT_STA
# UNSURE = 엔터는 눌렀지만 보내졌는지 확인하지 못함 → 다시 보내면 안 됨(중복 위험), 카톡방에서 사람이 확인
$script:ProtectedRooms = @('세차방')

# 카톡 입력칸이 비어 있을 때 읽히는 안내 글 (카톡 26.x 는 빈 입력칸의 값이 '메시지 입력' 으로 읽힘)
$script:InputPlaceholders = @('', '메시지입력')

# 방 창에 보이는 말풍선 중 $text 와 똑같은(공백 무시) 것의 수. 못 읽으면 -1
# (카톡 26.x 는 말풍선을 UI Automation 으로 보여 주지 않아 대개 -1 → 입력칸으로만 확인)
# (보내기 전과 후의 수를 비교해서, 방금 보낸 글이 실제로 방에 올라갔는지 확인하는 데 씀)
function Get-SentCount([string]$room, [string]$text) {
  try {
    $m = Get-RoomMessages $room 10
    if ($null -eq $m -or @($m).Count -eq 0) { return -1 }   # 말풍선을 하나도 못 읽으면 비교할 수 없음
    $want = ($text -replace '\s', '')
    return @($m | Where-Object { ([string]$_.Text -replace '\s', '') -eq $want }).Count
  } catch { return -1 }
}

# 보내는 도중 앞으로 나온 창 이름을 적어 둠 (로그에 남겨 원인을 찾기 위해)
$script:FocusThief = ''
function Note-FocusThief {
  try {
    $fg = [KkWin]::GetForegroundWindow()
    $t = [KkWin]::Title($fg); $c = [KkWin]::Cls($fg)
    $pn = ''
    try { $p = Get-Process | Where-Object { $_.MainWindowHandle -eq $fg } | Select-Object -First 1; if ($p) { $pn = $p.ProcessName } } catch {}
    $script:FocusThief = ("'{0}' ({1}{2})" -f $t, $c, $(if ($pn) { ', ' + $pn } else { '' }))
  } catch {}
}

# (11/30) 크롬(IWS 등)이 카톡 창을 꺼낸 직후 다시 앞을 가져가는 경우(실패 70분 연속) → 두 번째 시도부터 앞에 있는 크롬 창을 잠깐 최소화하고, 보낸 뒤 원래대로 되돌림
$script:HiddenThief = [IntPtr]::Zero
function Hide-ChromeThief([IntPtr]$room) {
  try {
    $fg = [KkWin]::GetForegroundWindow()
    if ($fg -eq [IntPtr]::Zero -or $fg -eq $room) { return }
    $p = Get-Process | Where-Object { $_.MainWindowHandle -eq $fg } | Select-Object -First 1
    if ($p -and $p.ProcessName -eq 'chrome') {
      [void][KkWin]::ShowWindow($fg, 6)   # SW_MINIMIZE
      $script:HiddenThief = $fg
      Start-Sleep -Milliseconds 300
    }
  } catch {}
}

# 글자와 숫자만 비교해 같은 글인지 확인 (줄바꿈·기호·이모지는 입력칸에서 모양이 달라질 수 있음). 못 읽었으면 $false
function Test-SameLetters($got, [string]$want) {
  if ($null -eq $got) { return $false }
  $a = ([string]$got) -replace '[^\p{L}\p{Nd}]', ''
  $b = $want -replace '[^\p{L}\p{Nd}]', ''
  return ($b.Length -gt 0 -and $a -ceq $b)
}

function Send-KakaoMessage([string]$room, [string]$text) {
  if ([Threading.Thread]::CurrentThread.ApartmentState -ne 'STA') { return 'NOT_STA' }
  foreach ($p in $script:ProtectedRooms) { if (($room -replace '\s', '') -eq ($p -replace '\s', '')) { return 'PROTECTED' } }

  $lock = New-Object System.Threading.Mutex($false, 'Global\KakaoSendLock')
  $got = $false
  try { $got = $lock.WaitOne(60000) } catch [System.Threading.AbandonedMutexException] { $got = $true }
  if (-not $got) { $lock.Dispose(); return 'BUSY' }

  $oldClip = $null; $hadClip = $false
  $h = [IntPtr]::Zero; $prev = [IntPtr]::Zero; $wasMin = $false
  $entered = $false
  try {
    if ([KkWin]::CountRoom($room) -gt 1) { return 'TWO_ROOMS' }
    $h = [KkWin]::FindRoom($room)
    if ($h -eq [IntPtr]::Zero) { return 'NO_ROOM' }
    $prev = [KkWin]::GetForegroundWindow()
    $wasMin = [KkWin]::IsIconic($h)
    try { if ([System.Windows.Forms.Clipboard]::ContainsText()) { $oldClip = [System.Windows.Forms.Clipboard]::GetText(); $hadClip = $true } } catch {}

    # (11/13) 시간이 걸리는 화면 읽기(UI Automation)는 창을 앞으로 꺼내기 '전에' 끝냄.
    # 예전에는 창을 꺼낸 뒤 몇 초 동안 읽는 사이에 다른 창이 앞으로 나와 '보내는 도중 다른 창이 앞으로 나옴'이 반복됐음.
    if ($wasMin) { [void][KkWin]::ShowWindow($h, 4); Start-Sleep -Milliseconds 400 }   # 최소화돼 있으면 활성화 없이 펼쳐서 읽기
    $before = Get-SentCount $room $text   # 보내기 전 방에 같은 글이 몇 개 보이는지 (못 읽으면 -1)

    # (11/16) 먼저 창을 앞으로 꺼내지 않고 보내 봄. 아무것도 안 보내진 경우에만 아래 예전 방식으로
    $script:LastSendMethod = ''; $script:LastBgNote = ''; $script:UnsureWhy = ''
    if ($script:BackgroundSend) {
      $bg = 'NO_EDIT'
      $script:BgEntered = $false
      try { $bg = Send-Background $h $text $room $before } catch { $bg = $(if ($script:BgEntered) { 'UNSURE' } else { 'ERROR' }); $script:LastBgNote = 'ERROR ' + $_.Exception.Message }
      if ($bg -eq 'OK') { $script:LastSendMethod = 'bg'; return '' }
      if ($bg -eq 'UNSURE') { $script:LastSendMethod = 'bg'; $entered = $true; return 'UNSURE' }
      if ($bg -ne 'ERROR') { $script:LastBgNote = $bg }
    }
    if ($script:BackgroundOnly) { return 'BG_FAILED' }   # 일일보고처럼 창을 꺼내면 안 되는 전송: 못 보냈으면 나중에 다시
    $script:LastSendMethod = 'fg'
    # (11/30) Ctrl+A·Ctrl+V 를 키보드로 누르면, 그 순간 크롬이 앞으로 나올 때 글이 시트에 붙음(11/28 작업현황 A1~A4)
    # → 붙여넣기는 카톡 입력칸에 직접 보냄. 입력칸을 못 찾으면 보내지 않음
    $edit = [KkBg]::FindEdit($h)
    if ($edit -eq [IntPtr]::Zero) { return 'NO_EDIT' }
    $box = Get-InputBox $h
    [System.Windows.Forms.Clipboard]::SetText($text)

    # 창을 앞으로 꺼낸 뒤에는 곧바로 클릭·붙여넣기. 중간에 다른 창이 앞으로 나오면 엔터 전에 멈추고 최대 3번까지 다시 시도
    $script:FocusThief = ''
    $ready = $false; $pasted = $false; $failCode = 'LOST_FOCUS'
    for ($try = 0; $try -lt 3 -and -not $ready; $try++) {
      if ($try -gt 0) { Start-Sleep -Milliseconds 800; Hide-ChromeThief $h }
      $failCode = 'LOST_FOCUS'
      if (-not [KkWin]::Activate($h)) { Note-FocusThief; continue }
      if ($box) { [KkWin]::ClickAt($box.X, $box.Y) } else { [KkWin]::ClickInputArea($h) }
      Start-Sleep -Milliseconds 150
      if ([KkWin]::GetForegroundWindow() -ne $h) { Note-FocusThief; continue }
      # (12/2) 11/30 의 '입력칸에 직접 붙여넣기(WM_PASTE)'는 글만 들어가고 카톡이 입력으로 인식하지 않아(글씨 회색, 전송 버튼 비활성) 12/1부터 계속 UNSURE.
      # → 키보드 Ctrl+A / Ctrl+V 로 되돌림. 대신 11/28 사고(글이 시트에 붙음) 방지로, 누르기 직전마다 '방 창이 맨 앞 + 커서가 입력칸'을 확인
      if (-not [KkBg]::HasCaret($h, $edit)) { $failCode = 'NO_CARET'; continue }
      if ([KkWin]::GetForegroundWindow() -ne $h) { Note-FocusThief; continue }
      $pasted = $true
      [KkWin]::CtrlKey(0x41)   # Ctrl+A (입력칸에 남은 글자 덮어쓰기)
      Start-Sleep -Milliseconds 80
      if ([KkWin]::GetForegroundWindow() -ne $h -or -not [KkBg]::HasCaret($h, $edit)) { Note-FocusThief; continue }   # 두 키 사이에 창이 바뀌면 Ctrl+V 는 누르지 않음
      [KkWin]::CtrlKey(0x56)   # Ctrl+V
      Start-Sleep -Milliseconds 300
      if (-not (Test-SameLetters ([KkBg]::GetText($edit)) $text)) { $failCode = 'NOT_PASTED'; continue }   # 입력칸에 이 글이 들어간 것을 확인해야 엔터
      if ([KkWin]::GetForegroundWindow() -ne $h) { Note-FocusThief; continue }
      if (-not [KkBg]::HasCaret($h, $edit)) { $failCode = 'NO_CARET'; continue }   # 커서가 입력칸에 있어야 엔터가 거기로 감
      $ready = $true
    }
    if (-not $ready) {
      # 넣어 둔 글이 남아 있으면 지움 (사람이 모르고 보내면 다음 회차 알림과 겹침)
      if ($pasted -and (Test-SameLetters ([KkBg]::GetText($edit)) $text)) { [void][KkBg]::SetText($edit, '') }
      return $failCode
    }
    $entered = $true          # 여기부터는 실제로 보내졌을 수 있음 → 오류가 나도 다시 보내지 않게 UNSURE
    [KkWin]::Enter()

    # 보내졌는지 확인 (11/13 Codex 검토 반영)
    #  1) 입력칸을 읽을 수 있으면 약 3초 동안 봄: 입력칸이 비면 보내짐
    #  2) 그 외(입력칸을 못 읽음 / 글이 3초 내내 남아 있음 / 글이 다르게 바뀜)에는 방의 말풍선을 읽어서
    #     보내기 전보다 같은 글이 늘었으면 보내짐, 글이 입력칸에 그대로 남아 있고 방에도 안 늘었으면 안 보내짐(NOT_SENT),
    #     그 밖에는 확실하지 않음(UNSURE) → 다시 보내지 않고 사람이 확인
    $stillInBox = $false; $lastV = '(읽지 못함)'
    if ($box -and $box.HasValue -and $text.Trim()) {
      $want = ($text -replace '\s', '')
      $stillInBox = $true
      for ($i = 0; $i -lt 4; $i++) {
        Start-Sleep -Milliseconds 750
        $after = Get-InputBox $h
        if (-not $after -or -not $after.HasValue) { $stillInBox = $false; break }
        $v = ([string]$after.Value -replace '\s', ''); $lastV = $(if ($v.Length -gt 12) { $v.Substring(0, 12) + '…' } else { "'$v'" })
        if ($script:InputPlaceholders -contains $v) { return '' }   # 입력칸이 비었음(안내 글만 보임) = 보내짐
        if ($v -ne $want) { $stillInBox = $false; break }
      }
    } else {
      Start-Sleep -Milliseconds 1500
    }
    if ($before -lt 0) { $script:UnsureWhy = "말풍선 못 읽음, 입력칸 마지막 값 $lastV, 입력칸 읽기=$([bool]($box -and $box.HasValue))"; return 'UNSURE' }   # 방 말풍선을 못 읽어서 비교할 수 없음
    for ($i = 0; $i -lt 3; $i++) {
      $now = Get-SentCount $room $text
      if ($now -gt $before) { return '' }
      if ($i -lt 2) { Start-Sleep -Milliseconds 1000 }
    }
    if ($stillInBox -and $now -ge 0 -and $now -eq $before) { return 'NOT_SENT' }   # 보낸 뒤 읽기가 실패(-1)하면 NOT_SENT 로 보지 않음
    $script:UnsureWhy = "방 말풍선 안 늘어남(전 $before → 후 $now), 입력칸 마지막 값 $lastV, 글 남음=$stillInBox"
    return 'UNSURE'
  } catch {
    if ($entered) { return 'UNSURE' }   # 엔터 뒤에 난 오류: 보냈을 수 있으니 다시 보내지 않음
    throw
  } finally {
    try { if ($hadClip) { [System.Windows.Forms.Clipboard]::SetText($oldClip) } else { [System.Windows.Forms.Clipboard]::Clear() } } catch {}
    if ($wasMin -and $h -ne [IntPtr]::Zero) { [void][KkWin]::ShowWindow($h, 7) }   # 다시 최소화 (활성화 없이)
    if ($script:HiddenThief -ne [IntPtr]::Zero) { try { [void][KkWin]::ShowWindow($script:HiddenThief, 9) } catch {}; $script:HiddenThief = [IntPtr]::Zero }   # 최소화한 크롬 되돌림 (SW_RESTORE)
    [KkWin]::Restore($prev)
    try { $lock.ReleaseMutex() } catch {}
    $lock.Dispose()
  }
}

function Describe-SendError([string]$code, [string]$room) {
  switch ($code) {
    'NO_ROOM'    { return "'$room' 창을 못 찾음 - 카톡에서 그 방을 더블클릭해 별도 창으로 열어두세요" }
    'TWO_ROOMS'  { return "'$room' 창이 2개 열려 있음 - 하나만 남겨 주세요" }
    'NO_FOCUS'   { return "'$room' 창을 앞으로 가져오지 못함" }
    'LOST_FOCUS' { return ("보내는 도중 다른 창이 앞으로 나옴 (보내지 않음)" + $(if ($script:FocusThief) { " - 앞에 나온 창: $($script:FocusThief)" } else { '' })) }
    'NOT_SENT'   { return "엔터를 눌렀지만 입력칸에 글이 그대로 있고 방에도 안 올라감 (안 보내짐)" }
    'NO_EDIT'    { return "'$room' 창의 입력칸을 못 찾음 (보내지 않음)" }
    'NOT_PASTED' { return "카톡 입력칸에 글이 들어간 것을 확인하지 못함 (보내지 않음)" }
    'NO_CARET'   { return "커서가 카톡 입력칸에 없음 (보내지 않음)" }
    'UNSURE'     { return "엔터는 눌렀지만 보내졌는지 확인하지 못함" }
    'BUSY'       { return "다른 프로그램이 카톡 전송 중 (1분 대기 초과)" }
    'PROTECTED'  { return "'$room' 은 보호된 방이라 보내지 않음" }
    'NOT_STA'    { return "powershell 을 -Sta 로 실행해야 함" }
    default      { return $code }
  }
}
