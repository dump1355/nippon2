# IWS 전용 창: 새 크롬 창으로 IWS를 열고 바로 최소화합니다. (이미 IWS 창이 있으면 새로 열지 않음)
$ErrorActionPreference='Stop'
Add-Type @"
using System;using System.Text;using System.Runtime.InteropServices;using System.Collections.Generic;
public class WW{
[DllImport("user32.dll")]static extern bool EnumWindows(EP p,IntPtr l);
[DllImport("user32.dll")]static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]static extern int GetClassName(IntPtr h,StringBuilder s,int n);
[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);
delegate bool EP(IntPtr h,IntPtr l);
public static List<string> L(){var r=new List<string>();EnumWindows((h,l)=>{var c=new StringBuilder(100);GetClassName(h,c,100);if(c.ToString()=="Chrome_WidgetWin_1"){var t=new StringBuilder(300);GetWindowText(h,t,300);if(t.Length>0)r.Add(h.ToInt64()+"|"+t);}return true;},IntPtr.Zero);return r;}}
"@
function Get-Iws { [WW]::L() | ?{ $_ -match 'IWS' } }
if (Get-Iws) { "이미 IWS 창이 있음 - 최소화만 합니다"; Get-Iws | %{ [WW]::ShowWindow([IntPtr][int64]($_.Split('|')[0]),6) | Out-Null }; exit }
$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$before = [WW]::L() | %{ $_.Split('|')[0] }
Start-Process $chrome -ArgumentList '--new-window','https://iws.bmw.co.kr/'
for ($i=0;$i -lt 30;$i++){ Start-Sleep 1
  $new = [WW]::L() | ?{ $before -notcontains $_.Split('|')[0] }
  if ($new) { Start-Sleep 4; $new | %{ [WW]::ShowWindow([IntPtr][int64]($_.Split('|')[0]),6) | Out-Null }; "IWS 창을 열고 최소화했습니다"; exit } }
"새 창을 찾지 못했습니다 (수동 확인)"