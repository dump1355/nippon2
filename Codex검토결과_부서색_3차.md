### 중간

- [iws/부서색.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/_logs/codex_color_1201/v3/iws/%EB%B6%80%EC%84%9C%EC%83%89.js:217) — IR 탭의 조건부 서식 중 지정된 경우만 색을 바꾸고, 나머지는 원래 규칙을 유지합니다. **상황:** 유지된 규칙이 밝은 바탕·어두운 글자 등 낮은 대비를 적용할 수 있어, 모든 칸의 대비가 좋다고 보장하기 어렵습니다. **고칠 방법:** 실제 IR 탭의 조건부 서식 규칙을 전부 확인하고, 어두운 탭에 적용되는 모든 규칙에 대비가 맞는 바탕·글자색을 지정하세요.

### 높음 / 낮음

없음. `deptWrite_`는 입력·전달사항 보존 경로를 유지하고, 작업내용과 RichText 색은 새로고침 때 다시 칠하도록 되어 있습니다([iws/부서탭.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/_logs/codex_color_1201/v3/iws/%EB%B6%80%EC%84%9C%ED%83%AD.js:273), [iws/부서색.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/_logs/codex_color_1201/v3/iws/%EB%B6%80%EC%84%9C%EC%83%89.js:198)). 파일만 읽었으며 코드는 바꾸지 않았습니다.