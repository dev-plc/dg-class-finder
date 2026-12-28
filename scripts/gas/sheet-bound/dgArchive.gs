// 출석부(DB) 시트에 **직접 붙은** 스크립트. 배포 대상이 아니다 — 저장만 하면 된다.
// (dev 계정의 독립 프로젝트 — scripts/gas/doGet.js · 웹앱 — 와 다른 프로젝트다)
// 저장소의 사본이므로, 고치면 시트 쪽 GAS 에도 그대로 붙여넣을 것.
// 자세한 것은 scripts/gas/sheet-bound/README.md '출석부 보관'
//
// 출석부 보관 · 결석자 확인 (DG)
//   dgArchive v12 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-29 · '보기용 시트 지정' 이 DB 백업(doGet.js v39)에도 어느
//     파일인지 알려 준다. ⚠️ 이미 지정했어도 붙여넣은 뒤 **한 번 더 지정한다** — 같은 주소로, '지금 내보낼까요?' 는 아니요)
//   dgArchive v11 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-28 · v9 와 v10 을 합친 것. 새로 더한 것은 없다)
//   dgArchive v10 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-28 · 지난 주차 탭 옮기기: 깨진 담당교역자를 지금 명단으로
//     채움 · 강의 순서대로 · 백업 탭은 숨긴 채로. v6 위에서 만들었다)
//   dgArchive v9 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-28 · '현장참석' 탭을 안다: 주차 사본 메모에
//     '온라인 O1 → C3 현장참석' 을 적고, 보관 · 비우기 · 새 기수 시작에 넣는다. 탭이 없어도 다른 일은 그대로 된다)
//   dgArchive v8 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-28 · '새 기수 시작' 이 김밥 수식을 맞출 때 날짜로 적은
//     신청('8/2만')도 읽게 한다. 앱(doGet.js v37)이 자유교제처럼 이름이 겹치는 주를 그렇게 적는다)
//   dgArchive v7 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-28 · '새 기수 준비' 메뉴 추가: 보관용에 넣기 · 비우기 ·
//     새 기수 시작). 비우기는 doGet.js v36 이 남긴 DB 백업 표시가 있어야 열린다
//   dgArchive v6 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · '4. 공유내용 복사' 추가)
//   dgArchive v5 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · 빠르게: 손으로 만든 사본은 정렬 전에 수식을
//     값으로(물어보고) · 머리글만 필요할 때 출석부(DB) 를 통째로 안 읽음 · 걸린 시간을 단계별로 보여 줌)
//   dgArchive v4 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · 주차 사본 흐름에 맞춤: 사본 만들기 ·
//     사본에 필터 + 담당교역자 순 정렬 · 사본을 내보내기. v3 는 셋 다 출석부(DB) 에 했다)
//   dgArchive v3 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · 결석자 확인이 A2 에 적은 강의를 따른다)
//     ⚠️ 과제제출.gs 도 같이 바꿔 붙인다 — 옛것은 A2 의 '35강' 을 출석 열로 착각한다
//   dgArchive v2 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · '옮긴 원본 탭 지우기' 추가)
//   dgArchive v1 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12 · classfinder archiveAttendance.js 에서 옮김)
//
// 매주 하는 일 (사용자 흐름, 2026-12 확인)
//   1. 출석부(DB) 를 복사해 '출석부(N강)' 탭을 만들고 메모 열을 비운다   → '이번 주 사본 만들기'
//   2. 그 **사본에** 종이 출석부의 결석 사유 · 특이사항을 적는다          (손으로)
//   3. 메모가 있거나 결석인 줄만 걸러 담당교역자 순으로 본다              → '결석자·특이사항 확인'
//   4. 사본을 **다른 스프레드시트(보기용)에 값만** 내보낸다                → '보기용으로 내보내기'
// ⚠️ 메모는 사본에만 있다. 출석부(DB) 를 '출석부(N강)' 이름으로 내보내면 메모 없는 탭이 메모 있는 탭을 덮는다.
// ⚠️ 출석부(DB) 에는 필터도 정렬도 걸지 않는다. 행 순서가 앱의 조원 차례 · 종이 출석부 차례다 (sheet_row).
//
// 사본은 수식을 값으로 굳혀 만든다. 수식째 쌓으면 사람마다 IMPORTRANGE 가 따라 들어와 시트가 무거워지고,
// 나중에 참조 탭이 바뀌면 지난 사본의 값이 틀어진다 (28~35강 사본의 담당교역자가 전부 '미등록' · '확인필요' 가 됐다).
// classfinder 는 8,000개에서 열기가 2~3분 걸려 동기화가 실패했다. DG 는 2026-12 기준 이미 약 42,000개다
// (결석자(N강) · 출석부(N강) 탭) — 메뉴 '지난 주차 탭 옮기기 (값만)' 로 보기용 시트에 옮긴 뒤
// '옮긴 원본 탭 지우기 (확인 후)' 로 원본을 지운다.
//
// ⚠️ 보기용 시트의 주소 · 실명을 이 코드나 저장소 문서 · 커밋에 적지 않는다. 주소는 메뉴 창에만
//    붙여 넣는다 (스크립트 속성에 저장된다).
// ⚠️ onOpen 을 여기서 만들지 않는다. onOpen.gs 의 onOpen 안에서 dgaAddMenu(); 한 줄로 부른다.
// 전역 이름은 전부 dga / DGA_ 로 시작한다 (같은 프로젝트의 다른 파일과 안 부딪히게).

var DGA_VERSION = 12;

// ── 시트에 맞춰 고칠 곳 ─────────────────────────────────────────────
var DGA_ROSTER_TAB  = '출석부(DB)';           // 지금 쓰는 출석부 탭 이름 (2026-12 확인)
var DGA_ID_HEADER   = 'ID';                   // 머리글 줄을 찾는 열 이름 (위 10줄 안)
var DGA_NOTE_HEADER = '.note';                // 특이사항 메모 열
var DGA_SORT_HEADER = '담당교역자';           // 결석자 확인 뒤 오름차순으로 정렬하는 열
var DGA_STAFF_BROKEN = ['미등록', '확인필요'];   // 참조 탭이 바뀌어 깨진 담당교역자. 옮길 때 지금 명단으로 채운다
var DGA_SHARE_HEADERS = ['담당교역자', 'Team', 'ID', '.note'];   // 공유내용 복사의 열 차례
var DGA_SHARE_SEP   = '\t';                   // 열 사이. 탭 = 시트에서 셀을 복사한 것과 같다 (시트에 붙이면 칸이 나뉜다)
var DGA_WEEK_TAB    = /^(?:출석부|결석자)\((\d+(?:-\d+)?강)\)$/;   // 주차 사본 탭 이름. 괄호 안이 강의명
var DGA_SKIP_LABELS = ['휴강', '자유교제'];   // 보관할 강의로 고르지 않는 강의명
var DGA_FLAG_STATUS = ['X', 'x', '과제'];     // 결석자 확인에 걸리는 값
var DGA_WEEKDAY     = 'SATURDAY';             // 자동 내보내기 요일 (ScriptApp.WeekDay 이름)
var DGA_HOUR        = 21;                     // 자동 내보내기 시각 (21 = 밤 9~10시 사이)
var DGA_TZ          = 'Asia/Seoul';
// 지난 주차 탭 옮기기에서 고르는 탭. 출석부(DB) 자체 · 출석부(테스트) 는 안 맞는다.
var DGA_OLD_TAB_PATTERNS = [/^(결석자|출석부)\(\d+강\)$/, /^출석부\(DB\).*(백업|개편)/];
var DGA_MOVE_BUDGET_MS = 270000;              // 4분 30초. 실행 한도(6분) 전에 멈추고 '한 번 더' 를 알린다
var DGA_DELETE_BUDGET_MS = 180000;            // 3분. 견주기를 여기서 멈춘다 — 확인 창과 지우기에 쓸 시간을 남긴다
// 새 기수 준비 — 보관용 · DB 에 담는 탭. doGet.js 의 DG_ARCHIVE_TABS 와 같아야 한다 (주차 사본은 DGA_WEEK_TAB).
var DGA_KEEP_TABS   = ['출석부(DB)', 'DG신청', '과제제출', '김밥', '하차', '돌봄일정', '일정', 'DG링크', '현장참석'];
var DGA_CLEAR_TABS  = ['출석부(DB)', 'DG신청', '과제제출', '하차', '돌봄일정', '현장참석'];   // 비우는 탭
var DGA_ONSITE_TAB  = '현장참석';             // 온라인 성도의 현장참석 (앱이 적는다). 한 번도 안 썼으면 없다 — 없어도 멈추지 않는다
var DGA_FORM_TABS   = ['DG신청', '과제제출'];  // 폼 응답 탭 — 줄을 지우고 수식을 다시 깐다
var DGA_CARE_TAB    = '돌봄일정';
var DGA_LUNCH_TAB   = '김밥';
var DGA_CLEAR_HEADERS = { '과제제출': '아이디', '돌봄일정': '비고' };   // 머리글 줄을 찾는 이름 (나머지는 ID)
var DGA_DATE_TABS   = ['김밥', '하차'];         // 머리글의 강의명 · 날짜가 출석부(DB) 와 같은 탭 — 새 기수 시작이 같이 바꾼다
var DGA_PRACTICE    = /연습/;                  // 파일 이름에 이 글자가 있으면 연습용 사본. ⚠️ 진짜 시트 이름에는 쓰지 말 것
var DGA_CLEAR_WAIT_MS = 30000;                // 표식을 지운 뒤, 막 읽고 있던 동기화가 끝나기를 기다리는 시간
// ────────────────────────────────────────────────────────────────────

var DGA_PROP_TARGET = 'DG_ARCHIVE_TARGET';    // 보기용 스프레드시트 ID (코드에 적지 않고 여기 기억한다)
var DGA_PROP_DATES  = 'DG_ARCHIVE_DATES';     // 그 보기용 시트를 지정한 과정의 수업 날짜들
var DGA_PROP_KEEP   = 'DG_KEEP_TARGET';       // 보관용 스프레드시트 ID
var DGA_PROP_CLEAR  = 'DG_CLEAR_STATE';       // 비우기가 어디까지 됐나 { cohort, row, col, lastDate, left, rows }
var DGA_STAMP_KEY   = 'dg_archive_stamp';     // DB 백업 표시 (문서 메타데이터). doGet.js 의 DG_ARCHIVE_STAMP_KEY
var DGA_VIEW_KEY    = 'dg_archive_view';      // 보기용 시트 { id, cohort } (문서 메타데이터). DB 백업이 읽는다. doGet.js 의 DG_ARCHIVE_VIEW_KEY
var DGA_WEEKLY_FN   = 'dgaArchiveWeekly';

// ============================================================================
// 메뉴 — 기존 onOpen 안에서 dgaAddMenu(); 한 줄로 부른다. 여기서 onOpen 을 만들지 않는다.
// ============================================================================

function dgaAddMenu() {
  SpreadsheetApp.getUi().createMenu('출석부 보관')
    .addItem('1. 이번 주 사본 만들기', 'dgaMakeWeek')
    .addItem('2. 결석자·특이사항 확인 (담당교역자 순)', 'dgaAbsenceFilter')
    .addItem('3. 보기용으로 내보내기', 'dgaArchiveNow')
    .addItem('4. 공유내용 복사', 'dgaShareCopy')
    .addItem('필터 해제', 'dgaAbsenceFilterClear')
    .addSeparator()
    .addItem('보기용 시트 지정 (과정마다 한 번)', 'dgaSetTarget')
    .addItem('자동 내보내기 끄기', 'dgaArchiveOff')
    .addSeparator()
    .addItem('지난 주차 탭 옮기기 (값만)', 'dgaMoveOldTabs')
    .addItem('옮긴 원본 탭 지우기 (확인 후)', 'dgaDeleteMovedTabs')
    .addItem('점검 (읽기만)', 'dgaCheck')
    .addToUi();
  SpreadsheetApp.getUi().createMenu('새 기수 준비')
    .addItem('보관용 시트 지정 (기수마다 한 번)', 'dgaSetKeep')
    .addItem('1. 보관용에 넣기 (값만)', 'dgaKeepAll')
    .addItem('2. 비우기 (확인 후)', 'dgaClearCourse')
    .addItem('3. 새 기수 시작', 'dgaStartCourse')
    .addSeparator()
    .addItem('새 기수 준비 점검 (읽기만)', 'dgaCourseCheck')
    .addToUi();
}

