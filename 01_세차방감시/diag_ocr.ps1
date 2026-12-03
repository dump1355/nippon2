# 세차방 창 글자 인식(OCR) 시험 — 읽기만 함 (클릭·키 입력·창 이동·최소화 없음)
# 카톡 26.x 는 메시지를 UI Automation 으로 보여 주지 않아서, 창 화면을 그림으로 떠서 윈도우 내장 OCR 로 읽어 봅니다.
# 결과: 이 폴더의 진단결과_OCR.txt, 진단_세차방.png (떠 낸 그림)
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
. (Join-Path $Here 'lib\WashLogic.ps1')
Add-Type -AssemblyName System.Drawing
$C = $Config
$out = New-Object System.Collections.Generic.List[string]
function W([string]$s) { $out.Add($s); Write-Host $s }
W ("시험 시각: " + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))

if (-not ('KkCap' -as [type])) {
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Runtime.InteropServices;
public static class KkCap {
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);
  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
  // 창이 다른 창 뒤에 가려져 있어도 창 내용만 그림으로 뜸 (화면을 건드리지 않음)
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

$h = [KkWin]::FindRoom($C.WashRoom)
if ($h -eq [IntPtr]::Zero) { W '세차방 창 못 찾음'; }
else {
  W ("세차방 창: 찾음, 최소화: {0}" -f [KkWin]::IsIconic($h))
  $bmp = [KkCap]::Capture($h)
  if (-not $bmp) { W '창 그림을 뜨지 못함' }
  else {
    $png = Join-Path $Here '진단_세차방.png'
    # 글자가 작아서 2배로 키워 인식
    $big = New-Object System.Drawing.Bitmap ($bmp.Width * 2), ($bmp.Height * 2)
    $g = [System.Drawing.Graphics]::FromImage($big); $g.InterpolationMode = 'HighQualityBicubic'; $g.DrawImage($bmp, 0, 0, $big.Width, $big.Height); $g.Dispose()
    $bmp.Save($png, [System.Drawing.Imaging.ImageFormat]::Png)
    $tmp = Join-Path $env:TEMP 'kk_ocr_big.png'
    $big.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png); $big.Dispose(); $bmp.Dispose()
    W "창 그림 저장: $png"
    try {
      Add-Type -AssemblyName System.Runtime.WindowsRuntime
      $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]
      $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics, ContentType = WindowsRuntime]
      $null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]
      $null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]
      $asTaskG = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
      function Await($op, [type]$t) { $task = $asTaskG.MakeGenericMethod($t).Invoke($null, @($op)); [void]$task.Wait(20000); $task.Result }
      $langs = @([Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages | ForEach-Object { $_.LanguageTag })
      W ("OCR 언어: " + ($langs -join ', '))
      $eng = $null
      if ($langs -contains 'ko' -or ($langs | Where-Object { $_ -like 'ko*' })) { $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage((New-Object Windows.Globalization.Language 'ko')) }
      if (-not $eng) { $eng = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
      if (-not $eng) { W 'OCR 엔진을 만들지 못함 (한국어 OCR 언어팩 필요할 수 있음)' }
      else {
        W ("OCR 엔진 언어: " + $eng.RecognizerLanguage.LanguageTag)
        $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($tmp)) ([Windows.Storage.StorageFile])
        $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
        $dec = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
        $sb = Await ($dec.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
        $res = Await ($eng.RecognizeAsync($sb)) ([Windows.Media.Ocr.OcrResult])
        $stream.Dispose()
        W '--- 인식한 줄 ---'
        $all = @()
        foreach ($ln in $res.Lines) { W ('  ' + $ln.Text); $all += $ln.Text }
        W '--- 찾은 차량번호 ---'
        $plates = @(); foreach ($t in $all) { foreach ($p in (Get-FullPlates $t)) { if ($plates -notcontains $p) { $plates += $p } } }
        foreach ($t in $all) { foreach ($p in (Get-FullPlates ($t -replace '\s', ''))) { if ($plates -notcontains $p) { $plates += $p } } }
        if ($plates.Count) { W ('  ' + ($plates -join ', ')) } else { W '  없음' }
      }
    } catch { W "OCR 오류: $($_.Exception.Message)" }
    Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
  }
}
$res2 = Join-Path $Here '진단결과_OCR.txt'
[IO.File]::WriteAllLines($res2, $out, (New-Object Text.UTF8Encoding($true)))
Write-Host ''
Write-Host "저장했습니다: $res2"
