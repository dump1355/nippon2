# Find recent Claude/Anthropic log files and copy them next to this script (_logs\found)
$ErrorActionPreference = 'SilentlyContinue'
$dst = Join-Path $PSScriptRoot '_logs\found'
New-Item -ItemType Directory -Force -Path $dst | Out-Null
$since = (Get-Date).AddDays(-14)
$roots = @($env:LOCALAPPDATA, $env:APPDATA, (Join-Path $env:USERPROFILE '.claude'), $env:TEMP)
$out = @()
foreach ($r in $roots) {
  if (-not (Test-Path $r)) { continue }
  Get-ChildItem -Path $r -Recurse -File -Include *.log,*.txt,*.jsonl -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match '(?i)claude|anthropic' -and $_.LastWriteTime -gt $since -and $_.FullName -notmatch '(?i)\\Cache\\|\\Code Cache\\|GPUCache' } |
    ForEach-Object {
      $out += ('{0} | {1:yyyy-MM-dd HH:mm} | {2}' -f $_.FullName, $_.LastWriteTime, $_.Length)
      if ($_.Length -lt 30MB) {
        $name = ($_.Directory.Name + '__' + $_.Name)
        Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $dst $name) -Force
      }
    }
}
$out | Sort-Object | Set-Content -Path (Join-Path $PSScriptRoot '_logs\found_list.txt') -Encoding UTF8
Write-Host ('Found ' + $out.Count + ' files')
