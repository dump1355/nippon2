# Saves the Apps Script code copied to the clipboard, with keys/tokens/IDs/URLs masked. (ASCII only for PowerShell 5.1)
param([string]$InFile)
$ErrorActionPreference = 'Stop'
if ($InFile) { $t = [IO.File]::ReadAllText($InFile) } else { $t = Get-Clipboard -Raw }
if (-not $t -or $t -notmatch 'function\s+sync2_' -or $t -notmatch 'function\s+doPost') {
  Write-Host 'NOT SAVED: clipboard is not the map Apps Script code. Click the code, Ctrl+A, Ctrl+C, then run again.'
  exit 1
}
$t = [regex]::Replace($t, 'https?://[^\s''"`]+', '[MASKED_URL]')
$t = [regex]::Replace($t, '(?i)(\b\w*(?:key|token|secret|pass|pw)\w*\b\s*(?:[:=]|[!=]==?)\s*)([''"`])[^''"`]*\2', '$1$2[MASKED]$2')
$t = [regex]::Replace($t, '([''"`])[A-Za-z0-9_\-]{14,}\1', '$1[MASKED]$1')
$name = 'apps_script_map.txt'
if ($InFile) { $name = 'apps_script_selftest.txt' }
$out = Join-Path $PSScriptRoot $name
[IO.File]::WriteAllText($out, $t, (New-Object Text.UTF8Encoding($true)))
if (-not $InFile) { Set-Clipboard -Value ' ' }
Write-Host ('SAVED ' + $name + ' lines=' + ($t -split "`n").Count + ' masked=' + [regex]::Matches($t, '\[MASKED').Count)
