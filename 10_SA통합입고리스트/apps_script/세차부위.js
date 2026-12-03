/**
 * (12/03) 작업내용 글 → 업무현황 엑셀 부위 표시(X 교환 / R 보수) 판정.
 * 옛 입고리스트 웹 앱이 하던 일을 SA 시트 쪽으로 옮긴 것(옛 코드는 PC에 없어 새로 만듦). 순수 함수라 node 로 시험함: tests\wash_parts_test.js
 *
 * 엑셀 '○월' 시트 칸: K 전범퍼 / L 후범퍼 / M 본네트 / N·O 전휀더(좌·우) / P·Q 전도어 / R·S 후도어 / T·U 후휀더 / V 트렁크 /
 *   W·X 사이드스텝 / Y·Z A필러 / AA·AB B필러 / AC 리어패널 / AD 루프 / AE 프레임 / AF·AG 전·후면유리 / AH·AI 사이드미러 / AJ·AK 램프 /
 *   AL IR작업 / AM 휠
 * 판정하기 애매한 것은 표시하지 않고 unsure(확인필요)에 글로 남김 → 엑셀 입력 때 D열 메모로 붙음.
 */
var WASH_PARTS = [
  { re: /^(?:전면|전|프론트)?\s*(?:범퍼|그릴|키드니그릴|전면그릴)$/, one: 'K', front: true },
  { re: /^후면?\s*범퍼$|^리어\s*범퍼$/, one: 'L' },
  { re: /^범퍼$/, ambiguous: '범퍼(전/후 불명)' },
  { re: /^(?:본네트|본넷|보닛|후드|본네또)$/, one: 'M' },
  { re: /^전\s*(?:휀더|휀다|펜더|휜더)$/, two: ['N', 'O'] },
  { re: /^후\s*(?:휀더|휀다|펜더|휜더)$/, two: ['T', 'U'] },
  { re: /^(?:휀더|휀다|펜더)$/, ambiguous: '휀더(전/후 불명)' },
  { re: /^전\s*(?:도어|문|도아)$/, two: ['P', 'Q'] },
  { re: /^후\s*(?:도어|문|도아)$/, two: ['R', 'S'] },
  { re: /^(?:도어|도아)$/, ambiguous: '도어(전/후 불명)' },
  { re: /^(?:트렁크|트렁크\s*(?:하부|하단|상부)?|테일게이트|백도어|트렁크리드)$/, one: 'V' },
  { re: /^(?:사이드\s*스텝|스텝|스텝\s*커버|사이드스텝커버|사이드\s*실)$/, two: ['W', 'X'] },
  { re: /^A\s*필러$/i, two: ['Y', 'Z'] },
  { re: /^B\s*필러$/i, two: ['AA', 'AB'] },
  { re: /^리어\s*패널$|^후면\s*패널$/, one: 'AC' },
  { re: /^(?:루프|파노라마\s*(?:글라스\s*)?루프|파노라마\s*글라스\s*루프)$/, one: 'AD' },
  { re: /^프레임$|^(?:사이드)?\s*멤버$/, one: 'AE' },
  { re: /^(?:전면\s*(?:유리|글라스)|윈드\s*쉴드|앞유리)$/, one: 'AF' },
  { re: /^(?:후면\s*(?:유리|글라스)|리어\s*글라스|뒷유리)$/, one: 'AG' },
  { re: /^(?:사이드\s*미러|미러|도어\s*미러|사이드미러\s*(?:본체)?)$/, two: ['AH', 'AI'] },
  { re: /^(?:헤드\s*램프|헤드\s*라이트|헤드램프|라이트|램프|텔\s*램프|테일\s*램프|후미등)$/, two: ['AJ', 'AK'] }
];

var WASH_IR_RE = /얼라이먼?트?|얼라이|내부\s*점검|헤드\s*레스트|에어백|레이저\s*라이트|레이져\s*라이트|셋팅|세팅|캘리/;
var WASH_SKIP_WORDS = /탈\s*,?\s*장착|탈\s*,?\s*부착|탈거|탈부착|탈장착/g;

function washSide_(s) {
  // '(좌)' '(우)' '(좌,우)' '좌측' '우측' '양쪽' → 'L' 'R' 'LR' 또는 ''
  var l = /좌/.test(s), r = /우/.test(s);
  if (/양쪽|양측/.test(s)) l = r = true;
  return l && r ? 'LR' : l ? 'L' : r ? 'R' : '';
}

