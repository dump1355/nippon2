# 입고 알림: 화면 없이 시험할 수 있는 순수 함수들

function Get-RowKey($r) { if ($r.ro) { return [string]$r.ro } else { return "$($r.row)|$($r.plate)" } }

function New-IpgoMessage($r, [string]$firstLine) {
  $car = ([string]$r.code -split '/')[0].Trim()   # 'G16/A96' → 'G16'
  return "$firstLine`r`n차량번호: $($r.plate)`r`n차종: $car`r`n작업내용: $($r.work)"
}

# 옛 ipgo_seen.json (키 → '날짜') 과 새 형식 (키 → @{d=날짜; s=상태}) 둘 다 읽기
function ConvertTo-SeenTable($obj) {
  $h = @{}
  if ($null -eq $obj) { return $h }
  foreach ($p in $obj.PSObject.Properties) {
    $v = $p.Value
    if ($v -is [string]) { $h[$p.Name] = @{ d = $v; s = 'sent' } }
    elseif ($v) { $h[$p.Name] = @{ d = [string]$v.d; s = [string]$v.s } }
  }
  return $h
}

# 보낼 후보: 기록에 없고 차량번호·차종·작업내용 세 칸이 다 입력된 행
function Get-NewRows($rows, $seen) {
  return @($rows | Where-Object { $_ -and "$($_.plate)".Trim() -and "$($_.code)".Trim() -and "$($_.work)".Trim() -and -not $seen.ContainsKey((Get-RowKey $_)) })
}

# 작성 중인 행은 한 번 더 확인했을 때 내용이 그대로여야 보냄 (차량번호·차종·작업내용 세 칸)
function Test-Stable($r, $pending) {
  $k = Get-RowKey $r
  $sig = "$($r.plate)|$($r.code)|$($r.work)"
  if ($pending[$k] -ne $sig) { $pending[$k] = $sig; return $false }
  return $true
}
