# 화면·시트 없이 돌릴 수 있는 시험 (차량번호 인식, 입고 알림 판단, 기록 파일 저장)
#   powershell -ExecutionPolicy Bypass -File tests\Run-Tests.ps1
$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
. (Join-Path $Root 'lib\WashLogic.ps1')
. (Join-Path $Root 'lib\IpgoLogic.ps1')
. (Join-Path $Root 'lib\Common.ps1')

$script:fail = 0; $script:pass = 0
function Check($name, $actual, $expected) {
  $a = ($actual | ConvertTo-Json -Compress -Depth 5); $e = ($expected | ConvertTo-Json -Compress -Depth 5)
  if ($a -eq $e) { $script:pass++ } else { $script:fail++; Write-Host "FAIL $name`n  기대: $e`n  실제: $a" }
}

# ----- 전체 번호 -----
Check 'full basic'      (Get-FullPlates '356머4832 세차장이동') @('356머4832')
Check 'full space'      (Get-FullPlates '12 가 3456') @('12가3456')
Check 'full two'        (Get-FullPlates '19우4200, 246노2719 이동') @('19우4200', '246노2719')
Check 'full dup'        (Get-FullPlates '19우4200 19우4200') @('19우4200')
Check 'full none'       (Get-FullPlates '오늘 세차 많네요') @()
Check 'full 4digit prefix' (Get-FullPlates '1234가5678') @()

# ----- 뒤 4자리 -----
Check 'last4 basic'     (Get-Last4 '8210 지하2층주차') '8210'
Check 'last4 only'      (Get-Last4 '8210') '8210'
Check 'last4 time'      (Get-Last4 '10:30 이동') $null
Check 'last4 money'     (Get-Last4 '1500원 결제') $null
Check 'last4 year'      (Get-Last4 '2026년 11월') $null
Check 'last4 two nums'  (Get-Last4 '8210 4832 이동') $null
Check 'last4 full wins' (Get-Last4 '356머4832 8210') $null
Check 'last4 long msg'  (Get-Last4 ('8210 ' + ('가' * 50))) $null
Check 'last4 km'        (Get-Last4 '3000km 점검') $null

$rows = @(
  [pscustomobject]@{ row = 100; plate = '11가8210'; code = 'G20'; work = 'a' },
  [pscustomobject]@{ row = 2900; plate = '356머4832'; code = 'G30'; work = 'b' },
  [pscustomobject]@{ row = 2950; plate = '22나1111'; code = 'G05'; work = 'c' },
  [pscustomobject]@{ row = 2960; plate = '33다1111'; code = 'G05'; work = 'd' }
)
Check 'resolve one'     (Resolve-Last4 '4832' $rows 250).Plate '356머4832'
Check 'resolve old out' (Resolve-Last4 '8210' $rows 3).Plate $null
Check 'resolve multi'   ((Resolve-Last4 '1111' $rows 250).Reason -like '*여러 대*') $true
Check 'resolve none'    (Resolve-Last4 '9999' $rows 250).Plate $null
Check 'resolve empty'   (Resolve-Last4 '9999' @() 250).Reason '입고 목록을 못 읽음'

# ----- 입고 알림 -----
$r1 = [pscustomobject]@{ ro = 'RO1'; row = 1; plate = '12가3456'; code = 'G16/A96'; work = '전범퍼 교환' }
Check 'msg'             (New-IpgoMessage $r1 '차량이 입고되었습니다') "차량이 입고되었습니다`r`n차량번호: 12가3456`r`n차종: G16`r`n작업내용: 전범퍼 교환"
Check 'rowkey ro'       (Get-RowKey $r1) 'RO1'
Check 'rowkey row'      (Get-RowKey ([pscustomobject]@{ row = 7; plate = '1가1' })) '7|1가1'

$seenOld = '{"RO1":"2026-11-10","RO2":{"d":"2026-11-11","s":"sending"}}' | ConvertFrom-Json
$t = ConvertTo-SeenTable $seenOld
Check 'seen old fmt'    $t['RO1'].s 'sent'
Check 'seen new fmt'    $t['RO2'].s 'sending'

$rows2 = @($r1,
  [pscustomobject]@{ ro = 'RO3'; row = 3; plate = '1가1111'; code = ''; work = 'x' },
  [pscustomobject]@{ ro = 'RO4'; row = 4; plate = '1가2222'; code = 'G20'; work = ' ' },
  [pscustomobject]@{ ro = 'RO5'; row = 5; plate = '1가3333'; code = 'G20'; work = 'y' })
Check 'new rows'        @((Get-NewRows $rows2 $t) | ForEach-Object { $_.ro }) @('RO5')

$pend = @{}
Check 'stable 1st'      (Test-Stable $r1 $pend) $false
Check 'stable 2nd'      (Test-Stable $r1 $pend) $true
$r1b = [pscustomobject]@{ ro = 'RO1'; row = 1; plate = '12가3456'; code = 'G16/A96'; work = '전범퍼 교환, 후드' }
Check 'stable changed'  (Test-Stable $r1b $pend) $false

