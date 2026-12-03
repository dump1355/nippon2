# 일일보고 전송 (dms_refresh.py 가 부릅니다) - 강기목님 카톡방에 창을 꺼내지 않고 보냄
# 창을 앞으로 꺼내는 예전 방식은 쓰지 않음 (다른 창에 글이 붙여넣어지는 사고 방지). 못 보내면 결과 파일에 이유를 남기고 끝냄.
param([string]$ReportFile, [string]$Room = '강기목', [string]$ResultFile = '', [switch]$DryRun)
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $ResultFile) { $ResultFile = Join-Path (Split-Path -Parent $ReportFile) 'daily_send_result.txt' }
function Done([string]$code, [string]$msg, [int]$exit) {
  [IO.File]::WriteAllText($ResultFile, ($code + '|' + $msg), (New-Object Text.UTF8Encoding($false)))
  Write-Host ($code + ' ' + $msg)
  exit $exit
}
try {
  $Old = Join-Path $Here '..\01_세차방감시'
  . (Join-Path $Old 'config.ps1')
  . (Join-Path $Old 'lib\Common.ps1')
  . (Join-Path $Old 'lib\KakaoUi.ps1')
  $rep = [IO.File]::ReadAllText($ReportFile, [Text.Encoding]::UTF8) | ConvertFrom-Json
  $script:BackgroundOnly = $true
  $text = ([string]$rep.text) -replace "`r?`n", "`n"
  $plain = ([string]$rep.text_plain) -replace "`r?`n", "`n"
  if (-not $text.Trim()) { Done 'FAIL' '보고 내용이 비어 있음' 1 }
  if ($DryRun) { Write-Host $text; Done 'DRYRUN' '보내지 않음' 0 }
  $h = [KkWin]::FindRoom($Room)
  if ($h -eq [IntPtr]::Zero) { Done 'FAIL' "'$Room' 창을 못 찾음 (카톡에서 그 방을 더블클릭해 별도 창으로 열어 두세요)" 1 }
  $variants = @($text, $text, $plain, $plain)
  $last = ''
  for ($i = 0; $i -lt $variants.Count; $i++) {
    if ($i -gt 0) { Start-Sleep -Seconds 15 }
    $r = Send-KakaoMessage $Room $variants[$i]
    if ($r -eq '') { Done 'OK' ($(if ($i -ge 2) { '글머리 이모지를 뺀 글로 보냄' } else { '보냄' })) 0 }
    $last = $r
    if ($r -eq 'UNSURE') { Done 'UNSURE' '엔터 뒤 확인을 못 해 다시 보내지 않음 - 강기목님 방에 올라갔는지 직접 확인 필요' 0 }
    if ($r -in @('PROTECTED', 'NOT_STA', 'TWO_ROOMS')) { break }
  }
  Done 'FAIL' ("못 보냄: " + (Describe-SendError $last $Room) + " [$last] " + $script:LastBgNote) 1
} catch {
  Done 'FAIL' ('오류: ' + $_.Exception.Message) 1
}
