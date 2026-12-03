# 11/23 390가6880 (11/19 입고분, 후휀더·후범퍼 보수) 업무현황 11월 시트 입력
# 같은 번호가 11/9 입고분으로 83행에 있어서 감시 프로그램이 "이미 있음"으로 건너뛴 건을 따로 입력합니다.
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
. (Join-Path $Here 'config.ps1')
. (Join-Path $Here 'lib\Common.ps1')
$C = $Config
Initialize-App 'manual' $C.DataDir 'log.txt'
try { . (Join-Path $Here 'lib\ExcelWriter.ps1') } catch { Log "ExcelWriter 읽기 오류: $($_.Exception.Message)" }
Log ('Write-Excel 정의됨: ' + [bool](Get-Command Write-Excel -ErrorAction SilentlyContinue))
$info = [pscustomobject]@{
  plate = '390가6880'; model = 'G26'; inDate = '11/18'; color = '300'; fl = $false
  marks = [pscustomobject]@{ L = 'R'; T = 'R' }
  ir = $false; wheel = $false
  unsure = @('부위 직접 확인(후범퍼 탈장착 보수, 후 좌측휀더 보수)')
  work = '후 좌측휀더 보수 / 후 범퍼 탈장착 보수 /사고정비 -휠 얼라이먼트 조정 /진단 점검'
}
try {
  $msg = Write-Excel $info ([datetime]'2026-11-23') $C.ExcelPath
  Log "업무현황 수동 입력: 390가6880 -> $msg"
  Write-Host $msg
} catch {
  Log "업무현황 수동 입력 실패: 390가6880 - $($_.Exception.Message)"
  Write-Host "실패: $($_.Exception.Message)"
}