# ----- 화면 글자 인식(OCR) 방식: 새 번호 찾기 (11/13 실제 OCR 결과 일부) -----
# Update-ScreenBase 는 ,$new 로 배열 하나를 돌려주므로 변수에 받아서 정렬 (@( ) 로 감싸면 배열 안 배열이 됨)
function U($b, $c, [int]$l = 6, [int]$d = 360, [int]$f = 2) { $r = Update-ScreenBase $b $c $l $d $f; return ,@($r | Sort-Object) }
function S([string[]]$a) { return ,@($a | Sort-Object) }
$ocr1 = @('세자방', '1 27', '김 화', '19우4200 세자장이동 I', '신광섭', '383고1774 세자장이동', '오후 334', '오후 1234', '8210 지하2층주차')
$s1 = Get-ScreenCounts $ocr1 $true
Check 'ocr plates'      (S @($s1.Counts.Keys)) (S @('#8210', '19우4200', '383고1774'))
Check 'ocr time skip'   ($s1.Counts.ContainsKey('#1234')) $false
Check 'ocr count'       $s1.Counts['19우4200'] 1
Check 'ocr text'        $s1.Text['383고1774'] '383고1774 세자장이동'
$b = @{}
Check 'base init'       (U $b $s1.Counts 6 360 1) (S @('#8210', '19우4200', '383고1774'))
Check 'base same'       (U $b $s1.Counts) @()
$s2 = Get-ScreenCounts ($ocr1 + @('336다9760 세자장이동')) $true
Check 'base new wait'   (U $b $s2.Counts) @()
Check 'base new one'    (U $b $s2.Counts) @('336다9760')
$s3 = Get-ScreenCounts ($ocr1 + @('336다9760 세자장이동', '19우4200 다시이동')) $true
Check 'ocr count 2'     $s3.Counts['19우4200'] 2
[void](U $b $s3.Counts)
Check 'base repost'     (U $b $s3.Counts) @('19우4200')
# OCR 이 한 번 못 읽어 사라졌다가 다시 보여도 새 번호로 보지 않음
$s4 = Get-ScreenCounts @('세자방', '1 27', '김 화') $true
[void](U $b $s4.Counts)
[void](U $b $s3.Counts)
Check 'base flicker'    (U $b $s3.Counts) @()
# 한 번만 잘못 읽힌 번호는 처리하지 않고 지움
$s5 = Get-ScreenCounts ($ocr1 + @('336다9760 세자장이동', '19우4200 다시이동', '19무4200 오인식')) $true
Check 'base misread'    (U $b $s5.Counts) @()
[void](U $b $s3.Counts); [void](U $b $s3.Counts)
Check 'base misread gone' $b.ContainsKey('19무4200') $false
# 화면에서 오래(dropAfter 번) 안 보이면 잊고, 그 뒤 다시 올라오면 새 번호
for ($i = 0; $i -lt 40; $i++) { [void](U $b $s4.Counts 6 40) }
Check 'base dropped'    $b.Count 0
[void](U $b $s1.Counts 6 40)
Check 'base after drop' (U $b $s1.Counts 6 40) (S @('#8210', '19우4200', '383고1774'))

# ----- 번호 보정 (OCR 이 한글 한 글자를 잘못 읽은 경우) -----
$rowsF = @(
  [pscustomobject]@{ row = 2960; plate = '10머0591' },
  [pscustomobject]@{ row = 2961; plate = '324수3622' },
  [pscustomobject]@{ row = 2962; plate = '22가1111' },
  [pscustomobject]@{ row = 2963; plate = '22나1111' }
)
Check 'fix one'         (Resolve-PlateFix '10이0591' $rowsF 250).Plate '10머0591'
Check 'fix front diff'  (Resolve-PlateFix '11이0591' $rowsF 250).Plate $null
Check 'fix multi'       ((Resolve-PlateFix '22다1111' $rowsF 250).Reason -like '*여러 대*') $true
Check 'fix none'        (Resolve-PlateFix '99가9999' $rowsF 250).Plate $null
Check 'fix same'        (Resolve-PlateFix '10머0591' $rowsF 250).Plate $null

# ----- 기록 파일 -----
$tmpDir = Join-Path ([IO.Path]::GetTempPath()) ('wtest' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmpDir | Out-Null
Initialize-App 'test' $tmpDir 'log.txt'
$f = Join-Path $tmpDir 's.json'
Write-JsonFile $f @{ a = 1 }
Write-JsonFile $f @{ a = 2 }
Check 'json roundtrip'  (Read-JsonFile $f $null).a 2
[IO.File]::WriteAllText($f, '{broken')
Check 'json broken'     (Read-JsonFile $f 'DEF') 'DEF'
Check 'json moved'      (@(Get-ChildItem $tmpDir -Filter 's.json.broken-*').Count) 1
Beat 'x'
Check 'beat'            (Read-Beat (Join-Path $tmpDir 'heartbeat_test.txt')).Stage 'x'
Remove-Item -Recurse -Force $tmpDir

# ----- 문법 검사 (모든 .ps1) -----
foreach ($file in Get-ChildItem $Root -Recurse -Filter *.ps1 | Where-Object { $_.FullName -notlike '*원본백업*' }) {
  $tokens = $null; $errs = $null
  [void][System.Management.Automation.Language.Parser]::ParseFile($file.FullName, [ref]$tokens, [ref]$errs)
  Check ("parse " + $file.Name) @($errs | ForEach-Object { $_.Message }) @()
}

Write-Host "통과 $script:pass / 실패 $script:fail"
if ($script:fail -gt 0) { exit 1 }
