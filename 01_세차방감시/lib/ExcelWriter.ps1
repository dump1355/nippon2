# 2026년계양BP업무현황.xlsx '○월' 시트 입력 (v2 와 같은 칸·형식)
# 엑셀이 바쁘거나 파일이 읽기 전용이면 예외 → 대기열에 남겨 다음에 다시 시도

function To-Date($md, [datetime]$ref) {
  if ([string]$md -notmatch '^\s*(\d{1,2})\s*[/.\-]\s*(\d{1,2})') { return $null }
  try {
    $d = Get-Date -Year $ref.Year -Month ([int]$matches[1]) -Day ([int]$matches[2]) -Hour 0 -Minute 0 -Second 0 -Millisecond 0
    if ($d -gt $ref.AddDays(1)) { $d = $d.AddYears(-1) }
    return $d
  } catch { return $null }
}

function Write-Excel($info, [datetime]$doneDate, [string]$excelPath) {
  $excelName = Split-Path $excelPath -Leaf
  $xl = $null; $wb = $null; $ws = $null; $openedByMe = $false; $startedByMe = $false
  try { $xl = [Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application') } catch {}
  if ($xl) { foreach ($w in $xl.Workbooks) { if ($w.Name -eq $excelName) { $wb = $w } } }
  try {
    if (-not $wb) {
      if (-not (Test-Path -LiteralPath $excelPath)) { throw "엑셀 파일 없음: $excelPath" }
      if (-not $xl) { $xl = New-Object -ComObject Excel.Application; $xl.Visible = $false; $startedByMe = $true }
      $xl.DisplayAlerts = $false
      $wb = $xl.Workbooks.Open($excelPath, 0)
      $openedByMe = $true
    }
    if ($wb.ReadOnly) { throw '엑셀 파일이 읽기 전용으로 열림 (다른 사람이 편집 중일 수 있음)' }

    $sheetName = "$($doneDate.Month)월"
    try { $ws = $wb.Worksheets.Item($sheetName) } catch { throw "엑셀에 '$sheetName' 시트가 없음" }
    $plate = [string]($info.plate -replace '\s', '')
    $vals = $ws.Range('D13:D507').Value2
    $cvals = $ws.Range('C13:C507').Value2
    $inD0 = To-Date $info.inDate $doneDate
    $empty = 0
    for ($i = 1; $i -le 495; $i++) {
      $v = [string]$vals[$i, 1]
      if (($v -replace '\s', '') -eq $plate) {
        # (11/23) 같은 번호라도 입고일이 다르면 다른 입고(재입고)로 보고 새 행에 입력
        $sameIn = $true
        $cv = $cvals[$i, 1]
        if ($inD0 -and ($cv -is [double])) {
          $diff = $cv - $inD0.ToOADate()
          if ([math]::Abs($diff) -ge 1) { $sameIn = $false }
        }
        if ($sameIn) { return "이미 $sheetName 시트 $($i + 12)행에 있음" }
      }
      if ($empty -eq 0 -and -not $v.Trim()) { $empty = $i + 12 }
    }
    if ($empty -eq 0) { return "$sheetName 시트에 빈 행 없음 → 수동 입력 필요" }
    $r = $empty
    $inD = To-Date $info.inDate $doneDate
    if ($inD) { $ws.Range("C$r").Value2 = $inD.ToOADate() }
    $ws.Range("D$r").Value2 = [string]$plate
    $ws.Range("E$r").Value2 = [string]$info.model
    $ws.Range("F$r").Value2 = $doneDate.Date.ToOADate()
    if ([string]$info.color -match '^\d+$') { $ws.Range("H$r").Value2 = [int]$info.color } else { $ws.Range("H$r").Value2 = [string]$info.color }
    $ws.Range("I$r").Value2 = [bool]$info.fl
    $cols = @()
    if ($info.marks) {
      foreach ($p in $info.marks.PSObject.Properties) {
        if ($p.Name -notmatch '^[A-Z]{1,3}$') { continue }   # 열 이름이 아닌 값은 무시
        $ws.Range("$($p.Name)$r").Value2 = [string]$p.Value; $cols += "$($p.Name)=$($p.Value)"
      }
    }
    if ($info.ir) { $ws.Range("AL$r").Value2 = 'X'; $cols += 'IR' }
    if ($info.wheel) { $ws.Range("AM$r").Value2 = 'X'; $cols += '휠' }
    $note = ''
    if ($info.unsure -and @($info.unsure).Count -gt 0) {
      $note = '확인필요: ' + (@($info.unsure) -join ', ')
      try { $c = $ws.Range("D$r"); if ($c.Comment) { $c.Comment.Delete() }; [void]$c.AddComment("자동입력 $note`n작업내용: $($info.work)") } catch {}
    }
    $wb.Save()
    return "$sheetName 시트 $($r)행 입력 ($($cols -join ' ')) $note"
  } finally {
    if ($openedByMe -and $wb) { try { $wb.Close($false) } catch {} }   # 저장은 위에서 끝남. 실패한 경우엔 저장하지 않고 닫음
    if ($startedByMe -and $xl) { try { $xl.Quit() } catch {} }
    foreach ($o in @($ws, $wb, $xl)) { if ($o -is [__ComObject]) { try { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($o) } catch {} } }
    [GC]::Collect(); [GC]::WaitForPendingFinalizers()
  }
}