// 보기용 스프레드시트를 정한다. 매주 자동 내보내기도 여기서 건다.
function dgaSetTarget() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  var layout = dgaHead_(ss).layout;

  var r = ui.prompt('보기용 시트 지정',
    '주차 사본을 내보낼 스프레드시트의 주소(URL)를 붙여 넣으세요.\n' +
    '이 과정 동안은 다시 묻지 않습니다. 매주 ' + dgaWhen_() + '에 그 주 사본을 자동으로 내보냅니다.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return '취소';

  var id = dgaSpreadsheetId_(r.getResponseText());
  if (!id) { ui.alert('주소에서 스프레드시트 ID 를 찾지 못했습니다. docs.google.com/spreadsheets/d/… 주소를 붙여 넣으세요.'); return '실패'; }
  if (id === ss.getId()) { ui.alert('지금 이 출석부 시트의 주소입니다. 보기용으로 쓸 다른 스프레드시트의 주소를 넣으세요.'); return '실패'; }
  var target;
  try { target = SpreadsheetApp.openById(id); }
  catch (e) { ui.alert('그 스프레드시트를 열 수 없습니다. 이 계정에 편집 권한이 있는지 확인하세요.\n\n' + e.message); return '실패'; }

  props.setProperty(DGA_PROP_TARGET, id);
  dgaTellBackup_(ss, id);
  props.setProperty(DGA_PROP_DATES, JSON.stringify(dgaKeys_(layout)));
  dgaRemoveTrigger_();
  ScriptApp.newTrigger(DGA_WEEKLY_FN).timeBased()
    .onWeekDay(ScriptApp.WeekDay[DGA_WEEKDAY]).atHour(DGA_HOUR).inTimezone(DGA_TZ).create();

  var msg = '보기용 시트: ' + target.getName() + '\n매주 ' + dgaWhen_() + '에 그 주 사본을 자동으로 내보냅니다 (사본이 없으면 건너뜁니다).' + dgaZoneWarn_(ss, target);
  if (ui.alert('보기용 시트 지정', msg + '\n\n지금 한 번 내보낼까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) dgaArchiveNow();
  return msg;
}

// DB 백업(다른 프로젝트)이 보기용의 지난 주차 탭도 담게, 어느 파일인지를 이 시트의 문서 메타데이터에 남긴다.
// 스크립트 속성은 프로젝트마다 따로라 저쪽에서 안 보인다. 기수도 적어, 새 기수에 다시 지정하기를 잊으면 백업이 멈춘다.
function dgaTellBackup_(ss, id) {
  var value = JSON.stringify({ id: id, cohort: (dgaMark_(ss) || {}).cohort || '' });
  var old = ss.getDeveloperMetadata().filter(function (m) { return m.getKey() === DGA_VIEW_KEY; })[0];
  if (old) old.setValue(value);
  else ss.addDeveloperMetadata(DGA_VIEW_KEY, value, SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
}

// 보고 있는 주차 사본을, 다른 탭을 보고 있으면 이번 주 사본을 내보낸다.
function dgaArchiveNow() {
  return dgaTry_('보기용으로 내보내기', function (ui, title) {
    var targetId = PropertiesService.getScriptProperties().getProperty(DGA_PROP_TARGET);
    if (!targetId) {
      if (ui.alert('보기용 시트가 아직 없습니다', '지금 지정할까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) return dgaSetTarget();
      return '보기용 시트 없음';
    }
    var sheet = dgaWeekSheet_(SpreadsheetApp.getActive());
    if (sheet && SpreadsheetApp.openById(targetId).getSheetByName(sheet.getName()) &&
        ui.alert(title, "보기용 시트에 '" + sheet.getName() + "' 탭이 이미 있습니다. 지금 사본으로 바꿀까요?\n(보기용에서 직접 고친 내용은 없어집니다)",
                 ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소';
    var res = dgaCopy_(sheet);
    ui.alert(title, res.message, ui.ButtonSet.OK);
    return res.message;
  });
}

// 트리거가 부른다. 창을 띄울 수 없다. 실패는 삼키지 않고 오류로 끝낸다 → 구글이 실패 메일을 보낸다.
function dgaArchiveWeekly() {
  var res = dgaCopy_(dgaThisWeek_(SpreadsheetApp.getActive()).sheet);
  Logger.log(res.message);
  return res.message;
}

function dgaArchiveOff() {
  var n = dgaRemoveTrigger_();
  var msg = n ? '자동 내보내기를 껐습니다. 다시 켜려면 보기용 시트 지정을 하세요.' : '내 계정으로 켠 자동 내보내기가 없습니다.';
  SpreadsheetApp.getUi().alert(msg);
  return msg;
}

// 트리거는 만든 사람 것만 보이고 지워진다. 지정은 한 사람(한 계정)이 맡는다.
function dgaRemoveTrigger_() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === DGA_WEEKLY_FN) { ScriptApp.deleteTrigger(t); n++; }
  });
  return n;
}

// ============================================================================
// 주차 사본 — 출석부(DB) 를 값으로 굳혀 '출석부(N강)' 탭으로 만든다
// ============================================================================

function dgaMakeWeek() {
  return dgaTry_('이번 주 사본 만들기', function (ui, title) {
    var ss = SpreadsheetApp.getActive();
    var week = dgaThisWeek_(ss);
    if (week.sheet) {
      dgaShow_(ss, week.sheet);
      ui.alert(title, "'" + week.name + "' 탭이 이미 있어 그대로 두었습니다. 새로 만들려면 그 탭의 이름을 바꾸거나 지운 뒤 다시 누르세요.", ui.ButtonSet.OK);
      return '이미 있음';
    }
    var made = dgaMakeWeek_(ss, week);
    ui.alert(title, made.message, ui.ButtonSet.OK);
    return made.message;
  });
}

// 화면 없이 만든다. 메모 열은 비우고 A2 에 강의명을 적는다. 출석부(DB) 는 읽기만 한다.
function dgaMakeWeek_(ss, week) {
  var clock = dgaClock_();
  var src = dgaRead_(ss), layout = src.layout;
  clock.lap('읽기');
  var copy = src.sheet.copyTo(ss);
  clock.lap('복사');
  var done;
  try {
    var f = copy.getFilter();
    if (f) f.remove();                                    // 출석부(DB) 에 필터가 남아 있어도 사본은 전체로 시작한다
    done = dgaFreeze_(copy, src.values, src.formulas);
    var first = layout.head + 2;
    copy.getRange(first, layout.note + 1, src.values.length - first + 1, 1).clearContent();
    if (layout.head) copy.getRange(layout.head, layout.note + 1).setValue(week.pick.name);
    var guests = dgaOnsiteMemo_(ss, copy, src, week.pick);
    copy.setName(week.name);
    clock.lap('값으로');
  } catch (e) {
    try { ss.deleteSheet(copy); } catch (e2) {}           // 반쯤 된 탭을 남기지 않는다
    throw e;
  }
  dgaShow_(ss, copy);
  return {
    sheet: copy,
    message: "'" + week.name + "' 탭을 만들었습니다 (" + week.pick.date + ' 수업 · 메모 열은 비움 · 수식 ' + done.formulas + '칸은 값으로).\n' +
             '만든 뒤에 출석부(DB) 에서 바뀐 출석은 이 탭에 따라오지 않습니다.' + guests +
             (done.errors ? '\n⚠️ 출석부(DB) 에서 이미 오류였던 칸이 ' + done.errors + '개 있습니다.' : '') + '\n' + clock.text()
  };
}

// 그 주에 현장에 온 온라인 성도의 메모 칸에 '온라인 O1 → C3 현장참석' 을 적는다. 그래서 공유내용에도 나온다.
// 조장이 종이에 따로 안 적어도 되게 하려는 것이다. 탭이 없거나 못 읽어도 사본은 그대로 만든다.
function dgaOnsiteMemo_(ss, copy, src, pick) {
  var tab = ss.getSheetByName(DGA_ONSITE_TAB);
  if (!tab) return '';
  var tz = ss.getSpreadsheetTimeZone(), low = function (v) { return String(v).trim().toLowerCase(); };
  var v = tab.getDataRange().getValues(), head = -1;
  for (var i = 0; i < Math.min(10, v.length) && head === -1; i++) if (v[i].map(low).indexOf('id') !== -1) head = i;
  var days = head === -1 ? [] : dgaDateCols_(v[head], tz);
  var at = days.filter(function (d) { return d.date === pick.date; })[0];
  if (!at) return "\n⚠️ '" + DGA_ONSITE_TAB + "' 탭에서 " + pick.date + ' 열을 찾지 못해, 온라인에서 오신 분의 메모는 못 적었습니다.';
  var key = function (x) { return String(x).replace(/\s+/g, '').normalize('NFC'); };
  var idCol = v[head].map(low).indexOf('id'), went = {};
  v.slice(head + 1).forEach(function (row) {
    var t = String(row[at.col]).trim();
    if (key(row[idCol]) && t && !/예정$/.test(t)) went[key(row[idCol])] = t;
  });
  var names = src.values[src.layout.head].map(low), id = names.indexOf('id'), team = names.indexOf('team'), n = 0;
  for (var r = src.layout.head + 1; r < src.values.length; r++) {
    var to = went[key(src.values[r][id])];
    if (!to) continue;
    copy.getRange(r + 1, src.layout.note + 1).setValue('온라인 ' + (team === -1 ? '' : String(src.values[r][team]).trim() + ' ') + '→ ' + to + ' 현장참석');
    n++;
  }
  return n ? '\n온라인에서 현장에 온 ' + n + '명은 메모 열에 적어 두었습니다.' : '';
}

// 머리글 줄에서 날짜 열들 [{ col(0부터), date }]
function dgaDateCols_(row, tz) {
  var out = [];
  row.forEach(function (raw, c) { var p = dgaParseDate_(raw, tz); if (p) out.push({ col: c, y: p.y, md: p.md }); });
  dgaFillYears_(out);
  out.forEach(function (d) { d.date = d.y + '-' + d.md; });
  return out;
}

// 이번 주(가장 최근 강의)와 그 사본 탭. sheet 는 아직 안 만들었으면 null.
function dgaThisWeek_(ss) {
  var pick = dgaLatest_(dgaHead_(ss).layout);
  if (!pick) throw new Error('지난 수업 날짜를 찾지 못했습니다.');
  var name = '출석부(' + pick.name + ')';
  return { pick: pick, name: name, sheet: ss.getSheetByName(name) };
}

// 지금 보고 있는 탭이 주차 사본이면 그것, 아니면 이번 주 사본 (없으면 null)
function dgaWeekSheet_(ss) {
  var active = ss.getActiveSheet();
  return active && DGA_WEEK_TAB.test(active.getName()) ? active : dgaThisWeek_(ss).sheet;
}

function dgaShow_(ss, sheet) {
  if (sheet.isSheetHidden()) sheet.showSheet();
  ss.setActiveSheet(sheet);
}

// 메뉴가 부르는 일을 감싼다. 멈춘 이유가 잠깐 떴다 사라지지 않게 창으로 보여 준다.
function dgaTry_(title, work) {
  var ui = SpreadsheetApp.getUi();
  try { return work(ui, title); }
  catch (e) {
    ui.alert(title, '❌ 하지 못했습니다.\n\n' + e.message, ui.ButtonSet.OK);
    return '실패: ' + e.message;
  }
}

// ============================================================================
// 내보내기
// ============================================================================

// 주차 사본 탭(sheet)을 보기용 시트에 값만 내보낸다. 메모 · 필터 · 정렬은 보이는 그대로 간다.
// ⚠️ 사본이 없으면 출석부(DB) 로 대신하지 않는다 — 메모 없는 탭이 먼저 내보낸 것을 덮는다.
function dgaCopy_(sheet) {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  var targetId = props.getProperty(DGA_PROP_TARGET);
  if (!targetId) return { message: '보기용 시트가 정해지지 않아 건너뜁니다.' };
  var roster = dgaHead_(ss).layout;
  dgaCheckCourse_(roster, props);                         // 다른 과정의 시트면 여기서 멈춘다
  if (!sheet) return { message: "이번 주 사본 탭이 없어 내보내지 않았습니다. '1. 이번 주 사본 만들기' 를 먼저 하세요." };

  var clock = dgaClock_();
  var name = sheet.getName(), src = dgaReadSheet_(sheet);
  clock.lap('읽기');
  var target = SpreadsheetApp.openById(targetId);
  var copy = sheet.copyTo(target);                        // 서식 · 조건부서식 · 열 너비 · 필터 · 틀 고정까지 옮긴다
  clock.lap('복사');
  var done;
  try {
    done = dgaFreeze_(copy, src.values, src.formulas);
    clock.lap('값으로');
    if (copy.isSheetHidden()) copy.showSheet();
  } catch (e) {
    try { target.deleteSheet(copy); } catch (e2) {}       // 반쯤 된 탭을 남기지 않는다. 먼저 있던 탭은 그대로다
    throw e;
  }
  var old = target.getSheetByName(name);
  if (old) target.deleteSheet(old);                       // 새 탭이 다 된 뒤에만 옛 탭을 지운다
  copy.setName(name);
  props.setProperty(DGA_PROP_DATES, JSON.stringify(dgaKeys_(roster)));

  return {
    name: name,
    message: target.getName() + " 에 '" + name + "' 탭을 " + (old ? '최신으로 바꿨습니다' : '만들었습니다') +
             (done.formulas ? ' (수식 ' + done.formulas + '칸을 값으로)' : '') + '.' +
             (done.errors ? '\n⚠️ 작업 시트에서 이미 오류였던 칸이 ' + done.errors + '개 있습니다.' : '') + '\n' + clock.text()
  };
}

// 복사본의 수식을 '작업 시트에서 계산된 값' 으로 바꾼다.
//   · 복사본에서 다시 읽어 굳히지 않는다. 보기용 파일에는 참조하던 탭이 없어 값이 이미 틀려 있다.
//   · 수식이 든 칸만 쓴다. 전부 다시 쓰면 '0123' · '08/09' 같은 글자가 숫자 · 날짜로 바뀐다.
function dgaFreeze_(copy, values, formulas) {
  var isFormula = function (r, c) { return formulas[r][c] !== ''; };
  var n = dgaWriteRuns_(copy, values, isFormula);
  if (!n) return { formulas: 0, errors: dgaErrors_(values) };   // 이미 값뿐인 탭
  SpreadsheetApp.flush();

  // ARRAYFORMULA · QUERY 처럼 옆 칸까지 퍼지던 값은 첫 칸을 바꾸면 사라진다. 비어 버린 칸을 원본 값으로 채운다.
  var range = copy.getRange(1, 1, values.length, values[0].length);
  var after = range.getValues();
  dgaWriteRuns_(copy, values, function (r, c) { return after[r][c] === '' && values[r][c] !== ''; });
  SpreadsheetApp.flush();

  var left = 0;
  range.getFormulas().forEach(function (row) { row.forEach(function (f) { if (f !== '') left++; }); });
  if (left) throw new Error('복사한 탭에 수식이 ' + left + '칸 남아 멈췄습니다.');
  return { formulas: n, errors: dgaErrors_(values) };
}

function dgaErrors_(values) {
  var n = 0;
  values.forEach(function (row) { row.forEach(function (v) { if (/^(#(REF|N\/A|VALUE|NAME\?|ERROR|DIV\/0)!?|Loading\.\.\.|로드 중)/.test(String(v))) n++; }); });
  return n;
}

// want(r, c) 인 칸을 열마다 위아래로 이어진 덩어리로 묶어 쓴다
function dgaWriteRuns_(sheet, values, want) {
  var n = 0;
  for (var c = 0; c < values[0].length; c++) {
    for (var r = 0; r < values.length; r++) {
      if (!want(r, c)) continue;
      var block = [], top = r;
      while (r < values.length && want(r, c)) { block.push([dgaKeepText_(values[r][c])]); r++; }
      sheet.getRange(top + 1, c + 1, block.length, 1).setValues(block);
      n += block.length;
    }
  }
  return n;
}

// 숫자 · 날짜 · 수식처럼 생긴 '글자' 는 앞에 ' 를 붙여 글자로 남긴다 (화면에는 안 보인다)
function dgaKeepText_(v) {
  return typeof v === 'string' && /^['=+\-.\d]/.test(v) ? "'" + v : v;
}

// 지정할 때의 과정과 지금 시트가 같은 과정인가 — 수업 날짜가 (적은 쪽의) 절반 이상 겹쳐야 한다.
// 새 과정으로 시트를 갈아엎은 뒤 지난 과정의 보기용 시트에 덮어쓰는 것을 막는다.
// 시트에 적힌 표식(A1 의 'DG-2026')으로 대조하지 않는다 — classfinder 에서 그 칸이 다른 값에 덮여
// 검사가 2주 동안 꺼져 있었다.
function dgaCheckCourse_(layout, props) {
  var saved = JSON.parse(props.getProperty(DGA_PROP_DATES) || '[]');
  if (!saved.length) return;
  var now = dgaKeys_(layout);
  var hit = now.filter(function (k) { return saved.indexOf(k) !== -1; }).length;
  if (hit * 2 >= Math.min(saved.length, now.length)) return;
  throw new Error('보기용 시트를 지정할 때와 수업 날짜가 다릅니다 (' + hit + '/' + now.length + ' 겹침). 복사하지 않았습니다.\n' +
                  '새 과정이면 메뉴에서 보기용 시트 지정을 다시 하세요.');
}

// ============================================================================
// 지난 주차 탭 옮기기 — 작업 시트에 쌓인 결석자(N강) · 출석부(N강) · 출석부(DB) 백업 탭을
// 보기용 시트로 값만 옮긴다. **원본은 지우지 않는다** — 보기용에서 확인한 뒤 '옮긴 원본 탭 지우기' 로 지운다.
// ============================================================================

function dgaMoveOldTabs() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActive();
  var targetId = PropertiesService.getScriptProperties().getProperty(DGA_PROP_TARGET);
  if (!targetId) {
    if (ui.alert('보기용 시트가 아직 없습니다', '먼저 지정할까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) dgaSetTarget();
    return '보기용 시트 없음';
  }
  var res = dgaMoveOld_(ss, SpreadsheetApp.openById(targetId), Date.now());
  ui.alert('지난 주차 탭 옮기기', res.message, ui.ButtonSet.OK);
  return res.message;
}

// 화면 없이 돈다 (dgaMoveOldTabs 가 부른다). start = 시작 시각(ms) — 한도에 가까우면 멈춘다.
function dgaMoveOld_(ss, target, start) {
  // 보기용에는 옮긴 차례대로 붙는다 — 강의 순서로, 백업 탭은 맨 뒤에
  var no = function (sh) { var m = sh.getName().match(DGA_WEEK_TAB); return m ? parseInt(m[1], 10) : Infinity; };
  var tabs = dgaOldTabs_(ss).sort(function (a, b) { return no(a) === no(b) ? 0 : no(a) - no(b); });
  var staff = dgaStaffNow_(ss);
  var moved = [], skipped = [], errors = 0, imports = 0, filled = 0, broken = 0;
  for (var i = 0; i < tabs.length; i++) {
    var sh = tabs[i], name = sh.getName();
    // 보기용 시트에 같은 이름이 있으면 건너뛴다 — 이미 옮겼거나 내보낸 탭이다.
    // 그래서 여러 번 눌러도 늘지 않고, 한도에 걸려 멈춘 뒤 다시 누르면 남은 것부터 한다.
    if (target.getSheetByName(name)) { skipped.push(name); continue; }
    if (moved.length && Date.now() - start > DGA_MOVE_BUDGET_MS) {
      var rest = tabs.slice(i).filter(function (t) { return !target.getSheetByName(t.getName()); }).length;
      return dgaMoveReport_(moved, skipped, errors, imports, rest, filled, broken);
    }
    var src = dgaReadSheet_(sh);
    src.formulas.forEach(function (row) { row.forEach(function (f) { if (/IMPORTRANGE/i.test(f)) imports++; }); });
    var copy = sh.copyTo(target);
    var done;
    try {
      done = dgaFreeze_(copy, src.values, src.formulas);  // 필터 · 정렬은 사본에 걸린 그대로 간다
      var fix = dgaFillStaff_(copy, src.values, staff);
    } catch (e) {
      try { target.deleteSheet(copy); } catch (e2) {}     // 반쯤 된 탭을 남기지 않는다
      throw new Error("'" + name + "' 을 옮기다 멈췄습니다. 그 앞의 " + moved.length + '개는 옮겨졌습니다.\n' + e.message);
    }
    if (DGA_WEEK_TAB.test(name) && copy.isSheetHidden()) copy.showSheet();   // 주차 탭은 보이게, 백업 탭은 숨긴 채로
    copy.setName(name);
    moved.push(name);
    errors += done.errors;
    filled += fix.filled;
    broken += fix.left;
  }
  return dgaMoveReport_(moved, skipped, errors, imports, 0, filled, broken);
}

// 머리글 줄에서 ID 와 담당교역자 열. 둘 중 하나라도 없으면 null.
function dgaStaffAt_(values) {
  for (var i = 0; i < Math.min(10, values.length); i++) {
    var head = values[i].map(function (v) { return String(v).trim(); });
    var id = head.indexOf(DGA_ID_HEADER), by = head.indexOf(DGA_SORT_HEADER);
    if (id !== -1) return by === -1 ? null : { head: i, id: id, by: by };
  }
  return null;
}

function dgaIdKey_(v) { return String(v).replace(/\s/g, ''); }
function dgaStaffBroken_(v) { return DGA_STAFF_BROKEN.indexOf(String(v).trim()) !== -1; }

// 출석부(DB) 의 지금 담당교역자 — { ID: 담당교역자 }. 여기서도 깨진 칸은 넣지 않는다.
function dgaStaffNow_(ss) {
  var sheet = ss.getSheetByName(DGA_ROSTER_TAB), map = {};
  if (!sheet) return map;
  var values = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).getValues();
  var at = dgaStaffAt_(values);
  if (!at) return map;
  values.slice(at.head + 1).forEach(function (row) {
    var id = dgaIdKey_(row[at.id]), by = String(row[at.by]).trim();
    if (id && by && !dgaStaffBroken_(by) && !dgaErrors_([[by]])) map[id] = by;
  });
  return map;
}

// 옮긴 사본에서 '미등록' · '확인필요' 인 담당교역자만 채운다. 명단에 없는 사람은 그대로 둔다.
// ⚠️ 그 주가 아니라 **지금** 담당교역자다. 작업 시트의 원본은 고치지 않는다.
function dgaFillStaff_(copy, values, staff) {
  var at = dgaStaffAt_(values), left = 0;
  if (!at) return { filled: 0, left: 0 };
  var now = values.map(function (row, r) {
    if (r <= at.head || !dgaIdKey_(row[at.id]) || !dgaStaffBroken_(row[at.by])) return '';
    var by = Object.prototype.hasOwnProperty.call(staff, dgaIdKey_(row[at.id])) ? staff[dgaIdKey_(row[at.id])] : '';
    if (!by) left++;
    return by;
  });
  var fixed = values.map(function (row, r) { var line = row.slice(); if (now[r]) line[at.by] = now[r]; return line; });
  return { filled: dgaWriteRuns_(copy, fixed, function (r, c) { return c === at.by && !!now[r]; }), left: left };
}

function dgaMoveReport_(moved, skipped, errors, imports, rest, filled, broken) {
  var L = [];
  L.push('옮긴 탭 ' + moved.length + '개' + (moved.length ? ': ' + moved.join(', ') : ''));
  if (skipped.length) L.push('보기용에 이미 있어 건너뜀 ' + skipped.length + '개: ' + skipped.join(', '));
  if (moved.length) L.push('옮긴 탭에 있던 IMPORTRANGE 수식 ' + imports + '개 (보기용에서는 값으로 바뀌었다)');
  if (filled) L.push(DGA_SORT_HEADER + '가 ' + DGA_STAFF_BROKEN.join(' · ') + '이던 ' + filled + '칸을 출석부(DB) 의 지금 값으로 채웠습니다 (그 주가 아니라 지금 기준).');
  if (broken) L.push('지금 명단에 없어 ' + DGA_STAFF_BROKEN.join(' · ') + '로 남은 칸 ' + broken + '개');
  if (errors) L.push('⚠️ 작업 시트에서 이미 오류였던 칸 ' + errors + '개 — 그 값 그대로 옮겼습니다.');
  if (rest) L.push('⏸ 실행 시간이 다 되어 멈췄습니다. 남은 탭 ' + rest + '개 — 메뉴를 한 번 더 누르세요.');
  else L.push("다 옮겼습니다. 작업 시트의 원본 탭은 그대로 있습니다. 보기용 시트에서 내용을 확인하세요.\n'옮긴 원본 탭 지우기' 는 기수가 끝나 DB 백업을 한 뒤에 누르세요.");
  return { moved: moved, skipped: skipped, rest: rest, message: L.join('\n') };
}

// 옮길 탭 — 이름이 DGA_OLD_TAB_PATTERNS 중 하나에 맞는 탭 (숨김 탭 포함).
// 출석부 탭 자체와 **이번 주 사본**(아직 메모를 적는 중이다)은 뺀다.
function dgaOldTabs_(ss) {
  var pick = dgaLatest_(dgaHead_(ss).layout), now = pick ? '출석부(' + pick.name + ')' : '';   // 새 기수의 첫 수업 전에는 없다
  return ss.getSheets().filter(function (sh) {
    var n = sh.getName();
    return n !== DGA_ROSTER_TAB && n !== now && DGA_OLD_TAB_PATTERNS.some(function (p) { return p.test(n); });
  });
}

// ============================================================================
// 옮긴 원본 탭 지우기 — 옮길 탭은 거의 다 숨김 탭이라 손으로 지우려면 하나씩 꺼내야 한다.
// 보기용 사본과 **똑같은 탭만** 고르고, 목록을 보여 준 뒤 '예' 를 눌러야 지운다.
// 조금이라도 확실하지 않으면 남기고 이유를 알린다. 되찾기: 파일 → 버전 기록
// ============================================================================

function dgaDeleteMovedTabs() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActive();
  var title = '옮긴 원본 탭 지우기';
  var targetId = PropertiesService.getScriptProperties().getProperty(DGA_PROP_TARGET);
  if (!targetId) {
    var no = '보기용 시트가 아직 없습니다. 보기용 시트 지정 → 지난 주차 탭 옮기기를 먼저 하세요.';
    ui.alert(title, no, ui.ButtonSet.OK);
    return no;
  }
  var target = SpreadsheetApp.openById(targetId);
  var plan = dgaDeletePlan_(ss, target, Date.now());
  var kept = dgaKeptLines_(plan);
  if (!plan.del.length) {
    var none = '지울 탭이 없습니다.' + kept;
    ui.alert(title, none, ui.ButtonSet.OK);
    return none;
  }
  var ask = "보기용 시트('" + target.getName() + "')의 사본과 똑같은 탭 " + plan.del.length + '개를 이 작업 시트에서 지웁니다.\n\n' +
            plan.del.join(', ') + '\n' + kept +
            '\n\n⚠️ 이 시트를 쓰는 모두에게서 사라집니다. 다른 스프레드시트 파일이 이 탭을 끌어다 쓰는지는 알 수 없습니다.\n\n지울까요?';
  if (ui.alert(title, ask, ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소 — 지운 탭이 없습니다.';

  var res = dgaDeleteTabs_(ss, target, plan.del);
  var msg = '지운 탭 ' + res.deleted.length + '개' + (res.deleted.length ? ': ' + res.deleted.join(', ') : '') +
            dgaKeptLines_({ keep: plan.keep.concat(res.failed), rest: plan.rest }) +
            '\n\n점검 (읽기만) 을 눌러 IMPORTRANGE 수가 줄었는지 보세요.';
  ui.alert(title, msg, ui.ButtonSet.OK);
  return msg;
}

// 화면 없이 고르기만 한다. { del: [이름], keep: [{ name, why }], rest: 시간이 없어 못 견준 수 }
function dgaDeletePlan_(ss, target, start) {
  var tabs = dgaOldTabs_(ss);
  var refs = dgaReferences_(ss, tabs.map(function (t) { return t.getName(); }));
  var del = [], keep = [], rest = 0;
  for (var i = 0; i < tabs.length; i++) {
    if (i && Date.now() - start > DGA_DELETE_BUDGET_MS) { rest = tabs.length - i; break; }
    var name = tabs[i].getName(), why = dgaWhyKeep_(tabs[i], target.getSheetByName(name));
    if (why) keep.push({ name: name, why: why });
    else del.push(name);
  }
  // 남는 탭의 수식이 쓰는 탭은 지우지 않는다. 그래서 남게 된 탭이 또 다른 탭을 쓸 수 있어 안 바뀔 때까지 되풀이한다.
  for (var again = true; again;) {
    again = false;
    for (var j = del.length - 1; j >= 0; j--) {
      var users = (refs[del[j]] || []).filter(function (n) { return del.indexOf(n) === -1; });
      if (!users.length) continue;
      keep.push({ name: del[j], why: "'" + users[0] + "' 탭의 수식이 씁니다" });
      del.splice(j, 1);
      again = true;
    }
  }
  return { del: del, keep: keep, rest: rest };
}

// 지우면 안 되는 이유. 없으면 ''. 내용(이름 · 연락처)은 적지 않고 칸 주소만 알린다.
function dgaWhyKeep_(sheet, copy) {
  if (!copy) return '보기용 시트에 없습니다';
  var a = dgaTabData_(sheet), b = dgaTabData_(copy);
  if (b.formulas.some(function (row) { return row.some(function (f) { return f !== ''; }); })) {
    return '보기용 탭에 수식이 있습니다 (값만 옮긴 탭이 아님)';
  }
  // 옮길 때 채운 담당교역자는 원본과 다른 것이 맞다. 원본이 깨져 있고 사본에 값이 있는 칸만 견주지 않는다
  var at = dgaStaffAt_(a.values);
  if (at) a.values.forEach(function (row, r) {
    var by = r > at.head && dgaStaffBroken_(row[at.by]) && b.values[r] ? b.values[r][at.by] : '';
    if (by) row[at.by] = by;
  });
  var diff = dgaDiff_(a.values, b.values);
  if (diff.n) return '값이 ' + diff.n + '칸 다릅니다 (' + diff.at.join(', ') + (diff.n > diff.at.length ? ' …' : '') + ')';
  diff = dgaDiff_(a.notes, b.notes);
  if (diff.n) return '셀 노트가 ' + diff.n + '칸 다릅니다 (' + diff.at.join(', ') + (diff.n > diff.at.length ? ' …' : '') + ')';
  return '';
}

function dgaTabData_(sheet) {
  var range = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  return { values: range.getValues(), formulas: range.getFormulas(), notes: range.getNotes() };
}

// 두 표에서 다른 칸 수와 앞의 세 칸 주소. 크기가 다르면 없는 칸은 빈칸으로 본다.
function dgaDiff_(a, b) {
  var n = 0, at = [];
  var rows = Math.max(a.length, b.length), cols = Math.max(a[0].length, b[0].length);
  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < cols; c++) {
      var x = a[r] && a[r][c] !== undefined ? a[r][c] : '', y = b[r] && b[r][c] !== undefined ? b[r][c] : '';
      if (x === y || (x instanceof Date && y instanceof Date && x.getTime() === y.getTime())) continue;
      n++;
      if (at.length < 3) at.push(dgaCol_(c + 1) + (r + 1));
    }
  }
  return { n: n, at: at };
}

// 탭 이름 → 그 이름을 수식에 쓰는 다른 탭들. INDIRECT("탭 이름!A1") 처럼 글자로 적은 것도 걸린다.
function dgaReferences_(ss, names) {
  var refs = {};
  ss.getSheets().forEach(function (sh) {
    var text = '';
    try {
      sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), 1)).getFormulas().forEach(function (row) {
        row.forEach(function (f) { if (f) text += f + '\n'; });
      });
    } catch (e) {
      if (sh.getType && String(sh.getType()) !== 'GRID') return;   // 차트만 있는 탭에는 수식 칸이 없다
      throw e;                                                     // 못 읽었으면 참조가 없다고 여기지 않고 멈춘다
    }
    if (!text) return;
    names.forEach(function (n) {
      if (n !== sh.getName() && text.indexOf(n.replace(/'/g, "''")) !== -1) (refs[n] = refs[n] || []).push(sh.getName());
    });
  });
  return refs;
}

// 고른 탭을 지운다. 확인 창이 떠 있는 동안 바뀌었을 수 있어 탭마다 한 번 더 본다.
function dgaDeleteTabs_(ss, target, names) {
  var deleted = [], failed = [];
  var allowed = dgaOldTabs_(ss).map(function (t) { return t.getName(); });
  names.forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;                                               // 그새 다른 사람이 지웠다
    if (name === DGA_ROSTER_TAB || allowed.indexOf(name) === -1) { failed.push({ name: name, why: '옮길 탭이 아닙니다' }); return; }
    if (!target.getSheetByName(name)) { failed.push({ name: name, why: '보기용 시트에 없습니다' }); return; }
    try { ss.deleteSheet(sh); deleted.push(name); }
    catch (e) { failed.push({ name: name, why: '지우지 못했습니다 — ' + e.message }); }
  });
  return { deleted: deleted, failed: failed };
}

function dgaKeptLines_(plan) {
  var L = '';
  if (plan.keep.length) {
    L += '\n남기는 탭 ' + plan.keep.length + '개:' + plan.keep.map(function (k) { return '\n  · ' + k.name + ' — ' + k.why; }).join('');
  }
  if (plan.rest) L += '\n⏸ 시간이 다 되어 아직 못 견준 탭 ' + plan.rest + '개 — 끝나면 메뉴를 한 번 더 누르세요.';
  return L;
}

// ============================================================================
// 결석자 · 특이사항 확인 (필터)
// ============================================================================

// 주차 사본에서 메모가 있거나 그 강의가 DGA_FLAG_STATUS 인 줄만 보이게 하고, 담당교역자 오름차순으로 정렬한다.
//   · 보고 있는 탭이 주차 사본이면 그 탭, 아니면 이번 주 사본. 사본이 없으면 만들지 묻는다.
//   · 강의는 그 탭의 A2 ('35강' · '35' · '12/20'), 비어 있으면 탭 이름의 강의 (dgaPick_).
//   · A2 를 고쳐도 저절로 안 바뀐다 — 고친 뒤 메뉴를 다시 누른다.
// ⚠️ 출석부(DB) 에는 걸지 않는다. 필터는 모두에게 걸리고, 정렬은 실제 행 순서를 바꾼다.
function dgaAbsenceFilter() {
  return dgaTry_('결석자·특이사항 확인', function (ui, title) {
    var ss = SpreadsheetApp.getActive();
    var sheet = dgaWeekSheet_(ss);
    if (!sheet) {
      var week = dgaThisWeek_(ss);
      if (ui.alert(title, "이번 주 사본 '" + week.name + "' 탭이 없습니다. 지금 만들까요?\n(출석부(DB) 를 복사하고 메모 열을 비웁니다)",
                   ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소';
      sheet = dgaMakeWeek_(ss, week).sheet;
    }
    dgaShow_(ss, sheet);
    var clock = dgaClock_();
    var src = dgaReadSheet_(sheet);
    clock.lap('읽기');
    if (dgaAskFreeze_(ui, title, sheet, src, clock)) clock.lap('값으로');
    var msg = dgaFilterSort_(sheet, ss.getSpreadsheetTimeZone(), src);
    SpreadsheetApp.flush();
    clock.lap('필터 · 정렬');
    msg += ' ' + clock.text();
    ss.toast(msg, '결석자 · 특이사항', 10);
    return msg;
  });
}

// 손으로 복사한 사본에는 수식이 약 1,550칸(IMPORTRANGE 900여 칸) 그대로 있다. 그대로 정렬하면 줄이 옮겨질 때마다
// 다시 계산돼 느리고, 'No.' 처럼 윗줄을 보는 수식은 값까지 바뀐다. 먼저 값으로 바꾼다.
// 사용자가 만든 탭의 수식을 없애는 일이라 묻는다. 아니요면 수식째 정렬한다.
function dgaAskFreeze_(ui, title, sheet, src, clock) {
  var n = 0, stale = 0, by = -1;
  src.values.slice(0, 10).forEach(function (row) {
    if (by === -1) by = row.map(function (v) { return String(v).trim(); }).indexOf(DGA_SORT_HEADER);
  });
  src.formulas.forEach(function (row, r) {
    row.forEach(function (f) { if (f !== '') n++; });
    if (by !== -1 && row[by] !== '' && dgaStaffBroken_(src.values[r][by])) stale++;
  });
  if (!n) return false;
  var bad = dgaErrors_(src.values);
  var yes = ui.alert(title, "'" + sheet.getName() + "' 탭에 수식이 " + n + '칸 있습니다. 지금 보이는 값으로 바꾼 뒤 정렬할까요?\n' +
    '이 탭은 다음부터 빨라지고, 값은 더 이상 저절로 바뀌지 않습니다. (되돌리기: 파일 → 버전 기록)' +
    (stale ? "\n⚠️ " + DGA_SORT_HEADER + " " + stale + "칸이 '확인필요' · '미등록' 입니다. 바꾸면 그대로 굳습니다." : '') +
    (bad ? '\n⚠️ 오류이거나 아직 불러오는 중인 칸이 ' + bad + "개 있습니다. '아니요' 를 누르고 잠시 뒤 다시 하세요." : ''),
    ui.ButtonSet.YES_NO) === ui.Button.YES;
  clock.skip();                                           // 창을 보고 있던 시간은 빼고 잰다
  if (yes) dgaFreeze_(sheet, src.values, src.formulas);
  return yes;
}

// 어디서 오래 걸리는지 안내에 보여 준다: '걸린 시간 12초 (읽기 5 · 값으로 4 · 필터 · 정렬 3)'
function dgaClock_() {
  var last = Date.now(), laps = [];
  var sec = function (ms) { return Math.round(ms / 1000); };
  return {
    skip: function () { last = Date.now(); },
    lap: function (name) { var now = Date.now(); laps.push({ name: name, ms: now - last }); last = now; },
    text: function () {
      return '걸린 시간 ' + sec(laps.reduce(function (a, l) { return a + l.ms; }, 0)) + '초 (' +
             laps.map(function (l) { return l.name + ' ' + sec(l.ms); }).join(', ') + ')';
    }
  };
}

function dgaFilterSort_(sheet, tz, src) {
  if (sheet.getName() === DGA_ROSTER_TAB) throw new Error("'" + DGA_ROSTER_TAB + "' 탭에는 필터 · 정렬을 걸지 않습니다.");
  var layout = src.layout = dgaLayout_(src.values, tz);
  var pick = dgaPick_(src, tz, (sheet.getName().match(DGA_WEEK_TAB) || [])[1]);   // 못 찾으면 멈춘다 — 걸린 필터는 그대로
  var by = src.values[layout.head].map(function (v) { return String(v).trim(); }).indexOf(DGA_SORT_HEADER);

  var old = sheet.getFilter();
  if (old) old.remove();
  var headRow = layout.head + 1, first = headRow + 1;
  var filter = sheet.getRange(headRow, 1, Math.max(sheet.getLastRow() - headRow + 1, 2), sheet.getLastColumn()).createFilter();
  // 맞춤 수식은 첫 데이터 줄 기준으로 적는다 (줄마다 행 번호가 따라 바뀐다)
  var formula = '=OR(LEN(TRIM(TO_TEXT($' + dgaCol_(layout.note + 1) + first + ')))>0, ' +
                'REGEXMATCH(TRIM(TO_TEXT($' + dgaCol_(pick.col + 1) + first + ')), "^(' + DGA_FLAG_STATUS.join('|') + ')$"))';
  filter.setColumnFilterCriteria(layout.note + 1, SpreadsheetApp.newFilterCriteria().whenFormulaSatisfied(formula).build());
  if (by !== -1) filter.sort(by + 1, true);

  var n = dgaFlagged_(src.values, layout, pick).length;
  return "'" + sheet.getName() + "' — " + pick.name + ' (' + pick.date + ' · ' + pick.from + ') 기준 ' + n + '줄, ' +
         (by !== -1 ? DGA_SORT_HEADER + ' 순입니다.' : "'" + DGA_SORT_HEADER + "' 열이 없어 정렬은 못 했습니다.") + ' 전체를 보려면 필터 해제를 누르세요.';
}

// 메모가 있거나 그 강의가 DGA_FLAG_STATUS 인 줄 (위 필터에서 보이는 줄과 같다)
function dgaFlagged_(values, layout, pick) {
  return values.slice(layout.head + 1).filter(function (row) {
    return String(row[layout.note]).trim() || DGA_FLAG_STATUS.indexOf(String(row[pick.col]).trim()) !== -1;
  });
}

// ============================================================================
// 공유내용 복사 — 결석자 · 특이사항 줄을 '담당교역자 · Team · ID · .note' 글로 만든다
// ============================================================================

// 시트는 읽기만 한다. 스크립트는 클립보드에 직접 못 쓰므로 창을 띄우고 거기서 '복사' 를 누른다.
// 내용(실명)은 그 창에만 있다 — 로그에 찍지 않는다.
function dgaShareCopy() {
  return dgaTry_('공유내용 복사', function (ui, title) {
    var ss = SpreadsheetApp.getActive();
    var sheet = dgaWeekSheet_(ss);
    if (!sheet) throw new Error("이번 주 사본 탭이 없습니다. '1. 이번 주 사본 만들기' 를 먼저 하세요.");
    var share = dgaShareText_(sheet, ss.getSpreadsheetTimeZone());
    if (!share.n) { ui.alert(title, share.about + ' — 메모가 있거나 결석인 줄이 없습니다.', ui.ButtonSet.OK); return '없음'; }
    ui.showModalDialog(HtmlService.createHtmlOutput(dgaShareHtml_(share)).setWidth(720).setHeight(520), title);
    return share.about + ' ' + share.n + '줄';
  });
}

function dgaShareText_(sheet, tz) {
  var values = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).getValues();
  var layout = dgaLayout_(values, tz);
  var pick = dgaPick_({ values: values, layout: layout }, tz, (sheet.getName().match(DGA_WEEK_TAB) || [])[1]);
  var low = function (v) { return String(v).trim().toLowerCase(); };
  var head = values[layout.head].map(low);
  var cols = DGA_SHARE_HEADERS.map(function (h) {
    var c = head.indexOf(low(h));
    if (c === -1) throw new Error("'" + h + "' 머리글을 찾지 못했습니다.");
    return c;
  });
  // 메모 안의 줄바꿈은 한 칸으로 — 한 사람이 한 줄이어야 빈 줄이 교역자 경계로 읽힌다
  var rows = dgaFlagged_(values, layout, pick).map(function (row, i) {
    return { at: i, cells: cols.map(function (c) { return String(row[c]).replace(/\s+/g, ' ').trim(); }) };
  });
  // 정렬을 안 한 사본이어도 교역자끼리 모은다. 같은 교역자 안은 시트 차례 그대로, 교역자가 빈 줄은 맨 뒤
  rows.sort(function (a, b) {
    var x = a.cells[0], y = b.cells[0];
    if (x === y) return a.at - b.at;
    return !x ? 1 : !y ? -1 : x < y ? -1 : 1;
  });
  var lines = [];
  rows.forEach(function (r, i) {
    if (i && r.cells[0] !== rows[i - 1].cells[0]) lines.push('');
    lines.push(r.cells.join(DGA_SHARE_SEP).replace(/\s+$/, ''));
  });
  return { text: lines.join('\n'), n: rows.length, about: "'" + sheet.getName() + "' · " + pick.name + ' (' + pick.date + ')' };
}

function dgaShareHtml_(share) {
  var esc = function (s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  return '<!DOCTYPE html><html><head><base target="_top"><meta charset="utf-8"><style>' +
    'html,body{height:100%;margin:0}body{display:flex;flex-direction:column;gap:10px;box-sizing:border-box;padding:4px;font:14px/1.5 sans-serif;color:#202124}' +
    'textarea{flex:1;resize:none;box-sizing:border-box;width:100%;padding:10px;font:14px/1.6 sans-serif;white-space:pre;overflow:auto;tab-size:12;border:1px solid #bdc1c6;border-radius:6px}' +
    '.bar{display:flex;align-items:center;gap:12px}button{font:inherit;font-weight:600;padding:8px 22px;border:0;border-radius:6px;background:#1a73e8;color:#fff;cursor:pointer}' +
    '</style></head><body><div>' + esc(share.about) + ' · ' + share.n + '줄. 고칠 것이 있으면 여기서 고친 뒤 복사하세요 (시트는 안 바뀝니다).</div>' +
    '<textarea id="t" spellcheck="false">' + esc(share.text) + '</textarea>' +
    '<div class="bar"><button id="b" type="button">복사</button><span id="m" role="status"></span></div>' +
    '<script>var t=document.getElementById("t"),m=document.getElementById("m");' +
    'document.getElementById("b").onclick=function(){t.focus();t.select();var ok=false;try{ok=document.execCommand("copy");}catch(e){}' +
    'm.textContent=ok?"복사했습니다. 붙여 넣으세요.":"복사하지 못했습니다. Ctrl+C (맥은 ⌘C) 를 누르세요.";};' +
    't.focus();t.select();</' + 'script></body></html>';
}

// 보고 있는 탭의 필터를 푼다. 없으면 출석부(DB) 에 남은 것을 푼다 (v3 까지는 거기에 걸었다).
function dgaAbsenceFilterClear() {
  var ss = SpreadsheetApp.getActive();
  var active = ss.getActiveSheet(), roster = ss.getSheetByName(DGA_ROSTER_TAB);
  var sheet = active && active.getFilter() ? active : roster;
  var f = sheet && sheet.getFilter();
  if (f) f.remove();
  var msg = f ? "'" + sheet.getName() + "' 의 필터를 풀었습니다." : '걸린 필터가 없습니다.';
  ss.toast(msg, '필터 해제', 5);
  return msg;
}

// ============================================================================
// 새 기수 준비 — 이번 기수를 보관용에 넣고, 시트를 비우고, 새 표식을 적는다
//
// 새 기수에도 같은 시트를 쓴다. 순서는 메뉴가 지킨다 — 앞 단계가 안 맞으면 다음이 멈춘다.
//   0. 관리자 화면 '기수 마무리 · DB 백업'      (dev 계정 독립 프로젝트 v36 이 DB 에 담는다)
//   1. 보관용에 넣기                            (다른 비공개 스프레드시트에 값만)
//   2. 비우기                                   (0 · 1 과 **칸마다 같을 때만**)
//   3. 날짜와 새 명단을 손으로 넣은 뒤 새 기수 시작
//
// ⚠️ 비우기는 **표식(A1 'DG-2026')부터 지운다.** 표식을 둔 채 비우면 다음 동기화가 빈 시트를 이번 기수로
//    읽어 DB 의 김밥 기록을 지우고 명단을 모두 내린다. 표식이 없으면 동기화 · 10분 밀어넣기가 스스로 멈춘다.
// ⚠️ 보관용은 교역자들이 보는 보기용과 **다른 파일**이어야 한다 — DG신청에 생년월일 · 연락처가 있다.
// ============================================================================

// 보관용 스프레드시트를 정한다 (기수마다 새 파일 하나)
function dgaSetKeep() {
  return dgaTry_('보관용 시트 지정', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties();
    var r = ui.prompt(title,
      '이번 기수를 통째로 넣어 둘 스프레드시트의 주소(URL)를 붙여 넣으세요.\n' +
      '⚠️ 생년월일 · 연락처가 들어갑니다. 교역자들이 보는 보기용이 아닌, 비공개 새 시트여야 합니다.', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return '취소';
    var id = dgaSpreadsheetId_(r.getResponseText());
    if (!id) throw new Error('주소에서 스프레드시트 ID 를 찾지 못했습니다. docs.google.com/spreadsheets/d/… 주소를 붙여 넣으세요.');
    if (id === ss.getId()) throw new Error('지금 이 출석부 시트의 주소입니다. 다른 스프레드시트의 주소를 넣으세요.');
    if (id === props.getProperty(DGA_PROP_TARGET)) throw new Error('보기용 시트의 주소입니다. 보관용은 비공개로 따로 만드세요.');
    var target;
    try { target = SpreadsheetApp.openById(id); }
    catch (e) { throw new Error('그 스프레드시트를 열 수 없습니다. 이 계정에 편집 권한이 있는지 확인하세요.\n' + e.message); }
    props.setProperty(DGA_PROP_KEEP, id);
    var msg = '보관용 시트: ' + target.getName() + "\n이제 '1. 보관용에 넣기' 를 누르세요." + dgaZoneWarn_(ss, target);
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

function dgaKeepAll() {
  return dgaTry_('보관용에 넣기', function (ui, title) {
    var ss = SpreadsheetApp.getActive();
    var msg = dgaKeepAll_(ss, dgaKeepBook_(), Date.now()).message;
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// 화면 없이 넣는다. 이미 똑같이 들어 있는 탭은 건너뛴다 — 한도에 걸리면 다시 눌러 이어서 한다.
function dgaKeepAll_(ss, target, start) {
  var mark = dgaMark_(ss);
  if (!mark) throw new Error("'" + DGA_ROSTER_TAB + "' A1 에 기수 표식이 없습니다. 이미 비우기를 시작한 시트입니다.");
  var other = dgaMark_(target);
  if (other && other.cohort !== mark.cohort) {
    throw new Error("보관용 시트에 다른 기수('" + other.cohort + "')가 들어 있습니다. 새 스프레드시트를 만들어 다시 지정하세요.");
  }
  var tabs = dgaKeepTabs_(ss), made = [], same = 0, errors = 0;
  for (var i = 0; i < tabs.length; i++) {
    var sh = tabs[i], name = sh.getName(), old = target.getSheetByName(name);
    if (made.length && Date.now() - start > DGA_MOVE_BUDGET_MS) break;
    var src = dgaTabData_(sh);
    if (old && !dgaKeepDiff_(src, old)) { same++; continue; }
    var copy = sh.copyTo(target);
    try {
      errors += dgaFreeze_(copy, src.values, src.formulas).errors;
      if (copy.isSheetHidden()) copy.showSheet();
      var why = dgaKeepDiff_(src, copy);
      if (why) throw new Error(why);
    } catch (e) {
      try { target.deleteSheet(copy); } catch (e2) {}     // 반쯤 된 탭을 남기지 않는다
      throw new Error("'" + name + "' 을 넣다 멈췄습니다. 그 앞의 " + made.length + '개는 들어갔습니다.\n' + e.message);
    }
    if (old) target.deleteSheet(old);
    copy.setName(name);
    made.push(name);
  }
  var rest = tabs.length - i;
  return { made: made, same: same, rest: rest, message:
    "보관용('" + target.getName() + "')에 넣은 탭 " + made.length + '개' + (made.length ? ': ' + made.join(', ') : '') +
    (same ? '\n이미 똑같이 들어 있는 탭 ' + same + '개' : '') +
    (errors ? '\n⚠️ 이 시트에서 이미 오류였던 칸 ' + errors + '개 — 그 값 그대로 넣었습니다.' : '') +
    (rest ? '\n⏸ 실행 시간이 다 되어 멈췄습니다. 남은 탭 ' + rest + '개 — 메뉴를 한 번 더 누르세요.'
          : '\n다 넣었습니다. 이 시트는 그대로 있습니다.') };
}

function dgaClearCourse() {
  return dgaTry_('비우기', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties();
    var state = dgaClearState_(props), mark = dgaMark_(ss);
    if (!mark) {
      if (!state) throw new Error("'" + DGA_ROSTER_TAB + "' A1 에 기수 표식이 없어 어느 기수인지 알 수 없습니다.");
      if (!state.left.length) throw new Error("이미 비웠습니다 (" + state.cohort + "). 날짜와 새 명단을 넣은 뒤 '3. 새 기수 시작' 을 누르세요.");
      if (ui.alert(title, state.cohort + ' 비우기가 중간에 멈췄습니다. 남은 탭: ' + state.left.join(', ') + '\n\n이어서 비울까요?',
                   ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소';
    } else {
      var plan = dgaClearPlan_(ss, dgaKeepBook_(), mark);
      if (plan.stop.length) throw new Error(plan.stop.join('\n'));
      var r = ui.prompt(title,
        mark.cohort + ' 를 비웁니다. ' + (plan.stamp.practice ? '연습용 사본이라 DB 백업은 보지 않고, 보관용과 같은 것만 확인했습니다.'
          : 'DB 백업(' + dgaWhenText_(plan.stamp.at) + ') · 보관용과 칸마다 같은 것을 확인했습니다.') + '\n\n' +
        plan.tabs.map(function (t) { return '· ' + t.name + ' ' + t.cells + '칸'; }).join('\n') +
        '\n\n머리글 · 수식 · 서식 · 날짜는 남습니다. 비우는 동안 이 시트를 고치지 마세요 (1~2분).\n' +
        "비우려면 '" + mark.cohort + "' 를 그대로 적으세요.", ui.ButtonSet.OK_CANCEL);
      if (r.getSelectedButton() !== ui.Button.OK) return '취소 — 비운 것이 없습니다.';
      if (String(r.getResponseText()).trim().toUpperCase() !== mark.cohort) throw new Error('적은 글자가 달라 비우지 않았습니다.');
      // 창이 떠 있는 동안 누가 고쳤을 수 있다. 지우기 직전에 한 번 더 본다.
      plan.tabs.forEach(function (t) {
        if (dgaDigestOf_(dgaTabData_(ss.getSheetByName(t.name))) !== plan.stamp.tabs[t.name]) {
          throw new Error("'" + t.name + "' 이 방금 바뀌었습니다. 비우지 않았습니다. DB 백업부터 다시 하세요.");
        }
      });
      state = { cohort: mark.cohort, row: mark.row, col: mark.col, lastDate: plan.lastDate,
                left: plan.tabs.map(function (t) { return t.name; }), rows: {} };
      DGA_FORM_TABS.forEach(function (n) { state.rows[n] = ss.getSheetByName(n).getMaxRows(); });
      props.setProperty(DGA_PROP_CLEAR, JSON.stringify(state));
      ss.getSheetByName(DGA_ROSTER_TAB).getRange(mark.row, mark.col).setValue('');
      SpreadsheetApp.flush();
      Utilities.sleep(DGA_CLEAR_WAIT_MS);                 // 막 시작한 동기화가 옛 표식으로 다 읽어 갈 때까지
    }
    var msg = dgaClearRun_(ss, props, state);
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// 비워도 되는가. stop 에 까닭이 하나라도 있으면 안 비운다. 값은 적지 않고 칸 주소 · 수만 알린다.
function dgaClearPlan_(ss, target, mark) {
  var stamp = dgaPractice_(ss, mark) || dgaStamp_(ss), stop = [], tabs = [];
  if (!stamp || stamp.cohort !== mark.cohort) {
    return { stop: ["DB 백업이 없습니다. 관리자 화면에서 '기수 마무리 · DB 백업' 을 먼저 하세요."], tabs: [], stamp: stamp };
  }
  dgaKeepTabs_(ss).forEach(function (sh) {
    var n = sh.getName();
    if (!stamp.tabs[n]) stop.push("· '" + n + "' — DB 백업에 없습니다. DB 백업을 다시 하세요.");
    if (!target.getSheetByName(n)) stop.push("· '" + n + "' — 보관용에 없습니다. '1. 보관용에 넣기' 를 다시 누르세요.");
  });
  DGA_CLEAR_TABS.forEach(function (n) {
    var sh = ss.getSheetByName(n);
    if (!sh) { if (n !== DGA_ONSITE_TAB) stop.push("· '" + n + "' 탭이 없습니다."); return; }
    var area = dgaClearArea_(sh);
    if (!area.cells) return;                              // 이미 비어 있다
    tabs.push({ name: n, cells: area.cells });
    if (dgaDigestOf_(area.data) !== stamp.tabs[n]) { stop.push("· '" + n + "' — DB 백업 뒤에 바뀌었습니다. DB 백업과 보관용에 넣기를 다시 하세요."); return; }
    var copy = target.getSheetByName(n), why = copy && dgaKeepDiff_(area.data, copy);
    if (why) stop.push("· '" + n + "' — 보관용과 다릅니다: " + why);
  });
  if (!tabs.length) stop.push('비울 내용이 없습니다.');
  if (stop.length) stop.unshift('아직 비울 수 없습니다. 아무것도 바꾸지 않았습니다.');
  var dates = dgaHead_(ss).layout.dates;
  return { stop: stop, tabs: tabs, stamp: stamp, lastDate: dates[dates.length - 1].date };
}

// 남은 탭을 차례로 비운다. 탭 하나가 끝날 때마다 적어 두어, 중간에 멈추면 그다음부터 이어 간다.
function dgaClearRun_(ss, props, state) {
  var done = [], start = Date.now();
  while (state.left.length) {
    if (done.length && Date.now() - start > DGA_DELETE_BUDGET_MS) {
      return '비운 탭: ' + done.join(', ') + '\n⏸ 실행 시간이 다 되어 멈췄습니다. 남은 탭 ' + state.left.join(', ') + " — '2. 비우기' 를 한 번 더 누르세요.";
    }
    var name = state.left[0], sh = ss.getSheetByName(name);
    if (DGA_FORM_TABS.indexOf(name) === -1) dgaClearTyped_(sh);
    else dgaClearForm_(sh, state.rows[name]);
    SpreadsheetApp.flush();
    done.push(name);
    state.left.shift();
    props.setProperty(DGA_PROP_CLEAR, JSON.stringify(state));
  }
  return state.cohort + ' 를 비웠습니다: ' + done.join(', ') +
    '\n\n이제 할 일\n  1. 출석부(DB) 의 강의명 · 날짜를 새 기수로 고칩니다 (' + DGA_DATE_TABS.concat(DGA_ONSITE_TAB).join(' · ') + ' 탭은 저절로 바뀝니다)\n' +
    '  2. 새 명단(Team · ID · role)을 넣습니다\n  3. DG링크 의 안내방 주소, 일정 · 돌봄일정 의 날짜를 새 기수로 바꿉니다\n' +
    "  4. '3. 새 기수 시작' 을 누릅니다\n" +
    '그때까지 앱은 지난 기수를 보여 주고, 자동 동기화는 멈춰 있습니다 (GitHub 에 실패로 떠도 정상입니다).';
}

// 새 표식을 적는다. 그 전에 날짜 · 명단을 살핀다 — 표식을 적는 순간 동기화가 이 시트를 새 기수로 읽어 간다.
function dgaStartCourse() {
  return dgaTry_('새 기수 시작', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties();
    var state = dgaClearState_(props), mark = dgaMark_(ss);
    if (mark) throw new Error("이미 표식이 있습니다: '" + mark.cohort + "'");
    if (!state) throw new Error("'2. 비우기' 를 먼저 하세요.");
    if (state.left.length) throw new Error("비우기가 아직 안 끝났습니다. '2. 비우기' 를 한 번 더 누르세요.");
    var look = dgaStartLook_(ss, state);
    if (look.stop.length) throw new Error(look.stop.join('\n') + '\n\n고친 뒤 다시 누르세요.');
    if (ui.alert(title, look.summary + (look.warn.length ? '\n\n⚠️ 확인하세요\n' + look.warn.join('\n') : '') +
                 "\n\n표식 '" + look.cohort + "' 를 적고 새 기수를 시작할까요?", ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소';
    // 표식보다 먼저. 표식이 있으면 동기화가 읽어 가는데, 그때 김밥 날짜가 지난 기수면 김밥이 엉뚱한 주에 들어간다.
    DGA_DATE_TABS.forEach(function (n) { dgaCopyDates_(ss, n); });
    dgaMakeOnsite_(ss);
    var lunch;
    try { lunch = dgaLunchFormulas_(ss); }
    catch (e) { lunch = '⚠️ 김밥 탭 수식을 맞추지 못했습니다: ' + e.message; }
    SpreadsheetApp.flush();
    ss.getSheetByName(DGA_ROSTER_TAB).getRange(state.row, state.col).setValue(look.cohort);
    props.deleteProperty(DGA_PROP_CLEAR);
    var msg = "'" + look.cohort + "' 를 시작했습니다.\n" + DGA_DATE_TABS.concat(DGA_ONSITE_TAB).join(' · ') + ' 탭의 강의명 · 날짜도 바꿨습니다.\n' + lunch + "\n\n관리자 화면에서 '시트에서 지금 가져오기' 를 누르면 앱이 새 기수로 바뀝니다.\n" +
              "'보기용 시트 지정' 을 새 기수 것으로 다시 하세요 (매주 내보내기와 DB 백업이 씁니다).";
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

function dgaStartLook_(ss, state) {
  var src = dgaRead_(ss), layout = src.layout, d = layout.dates, stop = [], warn = [];
  for (var i = 1; i < d.length; i++) {
    if (d[i].date <= d[i - 1].date) { stop.push('· 날짜가 차례대로가 아닙니다: ' + d[i - 1].date + ' 다음에 ' + d[i].date); break; }
  }
  if (d[0].date <= state.lastDate) stop.push('· 첫 수업(' + d[0].date + ')이 지난 기수 마지막 수업(' + state.lastDate + ')보다 뒤여야 합니다.');
  var cohort = 'DG-' + d[0].date.slice(0, 4);
  if (cohort === state.cohort) stop.push("· 표식이 지난 기수와 같아집니다 ('" + cohort + "'). 출석부(DB) 의 날짜를 확인하세요.");

  var head = src.values[layout.head].map(function (v) { return String(v).trim().toLowerCase(); });
  var idCol = head.indexOf(DGA_ID_HEADER.toLowerCase()), teamCol = head.indexOf('team'), roleCol = head.indexOf('role');
  var seen = {}, bad = [], twice = [], noTeam = [], lead = {}, people = 0, left = 0;
  for (var r = layout.head + 1; r < src.values.length; r++) {
    var row = src.values[r];
    d.forEach(function (x) { if (row[x.col] !== '' && row[x.col] !== false) left++; });
    var id = String(row[idCol]).replace(/\s+/g, '').normalize('NFC');
    if (!id) continue;
    people++;
    if (!/^\D+\d{4}$/.test(id)) bad.push(r + 1);
    if (seen[id]) twice.push(r + 1);
    seen[id] = true;
    var team = teamCol === -1 ? '' : String(row[teamCol]).trim();
    if (!team) noTeam.push(r + 1);
    else lead[team] = lead[team] || (roleCol !== -1 && /조장/.test(String(row[roleCol])));
  }
  var rows = function (list) { return list.slice(0, 8).join(', ') + '행' + (list.length > 8 ? ' 외 ' + (list.length - 8) + '곳' : ''); };
  if (!people) stop.push('· 명단(ID)이 비어 있습니다.');
  if (bad.length) stop.push("· ID 가 '이름+뒤 4자리' 가 아닙니다: " + rows(bad));
  if (twice.length) stop.push('· 같은 ID 가 두 번 있습니다: ' + rows(twice));
  if (left) stop.push('· 새 날짜 아래에 출석 값이 ' + left + '칸 남아 있습니다.');
  if (noTeam.length) warn.push('· 조(Team)가 빈 사람: ' + rows(noTeam));
  var teams = Object.keys(lead), alone = teams.filter(function (t) { return !lead[t]; });
  if (alone.length) warn.push('· 조장이 없는 조: ' + alone.join(', '));
  var weeks = ss.getSheets().map(function (sh) { return sh.getName(); }).filter(function (n) { return DGA_WEEK_TAB.test(n); });
  if (weeks.length) {
    stop.push('· 지난 기수의 주차 탭이 남아 있습니다: ' + weeks.slice(0, 5).join(', ') + (weeks.length > 5 ? ' 외 ' + (weeks.length - 5) + '개' : '') +
              "\n  그대로 두면 새 기수의 같은 강의에서 지난 명단이 쓰입니다. 보관용에 있으니 이 시트에서는 지우세요.");
  }
  var more = d.length - dgaDateHead_(ss, DGA_LUNCH_TAB).cols.length;
  if (more > 0) warn.push('· 수업이 지난 기수보다 ' + more + '번 많습니다 — 시작한 뒤 김밥 탭 맨 위 합계 수식을 오른쪽 끝까지 끌어 주세요.');
  var stamp = dgaStamp_(ss), links = ss.getSheetByName('DG링크');
  if (stamp && links && dgaDigestOf_(dgaTabData_(links)) === stamp.tabs['DG링크']) {
    warn.push('· DG링크 가 지난 기수 그대로입니다 — 이대로면 새 조원에게 지난 기수 안내방이 보입니다.');
  }
  if (stop.length) stop.unshift('아직 시작할 수 없습니다.');
  return { stop: stop, warn: warn, cohort: cohort,
           summary: '수업 ' + d.length + '번 (' + d[0].date + ' ~ ' + d[d.length - 1].date + ') · ' + teams.length + '조 ' + people + '명' };
}

// 지금 어디까지 했나. 아무것도 쓰지 않는다.
function dgaCourseCheck() {
  return dgaTry_('새 기수 준비 점검', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties();
    var mark = dgaMark_(ss), stamp = dgaStamp_(ss), state = dgaClearState_(props), L = ['dgArchive v' + DGA_VERSION];
    if (DGA_PRACTICE.test(ss.getName())) L.push("연습용 사본입니다 (파일 이름에 '연습') — DB 백업을 확인하지 않습니다");
    L.push('기수 표식: ' + (mark ? mark.cohort : '없음 (동기화가 멈춰 있습니다)'));
    L.push('DB 백업: ' + (stamp ? stamp.cohort + ' · ' + dgaWhenText_(stamp.at) + ' · 탭 ' + Object.keys(stamp.tabs).length + '개' : '아직 없음'));
    L.push('보관용 시트: ' + (props.getProperty(DGA_PROP_KEEP) ? dgaKeepBook_().getName() : '아직 지정 안 함'));
    if (state) L.push('비우기: ' + state.cohort + (state.left.length ? ' · 남은 탭 ' + state.left.join(', ') : ' · 끝남'));
    if (mark && (stamp || DGA_PRACTICE.test(ss.getName())) && props.getProperty(DGA_PROP_KEEP)) {
      var plan = dgaClearPlan_(ss, dgaKeepBook_(), mark);
      L.push(plan.stop.length ? plan.stop.join('\n') : '✅ 비울 수 있습니다: ' + plan.tabs.map(function (t) { return t.name + ' ' + t.cells + '칸'; }).join(' · '));
    }
    if (!mark && state && !state.left.length) {
      var look = dgaStartLook_(ss, state);
      L.push(look.stop.length ? look.stop.join('\n') : '✅ 새 기수를 시작할 수 있습니다: ' + look.summary);
      if (look.warn.length) L.push(look.warn.join('\n'));
    }
    var msg = L.join('\n');
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// ── 새 기수 준비의 도우미 ──

function dgaKeepBook_() {
  var id = PropertiesService.getScriptProperties().getProperty(DGA_PROP_KEEP);
  if (!id) throw new Error("보관용 시트가 아직 없습니다. '보관용 시트 지정' 을 먼저 하세요.");
  return SpreadsheetApp.openById(id);
}

function dgaKeepTabs_(ss) {
  return ss.getSheets().filter(function (sh) { return DGA_KEEP_TABS.indexOf(sh.getName()) !== -1 || DGA_WEEK_TAB.test(sh.getName()); });
}

// 기수 표식이 적힌 칸 (윗 6행 · 왼쪽 12열). doGet.js 의 DG_currentCohort 와 같은 규칙이다.
function dgaMark_(ss) {
  var sheet = ss.getSheetByName(DGA_ROSTER_TAB);
  if (!sheet) return null;
  var top = sheet.getRange(1, 1, Math.min(6, sheet.getMaxRows()), Math.min(12, sheet.getMaxColumns())).getValues();
  for (var r = 0; r < top.length; r++) {
    for (var c = 0; c < top[r].length; c++) {
      var v = String(top[r][c]).trim();
      if (/^DG[-\s]?\d{4}$/i.test(v) || /^\d+\s*기$/.test(v)) return { cohort: v.replace(/\s+/g, '').toUpperCase(), row: r + 1, col: c + 1 };
    }
  }
  return null;
}

// DB 백업이 끝나며 남긴 표시 { run, cohort, at, tabs: { 탭: 지문 } }. 없으면 null
function dgaStamp_(ss) {
  var m = ss.getDeveloperMetadata().filter(function (x) { return x.getKey() === DGA_STAMP_KEY; })[0];
  return m ? JSON.parse(m.getValue()) : null;
}

// 연습용 사본(파일 이름에 '연습')이면 지금 내용을 백업된 것으로 친다. DB 백업은 진짜 시트만 담고, 파일을 복사하면
// 백업 표시가 따라오지 않을 수 있어 이것이 없으면 사본에서 미리 돌려 볼 수 없다. 앱 · 동기화는 사본을 읽지 않는다.
function dgaPractice_(ss, mark) {
  if (!DGA_PRACTICE.test(ss.getName())) return null;
  var tabs = {};
  dgaKeepTabs_(ss).forEach(function (sh) { tabs[sh.getName()] = dgaDigestOf_(dgaTabData_(sh)); });
  return { practice: true, cohort: mark.cohort, at: new Date().toISOString(), tabs: tabs };
}

function dgaClearState_(props) { return JSON.parse(props.getProperty(DGA_PROP_CLEAR) || 'null'); }

function dgaWhenText_(iso) { return Utilities.formatDate(new Date(iso), DGA_TZ, 'yyyy-MM-dd HH:mm'); }

function dgaDigestOf_(t) { return dgaTypedDigest_(t.values, t.formulas, t.notes); }   // t = dgaTabData_ 가 읽은 것

// **손으로 적은 칸**(수식이 아닌 칸)과 셀 노트의 지문.
// ⚠️ doGet.js 의 DG_typedDigest_ 와 **글자까지 같은 내용**이어야 한다. 한쪽만 고치면 비우기가 늘 멈춘다.
function dgaTypedDigest_(values, formulas, notes) {
  var parts = [];
  for (var r = 0; r < values.length; r++) {
    for (var c = 0; c < values[r].length; c++) {
      var v = values[r][c];
      if (formulas[r][c] === '' && v !== '' && v !== false) {
        parts.push(r + ',' + c + '=' + (v instanceof Date ? 'D' + v.getTime() : typeof v + ':' + v));
      }
      if (notes[r][c]) parts.push(r + ',' + c + '#' + notes[r][c]);
    }
  }
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, parts.join('\n'), Utilities.Charset.UTF_8));
}

// 원본(a = dgaTabData_ 가 읽은 것)과 보관용 사본이 다른 점. 없으면 ''. 수식 칸은 견주지 않는다 — 나이처럼 날마다 바뀌고, 비우지도 않는다.
function dgaKeepDiff_(a, copy) {
  var b = dgaTabData_(copy);
  if (b.formulas.some(function (row) { return row.some(function (f) { return f !== ''; }); })) return '보관용 탭에 수식이 있습니다';
  var typed = function (t) {
    return t.map(function (row, r) { return row.map(function (v, c) { return a.formulas[r] && a.formulas[r][c] ? '' : v; }); });
  };
  var tell = function (what, d) { return what + ' ' + d.n + '칸 (' + d.at.join(', ') + (d.n > d.at.length ? ' …' : '') + ')'; };
  var diff = dgaDiff_(typed(a.values), typed(b.values));
  if (diff.n) return tell('값', diff);
  diff = dgaDiff_(a.notes, b.notes);
  return diff.n ? tell('셀 노트', diff) : '';
}

// 비울 자리: 머리글 줄 아래 · from 열부터 오른쪽의 '손으로 적은 칸'. cells = 지금 차 있는 칸(노트 포함)
//   돌봄일정은 날짜 · 강의명을 남기고 사람 쪽('비고' 부터)만 비운다.
function dgaClearArea_(sheet) {
  var name = sheet.getName(), t = dgaTabData_(sheet), key = DGA_CLEAR_HEADERS[name] || DGA_ID_HEADER, head = -1, col = -1;
  for (var i = 0; i < Math.min(10, t.values.length) && head === -1; i++) {
    col = t.values[i].map(function (v) { return String(v).trim().toLowerCase(); }).indexOf(key.toLowerCase());
    if (col !== -1) head = i;
  }
  if (head === -1) throw new Error("'" + name + "' 의 위 10줄에서 '" + key + "' 머리글을 찾지 못했습니다.");
  var from = name === DGA_CARE_TAB ? col : 0, cells = 0;
  for (var r = head + 1; r < t.values.length; r++) {
    for (var c = from; c < t.values[r].length; c++) {
      if ((t.formulas[r][c] === '' && t.values[r][c] !== '' && t.values[r][c] !== false) || t.notes[r][c]) cells++;
    }
  }
  return { head: head, from: from, cells: cells, data: t };
}

// 수식 칸을 건너뛰고 비운다 (열마다 이어진 덩어리로)
function dgaClearTyped_(sheet) {
  var a = dgaClearArea_(sheet), v = a.data.values, f = a.data.formulas;
  for (var c = a.from; c < v[0].length; c++) {
    for (var r = a.head + 1; r < v.length; r++) {
      if (f[r][c] !== '') continue;
      var top = r, any = false;
      while (r < v.length && f[r][c] === '') { if (v[r][c] !== '') any = true; r++; }
      if (any) sheet.getRange(top + 1, c + 1, r - top, 1).clearContent();
    }
  }
  if (v.length > a.head + 1) sheet.getRange(a.head + 2, a.from + 1, v.length - a.head - 1, v[0].length - a.from).clearNote();
}

// 폼 응답 탭은 **줄을 지운다.** 내용만 비우면 폼이 옛 마지막 줄 다음부터 이어 쓴다.
// 줄마다 깔려 있던 수식(조 찾기 등)은 첫 줄에 모아 두었다가 원래 줄 수(rows)만큼 다시 깐다 — 어디서 멈춰도 다시 돌리면 이어진다.
// 새 줄을 **먼저 넣고** 옛 줄을 지운다. 거꾸로 하면 이 탭을 가리키는 수식 · 조건부 서식의 범위가 한 줄로 줄어든다.
function dgaClearForm_(sheet, rows) {
  var a = dgaClearArea_(sheet), f = a.data.formulas, first = a.head + 2, max = f.length, cols = f[0].length, keep = [];
  if (max < first) { sheet.insertRowsAfter(max, 1); max = first; }
  for (var c = 0; c < cols; c++) {
    var r = f.length - 1;
    while (r >= first - 1 && f[r][c] === '') r--;         // 그 열에서 가장 아래에 깔린 수식이 본이다
    var top = sheet.getRange(first, c + 1);
    if (r < first - 1) { top.clearContent(); continue; }
    if (r > first - 1) sheet.getRange(r + 1, c + 1).copyTo(top, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
    keep.push(c + 1);
  }
  sheet.getRange(first, 1, 1, cols).clearNote();
  if (rows > first) sheet.insertRowsAfter(first, rows - first);
  var over = sheet.getMaxRows() - Math.max(rows, first);
  if (over > 0) sheet.deleteRows(Math.max(rows, first) + 1, over);
  if (rows <= first) return;
  keep.forEach(function (c) {
    sheet.getRange(first, c).copyTo(sheet.getRange(first + 1, c, rows - first, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  });
}

// ID 가 적힌 머리글 줄(0부터)과 날짜 열들(0부터). '.note' 가 없는 탭(김밥 · 하차)도 읽는다.
function dgaDateHead_(ss, name) {
  var sheet = ss.getSheetByName(name), tz = ss.getSpreadsheetTimeZone(), head = -1, cols = [];
  if (!sheet) throw new Error("'" + name + "' 탭이 없습니다.");
  var top = sheet.getRange(1, 1, Math.min(10, sheet.getMaxRows()), sheet.getMaxColumns()).getValues();
  for (var i = 0; i < top.length && head === -1; i++) {
    if (top[i].some(function (v) { return String(v).trim().toLowerCase() === DGA_ID_HEADER.toLowerCase(); })) head = i;
  }
  if (head < 1) throw new Error("'" + name + "' 의 위 10줄에서 '" + DGA_ID_HEADER + "' 머리글을 찾지 못했습니다.");
  top[head].forEach(function (v, c) { if (dgaParseDate_(v, tz)) cols.push(c); });
  if (!cols.length) throw new Error("'" + name + "' 의 머리글 줄에 날짜가 없습니다.");
  return { sheet: sheet, head: head, cols: cols };
}

// 출석부(DB) 의 강의명 · 날짜 두 줄을 그 탭의 날짜 자리에 그대로 옮긴다. 수업이 줄었으면 남는 옛 날짜는 지운다.
function dgaCopyDates_(ss, name) {
  var from = dgaDateHead_(ss, DGA_ROSTER_TAB), to = dgaDateHead_(ss, name);
  var a = from.cols[0], b = to.cols[0], n = from.cols[from.cols.length - 1] - a + 1, old = to.cols[to.cols.length - 1] - b + 1;
  var short = b + n - to.sheet.getMaxColumns();
  if (short > 0) to.sheet.insertColumnsAfter(to.sheet.getMaxColumns(), short);
  from.sheet.getRange(from.head, a + 1, 2, n)
    .copyTo(to.sheet.getRange(to.head, b + 1, 2, n), SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
  if (old > n) to.sheet.getRange(to.head, b + n + 1, 2, old - n).clearContent();
}

// '현장참석' 탭: 없으면 만들고, 있으면 강의명 · 날짜 두 줄만 새 기수로 바꾼다.
// ⚠️ doGet.js 의 DG_makeOnsiteTab_ 과 **같은 모양**이어야 한다 (거기서는 첫 저장 때 만든다. verify-gas-archive 가 견준다).
function dgaMakeOnsite_(ss) {
  var from = dgaDateHead_(ss, DGA_ROSTER_TAB), first = from.cols[0], n = from.cols[from.cols.length - 1] - first + 1;
  var names = ['ID', 'Team', '현장조', '횟수'], k = names.length, sheet = ss.getSheetByName(DGA_ONSITE_TAB), fresh = !sheet, at = k + 1;
  if (!fresh) {
    at = dgaDateHead_(ss, DGA_ONSITE_TAB).cols[0] + 1;    // 앞에 열을 더 넣어 두었을 수 있다
    if (sheet.getMaxColumns() >= at) sheet.getRange(1, at, 2, sheet.getMaxColumns() - at + 1).clearContent();
  } else sheet = ss.insertSheet(DGA_ONSITE_TAB, ss.getSheets().length);
  var short = at - 1 + n - sheet.getMaxColumns();
  if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
  sheet.getRange(1, fresh ? 1 : at, sheet.getMaxRows(), fresh ? k + n : n).setNumberFormat('@');   // '1-2' 같은 조 이름이 날짜로 바뀌지 않게
  var two = from.sheet.getRange(from.head, first + 1, 2, n), to = sheet.getRange(1, at, 2, n);
  two.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);            // 날짜 칸이 숫자로 보이지 않게 서식까지
  two.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
  if (!fresh) return;
  sheet.getRange(1, k, sheet.getMaxRows(), 1).setNumberFormat('0');            // 횟수는 수식이다 (글자 칸이면 수식이 글로 남는다)
  sheet.getRange(2, 1, 1, k).setValues([names]).setFontWeight('bold');
  sheet.setFrozenRows(2);
  sheet.setFrozenColumns(k);
}

// 김밥 탭: 날짜 열의 수식을 하나로 맞춘다. 1강~9강 열은 옛 수식('1차(시작일)' 을 보는 것)이라 신청이 0 으로 나왔다.
// 본은 '3월' 과 '5강만' 을 다 읽는 가장 오른쪽 열이다. 거기에 '8/2만'(날짜) 을 읽는 조건을 더해 모든 날짜 열에 깐다 —
// 자유교제는 한 기수에 세 번 있어 이름으로는 어느 주인지 모른다 (v8).
var DGA_LUNCH_ONLY = /현재_항목\s*=\s*(LEFT\(\s*항목\s*,\s*LEN\(\s*항목\s*\)\s*-\s*1\s*\))/;
var DGA_LUNCH_BYDATE = /TEXT\(\s*현재_날짜\s*,\s*"m\/d"\s*\)/;
function dgaLunchFormulas_(ss) {
  var h = dgaDateHead_(ss, DGA_LUNCH_TAB), sheet = h.sheet, head = h.head, last = head, src = null;
  var f = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).getFormulas();
  var good = function (x) { return /"만"/.test(x); };
  for (var c = h.cols[0]; c < f[0].length; c++) {          // 새 기수의 수업이 줄었어도 옛 열에서 본을 찾는다
    for (var r = head + 1; r < f.length; r++) {
      if (!f[r][c]) continue;
      last = Math.max(last, r);
      if (good(f[r][c]) && (!src || src.c !== c)) src = { r: r, c: c };
    }
  }
  if (!src) throw new Error("'5강만' 을 읽는 수식이 있는 열을 찾지 못했습니다.");
  var model = f[src.r][src.c], note = '';
  if (!DGA_LUNCH_BYDATE.test(model)) {
    if (DGA_LUNCH_ONLY.test(model)) {
      model = model.replace(DGA_LUNCH_ONLY, 'OR(현재_항목 = $1, TEXT(현재_날짜, "m/d") = $1)');
      sheet.getRange(src.r + 1, src.c + 1).setFormula(model);
    } else note = "\n⚠️ 김밥 수식의 모양이 달라 '8/2만' 처럼 날짜로 적은 신청은 못 읽습니다.";
  }
  var byDate = DGA_LUNCH_BYDATE.test(model);
  var old = h.cols.filter(function (c) {
    for (var r = head + 1; r <= last; r++) {
      if (!good(f[r][c]) || (byDate && !DGA_LUNCH_BYDATE.test(f[r][c]))) return true;
    }
    return false;
  });
  old.forEach(function (c) {
    sheet.getRange(src.r + 1, src.c + 1).copyTo(sheet.getRange(head + 2, c + 1, last - head, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  });
  return '김밥 탭: 날짜 ' + h.cols.length + '열 가운데 ' + old.length + '열의 수식을 ' + dgaCol_(src.c + 1) + '열과 같게 맞췄습니다.' + note;
}

// ============================================================================
// 점검 — 아무것도 쓰지 않는다. 붙여넣은 뒤 가장 먼저 눌러 본다.
// ============================================================================

function dgaCheck() {
  var ss = SpreadsheetApp.getActive();
  var L = ['dgArchive v' + DGA_VERSION];
  try {
    var src = dgaHead_(ss), d = src.layout.dates, pick = dgaLatest_(src.layout);
    L.push("출석부 탭: '" + DGA_ROSTER_TAB + "' · 머리글 " + (src.layout.head + 1) + '행 · 메모 ' + dgaCol_(src.layout.note + 1) + '열');
    L.push('수업 날짜: ' + d.length + '개 (' + d[0].date + ' ~ ' + d[d.length - 1].date + ')');
    var made = pick && ss.getSheetByName('출석부(' + pick.name + ')');
    L.push('이번 주 사본: ' + (!pick ? '지난 수업 없음' : "'출석부(" + pick.name + ")' (" + pick.date + ') ' + (made ? '있음' : '아직 없음')));
    if (src.sheet.getFilter()) L.push("⚠️ '" + DGA_ROSTER_TAB + "' 에 필터가 걸려 있습니다 — 그 탭에서 필터 해제를 누르세요.");
    L.push('지난 주차 탭 옮기기 대상: ' + dgaOldTabs_(ss).length + '개 (이번 주 사본은 뺀 수)');
  } catch (e) { L.push('❌ ' + e.message); }

  var id = PropertiesService.getScriptProperties().getProperty(DGA_PROP_TARGET);
  if (!id) L.push('보기용 시트: 아직 지정 안 함');
  else {
    try { var t = SpreadsheetApp.openById(id); L.push('보기용 시트: ' + t.getName() + dgaZoneWarn_(ss, t)); }
    catch (e) { L.push('보기용 시트: ❌ 열 수 없음'); }
  }
  var trig = ScriptApp.getProjectTriggers().filter(function (x) { return x.getHandlerFunction() === DGA_WEEKLY_FN; }).length;
  L.push('자동 내보내기 (내 계정): ' + (trig ? '켜짐 · 매주 ' + dgaWhen_() : '꺼짐'));

  // 외부 파일을 가져오는 수식이 어느 탭에 몇 개나 쌓였나 (시트가 느려지는 원인)
  var heavy = [], total = 0;
  ss.getSheets().forEach(function (sh) {
    var n = 0;
    try {
      sh.getRange(1, 1, Math.max(sh.getLastRow(), 1), Math.max(sh.getLastColumn(), 1)).getFormulas().forEach(function (row) {
        row.forEach(function (f) { if (/IMPORTRANGE/i.test(f)) n++; });
      });
    } catch (e) {}                                        // 차트만 있는 탭
    if (n) { heavy.push({ name: sh.getName(), n: n }); total += n; }
  });
  heavy.sort(function (a, b) { return b.n - a.n; });
  L.push('IMPORTRANGE 수식: 모두 ' + total + '개' + heavy.slice(0, 10).map(function (h) { return '\n  · ' + h.name + ' ' + h.n; }).join(''));

  var msg = L.join('\n');
  SpreadsheetApp.getUi().alert('출석부 보관 점검', msg, SpreadsheetApp.getUi().ButtonSet.OK);
  return msg;
}

// ============================================================================
// 도우미
// ============================================================================

function dgaRead_(ss) {
  var head = dgaHead_(ss), src = dgaReadSheet_(head.sheet);
  src.layout = head.layout;
  return src;
}

// 탭 전체의 값과 수식 (빈 칸까지 — 복사본의 크기와 같게)
// 머리글만 필요할 때. 사람 줄(수식이 1,500여 칸)을 읽지 않아 빠르다.
function dgaHead_(ss) {
  var sheet = ss.getSheetByName(DGA_ROSTER_TAB);
  if (!sheet) throw new Error("'" + DGA_ROSTER_TAB + "' 탭이 없습니다. 코드 위쪽 DGA_ROSTER_TAB 을 지금 쓰는 탭 이름으로 고치세요.");
  var top = sheet.getRange(1, 1, Math.min(10, sheet.getMaxRows()), sheet.getMaxColumns()).getValues();
  return { sheet: sheet, layout: dgaLayout_(top, ss.getSpreadsheetTimeZone()) };
}

function dgaReadSheet_(sheet) {
  var range = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns());
  return { sheet: sheet, values: range.getValues(), formulas: range.getFormulas() };
}

// 머리글 줄(ID 가 있는 줄) · 그 윗줄(강의명) · 날짜 열
function dgaLayout_(values, tz) {
  var low = function (v) { return String(v).trim().toLowerCase(); };
  var head = -1;
  for (var i = 0; i < Math.min(10, values.length) && head === -1; i++) {
    if (values[i].map(low).indexOf(low(DGA_ID_HEADER)) !== -1) head = i;
  }
  if (head === -1) throw new Error("위 10줄 안에서 '" + DGA_ID_HEADER + "' 머리글을 찾지 못했습니다.");
  var note = values[head].map(low).indexOf(low(DGA_NOTE_HEADER));
  if (note === -1) throw new Error("'" + DGA_NOTE_HEADER + "' 머리글을 찾지 못했습니다.");

  var dates = [];
  values[head].forEach(function (raw, c) {
    var p = dgaParseDate_(raw, tz);
    if (p) dates.push({ col: c, y: p.y, md: p.md, key: p.y ? p.y + '-' + p.md : p.md, label: head ? String(values[head - 1][c]).trim() : '' });
  });
  if (!dates.length) throw new Error('머리글 줄에서 날짜 열을 찾지 못했습니다.');
  dgaFillYears_(dates);
  dates.forEach(function (d) { d.date = d.y + '-' + d.md; });
  return { head: head, note: note, dates: dates };
}

// 날짜 칸 → { y, md: 'MM-DD' }. 연도가 없는 글자('8/9')면 y 는 0.
// ⚠️ 진짜 날짜 칸은 스크립트가 아니라 **스프레드시트의** 시간대로 읽는다. 다르면 하루가 밀린다.
function dgaParseDate_(raw, tz) {
  if (raw instanceof Date) {
    var s = Utilities.formatDate(raw, tz, 'yyyy-MM-dd');
    return { y: Number(s.slice(0, 4)), md: s.slice(5) };
  }
  var pad = function (n) { return ('0' + n).slice(-2); };
  var m = String(raw).trim().match(/^(?:(\d{4})\s*[.\/\-]\s*)?(\d{1,2})\s*[.\/\-]\s*(\d{1,2})\.?$/);
  if (!m || m[2] < 1 || m[2] > 12 || m[3] < 1 || m[3] > 31) return null;
  return { y: Number(m[1] || 0), md: pad(m[2]) + '-' + pad(m[3]) };
}

// 연도 없는 날짜에 연도를 붙인다: 왼쪽부터 커진다고 보고, 작아지면 해를 넘긴 것이다.
// 첫 수업이 오늘부터 60일 넘게 뒤로 나오면 작년에 시작한 과정이다.
function dgaFillYears_(dates) {
  var list = dates.filter(function (d) { return !d.y; });
  if (!list.length) return;
  var today = dgaToday_(), y = Number(today.slice(0, 4));
  if ((new Date(y + '-' + list[0].md) - new Date(today)) / 86400000 > 60) y--;
  var prev = '';
  list.forEach(function (d) { if (d.md < prev) y++; prev = d.md; d.y = y; });
}

// 오늘까지(오늘 포함) 가장 최근 수업. 강의명이 비면 날짜로, 같은 강의명이 여럿이면 날짜를 덧붙여 부른다
// (안 그러면 '자유교제' 처럼 반복되는 이름끼리 서로 덮어쓴다).
function dgaLatest_(layout) {
  var today = dgaToday_(), best = null;
  layout.dates.forEach(function (d) {
    if (DGA_SKIP_LABELS.indexOf(d.label) !== -1 || d.date > today) return;
    if (!best || d.date > best.date) best = d;
  });
  if (!best) return null;
  var same = layout.dates.filter(function (d) { return d.label === best.label; }).length;
  return { col: best.col, date: best.date, name: !best.label ? best.md : same > 1 ? best.label + ' ' + best.md : best.label };
}

// 결석자 확인에 쓸 수업. A2(강의명 줄의 .note 칸)에 적은 것을 찾고, 비어 있으면 탭 이름의 강의(tabLecture).
//   강의명 그대로('35강') → 숫자만('35') → 날짜('12/20' — 시트가 날짜로 바꿔 놓은 것도) → 강의명 일부 차례로 본다.
//   '자유교제' 처럼 여러 번 있는 이름은 지난 것 중 가장 최근 것. 못 찾거나 헷갈리면 짐작하지 않고 알린다.
function dgaPick_(src, tz, tabLecture) {
  var layout = src.layout, dates = layout.dates;
  var cell = dgaCol_(layout.note + 1) + layout.head;      // 'A2'
  var raw = layout.head ? src.values[layout.head - 1][layout.note] : '';
  var squeeze = function (v) { return String(v).replace(/\s+/g, ''); };
  var from = cell + ' 에 적은 강의';
  if (!(raw instanceof Date) && !squeeze(raw)) { raw = tabLecture || ''; from = '탭 이름의 강의'; }
  var want = raw instanceof Date ? '' : squeeze(raw);
  if (!want && !(raw instanceof Date)) throw new Error(cell + " 에 '35강' 처럼 볼 강의를 적으세요.");

  var hit = want ? dates.filter(function (d) { return squeeze(d.label) === want || squeeze(d.label) === want + '강'; }) : [];
  if (!hit.length) {
    var p = dgaParseDate_(raw, tz);
    if (p) {
      hit = dates.filter(function (d) { return d.md === p.md; });
      var sameYear = hit.filter(function (d) { return d.y === p.y; });
      if (sameYear.length) hit = sameYear;
      want = p.md;
    }
  }
  if (!hit.length && want) {
    hit = dates.filter(function (d) { return squeeze(d.label).indexOf(want) !== -1; });
    var names = hit.map(function (d) { return d.label; }).filter(function (n, i, all) { return all.indexOf(n) === i; });
    if (names.length > 1) {
      throw new Error(cell + " 의 '" + want + "' 에 맞는 강의가 여럿입니다 (" + names.slice(0, 5).join(', ') + (names.length > 5 ? ' …' : '') + "). '35강' 처럼 정확히 적으세요.");
    }
  }
  if (!hit.length) throw new Error(cell + " 의 '" + want + "' 에 맞는 강의를 찾지 못했습니다. '35강' 이나 '12/20' 처럼 적으세요.");

  var today = dgaToday_();
  var past = hit.filter(function (d) { return d.date <= today; });
  var best = past.length ? past.reduce(function (a, b) { return b.date > a.date ? b : a; }) : hit[0];
  return { col: best.col, date: best.date, name: best.label || best.md, from: from };
}

function dgaToday_() { return Utilities.formatDate(new Date(), DGA_TZ, 'yyyy-MM-dd'); }

function dgaKeys_(layout) { return layout.dates.map(function (d) { return d.key; }); }

function dgaWhen_() {
  var ko = { SUNDAY: '일', MONDAY: '월', TUESDAY: '화', WEDNESDAY: '수', THURSDAY: '목', FRIDAY: '금', SATURDAY: '토' };
  return ko[DGA_WEEKDAY] + '요일 ' + DGA_HOUR + '~' + (DGA_HOUR + 1) + '시 사이';
}

// 두 파일의 시간대가 다르면 날짜가 나오는 수식의 값이 하루 밀릴 수 있다
function dgaZoneWarn_(a, b) {
  var z = function (s) { return Utilities.formatDate(new Date(), s.getSpreadsheetTimeZone(), 'Z'); };
  return z(a) === z(b) ? '' : '\n⚠️ 두 시트의 시간대가 다릅니다. 보기용 시트의 파일 → 설정 → 시간대를 출석부와 맞추세요.';
}

function dgaSpreadsheetId_(text) {
  var s = String(text || '').trim();
  var m = s.match(/\/d\/([A-Za-z0-9_-]{20,})/);
  return m ? m[1] : /^[A-Za-z0-9_-]{20,}$/.test(s) ? s : '';
}

function dgaCol_(n) {
  var s = '';
  while (n > 0) { s = String.fromCharCode(65 + (n - 1) % 26) + s; n = Math.floor((n - 1) / 26); }
  return s;
}
