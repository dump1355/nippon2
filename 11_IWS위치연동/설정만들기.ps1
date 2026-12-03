# 06_가정산갱신\config.json 의 SA 웹 앱 주소·토큰으로 확장 프로그램 설정(extension\config.js)을 만듭니다.
# 화면에는 주소·토큰을 출력하지 않습니다.
$ErrorActionPreference = 'Stop'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path (Split-Path -Parent $here) '06_가정산갱신\config.json'
$cfg = Get-Content -LiteralPath $src -Raw -Encoding UTF8 | ConvertFrom-Json
if (-not $cfg.sa_web_app_url -or -not $cfg.sa_token) { throw '06 config.json 에 sa_web_app_url / sa_token 이 없습니다.' }
$obj = [ordered]@{ url = [string]$cfg.sa_web_app_url; token = [string]$cfg.sa_token }
$text = 'self.IWSLINK_CONFIG = ' + ($obj | ConvertTo-Json -Compress) + ';'
[IO.File]::WriteAllText((Join-Path $here 'extension\config.js'), $text, (New-Object Text.UTF8Encoding($false)))
'설정 파일을 만들었습니다: extension\config.js'
