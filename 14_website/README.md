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
  - Framework: None, Build command: 비움, **Root directory `14_website`, Build output directory `web`** (12/11 변경 — 서버 코드 `functions/`를 쓰려고)
  - 환경 변수(Production·Preview 둘 다): `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`(일반 값). `SA_URL`, `SA_WEB_TOKEN`은 **암호화(Secret)**로 넣고 문서·채팅에 적지 않음
- 로그인: Cloudflare Zero Trust(무료) Access. 팀 주소 keyang-bp-pages.cloudflareaccess.com, 앱 하나가 `keyang-bp.pages.dev`와 `*.keyang-bp.pages.dev`를 같이 막음. 허용: 사용자 gmail 1개(메일로 받은 숫자 코드로 로그인). 사람 추가: Zero Trust > Access > Applications > keyang-bp > Policies에서 이메일 추가.
  - 서버(`functions/_lib/access.js`)도 로그인 토큰을 직접 검사함. Access 설정이 없으면 데이터를 내주지 않음.
- 이 브랜치에 push하면 1~2분 안에 자동 배포. PR에는 미리보기 주소가 댓글로 달림.
- 끄기: Cloudflare 대시보드 > Workers & Pages > keyang-bp > Settings > 삭제. PC 프로그램·시트에는 영향 없음.

## 진행
- [x] 1일차 (12/11): 빈 페이지 배포, 맥 크롬에서 열림 확인. 회사 PC·폰에서 열리는지는 사용자 확인 대기.
- [x] 1.5일차 (12/11): 디자인 시안 '한 페이지 트리 메뉴'를 사이트 뼈대로 옮김. 왼쪽 메뉴 두 갈래(SA 통합 입고리스트 9개, 계양B/P 작업현황 7개), 접기·펼치기(이 기기에 기억), 항목마다 요약 카드·표, 표 안 검색, 엑셀 내려받기(CSV, 한글 안 깨짐), 주소 끝(#sa-list 등)으로 화면 기억, 폰에서는 '메뉴' 버튼. **데이터는 아직 예시(가짜)** — 화면 맨 위 노란 줄로 표시.
- [x] 1.6일차 (12/11): 현황판에 작업중 차량 표 + 부서별 작업중 막대. 표의 차량번호를 누르면 **차량 상세(보기만)**: 체류·진행 단계, 보험, 고객 합의, SA 전달사항, DMS 작업 이력, 부서 전달사항. 주소 `#car/차량번호`. 예시 데이터는 12가 3456, 34나 7890만 상세가 있고 나머지는 목록 값만 보임.
- [x] 2일차 (12/11): 로그인(Access, 본인 gmail만). `/api/me`에서 로그인한 메일이 나오는 것 확인.
- [x] 3일차 (12/11, 웹 쪽만): SA 화면 7개(현황판·통합목록·금일입고·작업중·선마감·세차·출고대기·담당SA별)와 차량 상세를 **실제 통합목록**에서 읽게 바꿈. DB(D1) 없이 서버가 시트 웹 앱(`action=web_list`, 읽기 전용 토큰)을 1분마다 읽음. 시트를 못 읽으면 예시 데이터 + 노란 띠에 이유. 실제면 초록 띠 '실제 시트 데이터 · 시트 갱신 …'.
  - [x] 시트 쪽 (12/11): 회사 PC에서 실제 코드를 새로 받아 백업(09_clasp\백업\sa_live_1211web) → 웹목록.js + doGet 한 줄 → clasp push → makeWebToken → SA 배포 @100(같은 주소). Cloudflare `SA_URL`·`SA_WEB_TOKEN` 비밀값은 사용자가 프로덕션·미리보기에 직접 넣음
- [x] 3.5일차 (12/11, 사용자 요청 '시트에 있는 것을 다'): 화면을 새로 흉내 내지 않고 **두 시트의 보이는 탭을 시트 모양 그대로**(글자·배경색·글자색·굵기·병합·칸 너비·체크박스) 그림. 왼쪽 메뉴 = 시트 탭 목록(탭 색 점). 위 현황판(고정 행) 그대로, 칸 이름 줄은 내려도 고정. 검색은 고정 행 아래 줄만 거름. 차량번호를 누르면 차량 상세(통합목록 한 줄).
- [x] 3.6일차 (12/11, 사용자 요청 '글씨 잘리고 시트랑 똑같다 → 읽기 쉽게, 너무 어둡지 않게, BMW 파일 활용'): 밝은 화면 + BMW Type Next Kr 글꼴(웹용으로 줄인 woff2, `web/assets/fonts`) + BMW 로고(`web/assets/img`). 데이터는 그대로이고 보여 주는 방식만 바꿈: 위 현황판 → 카드·작은 표, 아래 목록 → 화면 폭에 맞는 칸만 위 줄, 나머지·긴 글은 아래 줄에 '이름 값'으로(옆으로 잘리지 않음). 체크 칸 여러 개는 '표시' 태그로 묶음. 구역·담당SA 등은 누르는 필터. 머리글 눌러 정렬. 휴대폰은 차 한 대씩 카드.
  - 사용자 요청: IWS 관련 탭·칸은 가져오지 않음(이름에 IWS가 들어간 탭·칸 제외). 고객명·전화·연락처 칸도 제외.
  - 시트 쪽: `10_SA통합입고리스트/apps_script/웹시트.js` + Code.js doGet 한 줄(`web_tab`). 계양B/P작업현황도 SA 스크립트가 openById로 대신 읽음 → 비밀값 추가 없음.
  - [ ] 회사 PC에서 SA 스크립트에 올리기(실제 코드 새로 받아 백업 → 두 곳 추가 → push → 같은 배포 갱신)
- [ ] 진짜 주소(keyang-bp.pages.dev) 반영은 사용자가 말할 때까지 하지 않음 (12/11 사용자 결정)

## 파일
- `web/index.html` 화면 틀, `web/app.css` 모양, `web/app.js` 메뉴·검색·내려받기
- `web/sa-data.js` 통합목록 → 화면 변환(칸은 머리글 이름으로 찾음). 목록에 보이는 칸은 `LIST_COLS`, 상세 묶음은 `CAR_GROUPS`. 엑셀 내려받기는 모든 칸.
- `functions/api/tab.js` 탭 목록·탭 내용(시트 모양 그대로, 1분 재사용) — `?book=sa|bp&tab=이름`
- `functions/api/sa-list.js` 통합목록 읽기(차량 상세용)(로그인 확인 → 시트 웹 앱 → 1분 재사용), `functions/api/me.js` 로그인 확인용, `functions/_lib/access.js` 로그인 토큰 검사
- 시험: `node tests/access_test.mjs`, `node tests/sa_data_test.mjs`
- 메뉴는 시트의 보이는 탭 순서를 그대로 따름. 시트에서 탭을 숨기면 사이트에서도 빠짐. 못 읽을 때 쓰는 기본 목록은 `app.js` 맨 위 `BOOKS`
- 되돌리기: 시트 쪽은 Code.js의 `web_list` 한 줄과 웹목록.js를 지우고 push, 스크립트 속성 WEB_TOKEN 삭제. 웹은 Cloudflare에서 이전 배포로 Rollback.

## 아직 사용자가 정할 것
쓰는 사람 수(Access 무료 50명), 다른 사람 추가 여부, 누가 무엇을 고칠지, 월 5달러 여부, 회사 외부 서버 규정, 주소·색.
