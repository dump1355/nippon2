# 14_website (웹사이트) — 시트 대신 쓸 웹사이트 (12/11 시작)

목표: 구글 시트 없이 웹사이트에서 보기·수정·연동까지 한다. 하루에 한 조각씩 만든다.
새 대화나 새 프로젝트에서 이어 할 때는 이 파일부터 읽는다.

## 자료
- 계획 문서(Claude 문서): https://claude.ai/artifact/U1NGzDAtdDs4X1Z4eXFEuv
- 디자인 시안(PC 현황판·차량 상세·작업자 폰): https://claude.ai/artifact/PqVCahB5d3LAbsmW9ypCPA
- 사이트 주소: https://keyang-bp.pages.dev

## 구조 (결정된 방향)
- Cloudflare 한 곳: Pages(화면) + Workers(서버) + D1(데이터) + Access(로그인). 무료로 시작, 한도 걱정 없이는 Workers 유료 월 5달러.
- PC 프로그램(06 DMS, 11 IWS 확장, 01 세차방, 카톡 보내기, 05·13 점검)은 계속 필요. 보내는 곳만 시트 → 웹으로 바꾼다.
- 시트 Apps Script 자동 규칙(구역·금일입고·선마감·부서탭·세차체크·7일 자동완료·타겟·기록)은 웹 서버로 다시 만든다.
- 순서: 1 DB+보기 → 2 PC 이중 전송·결과 비교 → 3 웹에서 수정 → 4 카톡·폰 → 5 시트 끄기. 5단계 전까지는 시트로 되돌릴 수 있다.

## Cloudflare 설정
- 계정: 사용자 gmail 계정, 사용자 맥 크롬에서 가입. GitHub 앱은 nippon2 저장소만 허용.
- Pages 프로젝트: keyang-bp
  - 프로덕션 브랜치: claude/project-thread-1vf9gz (나중에 main으로 바꿀 것)
  - Framework: None, Build command: 비움, Build output directory: `14_website/web`
- 이 브랜치에 push하면 1~2분 안에 자동 배포. PR에는 미리보기 주소가 댓글로 달림.
- 끄기: Cloudflare 대시보드 > Workers & Pages > keyang-bp > Settings > 삭제. PC 프로그램·시트에는 영향 없음.

## 진행
- [x] 1일차 (12/11): 빈 페이지 배포, 맥 크롬에서 열림 확인. 회사 PC·폰에서 열리는지는 사용자 확인 대기.
- [x] 1.5일차 (12/11): 디자인 시안 '한 페이지 트리 메뉴'를 사이트 뼈대로 옮김. 왼쪽 메뉴 두 갈래(SA 통합 입고리스트 9개, 계양B/P 작업현황 7개), 접기·펼치기(이 기기에 기억), 항목마다 요약 카드·표, 표 안 검색, 엑셀 내려받기(CSV, 한글 안 깨짐), 주소 끝(#sa-list 등)으로 화면 기억, 폰에서는 '메뉴' 버튼. **데이터는 아직 예시(가짜)** — 화면 맨 위 노란 줄로 표시.
- [ ] 2일차: 로그인 붙이기(Access, 허용한 사람만) — 로그인 방식·쓰는 사람 명단을 사용자가 정해야 함
- [ ] 3일차: D1 만들고 SA 통합목록을 하루 한 번 복사
- [ ] 4일차: 현황판(숫자 카드)
- [ ] 5일차: 차량 목록과 검색
- [ ] 6일차: 차량 상세(보기만)

## 파일
- `web/index.html` 화면 틀, `web/app.css` 모양, `web/app.js` 메뉴·검색·내려받기
- `web/sample-data.js` 예시 데이터. 3일차에 DB를 붙이면 `app.js`의 `loadPage()`만 `/api/...`에서 읽도록 바꾸고 이 파일은 지움
- 메뉴 이름·순서 바꾸기: `app.js` 맨 위 `MENU`, 화면 제목은 `sample-data.js`(나중엔 서버)

## 아직 사용자가 정할 것
쓰는 사람 수(Access 무료 50명), 로그인 방식, 누가 무엇을 고칠지, 월 5달러 여부, 회사 외부 서버 규정, 주소·색.