// 한 줄(구분 '/' 로 나눈 조각) 안에서 ',' 로 나눈 항목들을 읽음. 뒤쪽 동작(교환/보수)이 앞 항목들에 걸림.
function washParseText_(text) {
  var out = { marks: {}, ir: false, wheel: false, unsure: [] };
  var t = String(text || '').replace(/\r?\n/g, ' / ').replace(/\s+/g, ' ');
  if (!t.trim()) { out.unsure.push('작업내용 없음'); return out; }
  var whole = t;
  // DMS 작업명 형식 '[판금] ... [도장] ... [IR] ...' 이면 부위는 [판금] 부분에서만 읽음 (도장 작업명에 같은 부위가 또 나오므로)
  if (/\[(?:판금|도장|IR)\]/.test(t)) {
    var m = t.match(/\[판금\]([^\[]*)/);
    t = m ? m[1] : '';
  }
  if (WASH_IR_RE.test(whole)) out.ir = true;
  // 휠: '휠' 이 교환 대상일 때 (휠아치·휠 얼라이먼트 제외)
  if (/휠(?!\s*아치)(?!\s*얼라이)(?:\s*및\s*타이어)?\s*교환/.test(whole.replace(/\(\s*[^)]*\)/g, ' '))) out.wheel = true;

  // 괄호 안 글은 부속품·메모이므로 부위 판정에서 빼되, '확인필요' 류가 있으면 기억해 둠 (괄호 안의 '/' 때문에 줄이 쪼개지지 않게 먼저 치환)
  var parens = [];
  t = t.replace(/\(\s*([^()]*)\)/g, function (all, inner) {
    if (/^(?:좌|우|좌\s*[,\/]\s*우|우\s*[,\/]\s*좌|좌측|우측|양쪽|양측)$/.test(inner.trim())) return ' ' + inner.trim() + ' ';   // 방향 표시는 남김
    parens.push(inner); return ' \u0001' + (parens.length - 1) + '\u0001 ';
  });
  var segs = t.replace(/사고\s*정비\s*-?/g, ' / ').split(/\s*\/\s*|\s*\/\/\s*|\s*;\s*/);
  segs.forEach(function (seg) {
    if (!seg.trim()) return;
    var flags = [];
    var plain = seg.replace(/\u0001(\d+)\u0001/g, function (all, n) {
      if (/확인\s*필요|예상|점검\s*필요|내부파손/.test(parens[+n])) flags.push(parens[+n].trim());
      return ' ';
    });
    plain = plain.replace(/-->.*$/, function (all) { flags.push('글 수정 흔적(' + all.trim() + ')'); return all.replace(/^-->/, ' '); });
    plain = plain.replace(/\s+[-–]+\s+.*$/, '');   // ' - 소모품 선작업…' 같은 뒤쪽 메모는 뺌
    plain = plain.replace(WASH_SKIP_WORDS, ' ');
    var segSide = washSide_((seg.match(/^\s*(좌측|우측|좌\s*[,\/]\s*우|우\s*[,\/]\s*좌|좌|우|양쪽|양측)(?=\s|[가-힣]|$)/) || [0, ''])[1]);   // 줄 맨 앞 '(좌)' 는 그 줄 전체에 적용
    var items = plain.split(/\s*,\s*|\s*·\s*|(?<=교환|보수)\s+(?=\S)/).map(function (x) { return x.trim(); }).filter(String);
    // 동작이 마지막 항목에만 있으면 앞 항목들에도 걸림. 각 항목에 동작이 있으면 그것을 씀.
    var lastAct = null;
    for (var i = items.length - 1; i >= 0; i--) {
      var a = washAct_(items[i]);
      if (a) lastAct = a; else if (lastAct) items[i] = items[i] + ' ' + (lastAct === 'X' ? '교환' : '보수');
    }
    items.forEach(function (it0) {
      var a = washAct_(it0);
      var name = it0.replace(/교환|보수도장|보수|수리|판금|점검|확인|도장/g, ' ').replace(/\s+/g, ' ').trim();
      var side = washSide_(name) || segSide;
      var core = name.replace(/\s*(?:좌측|우측|좌|우|양쪽|양측)\s*/g, ' ').replace(/\s+/g, ' ').trim();
      core = core.replace(/^(전|후)\s*(?=\S)/, '$1 ').replace(/^(전|후)\s+(?=범퍼|휀더|휀다|펜더|도어|도아|문|그릴)/, '$1');
      var normalized = core.replace(/\s+/g, ' ');
      var hit = null;
      WASH_PARTS.forEach(function (p) { if (!hit && (p.re.test(normalized) || p.re.test(normalized.replace(/\s/g, '')))) hit = p; });
      if (!hit) return;   // 부속품(덕트커버·PDC·디퓨져 등)은 표시 안 함
      if (!a) { out.unsure.push(core + '(교환/보수 불명)'); return; }
      if (hit.ambiguous) { out.unsure.push(hit.ambiguous); return; }
      if (hit.one) { setMark_(out.marks, hit.one, a); }
      else {
        if (!side) { out.unsure.push(core + '(좌/우 불명)'); return; }
        if (side.indexOf('L') >= 0) setMark_(out.marks, hit.two[0], a);
        if (side.indexOf('R') >= 0) setMark_(out.marks, hit.two[1], a);
      }
      flags.forEach(function (f) { out.unsure.push(core + '(' + f + ')'); });
      flags = [];
    });
  });
  // 중복 정리
  var seen = {}; out.unsure = out.unsure.filter(function (u) { if (seen[u]) return false; seen[u] = 1; return true; });
  return out;
}
function washAct_(s) { return /교환/.test(s) ? 'X' : /보수|수리|판금/.test(s) ? 'R' : null; }
function setMark_(marks, col, a) { if (marks[col] === 'X') return; marks[col] = a; }   // 교환(X)이 보수(R)보다 우선

if (typeof module !== 'undefined' && module.exports) module.exports = { washParseText_: washParseText_ };


