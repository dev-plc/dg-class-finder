// 출석부(DB) 시트에 **직접 붙은** 스크립트. 배포 대상이 아니다.
// (dev 계정의 독립 프로젝트 — scripts/gas/doGet.js · 웹앱 v32~ — 와 다른 프로젝트다)
// 저장소의 사본이므로, 고치면 시트 쪽 GAS 에도 그대로 붙여넣을 것.
// 자세한 것은 scripts/gas/sheet-bound/README.md
//
// 고친 기록
//   2026-12-30 — 출석부(DB) 시트에 붙은 프로젝트. 낸 날짜로 기수를 가린다 (같은 사람이 지난 기수에 낸 같은 강의는 건너뛴다) ·
//     손으로 넣은 줄에 날짜를 적는다 · 여러 줄을 붙여넣으면 모두 처리한다 (전에는 첫 줄만)
//   2026-12-30 — 출석부(DB) 시트에 붙은 프로젝트. 파일 이름만 바꿨다 (옛 이름 과제제출.gs). 코드는 그대로
//   2026-12-27 — 출석부(DB) 시트에 붙은 프로젝트. 강의명을 J열(ID) 오른쪽에서만 찾는다 (A2 와 헷갈리지 않게)

// 출석부(DB) 2행에서 강의명을 찾기 시작하는 열 (0부터 — 10 = K열, ID 가 든 J열 바로 다음).
// A2 에는 결석자 확인에 쓸 강의('35강')를 적는다 (dgArchive.gs). A열부터 훑으면 그 칸을 35강
// 출석 열로 착각해, 과제를 내도 X 가 '과제' 로 안 바뀐다 — 오류도 안 난다.
var LECTURE_FROM_COL = 10;

// 그 강의 수업 날짜보다 이만큼(일) 넘게 먼저 낸 과제는 지난 기수 것이다 — docs/RULES.md '과제는 낸 날짜로 기수를 가린다'.
// ⚠️ scripts/sync-sheet-to-db.mjs 의 같은 이름과 **같은 숫자**여야 한다 (verify-gas-archive 가 견준다).
//    한쪽만 고치면 시트는 '과제' 인데 앱에는 제출이 없는(또는 그 반대의) 어긋남이 난다.
var HOMEWORK_LEAD_DAYS = 21;

/**
 * 문자열 정형화 함수 (공백 제거 및 소문자 변환)
 */
function normalizeString(str) {
  if (!str) return "";
  return String(str).replace(/\s+/g, "").toLowerCase();
}

/**
 * 손으로 넣거나 고칠 때 저절로 돈다 (onEdit). 여러 줄을 한꺼번에 붙여넣어도 모두 본다.
 */
function onEdit(e) {
  if (!e) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== '과제제출') return;

  var first = Math.max(2, e.range.getRow()), last = e.range.getRow() + e.range.getNumRows() - 1;   // 1행은 머리글이다
  if (last < first) return;
  // A열만 지운 것은 일부러 지운 것이다. 오늘 날짜로 다시 채우지 않는다
  fillHomeworkDates_(sheet, first, last - first + 1, e.range.getColumn() + e.range.getNumColumns() - 1 > 1);
  processAttendance(sheet, first, last - first + 1);
}

/**
 * 구글 폼 응답이 들어올 때 돈다 (트리거 onFormSubmit). 날짜는 폼이 적는다.
 */
function onFormSubmit(e) {
  if (!e) return;
  var sheet = e.range.getSheet();
  if (sheet.getName() !== '과제제출') return;
  processAttendance(sheet, e.range.getRow(), 1);
}

/**
 * 손으로 넣은 줄의 A열(타임스탬프) — 비어 있으면 오늘 날짜를 적고, '260823' 처럼 적었으면 진짜 날짜로 고친다.
 * 날짜가 있어야 어느 기수에 낸 것인지 가릴 수 있다.
 *
 * ⚠️ 표시 형식(setNumberFormat)은 건드리지 않는다. A열은 이미 '날짜 · 시간' 으로 정해진 표 열이고, 그런 열의 형식을 바꾸면 구글이 거절할 수 있다.
 */
function fillHomeworkDates_(sheet, row, count, stamp) {
  var tz = sheet.getParent().getSpreadsheetTimeZone(), rows = sheet.getRange(row, 1, count, 3).getValues(), changed = false;
  var today = Utilities.parseDate(Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), tz, 'yyyy-MM-dd');
  var dates = rows.map(function (r) {
    var was = r[0], when = homeworkDate_(was, tz);
    if (!String(r[2]).trim()) return [was];                          // 아이디가 없는 줄은 아직 과제가 아니다
    if (was === '' && stamp) when = today;
    if (!when || (was instanceof Date && was.getTime() === when.getTime())) return [was];
    changed = true;
    return [when];
  });
  if (changed) sheet.getRange(row, 1, count, 1).setValues(dates);
}

/**
 * A열에 적힌 것을 날짜로 읽는다. 못 읽으면 null.
 * '260823' 은 숫자로 들어오기도 하고, 날짜 형식인 칸에서는 2614년의 날짜로 들어오기도 한다 (1899년 말부터 센 날수라서).
 */
