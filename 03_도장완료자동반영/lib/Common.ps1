# 공통 도구: 로그, 하트비트, 안전한 JSON 저장, 하나만 실행, 옛 프로그램 정리
# Windows PowerShell 5.1 기준 (설치 필요 없음)

function Initialize-App([string]$Name, [string]$DataDir, [string]$LogName) {
  if (-not (Test-Path $DataDir)) { New-Item -ItemType Directory -Path $DataDir -Force | Out-Null }
  $script:AppName  = $Name
  $script:DataDir  = $DataDir
  $script:LogFile  = Join-Path $DataDir $LogName
  $script:BeatFile = Join-Path $DataDir ("heartbeat_{0}.txt" -f $Name)
}

# 로그 1MB 넘으면 log_YYYYMMDD-HHmm.txt 로 옮기고 새로 시작 (예약 점검이 읽는 줄 형식은 그대로)
function Rotate-Log {
  try {
    $fi = Get-Item -LiteralPath $script:LogFile -ErrorAction Stop
    if ($fi.Length -gt 1MB) {
      $arc = Join-Path $script:DataDir ("{0}_{1}{2}" -f [IO.Path]::GetFileNameWithoutExtension($fi.Name), (Get-Date -Format 'yyyyMMdd-HHmm'), $fi.Extension)
      Move-Item -LiteralPath $fi.FullName -Destination $arc -Force
    }
  } catch {}
}

function Log([string]$msg) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $msg
  Write-Host $line
  for ($t = 0; $t -lt 5; $t++) {
    try { Add-Content -LiteralPath $script:LogFile -Value $line -Encoding UTF8 -ErrorAction Stop; break }
    catch { Start-Sleep -Milliseconds 200 }
  }
  if ((Get-Random -Maximum 200) -eq 0) { Rotate-Log }
}

# 하트비트: "시각|단계|PID"  — 워치독이 이걸 보고 멈춤을 판단
function Beat([string]$stage) {
  $s = "{0}|{1}|{2}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $stage, $PID
  try { [IO.File]::WriteAllText($script:BeatFile, $s, (New-Object Text.UTF8Encoding($false))) } catch {}
}

function Read-Beat([string]$file) {
  if (-not (Test-Path -LiteralPath $file)) { return $null }
  # 쓰는 순간에 읽으면 빈 파일로 보일 수 있어 3번까지 다시 읽음 (11/13: 한 번 못 읽어 멀쩡한 프로그램을 재시작한 일)
  for ($i = 0; $i -lt 3; $i++) {
    try {
      $parts = ([IO.File]::ReadAllText($file)).Trim() -split '\|'
      return [pscustomobject]@{
        Time  = [datetime]::ParseExact($parts[0], 'yyyy-MM-dd HH:mm:ss', $null)
        Stage = $parts[1]
        Pid   = [int]$parts[2]
      }
    } catch { Start-Sleep -Milliseconds 300 }
  }
  return $null
}

# JSON 읽기: 파일이 깨졌으면 .broken 으로 옮겨두고 빈 값으로 시작 (프로그램이 죽지 않게)
function Read-JsonFile([string]$path, $default) {
  if (-not (Test-Path -LiteralPath $path)) { return $default }
  try {
    $raw = [IO.File]::ReadAllText($path)
    if (-not $raw.Trim()) { return $default }
    return ($raw | ConvertFrom-Json)
  } catch {
    try { Move-Item -LiteralPath $path -Destination ($path + '.broken-' + (Get-Date -Format 'MMddHHmmss')) -Force } catch {}
    Log "기록 파일이 깨져 있어 새로 시작: $(Split-Path $path -Leaf)"
    return $default
  }
}

# JSON 저장: 임시 파일에 쓴 뒤 교체 (쓰다 끊겨도 원본이 깨지지 않음)
function Write-JsonFile([string]$path, $obj, [int]$depth = 6) {
  $tmp = $path + '.tmp'
  $json = ConvertTo-Json -InputObject $obj -Depth $depth -Compress
  [IO.File]::WriteAllText($tmp, $json, (New-Object Text.UTF8Encoding($false)))
  for ($t = 0; $t -lt 5; $t++) {
    try {
      if (Test-Path -LiteralPath $path) { [IO.File]::Replace($tmp, $path, $null) }
      else { [IO.File]::Move($tmp, $path) }
      return
    } catch {
      # OneDrive 동기화가 잠깐 파일을 잡고 있을 수 있음 → 잠시 뒤 다시
      Start-Sleep -Milliseconds 300
    }
  }
  Copy-Item -LiteralPath $tmp -Destination $path -Force
  Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
}

