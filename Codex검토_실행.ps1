# Codex 로 클로드프로젝트 전체를 읽기 전용으로 검토하고 결과를 Codex검토결과.md 에 저장
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$Out  = Join-Path $Here 'Codex검토결과.md'
$Prompt = Join-Path $Here 'Codex검토_요청.txt'
$codex = Get-Command codex -ErrorAction SilentlyContinue
if (-not $codex) {
  foreach ($c in @("$env:APPDATA\npm\codex.cmd", "$env:LOCALAPPDATA\Programs\codex\codex.exe", "$env:USERPROFILE\.codex\bin\codex.exe")) { if (Test-Path $c) { $codex = $c; break } }
}
if (-not $codex) {
  Write-Host 'Codex 명령어(codex)를 찾지 못했습니다.'
  Write-Host 'Codex 앱을 쓰신다면: Codex 앱에서 이 폴더(클로드프로젝트)를 열고, Codex검토_요청.txt 내용을 붙여넣어 주세요.'
  Write-Host '검토 결과를 이 폴더에 Codex검토결과.md 로 저장해 주시면 Claude 가 반영합니다.'
  Read-Host '엔터를 누르면 닫힘'; exit 1
}
Write-Host "Codex 검토 시작 (몇 분 걸릴 수 있음)..."
Get-Content -Raw -Encoding UTF8 $Prompt | & $codex exec --skip-git-repo-check --sandbox read-only -C $Here --output-last-message $Out -
if (Test-Path $Out) { Write-Host "완료: $Out" } else { Write-Host '결과 파일이 만들어지지 않았습니다. 위 메시지를 확인해 주세요.' }
Read-Host '엔터를 누르면 닫힘'
