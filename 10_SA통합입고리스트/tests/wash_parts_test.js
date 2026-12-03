// node tests\wash_parts_test.js  — 작업내용 → 엑셀 부위 표시 시험 (실제 엑셀에 입력된 줄과 맞춰 봄)
var p = require('../apps_script/세차부위.js').washParseText_;
var assert = require('assert');
var fails = 0;
function t(name, text, marks, extra) {
  var r = p(text);
  var ok = JSON.stringify(sortObj(r.marks)) === JSON.stringify(sortObj(marks));
  if (extra) { if (extra.ir !== undefined && r.ir !== extra.ir) ok = false; if (extra.wheel !== undefined && r.wheel !== extra.wheel) ok = false; if (extra.unsure !== undefined && (r.unsure.length > 0) !== extra.unsure) ok = false; }
  if (!ok) { fails++; console.log('FAIL', name, JSON.stringify(r)); } else console.log('ok  ', name);
}
function sortObj(o) { var k = Object.keys(o).sort(), x = {}; k.forEach(function (c) { x[c] = o[c]; }); return x; }

// 엑셀에 실제로 입력된 줄 (2026 11~12월)
t('43서1434', '전범퍼보수, 스포일러교환, 본네트보수', { K: 'R', M: 'R' }, { ir: false });
t('198도4080', '후범퍼교환, 내부점검 / 헤드레스트카트리지(좌,우)교환', { L: 'X' }, { ir: true });
t('390가6828', '후범퍼 교환, 디퓨져 교환, (좌)머플러 트림 교환', { L: 'X' }, { ir: false });
t('390가6880', '후 좌측휀더 보수 / 후 범퍼 탈장착 보수 /사고정비 -휠 얼라이먼트 조정 /진단 점검', { T: 'R', L: 'R' }, { ir: true, wheel: false });
t('02오3149', '후드 교환 / 전 범퍼 교환 ( 하단 스포일러 교환 ) / 전 좌측 휠아치 트림 교환', { M: 'X', K: 'X' }, { ir: false, wheel: false });
t('372거5949', '후 범퍼 교환 ( 디퓨져 교환 / 후 우측 반사등 교환 ) / 후 우측 휀더 미등 교환 / 트렁크 하부 보수도장', { L: 'X', V: 'R' });
t('223서3518', '전범퍼 보수 / 얼라이먼트 교정 / 시운전 테스트 / 시스템 점검 // (우)전륜 휠 보험사 지불보증 불가, 미작업 처리', { K: 'R' }, { ir: true });
t('158보1979', '전 범퍼 탈장착 보수 / 전 좌측 휀더 보수', { K: 'R', N: 'R' });
t('238수8119', '전범퍼교환', { K: 'X' });
t('09보6469', '후 범퍼 교환 / 후범퍼 블랙커버 교환', { L: 'X' });
t('232주9284', '전면그릴교환', { K: 'X' });
t('282머5655', '전면유리 교환', { AF: 'X' });
t('153모3081', '전 범퍼 교환 ( 우측 피니셔교환 , 우측 PDC 교환 )  / 라이트 및,내부점검', { K: 'X' }, { ir: true });
t('363거3940', '전범퍼보수, 전(우)휠교환, 얼라이먼트', { K: 'R' }, { ir: true, wheel: true });
t('220오5290', '전범퍼 교환, (우)덕트트림 교환', { K: 'X' });
t('170거6534', '후범퍼,스포일러,(우)텔램프 교환 - 소모품 선작업 진행후  4층 이동예정', { L: 'X', AK: 'X' });
t('209소5108', '후범퍼보수, 백도어트림보수', { L: 'R' });   // 백도어트림은 부속품 (엑셀에는 V=R 이 있으나 SA 직접 입력)
t('307버1276', '후 범퍼 교환 ( 중간 블랙 커버 ,우측 PDC , 우측 반사등 교환 ) / 후 우측 휀더 미등 교환 / 트렁크 보수', { L: 'X', V: 'R' });
t('358러3589', '좌측 사이드미러 교환 / 커버 교환', { AH: 'X' });
t('239머5828', '(좌)전도어 교환 / (좌)스텝 커버 보수 / 전범퍼 보수', { P: 'X', W: 'R', K: 'R' });
t('01보7611', '전범퍼 교환, (우)덕트커버 교환, (우)PDC센서 교환 본넷 교환 / (우)헤드램프 교환 / (우)전 휀더 교환 (내부파손 확인필요)', { K: 'X', M: 'X', AK: 'X', O: 'X' }, { unsure: true });
t('102더4050', '전 우측휠 아치 트림 교환 ( 전 우측 휀더 점검 ) / 전 우측도어 교환 ( 사이드미러및, 커버 교환 ) / 후 우측도어 교환 (유리기어 점검 , 도어캐치 교환 ) / 후 우측휀더 보수 (휠아치트림 교환 )/ 우측 사이드스텝 교환/ 전 양쪽 라이트 링 교환 사고정비 -전 우측 휠 교환 / 휠 얼라이먼트 조정', { Q: 'X', S: 'X', U: 'R', X: 'X' }, { ir: true, wheel: true });
t('빈 글', '', {}, { unsure: true });
t('DMS 형식', '[판금] 전범퍼교환, 피니셔(좌)교환  [도장] 전범퍼교환도장', { K: 'X' });
t('좌우 불명', '전도어 교환', {}, { unsure: true });
t('교환/보수 불명', '전범퍼 탈,장착', {}, { unsure: true });
t('줄 맨앞 좌 적용', '(좌)전휀다,전도어,스텝커버,사이드미러 교환 / (좌)후도어,미러커버 보수', { N: 'X', P: 'X', W: 'X', AH: 'X', R: 'R' });

console.log(fails ? ('실패 ' + fails + '개') : '모두 통과');
process.exit(fails ? 1 : 0);

