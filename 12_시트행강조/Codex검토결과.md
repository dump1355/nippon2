## 높음

- [content.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/12_%EC%8B%9C%ED%8A%B8%ED%96%89%EA%B0%95%EC%A1%B0/extension/content.js:32): `//` 주석 뒤에 `const g = ...`가 같은 줄에 있어 실행되지 않습니다. 다음 줄에서 `g`를 참조하므로 첫 `draw()`가 `ReferenceError`로 중단됩니다. 오류가 나면 `requestAnimationFrame(draw)`까지 도달하지 못해 반복도 멈춥니다. **실제 상황:** 확장을 불러와도 띠가 표시되지 않고, 이후 스크롤이나 셀 이동에도 갱신되지 않습니다. **수정:** 주석과 `const g`를 별도 줄로 분리하고, 예외가 나더라도 다음 프레임 예약이 유지되도록 처리하세요.
- [content.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/12_%EC%8B%9C%ED%8A%B8%ED%96%89%EA%B0%95%EC%A1%B0/extension/content.js:42): `grid = g`도 주석 뒤에 있어 실행되지 않습니다. 위의 `const g` 문제를 고쳐도 `grid`가 계속 `null`이라 행을 찾지 못합니다. **실제 상황:** `findRow()`가 행을 반환하지 않아 띠가 계속 숨겨집니다. **수정:** `grid = g`를 주석 밖의 실행 코드로 옮기세요.
- [content.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/12_%EC%8B%9C%ED%8A%B8%ED%96%89%EA%B0%95%EC%A1%B0/extension/content.js:52): `band.style.top = ...`도 주석과 같은 줄에 있어 실행되지 않습니다. 앞선 문제를 고친 뒤에도 띠의 세로 위치가 선택된 행에 맞춰지지 않습니다. **수정:** 위치 계산문을 주석과 분리하세요.

## 중간

- [content.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/extension/content.js:49): `requestAnimationFrame`으로 매 프레임마다 문서의 `.active-cell-border`를 검색하고 각 요소 및 상위 요소의 스타일과 위치를 다시 계산합니다. **실제 상황:** 시트가 복잡하거나 선택 테두리 요소가 많으면 불필요한 레이아웃 계산이 반복돼 브라우저 부담이 늘 수 있습니다. **수정:** 선택·스크롤·창 크기 변경 등 필요한 시점에만 갱신하거나, 변화가 없을 때 측정 작업을 줄이세요.
- [content.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/12_%EC%8B%9C%ED%8A%B8%ED%96%89%EA%B0%95%EC%A1%B0/extension/content.js:30): 같은 그리드의 `.active-cell-border`가 여러 개면 가장 위·아래 좌표를 합칩니다. **실제 상황:** 범위 선택이나 여러 테두리가 잡히는 상태에서는 그 사이의 행까지 띠가 덮을 수 있습니다. **수정:** 실제 선택 셀의 테두리만 식별해 사용하거나, 여러 테두리일 때 의도한 범위를 별도로 판별하세요.

## 낮음

문제 없음: [manifest.json](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/12_%EC%8B%9C%ED%8A%B8%ED%96%89%EA%B0%95%EC%A1%B0/extension/manifest.json:6)은 `storage` 권한만 요청하고 시트 주소에 콘텐츠 스크립트를 제한합니다. [content.js](/C:/Users/KY-PAINT-C1/Documents/%ED%81%B4%EB%A1%9C%EB%93%9C%ED%94%84%EB%A1%9C%EC%A0%9D%ED%8A%B8/12_%EC%8B%9C%ED%8A%B8%ED%96%89%EA%B0%95%EC%A1%B0/extension/content.js:17)의 띠는 `pointer-events:none`이며, 확인한 코드에는 시트 셀을 수정하거나 외부로 전송하는 경로가 없습니다. 클릭·편집·복사·붙여넣기를 가로채는 이벤트 처리 코드도 없습니다. **불필요하게 과한 코드나 제거가 필요한 코드도 확인하지 못했습니다.**

테스트는 요청대로 실행하지 않았습니다. `e2e_test.py`는 선택·스크롤·색상 설정 등을 확인하지만 편집, 붙여넣기, 자동완성 동작을 검증하는 항목은 코드상 보이지 않습니다.

---
## Claude 확인·처리 (12/01)
- 높음 3건: 해당 없음. Codex 가 UTF-8 한글 주석을 다른 인코딩으로 읽어 줄이 붙어 보인 것. 파일은 33·44·56줄이 각각 따로이고 node --check 와 실제 크롬 시험 통과.
- 중간(매 프레임 부담): 가만히 15초 동안 스크립트 시간 0.36초(확장 없음 0.03초), 약 2%라 유지. 오류가 나도 반복이 이어지게 다음 프레임 예약을 맨 앞으로 옮김(반영).
- 중간(범위 선택): Shift·끌기·열 전체 선택 시험에서 처음 누른 칸의 행만 강조됨.
