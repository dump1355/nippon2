- **보통 — [dms_refresh.py](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/06_가정산갱신/dms_refresh.py:315), [Code.js](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/09_clasp/invoice/Code.js:236):** 개별 품목 조회가 실패해도 실패율이 20% 이하이면 나머지 결과를 정상 업로드하며 기존 시트를 통째로 지웁니다. 실패한 RO의 이전 품목명은 사라집니다. RO가 0건이면 헤더만 보내 `items_()`가 거부하므로 반대로 이전 행이 남습니다. 빈 목록·부분 실패 때 데이터가 최신 상태와 달라질 수 있습니다.

- **보통 — [Code.js](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/09_clasp/invoice/Code.js:235):** 조회된 RO마다 `itemNm`이 비어도 결과 행에 포함됩니다. 행이 하나라도 있으면 시트를 지운 뒤 빈 품목명 행을 올려, 일시적인 빈 응답이 기존 품목명을 지울 수 있습니다.

- **보통 — [dms_refresh.py](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/06_가정산갱신/dms_refresh.py:304):** 기간 필터는 있어도 목록 응답의 페이지 수나 `total`을 확인하지 않고 첫 3,000건만 사용합니다. 조건에 맞는 RO가 그보다 많으면 일부 RO가 누락될 수 있습니다.

- **보통 — [dms_refresh.py](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/06_가정산갱신/dms_refresh.py:1246):** 품목 작업 직후 `continue`로 루프를 한 번 건너뜁니다. 실행 시각이 겹치면 다른 갱신 작업이 그 회차만큼 늦어지고, 품목 조회가 반복 실패해도 매 10분마다 재시도하므로 다른 작업이 일시적으로 밀릴 수 있습니다. 다만 실패 시 `go_home()`을 호출해 기존 로그인 복구 흐름은 유지합니다.

- **보통 — [카톡.js](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/카톡.js:132):** 품목명을 품목 종류별로 걸러내지 않고 그대로 작업내용으로 합칩니다. `Trim grille` 같은 부품명이나 도장재료비가 카톡에 작업으로 표시될 수 있습니다. 품목명에 고객 개인정보가 포함되는지도 이 코드에서는 검사하지 않습니다.

- **사소 — [카톡.js](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/10_SA통합입고리스트/apps_script/카톡.js:192):** 기존 `intake` 행은 날짜가 오늘이고 상태가 `안보냄(새 내용...)`이 아닐 때 차량별 중복 방지에 반영됩니다. 따라서 323수8088의 수동 행이 오늘 날짜·해당 상태라면 재전송을 막지만, 날짜나 상태가 다르면 이 검사만으로는 막지 못합니다. `nowork`에서 품목명이 생겨 `intake`로 바뀌는 경우에는 두 번 연속 동일 내용 확인 후 쌓이는 흐름입니다.

- **사소 — [dms_refresh.py](C:/Users/KY-PAINT-C1/Documents/클로드프로젝트/06_가정산갱신/dms_refresh.py:285):** iframe을 `selectRoMngStatusMain`으로 특정하므로 기존 `WORK_JS`의 `timeClkg` iframe과 직접 선택자가 겹치지는 않습니다. 메뉴 전환 후 iframe 준비 대기와 실패 시 `go_home()` 호출은 있으나, 실제 DMS 화면에서 메뉴 전환·세션 만료 때의 동작은 실행 확인이 필요합니다.