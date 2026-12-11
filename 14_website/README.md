# 14_website (웹사이트) — 시트 대신 쓸 웹사이트 (12/11 시작)

계획: Claude 문서 '계양 B/P 웹사이트 전환 계획'. 하루에 한 조각씩 만든다.

## 1일차 (12/11): 빈 페이지
- `web/index.html` 한 장. 시트·DMS와 연결 없음.
- Cloudflare Pages가 GitHub 저장소(nippon2)의 이 폴더를 그대로 올린다.
  - 프로젝트 이름: keyang-bp (주소 keyang-bp.pages.dev, 이미 쓰는 이름이면 다른 이름)
  - Framework: None, Build command: 비움, Build output directory: `14_website/web`
- 끄기: Cloudflare 대시보드 > Workers & Pages > 프로젝트 > Settings > 삭제. PC 프로그램·시트에는 영향 없음.