function ConvertTo-Hashtable($obj) {
  $h = @{}
  if ($null -eq $obj) { return $h }
  foreach ($p in $obj.PSObject.Properties) { $h[$p.Name] = $p.Value }
  return $h
}

# 같은 프로그램은 하나만 (이름 붙은 잠금). 못 얻으면 $null
function Get-SingleInstance([string]$name, [int]$waitMs = 3000) {
  $m = New-Object System.Threading.Mutex($false, "Global\$name")
  $got = $false
  try { $got = $m.WaitOne($waitMs) } catch [System.Threading.AbandonedMutexException] { $got = $true }
  if ($got) { return $m }
  $m.Dispose()
  return $null
}

# 실행 중인 powershell 중에서 스크립트 파일 이름이 정확히 맞는 것 (경로 끝 비교)
function Get-ScriptProcesses([string[]]$leafNames) {
  $out = @()
  try {
    $procs = Get-CimInstance Win32_Process -Filter "Name='powershell.exe' OR Name='pwsh.exe'" -ErrorAction Stop
  } catch { return $out }
  foreach ($p in $procs) {
    if ($p.ProcessId -eq $PID -or -not $p.CommandLine) { continue }
    foreach ($leaf in $leafNames) {
      $pat = '[\\/"\s]' + [regex]::Escape($leaf) + '("|\s|$)'
      if ($p.CommandLine -match $pat) { $out += $p; break }
    }
  }
  return $out
}

function Stop-ScriptProcesses([string[]]$leafNames, [string]$why) {
  foreach ($p in (Get-ScriptProcesses $leafNames)) {
    try {
      Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
      Log "$why 종료: PID $($p.ProcessId) $([regex]::Match($p.CommandLine, '[^\\/"]+\.ps1').Value)"
    } catch {}
  }
}

# 이 폴더($folder)에 있는 스크립트만 끄기. 01·03 이 같은 이름(guard.ps1)을 써서, 이름만으로 끄면 다른 폴더 워치독까지 꺼짐 (11/13)
function Stop-ScriptProcessesIn([string[]]$leafNames, [string]$folder, [string]$why) {
  $f = ([string]$folder).TrimEnd('\').ToLowerInvariant() + '\'
  foreach ($p in (Get-ScriptProcesses $leafNames)) {
    if (-not ([string]$p.CommandLine).ToLowerInvariant().Contains($f)) { continue }
    try {
      Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop
      Log "$why 종료: PID $($p.ProcessId) $([regex]::Match($p.CommandLine, '[^\\/"]+\.ps1').Value)"
    } catch {}
  }
}

# 웹 앱 호출: 시간 제한 + 2번까지 재시도 (구글 쪽 일시 오류 대비)
function Invoke-WebApp([string]$url, [int]$timeoutSec = 30, [int]$tries = 3) {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $last = $null
  for ($i = 1; $i -le $tries; $i++) {
    try { return Invoke-RestMethod -Uri $url -Method Get -TimeoutSec $timeoutSec -ErrorAction Stop }
    catch { $last = $_; if ($i -lt $tries) { Start-Sleep -Seconds (3 * $i) } }
  }
  throw $last
}

# 근무시간 1시간마다 '감시 중' 한 줄 (조용한 것과 멈춘 것을 구분)
$script:LastHourLogged = -1
function Log-Alive([string]$state) {
  $now = Get-Date
  if ($now.Hour -ge 7 -and $now.Hour -le 19 -and $now.Hour -ne $script:LastHourLogged) {
    Log "감시 중 ($state)"
    $script:LastHourLogged = $now.Hour
  }
}