function homeworkDate_(value, tz) {
  var v = value;
  if (v instanceof Date) {
    if (v.getFullYear() >= 2000 && v.getFullYear() < 2100) return v;
    var p = Utilities.formatDate(v, tz, 'yyyy-MM-dd').split('-');
    v = Math.round((Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(1899, 11, 30)) / 864e5);
  }
  var s = String(v == null ? '' : v).trim();
  if (/^[34567]\d{4}$/.test(s)) s = new Date(Date.UTC(1899, 11, 30) + s * 864e5).toISOString().slice(0, 10);   // 날짜 형식이 없는 칸의 날짜 (46257)
  var m = s.match(/^(?:20)?(\d{2})(\d{2})(\d{2})$/) || s.match(/^20(\d{2})\s*[.\/-]\s*(\d{1,2})\s*[.\/-]\s*(\d{1,2})(?!\d)/);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > new Date(Date.UTC(2000 + +m[1], +m[2], 0)).getUTCDate()) return null;
  return Utilities.parseDate('20' + m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2), tz, 'yyyy-MM-dd');
}

/**
 * 과제제출 탭의 row 번째 줄부터 count 줄을 출석부(DB) 에 반영한다
 */
function processAttendance(sheet, row, count) {
  return markHomework_(sheet.getParent(), sheet.getRange(row, 1, count || 1, 7).getValues());
}

/**
 * 과제+소감문을 낸 사람의 결석 칸(X)을 '과제' 로 바꾼다. 폼 · 손 입력 · 일괄 동기화가 모두 이것을 쓴다.
 * rows: 과제제출 탭의 줄 (A 날짜 · C 아이디 · F 몇 강 · G 어떤 과제)
 * 돌려주는 것: { changed: 바꾼 칸, past: 지난 기수 것이라 건너뛴 줄 }
 */
function markHomework_(ss, rows) {
  var out = { changed: 0, past: 0 };
  rows = rows.filter(function (r) {
    // 빈 값이 있거나 '과제+소감문' 이 아니면 인정하지 않는다 (docs/RULES.md '어떤 제출이 인정인가')
    return r[2] && r[5] && r[6] && String(r[6]).indexOf('과제+소감문') !== -1;
  });
  var dbSheet = ss.getSheetByName('출석부(DB)');
  if (!rows.length || !dbSheet) return out;

  var tz = ss.getSpreadsheetTimeZone(), dbData = dbSheet.getDataRange().getValues();

  // 사람: 4행부터 J열(ID). 강의: 2행의 이름과 그 아래 3행의 수업 날짜
  var rowOf = {}, lectureOf = {};
  for (var i = 3; i < dbData.length; i++) {
    var id = normalizeString(dbData[i][9]);
    if (id && !rowOf[id]) rowOf[id] = i + 1;
  }
  for (var j = LECTURE_FROM_COL; j < dbData[1].length; j++) {
    var name = String(dbData[1][j]).trim();                          // 양옆 공백을 떼고 견준다 (띄어쓰기 오류 방지)
    if (name && !lectureOf[name]) lectureOf[name] = { col: j + 1, day: dbData[2][j] };
  }

  rows.forEach(function (r) {
    var at = rowOf[normalizeString(r[2])], lecture = lectureOf[String(r[5]).trim()];
    if (!at || !lecture) return;
    if (isPastCourse_(homeworkDate_(r[0], tz), lecture.day)) { out.past++; return; }

    // 기존 값이 'X' · 'x' 인 경우에만 '과제' 로 덮어쓴다.
    //
    // ⚠️ '◎'(지난 기수 이수)는 **결석이 아니다.** 덮으면 그 기록이 영영
    // 사라진다 — 되돌릴 길은 시트 버전 기록뿐이다. 조건에서 뺐다.
    var now = dbData[at - 1][lecture.col - 1];
    if (now !== 'X' && now !== 'x') return;
    dbSheet.getRange(at, lecture.col).setValue('과제');
    dbData[at - 1][lecture.col - 1] = '과제';                        // 같은 줄이 또 있어도 한 번만 센다
    out.changed++;
  });
  return out;
}

/**
 * 그 강의 수업 날짜의 3주 전보다 먼저 냈으면 지난 기수 것이다. 둘 중 하나라도 날짜를 모르면 지금 기수로 본다.
 */
function isPastCourse_(when, day) {
  if (!when || !(day instanceof Date)) return false;
  return when.getTime() < day.getTime() - HOMEWORK_LEAD_DAYS * 864e5;
}

/**
 * 과제제출 탭 전체를 출석부(DB) 에 한꺼번에 반영한다 (메뉴 '전체 결석 일괄 동기화')
 */
function syncAllAttendance() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var submitSheet = ss.getSheetByName('과제제출');
  if (!submitSheet || !ss.getSheetByName('출석부(DB)')) {
    SpreadsheetApp.getUi().alert('시트를 찾을 수 없습니다. 이름을 확인해 주세요.');
    return;
  }
  var done = markHomework_(ss, submitSheet.getDataRange().getValues().slice(1));
  SpreadsheetApp.getUi().alert(done.changed + '개의 결석 및 보충 표기가 [과제]로 일괄 변경되었습니다.'
    + (done.past ? '\n지난 기수 때 낸 과제 ' + done.past + '건은 건너뛰었습니다 (그 강의 수업 3주 전보다 먼저 낸 것).' : ''));
}
