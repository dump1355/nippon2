## 검토 결과

**중대 — 보호 적용 계정이 소유자와 다르면 기존 트리거가 보호된 칸에 쓰지 못할 수 있습니다.** [보호.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호.js:110)에서 편집자를 실행 계정·`ss.getOwner()`·`PROT_EDITORS`로 정한 뒤, [보호.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호.js:152)에서 그 목록 밖의 보호 편집자를 제거합니다. 설치형 트리거는 **설치한 계정**으로 실행됩니다. 따라서 다른 계정이 `refresh`나 `deptRefresh` 같은 기존 트리거를 설치했다면, 그 계정이 `PROT_EDITORS`에 없을 때 `refresh()`의 자동 기록 또는 `deptWrite_()`의 자동 기록이 막힐 수 있습니다. 공식 문서도 설치형 트리거는 만든 사람의 권한으로 실행된다고 설명합니다. [트리거 문서](https://developers.google.com/apps-script/guides/triggers/installable)

**중대 — 비어 있는 편집자 목록 처리가 새 보호와 기존 보호에서 다릅니다.** [보호.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호.js:152)는 목록이 비면 제거를 건너뜁니다. 이 동작은 기존 보호의 편집자 권한을 보존하지만, 새로 `protect()`한 시트도 편집자 조정을 하지 않아 시트 권한을 그대로 따를 수 있습니다. Apps Script 문서에 따르면 편집자 목록이나 도메인 권한을 변경하기 전에는 보호 권한이 스프레드시트 권한을 따릅니다. 따라서 `Session.getEffectiveUser()`와 `ss.getOwner()`를 모두 못 읽는 경우, 보호 칸이 다른 편집자에게 열릴 수 있습니다. [Protection 문서](https://developers.google.com/apps-script/reference/spreadsheet/protection)

**보통 — `protSync`는 행 추가 뒤 입력 예외 범위를 갱신하지만, 자동 실행이 보장되지는 않습니다.** [보호.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호.js:215)는 `protInstallSync()`로 설치한 시간 트리거가 있어야 동기화합니다. 시험은 `protSync()`를 직접 호출해 확인하므로 트리거 설치·권한·실패 상황까지 검증하지 않습니다. 동기화 전 새 행 입력 칸은 잠겨 있고, 열 삽입으로 머리글 위치가 바뀌면 계획표가 옛 열의 입력 범위를 열 수 있습니다. 계획표는 [보호설정.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/09_clasp/iws/보호설정.js:26)에서 일부 머리글만 검사합니다.

**보통 — SA 완료차량 탭에서 입력 칸 5개를 열어 두는 계획은 확인이 필요합니다.** [보호설정.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호설정.js:26)의 `CFG.DONE`은 `SA_KEEP` 입력 칸들을 엽니다. 코드상 `readSaInput_()`가 보존하는 입력이라는 근거는 있지만, 완료 뒤에도 사람이 수정해야 하는지는 계획표의 `ask`에 남아 있습니다. 현재 상태로 적용하면 해당 칸들은 잠깁니다.

**보통 — 백업 탭을 계획표가 잠그는 항목에 포함합니다.** [보호설정.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호설정.js:33)는 `보호백업`을 선택 탭 목록에 넣고, IWS 계획도 [보호설정.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/09_clasp/iws/보호설정.js:34)에서 같은 처리를 합니다. 공통 엔진은 적용 전에 백업을 쓰고 [protApply 후 보호를 적용]( /C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호.js:207)하므로, 첫 적용 순서상 백업은 기록됩니다. 이후 백업 탭이 잠긴 상태에서 `protBackup_()`이 다시 기록하는 상황은 실제 권한·보호 동작으로 확인되지 않았습니다.

**사소 — 시험은 새 편집자 목록을 못 읽는 경우만 확인합니다.** [protect_test.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/tests/protect_test.js:194)는 기존 보호에 있던 `other@x.com`이 남는지 검사합니다. 새 보호에서 스프레드시트 편집 권한이 그대로 따르는 경우, 다른 계정의 설치형 트리거, 실제 SA `onEdit`의 보호 칸 쓰기 성공 여부는 모사하지 않습니다.

## 나머지 확인

- [SA 계획표](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호설정.js:23)는 통합목록에서 `SA_KEEP` 머리글을 찾아 열고 `C9:D9`를 예외로 둡니다. [Code.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/Code.js:612)의 단순 `onEdit`은 입력 탭의 `SA_KEEP` 값만 통합목록에 옮기므로, 목적지 입력 칸도 예외 범위에 포함됩니다. `SA_KEEP`가 아닌 자동 기록 칸은 잠기는 계획입니다.
- [턴오버.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/턴오버.js:191)는 `타겟` 탭의 C·D열에 기록하고, 계획표는 B열의 `타겟` 머리글만 예외로 둡니다. 이 부분은 자동 칸과 입력 칸 구분이 맞습니다. 통합목록 타겟 칸은 C9:D9 예외입니다.
- IWS 계획의 `DEPT.TABS.inputs` 열과 2행 새로고침 체크 예외는 [부서탭.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/09_clasp/iws/부서탭.js:30)의 실제 입력 정의와 대응합니다. `deptOnEdit`의 설치형 트리거가 보호 칸에 쓰는 경로는 트리거 설치 계정이 보호 편집 권한을 가진 경우에만 안전합니다.
- API 사용법은 맞습니다. `setUnprotectedRanges()`는 시트 보호의 예외 범위를 설정하고 빈 배열은 전체 잠금입니다. `removeEditors()`는 사용자 배열을 받으며 현재 사용자·소유자는 제거할 수 없습니다. [Protection API](https://developers.google.com/apps-script/reference/spreadsheet/protection) `protRemoveAll()`은 SHEET와 RANGE 보호 중 설명이 `[자동보호]`로 **시작하는 것만** 제거합니다. 머리글 누락은 `skip` 처리되어 그 탭에 새 보호를 걸지 않는 fail-open 방식입니다.
- OAuth 권한과 관련해 `Session.getEffectiveUser()`·`ss.getOwner()`는 보호 기능 자체로 추가 Drive 권한이 필요한 호출이 아닙니다. `ss.copy()`도 Spreadsheet 권한 범위로 문서화되어 있습니다. 다만 `protTestCopy()`의 `ss.copy()`는 try/catch 밖입니다([보호.js](/C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/보호.js:230)). 복사본 시험이 실패하면 그 함수는 중단되지만, 다른 경로가 같은 호출을 하지 않으므로 기존 트리거를 막는 문제로 보이지는 않습니다. [Spreadsheet API](https://developers.google.com/apps-script/reference/spreadsheet/spreadsheet)

**요약:** 계획된 입력 범위와 API 사용은 대체로 타당합니다. 실제 적용 전 가장 중요한 확인 사항은 기존 설치형 트리거의 설치 계정이 소유자와 같은지, 다르면 `PROT_EDITORS`에 포함되어 있는지입니다.