# ---------- 자동시작(시작프로그램 폴더) 옮기기 / 되돌리기 — 전환·되돌리기(manage.ps1)용 ----------
# 옮긴 파일은 $parkedDir 에 두고, 원래 위치를 parked.json 에 하나씩 바로 기록 (중간에 끊겨도 되돌릴 수 있게)
function Park-StartupItems([string[]]$paths, [string]$parkedDir) {
  New-Item -ItemType Directory -Path $parkedDir -Force | Out-Null
  $manFile = Join-Path $parkedDir 'parked.json'
  $man = @(Read-JsonFile $manFile @() | Where-Object { $_ })
  foreach ($p in @($paths | Where-Object { $_ })) {
    $leaf = Split-Path $p -Leaf
    # 보관 폴더에 같은 이름이 이미 있으면 덮어쓰지 않고 다른 이름으로 보관
    $n = $leaf
    $i = 0
    while (Test-Path -LiteralPath (Join-Path $parkedDir $n)) { $i++; $n = [IO.Path]::GetFileNameWithoutExtension($leaf) + '_' + (Get-Date -Format 'yyMMdd') + '_' + $i + [IO.Path]::GetExtension($leaf) }
    # 옮기기 전에 먼저 기록 (옮긴 직후 끊겨도 원래 자리를 알 수 있게)
    $rec = [pscustomobject]@{ name = $n; from = [string]$p }
    Write-JsonFile $manFile (@($man) + @($rec))
    try {
      Move-Item -LiteralPath $p -Destination (Join-Path $parkedDir $n) -ErrorAction Stop
      $man = @($man) + @($rec)
      Write-Host "옛 자동시작 뺌: $leaf (원본백업\자동시작_옛파일 에 보관)"
    } catch {
      Write-JsonFile $manFile $man
      Write-Host "옛 자동시작을 못 옮김(그대로 둠 - 새 워치독이 옛 프로그램을 꺼서 겹치지 않음): $leaf - $($_.Exception.Message)"
    }
  }
}

# 옮겨 둔 옛 자동시작을 원래 자리로. 결과: Restored = 되돌린(또는 이미 제자리에 있는) 개수, Failed = 못 되돌린 개수
function Restore-StartupItems([string]$parkedDir, [string]$startup) {
  if (-not (Test-Path -LiteralPath $parkedDir)) { return [pscustomobject]@{ Restored = 0; Failed = 0 } }
  $manFile = Join-Path $parkedDir 'parked.json'
  $man = @(Read-JsonFile $manFile @() | Where-Object { $_ })
  $names = @($man | ForEach-Object { [string]$_.name })
  foreach ($f in @(Get-ChildItem -LiteralPath $parkedDir -File -ErrorAction SilentlyContinue)) {
    if ($f.Name -ne 'parked.json' -and $names -notcontains $f.Name) { $names += $f.Name }
  }
  $count = 0; $left = @()
  foreach ($name in $names) {
    $rec = @($man | Where-Object { $_.name -eq $name }) | Select-Object -First 1
    $dst = $(if ($rec -and $rec.from) { [string]$rec.from } else { Join-Path $startup $name })
    $src = Join-Path $parkedDir $name
    if (-not (Test-Path -LiteralPath $src)) { if (Test-Path -LiteralPath $dst) { $count++ }; continue }
    if (Test-Path -LiteralPath $dst) {
      # 원래 자리에 같은 이름 파일이 이미 있음: 내용이 같으면 복구된 것으로 보고, 다르면 사람이 확인하도록 실패로 남김
      $same = $false
      try { $same = ((Get-FileHash -LiteralPath $src).Hash -eq (Get-FileHash -LiteralPath $dst).Hash) } catch {}
      if ($same) { $count++; Remove-Item -LiteralPath $src -Force -ErrorAction SilentlyContinue; Write-Host "옛 자동시작이 이미 제자리에 있음: $(Split-Path $dst -Leaf)" }
      else { $left += [pscustomobject]@{ name = $name; from = $dst }; Write-Host "옛 자동시작 자리에 내용이 다른 같은 이름 파일이 있어 되돌리지 않음(확인 필요): $(Split-Path $dst -Leaf) - 보관본: $src" }
      continue
    }
    try {
      Move-Item -LiteralPath $src -Destination $dst -ErrorAction Stop
      if (-not (Test-Path -LiteralPath $dst)) { throw '옮긴 뒤 파일이 보이지 않음' }
      $count++
      Write-Host "옛 자동시작 되돌림: $name"
    } catch {
      $left += [pscustomobject]@{ name = $name; from = $dst }
      Write-Host "옛 자동시작을 못 되돌림: $name - $($_.Exception.Message)"
    }
  }
  if ($left.Count -gt 0) { Write-JsonFile $manFile $left }
  elseif (Test-Path -LiteralPath $manFile) { Remove-Item -LiteralPath $manFile -Force -ErrorAction SilentlyContinue }
  return [pscustomobject]@{ Restored = $count; Failed = $left.Count }
}

# 새 자동시작 파일 쓰기 + 확인. 실패하면 예외
function Write-StartupLink([string]$linkPath, [string]$targetVbs) {
  $body = 'CreateObject("WScript.Shell").Run """' + $targetVbs + '""", 0, False'
  [IO.File]::WriteAllText($linkPath, $body, [Text.Encoding]::Unicode)
  if (-not (Test-Path -LiteralPath $linkPath) -or (Get-Item -LiteralPath $linkPath).Length -lt 10) { throw "자동시작 파일을 확인하지 못함: $linkPath" }
}
