/* (12/03) DMS 노트의견 끝의 "차종코드 / 컬러코드" 읽기
 * 예) "삼성 대물 20261202-01168 / G30 / A90 /"  →  { body: 'G30', color: 'A90' }
 * IWS에 차종·컬러코드가 없을 때만 빈칸을 메우는 용도 (IWS 값이 있으면 그대로 씀, SA가 적은 컬러코드가 제일 먼저).
 * 여러 개면 마지막 것. 못 찾으면 둘 다 빈 글. */
function noteCodes_(note) {
  var s = String(note || '');
  var re = /(?:^|[\s\/.])([A-Z]\d{2}|NA\d)\s*[\/. ]\s*([A-Z0-9]{3})(?=$|[\s\/.])/g;
  var m, last = null;
  while ((m = re.exec(s))) last = m;
  return last ? { body: last[1], color: last[2] } : { body: '', color: '' };
}

if (typeof module !== 'undefined' && module.exports) module.exports = { noteCodes_: noteCodes_ };
