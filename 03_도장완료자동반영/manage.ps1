# 관리 도구: install(전환) / stop(중지) / rollback(옛 버전으로) / check(점검)
param([Parameter(Mandatory = $true)][ValidateSet('install', 'stop', 'rollback', 'check')][string]$Action)

$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
$C = $Config
Initialize-App 'manage' $C.DataDir 'paint_log.txt'

$Startup = [Environment]::GetFolderPath('Startup')
$NewVbs  = Join-Path $Here '시작.vbs'
$NewLink = Join-Path $Startup '도장완료알림_v3_시작.vbs'
$OldBat  = Join-Path ([Environment]::GetFolderPath('MyDocuments')) '도장완료알림_실행.bat'
$Parked  = Join-Path $Here '원본백업\자동시작_옛파일'

# 시작프로그램 폴더에서 옛 도장완료 알림을 켜는 파일 찾기 (이름이나 내용에 kakao_paint_done / 도장완료알림 이 있는 것)
function Find-OldStartup {
  $out = @()
  foreach ($f in @(Get-ChildItem -LiteralPath $Startup -File -ErrorAction SilentlyContinue)) {
    if ($f.FullName -eq $NewLink -or $f.Name -like '*_v3_*') { continue }
    if (@('.lnk', '.vbs', '.bat', '.cmd') -notcontains $f.Extension.ToLower()) { continue }
    $hit = $f.Name -match 'kakao_paint|도장완료'
    if (-not $hit -and $f.Extension -ieq '.lnk') {
      # 바로가기는 대상 경로를 직접 읽어서 확인
      try { $sc = (New-Object -ComObject WScript.Shell).CreateShortcut($f.FullName); $hit = ("$($sc.TargetPath) $($sc.Arguments)" -match 'kakao_paint_done|도장완료알림') } catch {}
    }
    if (-not $hit) {
      try {
        $b = [IO.File]::ReadAllBytes($f.FullName)
        $t = [Text.Encoding]::Unicode.GetString($b) + [Text.Encoding]::UTF8.GetString($b) + [Text.Encoding]::Default.GetString($b)
        if ($b.Length -gt 1) { $t += [Text.Encoding]::Unicode.GetString($b, 1, $b.Length - 1) }
        $hit = $t -match 'kakao_paint_done|도장완료알림'
      } catch {}
    }
    if ($hit) { $out += $f.FullName }
  }
  return $out
}

function Stop-New {
  Stop-ScriptProcessesIn @('guard.ps1') $Here '새 워치독'   # 이 폴더 워치독만 (01 세차방 워치독도 이름이 guard.ps1)
  Start-Sleep -Seconds 1
  Stop-ScriptProcesses @('paint_done_alert.ps1') '새 도장완료 알림'
}

switch ($Action) {
  'install' {
    # 1) 새 자동시작을 먼저 만들고 확인 → 2) 옛 자동시작이 있으면 원본백업으로 옮김 (되돌리기 때 그대로 복구)
    try { Write-StartupLink $NewLink $NewVbs; Write-Host "자동시작 등록: $NewLink" }
    catch { Write-Host "자동시작 등록 실패 → 아무것도 바꾸지 않았습니다: $($_.Exception.Message)"; break }
    $old = @(Find-OldStartup)
    if ($old.Count -gt 0) { Park-StartupItems $old $Parked } else { Write-Host '옛 도장완료 알림 자동시작: 없음 (옮길 것 없음)' }
    Stop-New
    Stop-ScriptProcesses $C.OldScripts '옛 도장완료 알림'
    Start-Process wscript.exe -ArgumentList "`"$NewVbs`""
    Log '새 버전(v3)으로 전환 - 자동시작 등록 후 시작'
    Write-Host "시작했습니다. 옛 '도장완료 카톡 알림 (끄지 마세요)' 창은 닫혀도 됩니다."
    Write-Host "1~2분 뒤 $($C.DataDir)\paint_log.txt 에 '알림 시작 v3' 줄이 생기면 정상입니다."
  }
  'stop' { Stop-New; Log '새 버전(v3) 중지'; Write-Host '껐습니다.' }
  'rollback' {
    Stop-New
    # 설치 때 옮겨 둔 옛 자동시작을 먼저 되돌린 뒤 새 자동시작을 뺌
    $res = Restore-StartupItems $Parked $Startup
    if ($res.Failed -gt 0) {
      Write-Host "※ 되돌리기 일부 실패: 옛 자동시작 $($res.Failed)개를 되돌리지 못해 새 버전 자동시작은 그대로 둡니다. 9번을 다시 실행하거나 Claude 에게 알려 주세요."
      Log "되돌리기 일부 실패 - 옛 자동시작 $($res.Failed)개 복구 못 함, 새 자동시작 유지"
    } else {
      if ($res.Restored -eq 0) { Write-Host '되돌릴 옛 자동시작 없음 (설치 전에도 자동시작에 없었음)' }
      if (Test-Path -LiteralPath $NewLink) { Remove-Item -LiteralPath $NewLink -Force; Write-Host '새 버전 자동시작 뺌' }
    }
    if (Test-Path -LiteralPath $OldBat) { Start-Process cmd.exe -ArgumentList "/c `"$OldBat`""; Write-Host '옛 도장완료 알림 창을 다시 띄웠습니다' }
    else { Write-Host "옛 실행 파일이 없습니다: $OldBat (원본백업 폴더에 복사본 있음)" }
    Log '옛 버전으로 되돌림'
  }
  'check' {
    & powershell -NoProfile -Sta -ExecutionPolicy Bypass -File (Join-Path $Here 'paint_done_alert.ps1') -CheckOnly
    foreach ($p in (Get-ScriptProcesses @('guard.ps1', 'paint_done_alert.ps1', 'kakao_paint_done.ps1'))) { Write-Host ("  실행 중: PID {0}  {1}" -f $p.ProcessId, [regex]::Match($p.CommandLine, '[^\\/"]+\.ps1').Value) }
    $b = Read-Beat (Join-Path $C.DataDir 'heartbeat_paint.txt')
    if ($b) { Write-Host ("  마지막 신호: {0:HH:mm:ss} ({1})" -f $b.Time, $b.Stage) }
  }
}
