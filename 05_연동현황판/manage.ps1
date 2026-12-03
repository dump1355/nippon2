param([string]$Action = 'check')
# 연동 현황 전송 관리: install(자동시작 등록 + 시작) / stop(끄기 + 자동시작 해제)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Startup = [Environment]::GetFolderPath('Startup')
$Link = Join-Path $Startup '연동현황전송_시작.vbs'
$Vbs = Join-Path $Here '시작.vbs'

function Get-SenderProcs {
  $out = @()
  try { $procs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction Stop } catch { return $out }
  foreach ($p in $procs) {
    if ($p.ProcessId -eq $PID -or -not $p.CommandLine) { continue }
    if ($p.CommandLine.IndexOf('status_send.ps1', [StringComparison]::OrdinalIgnoreCase) -ge 0) { $out += $p }
  }
  return $out
}

function Stop-Sender {
  foreach ($p in (Get-SenderProcs)) { Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Action -eq 'install') {
  . (Join-Path $Here 'config.ps1')
  if (-not $Config.Url -or $Config.Url -notmatch '^https://script\.google\.com/') {
    Write-Host 'config.ps1 의 Url 이 비어 있습니다. README.md 의 순서대로 Apps Script 웹 앱 주소를 먼저 넣어 주세요.'
    exit 1
  }
  Stop-Sender
  $body = 'CreateObject("WScript.Shell").Run """' + $Vbs + '""", 0, False'
  [IO.File]::WriteAllText($Link, $body, [Text.Encoding]::Unicode)
  Start-Process wscript.exe -ArgumentList ('"' + $Vbs + '"')
  Start-Sleep -Seconds 5
  $n = @(Get-SenderProcs).Count
  if ($n -ge 1) { Write-Host '설치 완료. 현황 전송이 시작됐고, PC를 켤 때마다 자동으로 시작됩니다.' }
  else { Write-Host '시작을 확인하지 못했습니다. 2_점검.bat 을 실행해 오류 내용을 확인해 주세요.' }
}
elseif ($Action -eq 'stop') {
  Stop-Sender
  if (Test-Path -LiteralPath $Link) { Remove-Item -LiteralPath $Link -Force }
  Write-Host '현황 전송을 껐고 자동시작도 해제했습니다. 다른 연동프로그램에는 영향이 없습니다.'
}
else {
  $n = @(Get-SenderProcs).Count
  Write-Host ("현황 전송 프로그램: {0}개 실행 중" -f $n)
  Write-Host ("자동시작 등록: {0}" -f (Test-Path -LiteralPath $Link))
}
