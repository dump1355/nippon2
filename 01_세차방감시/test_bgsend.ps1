# 창을 앞으로 꺼내지 않고 보내기 시험 (11/16)
# 사용자가 고른 시험용 방(예: 나와의 채팅)에 시험 글 1개를 보냅니다. 세차방·작업진행방에는 보내지 않습니다.
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\KakaoUi.ps1')
$C = $Config
Write-Host ''
Write-Host '시험 글을 보낼 카톡 방 이름을 정확히 입력하세요 (예: 나와의 채팅 방의 창 제목 = 내 이름).'
Write-Host '그 방은 카톡에서 더블클릭해 별도 창으로 열어 두어야 합니다.'
$room = (Read-Host '방 이름').Trim()
$block = @($C.WashRoom, $C.IpgoRoom, '세차방', '계양 B/P 작업진행방') | ForEach-Object { ([string]$_) -replace '\s', '' }
if (-not $room) { Write-Host '방 이름이 비었습니다. 끝냅니다.'; exit 1 }
if ($block -contains ($room -replace '\s', '')) { Write-Host '업무 방에는 시험 글을 보내지 않습니다. 다른 방을 입력해 주세요.'; exit 1 }
$h = [KkWin]::FindRoom($room)
if ($h -eq [IntPtr]::Zero) { Write-Host "'$room' 창을 못 찾음 - 카톡에서 그 방을 더블클릭해 별도 창으로 열어 두세요."; exit 1 }

Write-Host ''
Write-Host '5초 뒤 보냅니다. 그 사이에 크롬(IWS) 창을 클릭해서 맨 앞에 두세요. (창을 안 꺼내고 보내지는지 보는 시험)'
Start-Sleep -Seconds 5
$fg = [KkWin]::GetForegroundWindow()
$fgDesc = "'" + [KkWin]::Title($fg) + "' [" + [KkWin]::Cls($fg) + "]"
$text = '[알림 시험] 창을 앞으로 꺼내지 않고 보내기 시험 ' + (Get-Date -Format 'HH:mm:ss')
$r = Send-KakaoMessage $room $text
$res = if ($r -eq '') { '보내짐' } else { Describe-SendError $r $room }
$how = switch ($script:LastSendMethod) { 'bg' { '창 안 꺼내고 보냄 (새 방식)' } 'fg' { "창 꺼내서 보냄 (예전 방식) - 새 방식을 못 쓴 이유: $($script:LastBgNote)" } default { '-' } }
$lines = @(
  ('시험 시각: ' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss')),
  ('보낼 때 맨 앞 창: ' + $fgDesc),
  ('방: ' + $room),
  ('결과: ' + $res),
  ('방법: ' + $how)
)
Write-Host ''
$lines | ForEach-Object { Write-Host $_ }
[IO.File]::WriteAllLines((Join-Path $Here '시험결과_창안꺼내고보내기.txt'), $lines, (New-Object Text.UTF8Encoding($true)))
Write-Host ''
Write-Host '카톡 그 방에 시험 글이 한 번만 올라갔는지 확인해 주세요.'
