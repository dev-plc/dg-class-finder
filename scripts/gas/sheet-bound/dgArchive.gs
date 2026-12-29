// 출석부(DB) 시트에 **직접 붙은** 스크립트. 배포 대상이 아니다 — 저장만 하면 된다.
// (dev 계정의 독립 프로젝트 — scripts/gas/doGet.js · 웹앱 — 와 다른 프로젝트다)
// 저장소의 사본이므로, 고치면 시트 쪽 GAS 에도 그대로 붙여넣을 것.
// 자세한 것은 scripts/gas/sheet-bound/README.md '출석부 보관'
//
// 출석부 보관 · 결석자 확인 (DG)
//   dgArchive v13 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-29 · 새 기수 준비를 다시 만들었다: 새 명단 · 날짜 · 안내방을
//     옆 탭에서 미리 짜 두고 '기수 바꾸기' 한 번에 비우고 옮긴다. 보관용 · 새 보기용 파일도 저절로 만든다. 쉬는 주 넣기 · 빼기.
//     새 기수의 명단 수식은 교적을 끝까지 보고, 나이 · 결혼을 외부 파일 대신 DB참조에서 읽는다). 방식은 classfinder switchCohort.js 를 본떴다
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

var DGA_VERSION = 13;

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
var DGA_SWITCH_BUDGET_MS = 240000;            // 4분. 기수 바꾸기가 다음 단계로 안 넘어가고 '한 번 더' 를 알린다
var DGA_DELETE_BUDGET_MS = 180000;            // 3분. 견주기를 여기서 멈춘다 — 확인 창과 지우기에 쓸 시간을 남긴다
// 새 기수 준비 — 보관용 · DB 에 담는 탭. doGet.js 의 DG_ARCHIVE_TABS 와 같아야 한다 (주차 사본은 DGA_WEEK_TAB).
var DGA_KEEP_TABS   = ['출석부(DB)', 'DG신청', '과제제출', '김밥', '하차', '돌봄일정', '일정', 'DG링크', '현장참석'];
var DGA_CLEAR_TABS  = ['출석부(DB)', 'DG신청', '과제제출', '하차', '돌봄일정', '현장참석'];   // 비우는 탭
var DGA_ONSITE_TAB  = '현장참석';             // 온라인 성도의 현장참석 (앱이 적는다). 한 번도 안 썼으면 없다 — 없어도 멈추지 않는다
var DGA_FORM_TABS   = ['DG신청', '과제제출'];  // 폼 응답 탭 — 줄을 지우고 수식을 다시 깐다
var DGA_CARE_TAB    = '돌봄일정';
var DGA_LUNCH_TAB   = '김밥';
var DGA_CLEAR_HEADERS = { '과제제출': '아이디', '돌봄일정': '비고' };   // 머리글 줄을 찾는 이름 (나머지는 ID)
var DGA_DATE_TABS   = ['김밥', '하차'];         // 머리글의 강의명 · 날짜가 출석부(DB) 와 같은 탭 — 기수를 바꿀 때 같이 바꾼다
var DGA_PLAN_TABS   = ['일정', '돌봄일정'];     // 한 줄이 한 주인 탭 — 날짜 · 강의명을 맞춘다
var DGA_LINK_TAB    = 'DG링크';                 // 조마다 안내방 주소 · 모임장소
var DGA_PREP_TAIL   = ' 준비';                  // 'DG-2027 준비' — 새 기수를 미리 짜 두는 탭
var DGA_LINKS_TAIL  = ' 링크';                  // 'DG-2027 링크' — 새 기수의 안내방 · 장소
var DGA_REST        = '자유교제';               // 쉬는 주의 강의명
var DGA_TEAM_ORDER  = ['YF', 'YM', 'C', '남', '여', 'O', 'V'];   // 조 차례 (정리.gs 의 customOrder 와 같다)
var DGA_PREP_SPARE  = 40;                     // 준비 탭 아래에 남겨 두는 빈 줄
var DGA_ROSTER_SPARE = 5;                     // 출석부(DB) 아래에 남겨 두는 빈 줄
var DGA_SIGNUP_AFTER = 90;                    // 이번 기수 첫 수업에서 이만큼(일) 지나 들어온 신청 응답만 새 기수 것으로 본다
var DGA_PRACTICE    = /연습/;                  // 파일 이름에 이 글자가 있으면 연습용 사본. ⚠️ 진짜 시트 이름에는 쓰지 말 것
var DGA_CLEAR_WAIT_MS = 30000;                // 표식을 지운 뒤, 막 읽고 있던 동기화가 끝나기를 기다리는 시간
// ────────────────────────────────────────────────────────────────────

var DGA_PROP_TARGET = 'DG_ARCHIVE_TARGET';    // 보기용 스프레드시트 ID (코드에 적지 않고 여기 기억한다)
var DGA_PROP_DATES  = 'DG_ARCHIVE_DATES';     // 그 보기용 시트를 지정한 과정의 수업 날짜들
var DGA_PROP_KEEP   = 'DG_KEEP_TARGET';       // 보관용 스프레드시트 ID
var DGA_PROP_CLEAR  = 'DG_CLEAR_STATE';       // 기수 바꾸기가 어디까지 됐나 { cohort, next, row, col, step, left, rows, weeks, notes … }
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
    .addItem('1. 준비 탭 만들기 · 명단 더하기', 'dgaPrep')
    .addItem('2. 확인 (읽기만)', 'dgaCourseCheck')
    .addItem('3. 기수 바꾸기 (마지막 수업 뒤 한 번)', 'dgaSwitch')
    .addSeparator()
    .addItem('쉬는 주 넣기 · 빼기', 'dgaRestWeek')
    .addToUi();
}

// 보기용 스프레드시트를 정한다. 매주 자동 내보내기도 여기서 건다.
function dgaSetTarget() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActive();
  dgaHead_(ss);                                           // 출석부(DB) 의 머리글을 못 읽으면 여기서 멈춘다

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

  dgaUseView_(ss, id, true);
  var msg = '보기용 시트: ' + target.getName() + '\n매주 ' + dgaWhen_() + '에 그 주 사본을 자동으로 내보냅니다 (사본이 없으면 건너뜁니다).' + dgaZoneWarn_(ss, target);
  if (ui.alert('보기용 시트 지정', msg + '\n\n지금 한 번 내보낼까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) dgaArchiveNow();
  return msg;
}

// 이 파일을 보기용으로 삼는다. weekly = 매주 자동 내보내기도 켤까 (연습용 사본에서는 켜지 않는다)
function dgaUseView_(ss, id, weekly) {
  var props = PropertiesService.getScriptProperties();
  props.setProperty(DGA_PROP_TARGET, id);
  dgaTellBackup_(ss, id);
  props.setProperty(DGA_PROP_DATES, JSON.stringify(dgaKeys_(dgaHead_(ss).layout)));
  if (!weekly) return;
  dgaRemoveTrigger_();
  ScriptApp.newTrigger(DGA_WEEKLY_FN).timeBased()
    .onWeekDay(ScriptApp.WeekDay[DGA_WEEKDAY]).atHour(DGA_HOUR).inTimezone(DGA_TZ).create();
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
  var ss = SpreadsheetApp.getActive();
  if (!dgaLatest_(dgaHead_(ss).layout)) { Logger.log('아직 첫 수업 전입니다.'); return '아직 첫 수업 전입니다.'; }   // 새 기수를 준비해 둔 1 · 2월
  var res = dgaCopy_(dgaThisWeek_(ss).sheet);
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
// 새 기수 준비 — 새 기수를 옆 탭에서 미리 짜 두고, 마지막에 한 번에 바꾼다
//
// 새 기수에도 같은 시트를 쓴다.
//   1. 준비 탭 만들기 · 명단 더하기   언제든. 'DG-2027 준비' · 'DG-2027 링크' 두 탭만 만든다. 이번 기수 · 앱에는 영향이 없다
//   2. 확인 (읽기만)
//   3. 기수 바꾸기                    마지막 수업 뒤, 관리자 화면 '기수 마무리 · DB 백업' 다음에 한 번
//      보관용에 넣기 → DB · 보관용과 칸마다 같은지 확인 → 비우기 → 준비 탭 내용 넣기 → 날짜 맞추기 → 주차 탭 지우기
//      → 새 표식 → 새 보기용 → 준비 탭 지우기. 어디까지 했는지 적어 두어, 멈추면 다시 눌러 이어 간다
//
// ⚠️ **옛 표식(A1 'DG-2026')부터 지우고, 새 표식은 날짜 · 명단이 다 맞은 뒤에 적는다.** 표식이 있으면 동기화가 읽어 간다 —
//    표식을 둔 채 비우면 빈 시트를 이번 기수로 읽어 DB 의 김밥을 지우고 명단을 내린다. 표식이 없으면 동기화가 스스로 멈춘다.
// ⚠️ 준비 탭을 출석부(DB) 와 맞바꾸지 않고 **내용만 옮긴다.** 김밥 · DG신청 · 과제제출의 수식이 출석부(DB) 를 가리킨다.
//    줄도 지우지 않는다 (지우면 그 수식들의 범위가 줄어든다). 모자라면 안쪽에 넣는다.
// ⚠️ 보관용은 교역자들이 보는 보기용과 **다른 파일**이다 — DG신청에 생년월일 · 연락처가 있다.
// ============================================================================

// ── 1. 준비 탭 만들기 · 명단 더하기 ──

function dgaPrep() {
  return dgaTry_('준비 탭 만들기 · 명단 더하기', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), mark = dgaMark_(ss), said = '';
    dgaNotSwitching_();
    if (!mark) throw new Error("'" + DGA_ROSTER_TAB + "' A1 에 기수 표식이 없어 어느 기수인지 알 수 없습니다.");
    if (!dgaPrepTab_(ss, DGA_PREP_TAIL)) {
      var weeks = dgaAskWeeks_(ui, title, ss, mark);
      if (!weeks) return '취소';
      said = dgaMakePrep_(ss, weeks) + '\n\n';
    } else if (!dgaPrepTab_(ss, DGA_LINKS_TAIL)) {
      said = "'" + dgaMakeLinks_(ss, dgaPrepName_(ss)).getName() + "' 탭이 없어 다시 만들었습니다.\n\n";
    }
    var r = ui.prompt(title, said + '무엇을 할까요? 번호를 적으세요.\n' +
      '  1  신청 폼 응답을 더하기\n  2  지금 조장 · 부조장만 더하기\n  3  지금 명단을 모두 더하기\n' +
      '  4  더하지 않고, 조별로 모아 정리만\n  5  첫 수업 날짜 · 쉬는 주를 다시 적기\n\n' +
      '이미 있는 분은 건너뜁니다. 조(Team)를 적은 뒤 4 를 하면 조별로 모이고 조 사이에 빈 줄이 생깁니다.', ui.ButtonSet.OK_CANCEL);
    var pick = r.getSelectedButton() === ui.Button.OK ? String(r.getResponseText()).trim().slice(0, 1) : '', msg;
    if (!pick) return said || '취소';
    if (pick === '5') {
      var again = dgaAskWeeks_(ui, title, ss, mark);
      if (!again) return '취소';
      msg = dgaSetPrepWeeks_(ss, again);
    } else {
      var add = pick === '4' ? { people: [], from: '' } : pick === '1' ? dgaAskForm_(ui, title, ss) :
                pick === '2' || pick === '3' ? dgaNowPeople_(ss, pick === '2') : null;
      if (!add) { if (pick === '1') return '취소'; throw new Error('1 에서 5 까지의 번호를 적으세요.'); }
      msg = dgaPrepAdd_(ss, add, tz);
    }
    dgaShow_(ss, dgaPrepTab_(ss, DGA_PREP_TAIL));
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// 첫 수업 날짜와 쉬는 주를 묻는다 → [{ date, label }]. 그만두면 null
function dgaAskWeeks_(ui, title, ss, mark) {
  var now = dgaHead_(ss).layout.dates, last = now[now.length - 1].date, lessons = dgaLessons_(now);
  var r = ui.prompt(title, '새 기수의 첫 수업 날짜를 적으세요 (예: ' + dgaAddDays_(last, 42) + ').\n' +
    '1강부터 ' + lessons + '강까지 매 주일로 채웁니다. 나중에 다시 적을 수 있습니다.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var first = dgaSunday_(r.getResponseText(), last);
  if (first <= last) throw new Error('첫 수업(' + first + ')은 지금 기수의 마지막 수업(' + last + ')보다 뒤여야 합니다.');
  if ('DG-' + first.slice(0, 4) === mark.cohort) throw new Error("새 기수의 이름이 지금과 같아집니다 ('" + mark.cohort + "'). 연도를 확인하세요.");
  r = ui.prompt(title, '첫 수업 ' + first + '\n\n수업을 쉬는 주일이 있으면 쉼표로 이어 적으세요 (예: 5/23, 9/12). 그날은 ' + DGA_REST + ' 가 됩니다.\n' +
    "없거나 아직 모르면 비워 두고 확인을 누르세요. 나중에 '쉬는 주 넣기 · 빼기' 로도 됩니다.", ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var rests = String(r.getResponseText()).split(/[,\n]/).filter(function (t) { return t.trim(); }).map(function (t) { return dgaSunday_(t, first); });
  return dgaPlanWeeks_(first, rests, lessons);
}

// 1강 ~ N강을 매주 놓는다. rests 에 있는 주는 자유교제
function dgaPlanWeeks_(first, rests, lessons) {
  var out = [], left = rests.slice(), n = 1;
  for (var d = first; n <= lessons; d = dgaAddDays_(d, 7)) {
    var rest = left.indexOf(d) !== -1;
    left = left.filter(function (x) { return x !== d; });
    out.push({ date: d, label: rest ? DGA_REST : (n++) + '강' });
  }
  if (left.length) throw new Error('쉬는 주가 수업 기간(' + first + ' ~ ' + out[out.length - 1].date + ') 밖입니다: ' + left.join(', '));
  return out;
}

// 'DG-2027 준비' 와 'DG-2027 링크' 를 만든다. 출석부(DB) 는 읽기만 한다.
function dgaMakePrep_(ss, weeks) {
  var tz = ss.getSpreadsheetTimeZone(), name = 'DG-' + weeks[0].date.slice(0, 4);
  var b = dgaRows_(ss.getSheetByName(DGA_ROSTER_TAB), tz), body = b.values.length - b.head - 1;
  var links = dgaMakeLinks_(ss, name), copy = b.sheet.copyTo(ss);
  try {
    var f = copy.getFilter();
    if (f) f.remove();
    var old = copy.getRange(b.head + 2, 1, body, b.values[0].length);
    old.clearContent();
    old.clearNote();
    copy.getRange(1, 1).setValue(name + DGA_PREP_TAIL);                       // 표식('DG-2027')만 적으면 표식으로 보인다
    if (b.head) copy.getRange(b.head, b.note + 1).setValue('');               // A2 = 결석자 확인에서 볼 강의
    dgaPutWeeks_(copy, b.head, b.from, b.span, weeks, tz);
    dgaPourFormulas_(b, copy, body, dgaPrepFormula_(links.getName()));
    copy.setName(name + DGA_PREP_TAIL);
    if (copy.isSheetHidden()) copy.showSheet();
  } catch (e) {
    [copy, links].forEach(function (sh) { try { ss.deleteSheet(sh); } catch (e2) {} });   // 반쯤 된 탭을 남기지 않는다
    throw e;
  }
  dgaShow_(ss, copy);
  return "'" + copy.getName() + "' · '" + links.getName() + "' 탭을 만들었습니다. " + dgaWeeksText_(weeks) + '\n' +
         "이번 기수와 앱에는 영향이 없습니다. 안내방 주소는 링크 탭에 적습니다.";
}

// 명단 수식을 새 기수에 맞게 고친다 (순서대로 부른다 — 성별 수식이 나이 · 결혼 수식의 본이 된다)
//   · 교적(DB참조)을 1,000번째 줄까지만 보던 것 → 끝까지. 2026-12 에 이미 986줄이라 새로 등록한 분부터 '미등록' 이 된다
//   · 나이 · 결혼은 사람마다 외부 파일을 불러오던 것(IMPORTRANGE) → 같은 값이 있는 DB참조 탭에서 (2026-12 에 269명 모두 같은 값이었다)
//   · 장소는 바꾸기 전까지 새 기수의 링크 탭에서 읽는다
function dgaPrepFormula_(links) {
  var gen = '';
  return function (f) {
    var want = /IMPORTRANGE/i.test(f) && f.match(/"(만나이|결혼상태)"/);
    if (want && gen) f = gen.split('성별').join(want[1]);
    f = f.replace(/('?DB참조'?!\$A)\$1:(\$[A-Z]+)\$\d+/g, '$1:$2');
    if (/"성별"/.test(f) && /DB참조/.test(f)) gen = f;
    return f.replace(/'?DG링크'?!(\$[A-Z]+\$\d+:\$[A-Z]+)\$?\d+/g, "'" + links + "'!$1");
  };
}

// 조 · 안내방 · 장소 표를 본떠 만들고 안내방 주소만 비운다
function dgaMakeLinks_(ss, name) {
  var from = ss.getSheetByName(DGA_LINK_TAB);
  if (!from) throw new Error("'" + DGA_LINK_TAB + "' 탭이 없습니다.");
  var at = dgaLinkHead_(from), copy = from.copyTo(ss);
  try {
    if (copy.getMaxRows() > at.head + 1) copy.getRange(at.head + 2, at.link + 1, copy.getMaxRows() - at.head - 1, 1).clearContent();
    copy.setName(name + DGA_LINKS_TAIL);
    if (copy.isSheetHidden()) copy.showSheet();
  } catch (e) { try { ss.deleteSheet(copy); } catch (e2) {} throw e; }
  return copy;
}

// 이미 만든 준비 탭의 강의명 · 날짜를 다시 깐다
function dgaSetPrepWeeks_(ss, weeks) {
  var tz = ss.getSpreadsheetTimeZone(), b = dgaRows_(dgaPrepTab_(ss, DGA_PREP_TAIL), tz), name = 'DG-' + weeks[0].date.slice(0, 4);
  if (name !== dgaPrepName_(ss)) throw new Error("준비 탭은 '" + dgaPrepName_(ss) + "' 것인데 첫 수업이 " + weeks[0].date + ' 입니다. 연도를 바꾸려면 준비 탭 두 개를 지우고 다시 만드세요.');
  if (b.under) throw new Error("'" + b.sheet.getName() + "' 의 날짜 아래에 값이 " + b.under + '칸 있습니다. 지운 뒤 다시 하세요.');
  dgaPutWeeks_(b.sheet, b.head, b.from, b.span, weeks, tz);
  return '날짜를 다시 깔았습니다. ' + dgaWeeksText_(weeks);
}

// 신청 폼 응답 탭을 고른다. 지난 신청 기간의 응답은 빼고, 이번 기수를 시작한 지 90일이 지나 들어온 것만 센다.
function dgaAskForm_(ui, title, ss) {
  var tz = ss.getSpreadsheetTimeZone(), since = dgaAddDays_(dgaHead_(ss).layout.dates[0].date, DGA_SIGNUP_AFTER), forms = [];
  var plain = function (v) { return String(v).replace(/\s+/g, ''); };
  ss.getSheets().forEach(function (sh) {
    if (DGA_KEEP_TABS.indexOf(sh.getName()) !== -1 || (sh.getType && String(sh.getType()) !== 'GRID')) return;
    var head = sh.getRange(1, 1, 1, Math.min(30, sh.getMaxColumns())).getValues()[0].map(plain);
    var find = function (re) { for (var i = 0; i < head.length; i++) if (re.test(head[i])) return i; return -1; };
    var when = find(/^(타임스탬프|timestamp)$/i), id = find(/아이디/);
    if (when === -1 || id === -1 || find(/생년월일/) === -1) return;          // 과제 · 김밥 응답 탭과 가르는 표시
    var people = [], last = '';
    sh.getDataRange().getValues().slice(1).forEach(function (row) {
      var day = row[when] instanceof Date ? Utilities.formatDate(row[when], tz, 'yyyy-MM-dd') : '';
      if (day < since || !dgaId_(row[id])) return;
      people.push({ id: dgaId_(row[id]), team: '', role: '' });
      if (day > last) last = day;
    });
    if (people.length) forms.push({ people: people, last: last, from: "신청 폼 '" + sh.getName() + "'" });
  });
  if (!forms.length) throw new Error(since + " 뒤에 들어온 신청 응답이 없습니다.\n신청 폼의 응답 탭은 '타임스탬프' · '아이디' · '생년월일' 이 있는 탭으로 알아봅니다. 새 신청 폼의 응답을 이 시트로 받고 있는지 보세요.");
  forms.sort(function (a, b) { return a.last < b.last ? 1 : -1; });
  if (forms.length === 1) return forms[0];
  var r = ui.prompt(title, '어느 신청 폼인가요? 번호를 적으세요.\n' + forms.map(function (f, i) {
    return '  ' + (i + 1) + '  ' + f.from + ' — 응답 ' + f.people.length + '개 · 마지막 ' + f.last;
  }).join('\n'), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return null;
  var hit = forms[Number(String(r.getResponseText()).trim()) - 1];
  if (!hit) throw new Error('목록에 있는 번호를 적으세요.');
  return hit;
}

// 지금 명단의 분들 (조 · 역할까지). lead = 조장 · 부조장만
function dgaNowPeople_(ss, lead) {
  var b = dgaRows_(ss.getSheetByName(DGA_ROSTER_TAB), ss.getSpreadsheetTimeZone());
  return { from: lead ? '지금 조장 · 부조장' : '지금 명단', people: b.people.filter(function (p) { return p.id && (!lead || /조장/.test(p.role)); })
    .map(function (p) { return { id: p.id, team: p.team, role: p.role }; }) };
}

// 준비 탭에 더하고 조별로 모은다. 이미 있는 분은 그대로 두고, 비어 있는 조 · 역할만 채운다.
function dgaPrepAdd_(ss, add, tz) {
  var b = dgaRows_(dgaPrepTab_(ss, DGA_PREP_TAIL), tz), have = {}, added = 0, filled = 0, known = 0;
  b.people.forEach(function (p) { if (p.id) have[p.id] = p; });
  add.people.forEach(function (p) {
    var old = have[p.id];
    if (old) {
      known++;
      if ((p.team && !old.team) || (p.role && !old.role)) filled++;
      if (!old.team) { old.team = p.team; old.cells[b.team] = p.team; }
      if (!old.role && b.role !== -1) { old.role = p.role; old.cells[b.role] = p.role; }
      return;
    }
    var cells = b.blank();
    cells[b.id] = p.id;
    cells[b.team] = p.team;
    if (b.role !== -1) cells[b.role] = p.role;
    b.people.push(have[p.id] = { id: p.id, team: p.team, role: p.role, cells: cells, notes: b.blank() });
    added++;
  });
  var n = dgaPourRows_(b, b.sheet, dgaArrange_(b.people), DGA_PREP_SPARE);
  dgaPourFormulas_(b, b.sheet, n, function (f) { return f; });
  SpreadsheetApp.flush();
  var all = b.people.filter(function (p) { return p.id; }), wait = all.filter(function (p) { return !p.team; }).length;
  return (add.from ? add.from + '에서 ' + added + '명을 더했습니다.' + (known ? ' 이미 있던 ' + known + '명은 그대로 두었습니다' + (filled ? ' (' + filled + '명은 비어 있던 조 · 역할만 채움)' : '') + '.' : '')
                   : '조별로 모았습니다.') +
    '\n지금 준비 탭: ' + all.length + '명' + (wait ? ' · 조(Team)를 적어야 하는 분 ' + wait + '명 (맨 아래에 모았습니다)' : '') + "\n\n다 되었으면 '2. 확인' 을 누르세요.";
}

// ── 2. 확인 (읽기만) ──

function dgaCourseCheck() {
  return dgaTry_('새 기수 준비 확인', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), state = dgaClearState_(PropertiesService.getScriptProperties());
    var mark = dgaMark_(ss), stamp = dgaStamp_(ss), practice = DGA_PRACTICE.test(ss.getName()), L = ['dgArchive v' + DGA_VERSION], next;
    if (practice) L.push("연습용 사본입니다 (파일 이름에 '연습') — DB 백업을 확인하지 않습니다");
    L.push('지금 기수: ' + (mark ? mark.cohort : '표식 없음 (동기화가 멈춰 있습니다)'));
    if (state) {
      L.push('⏸ ' + state.cohort + ' → ' + state.next + ' 바꾸기가 중간에 멈춰 있습니다. 남은 일: ' + DGA_SWITCH_STEPS.slice(state.step).join(' → '));
      next = "'3. 기수 바꾸기' 를 한 번 더 누르세요. 이어서 합니다.";
    } else if (!dgaPrepTab_(ss, DGA_PREP_TAIL)) {
      next = "'1. 준비 탭 만들기 · 명단 더하기' 를 누르세요. 이번 기수에는 영향이 없습니다.";
    } else {
      var look = dgaPrepLook_(ss, mark), last = dgaHead_(ss).layout.dates.slice(-1)[0].date;
      L.push('새 기수: ' + look.cohort + ' · ' + look.summary);
      if (look.stop.length) L.push('\n❌ 고칠 것\n' + look.stop.join('\n'));
      if (look.warn.length) L.push('\n⚠️ 확인하세요 (그대로 두어도 바꿀 수 있습니다)\n' + look.warn.join('\n'));
      var stale = practice || !stamp || !mark || stamp.cohort !== mark.cohort ? [] : dgaKeepTabs_(ss).filter(function (sh) {
        return dgaDigestOf_(dgaTabData_(sh)) !== stamp.tabs[sh.getName()];
      }).map(function (sh) { return sh.getName(); });
      next = look.stop.length ? '❌ 를 고친 뒤 이 메뉴를 다시 누르세요.' :
        !practice && dgaToday_() < last ? '마지막 수업(' + last + ") 뒤에 관리자 화면에서 'DB 에 백업' → 시트에서 '3. 기수 바꾸기'." :
        !practice && (!stamp || !mark || stamp.cohort !== mark.cohort) ? "관리자 화면 '기수 마무리 · DB 백업' 에서 'DB 에 백업' 을 누르세요." :
        stale.length ? "DB 백업(" + dgaWhenText_(stamp.at) + ') 뒤에 바뀐 탭이 있습니다: ' + stale.join(', ') + '. 백업을 다시 하세요.' : "'3. 기수 바꾸기' 를 누르세요.";
    }
    L.push('\n▶ 다음 할 일: ' + next);
    var msg = L.join('\n');
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// 준비 탭을 살핀다. stop 이 하나라도 있으면 못 바꾼다. 이름은 적지 않고 줄 번호만 알린다.
function dgaPrepLook_(ss, mark) {
  var tz = ss.getSpreadsheetTimeZone(), now = dgaRows_(ss.getSheetByName(DGA_ROSTER_TAB), tz), b = dgaRows_(dgaPrepTab_(ss, DGA_PREP_TAIL), tz);
  var d = b.weeks, stop = [], warn = [], last = now.weeks[now.weeks.length - 1].date, cohort = 'DG-' + d[0].date.slice(0, 4);
  for (var i = 1; i < d.length; i++) {
    if (d[i].date <= d[i - 1].date) { stop.push('· 날짜가 차례대로가 아닙니다: ' + d[i - 1].date + ' 다음에 ' + d[i].date); break; }
  }
  if (b.span !== d.length) stop.push('· 날짜 열 사이에 날짜가 아닌 칸이 있습니다.');
  if (cohort !== dgaPrepName_(ss)) stop.push("· 준비 탭의 이름은 '" + dgaPrepName_(ss) + "' 인데 첫 수업이 " + d[0].date + ' 입니다.');
  // 바꾸는 도중에 알게 되면 늦다 — 날짜를 맞출 탭들의 머리글을 지금 읽어 본다 (못 읽으면 여기서 멈춘다)
  DGA_DATE_TABS.concat(DGA_ROSTER_TAB).forEach(function (n) { var h = dgaDateHead_(ss, n); if (h.span !== h.cols.length) stop.push("· '" + n + "' 의 날짜 열 사이에 날짜가 아닌 칸이 있습니다."); });
  DGA_PLAN_TABS.forEach(function (n) { dgaPlanHead_(ss, n, tz); });
  var off = d.filter(function (x) { return !dgaIsSunday_(x.date); });
  if (off.length) stop.push('· 주일이 아닌 날짜: ' + off.slice(0, 5).map(function (x) { return x.date; }).join(', '));
  if (d[0].date <= last) stop.push('· 첫 수업(' + d[0].date + ')이 지금 기수 마지막 수업(' + last + ')보다 뒤여야 합니다.');
  if (mark && cohort === mark.cohort) stop.push("· 표식이 지금 기수와 같아집니다 ('" + cohort + "').");
  var seenLabel = {}, badLabel = [];
  d.forEach(function (x) {
    if (!x.label || (seenLabel[x.label] && DGA_SKIP_LABELS.indexOf(x.label) === -1)) badLabel.push(x.date + (x.label ? " '" + x.label + "'" : ' 빈칸'));
    seenLabel[x.label] = true;
  });
  if (badLabel.length) stop.push('· 강의명이 비었거나 두 번 있습니다: ' + badLabel.slice(0, 5).join(', '));
  if (dgaHeadText_(now) !== dgaHeadText_(b)) stop.push("· 준비 탭의 머리글(날짜 앞쪽 열)이 출석부(DB) 와 다릅니다. 열을 넣거나 빼지 마세요.");
  if (b.under) stop.push('· 준비 탭의 날짜 아래에 값이 ' + b.under + '칸 있습니다. 지우세요.');

  var links = dgaPrepTab_(ss, DGA_LINKS_TAIL), seen = {}, bad = [], twice = [], noId = [], noTeam = [], strange = [], lead = {}, people = 0, known = dgaKnown_(ss);
  b.people.forEach(function (p) {
    if (!p.id) { noId.push(p.row); return; }
    people++;
    if (!/^\D+\d{4}$/.test(p.id)) bad.push(p.row);
    else if (known && !known[p.id]) strange.push(p.row);
    if (seen[p.id]) twice.push(p.row);
    seen[p.id] = true;
    if (!p.team) noTeam.push(p.row);
    else lead[p.team] = lead[p.team] || /조장/.test(p.role);
  });
  var rows = function (list) { return list.slice(0, 8).join(', ') + '행' + (list.length > 8 ? ' 외 ' + (list.length - 8) + '곳' : ''); };
  if (!people) stop.push('· 명단(ID)이 비어 있습니다.');
  if (noId.length) stop.push('· 다른 칸은 적혀 있는데 ID 가 없는 줄: ' + rows(noId));
  if (bad.length) stop.push("· ID 가 '이름+뒤 4자리' 가 아닙니다: " + rows(bad));
  if (twice.length) stop.push('· 같은 ID 가 두 번 있습니다: ' + rows(twice));
  if (noTeam.length) warn.push('· 조(Team)가 빈 분: ' + rows(noTeam));
  if (strange.length) warn.push("· 교적(DB참조)에 없는 ID — 담당교역자가 '미등록' 으로 나옵니다: " + rows(strange));
  var teams = Object.keys(lead).sort(dgaTeamOrder_), alone = teams.filter(function (t) { return !lead[t]; });
  if (alone.length) warn.push('· 조장이 없는 조: ' + alone.join(', '));
  if (!links) stop.push("· '" + cohort + DGA_LINKS_TAIL + "' 탭이 없습니다. '1. 준비 탭 만들기' 를 누르면 다시 만듭니다.");
  else {
    var next = dgaLinkMap_(links), old = dgaLinkMap_(ss.getSheetByName(DGA_LINK_TAB));
    var pick = function (test) { return teams.filter(function (t) { return test(next[t]); }); };
    var tell = function (what, list) { if (list.length) warn.push('· ' + what + ' ' + list.length + '개: ' + list.slice(0, 10).join(', ') + (list.length > 10 ? ' …' : '')); };
    tell('링크 탭에 없는 조', pick(function (x) { return !x; }));
    tell('안내방 주소가 빈 조', pick(function (x) { return x && !x.link; }));
    tell('장소가 빈 조', pick(function (x) { return x && !x.place; }));
    tell('지난 기수 안내방 주소 그대로인 조', teams.filter(function (t) { return next[t] && next[t].link && old[t] && old[t].link === next[t].link; }));
  }
  if (d.length < now.weeks.length) warn.push('· 수업이 지금 기수보다 ' + (now.weeks.length - d.length) + '번 적습니다.');
  return { stop: stop, warn: warn, cohort: cohort, summary: dgaWeeksText_(d) + ' · ' + teams.length + '조 ' + people + '명' };
}

// ── 3. 기수 바꾸기 ──

var DGA_SWITCH_STEPS = ['지난 기수 비우기', '명단 · 안내방 넣기', '날짜 맞추기', '지난 주차 탭 지우기', '새 표식 적기', '새 보기용 만들기', '준비 탭 지우기'];

function dgaSwitch() {
  return dgaTry_('기수 바꾸기', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), props = PropertiesService.getScriptProperties(), state = dgaClearState_(props), used = 0;
    if (!state) {
      var open = dgaSwitchOpen_(ui, title, ss, props);
      if (!open.state) return open.message;
      state = open.state;
      used = open.used;
    } else if (ui.alert(title, state.cohort + ' → ' + state.next + ' 바꾸기가 중간에 멈췄습니다.\n남은 일: ' + DGA_SWITCH_STEPS.slice(state.step).join(' → ') + '\n\n이어서 할까요?',
                        ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소';
    var save = function () { props.setProperty(DGA_PROP_CLEAR, JSON.stringify(state)); };
    var run = [dgaStepClear_, dgaStepFill_, dgaStepDates_, dgaStepWeeks_, dgaStepMark_, dgaStepView_, dgaStepDrop_];
    var until = Date.now() + Math.max(DGA_SWITCH_BUDGET_MS - used, 30000), msg;
    for (var moved = false; state.step < run.length; moved = true) {
      if ((moved && Date.now() > until) || run[state.step](ss, state, save, until, ui, title) === false) {
        msg = '⏸ 실행 시간이 다 되어 멈췄습니다. 남은 일: ' + DGA_SWITCH_STEPS.slice(state.step).join(' → ') + "\n'3. 기수 바꾸기' 를 한 번 더 누르세요. 이어서 합니다.";
        ui.alert(title, msg, ui.ButtonSet.OK);
        return msg;
      }
      state.step++;
      save();
    }
    props.deleteProperty(DGA_PROP_CLEAR);
    msg = "'" + state.next + "' 로 바꿨습니다.\n" + state.notes.join('\n') + '\n\n이제 할 일\n' +
      (state.practice ? "  · 연습이 끝났습니다. 이 사본과 이름이 '연습' 으로 시작하는 파일 둘을 지우세요." :
       "  1. 관리자 화면에서 '시트에서 지금 가져오기' → 앱이 새 기수로 바뀝니다\n" +
       "  2. 새 보기용의 공유에 dev 계정을 '뷰어' 로 넣습니다 (DB 백업이 읽습니다)\n" +
       '  3. 일정 · 돌봄일정의 기수 · 새가족 교육 · 비고 · 돌봄 칸을 적습니다 (비워 두었습니다)');
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// 바꾸기 전에 할 일을 다 한다: 살피기 → 보관용에 넣기 → 칸마다 견주기 → 묻기. 여기까지는 이 시트를 한 칸도 안 바꾼다.
// 돌려주는 것: { state, used } 또는 그만둘 때 { message }. used = 일한 시간(ms) — 창을 보고 있던 시간은 뺀다
function dgaSwitchOpen_(ui, title, ss, props) {
  var start = Date.now(), waited = 0, practice = DGA_PRACTICE.test(ss.getName()), mark = dgaMark_(ss), stamp = dgaStamp_(ss);
  var ask = function (show) { var t = Date.now(), r = show(); waited += Date.now() - t; return r; };
  if (!mark) throw new Error("'" + DGA_ROSTER_TAB + "' A1 에 기수 표식이 없어 어느 기수인지 알 수 없습니다.");
  if (!dgaPrepTab_(ss, DGA_PREP_TAIL)) throw new Error("준비 탭이 없습니다. '1. 준비 탭 만들기 · 명단 더하기' 를 먼저 하세요.");
  var look = dgaPrepLook_(ss, mark), dates = dgaHead_(ss).layout.dates, last = dates[dates.length - 1].date;
  if (look.stop.length) throw new Error('아직 바꿀 수 없습니다. 아무것도 바꾸지 않았습니다.\n' + look.stop.join('\n'));
  if (!practice && dgaToday_() < last) throw new Error('마지막 수업(' + last + ')이 아직 안 지났습니다. 그 뒤에 하세요.');
  if (!practice && (!stamp || stamp.cohort !== mark.cohort)) throw new Error("DB 백업이 없습니다. 관리자 화면에서 '기수 마무리 · DB 백업' 을 먼저 하세요.");

  var keep = dgaKeepBook_(props, mark);
  if (!keep) {
    var name = (practice ? '연습 ' : '') + mark.cohort + ' 보관용 (비공개)';
    if (ask(function () { return ui.alert(title, "내 드라이브에 '" + name + "' 파일을 새로 만들고 이번 기수를 값만 넣습니다.\n" +
        '생년월일 · 연락처가 들어가므로 아무와도 공유하지 마세요.\n이 시트는 아직 바뀌지 않습니다. 계속할까요?', ui.ButtonSet.YES_NO); }) !== ui.Button.YES) return { message: '취소' };
    keep = dgaNewBook_(ss, name);
    props.setProperty(DGA_PROP_KEEP, keep.getId());
  }
  var put = dgaKeepAll_(ss, keep, Date.now()), plan = put.rest ? null : dgaClearPlan_(ss, keep, mark);
  if (plan && plan.stop.length) throw new Error(plan.stop.join('\n'));
  if (put.rest || (put.made.length && Date.now() - start - waited > DGA_DELETE_BUDGET_MS)) {
    var pause = put.message + "\n이 시트는 그대로 있습니다. '3. 기수 바꾸기' 를 한 번 더 누르세요.";
    ui.alert(title, pause, ui.ButtonSet.OK);
    return { message: pause };
  }
  var r = ask(function () { return ui.prompt(title,
    mark.cohort + ' 를 비우고 ' + look.cohort + ' 로 바꿉니다.\n' +
    (practice ? '연습용 사본이라 DB 백업은 보지 않고, 보관용과 같은 것만 확인했습니다.' : 'DB 백업(' + dgaWhenText_(plan.stamp.at) + ')') + " · 보관용 '" + keep.getName() + "' 과 칸마다 같은 것을 확인했습니다.\n\n" +
    '비우는 탭: ' + plan.tabs.map(function (t) { return t.name + ' ' + t.cells + '칸'; }).join(' · ') + '\n' +
    (plan.weeks.length ? '지우는 주차 탭 ' + plan.weeks.length + '개: ' + plan.weeks.slice(0, 5).join(', ') + (plan.weeks.length > 5 ? ' …' : '') + '\n' : '') +
    '새로 넣는 것: ' + look.summary + (look.warn.length ? '\n\n⚠️ 확인하세요\n' + look.warn.join('\n') : '') +
    "\n\n도는 동안(2~4분) 이 시트를 고치지 마세요.\n바꾸려면 '" + mark.cohort + "' 를 그대로 적으세요.", ui.ButtonSet.OK_CANCEL); });
  if (r.getSelectedButton() !== ui.Button.OK) return { message: '취소 — 바꾼 것이 없습니다.' };
  if (String(r.getResponseText()).trim().toUpperCase() !== mark.cohort) throw new Error('적은 글자가 달라 바꾸지 않았습니다.');
  // 창이 떠 있는 동안 누가 고쳤을 수 있다. 바꾸기 직전에 한 번 더 본다.
  dgaKeepTabs_(ss).forEach(function (sh) {
    if (dgaDigestOf_(dgaTabData_(sh)) !== plan.stamp.tabs[sh.getName()]) {
      throw new Error("'" + sh.getName() + "' 이 방금 바뀌었습니다. 아무것도 바꾸지 않았습니다." + (practice ? ' 다시 누르세요.' : ' DB 백업부터 다시 하세요.'));
    }
  });
  var state = { cohort: mark.cohort, next: look.cohort, row: mark.row, col: mark.col, step: 0, practice: practice, weeks: plan.weeks,
                left: plan.tabs.map(function (t) { return t.name; }), rows: {}, notes: ["보관용: '" + keep.getName() + "' (비공개)"],
                oldView: practice ? '' : props.getProperty(DGA_PROP_TARGET) || '' };
  DGA_FORM_TABS.forEach(function (n) { state.rows[n] = ss.getSheetByName(n).getMaxRows(); });
  props.setProperty(DGA_PROP_CLEAR, JSON.stringify(state));
  ss.getSheetByName(DGA_ROSTER_TAB).getRange(mark.row, mark.col).setValue('');
  SpreadsheetApp.flush();
  var used = Date.now() - start - waited;
  if (!practice) Utilities.sleep(DGA_CLEAR_WAIT_MS);      // 막 시작한 동기화가 옛 표식으로 다 읽어 갈 때까지
  return { state: state, used: used };
}

// 남은 탭을 차례로 비운다. 탭 하나가 끝날 때마다 적어 두어, 중간에 멈추면 그다음부터 이어 간다. 시간이 모자라면 false
function dgaStepClear_(ss, state, save, until) {
  for (var moved = false; state.left.length; moved = true) {
    if (moved && Date.now() > until) return false;
    var name = state.left[0], sh = ss.getSheetByName(name);
    if (DGA_FORM_TABS.indexOf(name) === -1) dgaClearTyped_(sh);
    else dgaClearForm_(sh, state.rows[name]);
    SpreadsheetApp.flush();
    state.left.shift();
    save();
  }
}

// 준비 탭의 날짜 · 명단 · 수식을 출석부(DB) 에, 링크 탭을 DG링크 에 넣는다. 몇 번을 다시 해도 같은 결과다.
function dgaStepFill_(ss, state) {
  var tz = ss.getSpreadsheetTimeZone(), roster = ss.getSheetByName(DGA_ROSTER_TAB), p = dgaPrepNeed_(ss, state), b = dgaRows_(p.prep, tz);
  var f = roster.getFilter(), at = dgaDateHead_(ss, DGA_ROSTER_TAB), links = p.links, to = ss.getSheetByName(DGA_LINK_TAB);
  if (f) f.remove();
  dgaPutWeeks_(roster, at.head, at.cols[0], at.span, b.weeks, tz);
  var n = dgaPourRows_(b, roster, dgaArrange_(b.people), DGA_ROSTER_SPARE), own = "'" + links.getName() + "'!";
  dgaPourFormulas_(b, roster, n, function (x) { return x.split(own).join("'" + DGA_LINK_TAB + "'!"); });

  var rows = links.getMaxRows(), cols = links.getMaxColumns();
  if (to.getMaxRows() < rows) to.insertRowsAfter(to.getMaxRows(), rows - to.getMaxRows());
  if (to.getMaxColumns() < cols) to.insertColumnsAfter(to.getMaxColumns(), cols - to.getMaxColumns());
  if (to.getFilter()) to.getFilter().remove();
  to.getRange(1, 1, to.getMaxRows(), to.getMaxColumns()).clearContent();
  links.getRange(1, 1, rows, cols).copyTo(to.getRange(1, 1, rows, cols), SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);
  SpreadsheetApp.flush();
}

// 출석부(DB) 의 날짜를 다른 탭에 맞춘다
function dgaStepDates_(ss, state) {
  var tz = ss.getSpreadsheetTimeZone(), b = dgaRows_(ss.getSheetByName(DGA_ROSTER_TAB), tz), rows = b.people.length ? b.people[b.people.length - 1].row - b.head - 1 : 0;
  DGA_DATE_TABS.forEach(function (n) { var h = dgaDateHead_(ss, n); dgaPutWeeks_(h.sheet, h.head, h.cols[0], h.span, b.weeks, tz); });
  dgaMakeOnsite_(ss);
  DGA_PLAN_TABS.forEach(function (n) { dgaPlanNew_(ss, n, b.weeks, tz); });
  var lunch;
  try { lunch = dgaLunchFormulas_(ss, rows + DGA_ROSTER_SPARE); }
  catch (e) { lunch = '⚠️ 김밥 탭 수식을 맞추지 못했습니다: ' + e.message; }
  state.notes = state.notes.filter(function (x) { return !/김밥/.test(x); }).concat(lunch);
  SpreadsheetApp.flush();
}

// 이번 기수의 주차 탭. DB · 보관용과 같은 것을 확인한 이름만 지운다 — 남으면 새 기수의 같은 강의에서 지난 명단이 쓰인다
function dgaStepWeeks_(ss, state) {
  state.weeks.forEach(function (n) { var sh = ss.getSheetByName(n); if (sh && DGA_WEEK_TAB.test(n)) ss.deleteSheet(sh); });
}

// 준비한 것과 한 번 더 맞대 본 뒤에 새 표식을 적는다. 적는 순간부터 동기화가 이 시트를 새 기수로 읽는다.
function dgaStepMark_(ss, state, save) {
  if ((dgaMark_(ss) || {}).cohort === state.next) return;  // 적고 나서 멈췄다. 그새 앱이 적은 출석이 있을 수 있으니 다시 넣지 않는다
  var why = dgaFillWhy_(ss, state);
  if (why) {
    state.step = 1;                                       // 다시 누르면 넣기부터 다시 한다
    save();
    throw new Error('준비한 것과 시트가 달라 새 표식을 적지 않았습니다.\n· ' + why + "\n'3. 기수 바꾸기' 를 다시 누르면 넣기부터 다시 합니다.");
  }
  ss.getSheetByName(DGA_ROSTER_TAB).getRange(state.row, state.col).setValue(state.next);
  SpreadsheetApp.flush();
}

function dgaStepView_(ss, state, save, until, ui, title) {
  if (!state.view) {
    var fresh = dgaNewBook_(ss, (state.practice ? '연습 ' : '') + state.next + ' 출석부 (보기용)');
    state.view = fresh.getId();                           // 만들자마자 적는다. 여기서 멈춰도 파일이 둘 생기지 않는다
    state.notes.push("새 보기용: '" + fresh.getName() + "'\n  " + fresh.getUrl());
    save();
  }
  dgaUseView_(ss, state.view, !state.practice);
  if (!state.oldView || state.asked) return;
  var old = null, view = SpreadsheetApp.openById(state.view), me = view.getOwner();
  var mails = function (list) { return list.map(function (u) { return u.getEmail(); }).filter(function (m) { return m && !(me && me.getEmail() === m); }); };
  try { old = SpreadsheetApp.openById(state.oldView); } catch (e) {}
  var see = old ? mails(old.getViewers()) : [], edit = old ? mails(old.getEditors()) : [];
  if (see.length + edit.length && ui.alert(title, '새 보기용을 만들었습니다. 지난 보기용을 보던 분들(보기 ' + see.length + '명 · 편집 ' + edit.length + '명)도 넣을까요?\n' +
      '예를 누르면 구글이 그분들에게 초대 메일을 보낼 수 있습니다. 나중에 공유 메뉴에서 직접 넣어도 됩니다.', ui.ButtonSet.YES_NO) === ui.Button.YES) {
    if (edit.length) view.addEditors(edit);
    if (see.length) view.addViewers(see);
    state.notes.push('지난 보기용을 보던 ' + (see.length + edit.length) + '명을 새 보기용에 넣었습니다.');
  }
  state.asked = true;
}

function dgaStepDrop_(ss, state) {
  [DGA_PREP_TAIL, DGA_LINKS_TAIL].forEach(function (tail) { var sh = ss.getSheetByName(state.next + tail); if (sh) ss.deleteSheet(sh); });
}

// 준비한 것과 시트가 다른 곳. 없으면 ''. 값은 적지 않고 칸 주소만 알린다.
function dgaFillWhy_(ss, state) {
  var tz = ss.getSpreadsheetTimeZone(), p = dgaPrepNeed_(ss, state), b = dgaRows_(p.prep, tz), now = dgaRows_(ss.getSheetByName(DGA_ROSTER_TAB), tz);
  var want = dgaWeekKeys_(b.weeks), list = dgaArrange_(b.people), n = now.values.length - now.head - 1, plain = function (v) { return v === false ? '' : v; };
  var tell = function (tab, d) { return "'" + tab + "' " + d.n + '칸 (' + d.at.join(', ') + (d.n > d.at.length ? ' …' : '') + ')'; };
  if (dgaWeekKeys_(now.weeks) !== want) return "'" + DGA_ROSTER_TAB + "' 의 날짜";
  if (now.under) return "'" + DGA_ROSTER_TAB + "' 의 날짜 아래에 값이 " + now.under + '칸 남아 있습니다';
  var a = [], c = [], bare = 0;
  for (var i = 0; i < n + now.head + 1; i++) {
    var k = i - now.head - 1, src = k >= 0 && list[k] ? list[k].cells : null, row = now.values[i];
    a.push(b.typed.map(function (x) { return k < 0 || !src ? '' : plain(src[x]); }));
    c.push(b.typed.map(function (x) { return k < 0 ? '' : plain(row[x]); }));
    if (src) Object.keys(b.tpl).forEach(function (x) { if (!now.formulas[i][x] || now.formulas[i][x].indexOf(DGA_LINKS_TAIL + "'!") !== -1) bare++; });
  }
  if (list.length > n) return "'" + DGA_ROSTER_TAB + "' 의 줄이 모자랍니다";
  var d = dgaDiff_(a, c);
  if (d.n) return "'" + DGA_ROSTER_TAB + "' 명단 " + d.n + '칸';
  if (bare) return "'" + DGA_ROSTER_TAB + "' 의 수식 " + bare + '칸';
  var x = dgaTabData_(p.links), y = dgaTabData_(ss.getSheetByName(DGA_LINK_TAB));
  d = dgaDiff_(x.formulas, y.formulas);
  if (!d.n) d = dgaDiff_(x.values.map(function (r, i) { return r.map(function (v, j) { return x.formulas[i][j] ? '' : v; }); }),
                         y.values.map(function (r, i) { return r.map(function (v, j) { return y.formulas[i][j] ? '' : v; }); }));
  if (d.n) return tell(DGA_LINK_TAB, d);
  var off = DGA_DATE_TABS.concat(DGA_ONSITE_TAB).filter(function (t) { return dgaWeekKeys_(dgaDateHead_(ss, t).weeks) !== want; })
    .concat(DGA_PLAN_TABS.filter(function (t) { return dgaWeekKeys_(dgaPlanHead_(ss, t, tz).weeks) !== want; }));
  return off.length ? off.join(', ') + ' 탭의 날짜' : '';
}

// ── 쉬는 주 넣기 · 빼기 ──
// 그날을 자유교제로 만들고 뒤의 강의를 한 주씩 민다. 이미 자유교제인 날이면 거꾸로 당긴다. 준비 탭의 날짜면 준비 탭만 고친다.
// 출석 칸은 옮기지 않는다 — 그날 이후로 적은 것이 하나라도 있으면 하지 않는다. 그래서 강의명 줄만 다시 쓰면 된다.
function dgaRestWeek() {
  return dgaTry_('쉬는 주 넣기 · 빼기', function (ui, title) {
    var ss = SpreadsheetApp.getActive(), tz = ss.getSpreadsheetTimeZone(), prep = dgaPrepTab_(ss, DGA_PREP_TAIL);
    dgaNotSwitching_();
    var r = ui.prompt(title, '쉬는 주일의 날짜를 적으세요 (예: 5/23).\n\n· 그날이 ' + DGA_REST + ' 가 되고 뒤의 강의가 한 주씩 밀립니다\n' +
      '· 이미 ' + DGA_REST + ' 인 날을 적으면 빼고, 뒤의 강의가 한 주씩 당겨집니다', ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return '취소';
    var p = dgaParseDate_(r.getResponseText(), tz), hit = null;
    if (!p) throw new Error("날짜를 읽지 못했습니다. '5/23' 이나 '2027-05-23' 처럼 적으세요.");
    [DGA_ROSTER_TAB].concat(prep ? prep.getName() : []).forEach(function (name) {   // 둘 다 있으면 준비 탭(더 뒤의 날짜)
      var h = dgaDateHead_(ss, name);
      h.weeks.forEach(function (w, i) { if (w.date.slice(5) === p.md && (p.y ? p.y === Number(w.date.slice(0, 4)) : w.date >= dgaToday_())) hit = { h: h, name: name, i: i }; });
    });
    if (!hit) throw new Error(p.md.replace('-', '/') + ' 은 앞으로의 수업 날짜에 없습니다. 수업이 있는 주일의 날짜를 적으세요.');
    var old = hit.h.weeks, at = old[hit.i], cut = DGA_SKIP_LABELS.indexOf(at.label) !== -1, next = dgaShiftWeeks_(old, hit.i, cut), now = hit.name === DGA_ROSTER_TAB;
    var tabs = !now ? [hit.name] : DGA_DATE_TABS.concat(ss.getSheetByName(DGA_ONSITE_TAB) ? DGA_ONSITE_TAB : [], hit.name);   // 출석부(DB) 를 맨 뒤에 — 중간에 멈추면 다시 누른다
    var heads = tabs.map(function (n) { return dgaDateHead_(ss, n); }), full = [];
    heads.forEach(function (h, i) {
      var same = dgaWeekKeys_(h.weeks);
      if (same !== dgaWeekKeys_(old) && same !== dgaWeekKeys_(next)) throw new Error("'" + tabs[i] + "' 탭의 날짜가 출석부(DB) 와 다릅니다. 먼저 맞춘 뒤 다시 하세요.");
      var n = dgaTypedFrom_(h, at.date);
      if (n) full.push(tabs[i] + ' ' + n + '칸');
    });
    if (full.length) throw new Error(at.date + ' 이후에 이미 적은 값이 있어 옮기지 않았습니다: ' + full.join(', '));
    var end = function (w) { return w[w.length - 1].date; }, plans = now ? DGA_PLAN_TABS : [];
    if (ui.alert(title, (cut ? '쉬는 주를 뺍니다: ' : '쉬는 주를 넣습니다: ') + at.date + ' ' + at.label + ' → ' + (cut ? next[hit.i] || { label: '수업 없음' } : next[hit.i]).label + '\n' +
        '뒤의 강의가 한 주씩 ' + (cut ? '당겨집니다' : '밀립니다') + ' (다른 쉬는 주는 그 날짜 그대로). 마지막 수업: ' + end(old) + ' → ' + end(next) + '\n고치는 탭: ' + tabs.concat(plans).join(' · ') +
        (now ? "\n'" + at.label + "만' 처럼 강의로 신청한 김밥은 강의를 따라 옮겨 갑니다." : '') + '\n\n바꿀까요?', ui.ButtonSet.YES_NO) !== ui.Button.YES) return '취소';
    plans.forEach(function (n) { dgaPlanShift_(ss, n, next, at.date, tz); });
    heads.forEach(function (h, i) {
      dgaPutWeeks_(h.sheet, h.head, h.cols[0], h.span, next, tz);
      if (tabs[i] === DGA_LUNCH_TAB && h.span > next.length) h.sheet.getRange(1, h.cols[0] + next.length + 1, h.sheet.getMaxRows(), h.span - next.length).clearContent();
    });
    SpreadsheetApp.flush();
    var msg = '바꿨습니다. ' + dgaWeeksText_(next) + (now ? "\n관리자 화면에서 '시트에서 지금 가져오기' 를 누르면 앱도 바뀝니다." : '');
    ui.alert(title, msg, ui.ButtonSet.OK);
    return msg;
  });
}

// i 번째 주를 자유교제로 만든다 (cut 이면 그 쉬는 주를 뺀다). 날짜는 그대로 두고 강의명만 다시 놓는다 — 마지막에 한 주가 늘거나 준다.
// 다른 쉬는 주는 **그 날짜에 그대로** 둔다. 명절처럼 날짜에 묶인 것이라 강의와 같이 밀리면 안 된다
function dgaShiftWeeks_(weeks, i, cut) {
  var rest = function (w) { return DGA_SKIP_LABELS.indexOf(w.label) !== -1; };
  var out = weeks.map(function (w, k) { return { date: w.date, label: k === i ? (cut ? '' : DGA_REST) : rest(w) ? w.label : '' }; });
  var lessons = weeks.filter(function (w) { return !rest(w); }).map(function (w) { return w.label; });
  if (cut) out.pop();
  else out.push({ date: dgaAddDays_(weeks[weeks.length - 1].date, 7), label: '' });
  out.forEach(function (w) { if (!w.label) w.label = lessons.shift(); });
  return out;
}

// 그날 이후의 날짜 열에 손으로 적은 칸 수 (셀 노트 포함)
function dgaTypedFrom_(h, date) {
  var first = h.cols[0], rows = h.sheet.getMaxRows() - h.head - 1, from = 0, n = 0;
  while (from < h.weeks.length && h.weeks[from].date < date) from++;
  if (from === h.weeks.length || rows < 1) return 0;
  var r = h.sheet.getRange(h.head + 2, first + from + 1, rows, h.span - from), v = r.getValues(), f = r.getFormulas(), t = r.getNotes();
  v.forEach(function (row, i) { row.forEach(function (x, c) { if ((f[i][c] === '' && x !== '' && x !== false) || t[i][c]) n++; }); });
  return n;
}

// 화면 없이 넣는다. 이미 똑같이 들어 있는 탭은 건너뛴다 — 한도에 걸리면 다시 눌러 이어서 한다.
function dgaKeepAll_(ss, target, start) {
  var mark = dgaMark_(ss);
  if (!mark) throw new Error("'" + DGA_ROSTER_TAB + "' A1 에 기수 표식이 없습니다. 이미 비우기를 시작한 시트입니다.");
  var tabs = dgaKeepTabs_(ss), made = [], same = 0, errors = 0, half = ' (넣는 중)';
  target.getSheets().forEach(function (s) { if (s.getName().slice(-half.length) === half) target.deleteSheet(s); });   // 지난번에 끊긴 탭
  for (var i = 0; i < tabs.length; i++) {
    var sh = tabs[i], name = sh.getName(), old = target.getSheetByName(name);
    if (made.length && Date.now() - start > DGA_MOVE_BUDGET_MS) break;
    var src = dgaTabData_(sh);
    if (old && !dgaKeepDiff_(src, old)) { same++; continue; }
    var copy = sh.copyTo(target);
    try {
      copy.setName(name + half);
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
    (rest ? '\n⏸ 실행 시간이 다 되어 멈췄습니다. 남은 탭 ' + rest + '개.' : '') };
}

// 비워도 되는가. stop 에 까닭이 하나라도 있으면 안 비운다. 값은 적지 않고 칸 주소 · 수만 알린다.
// 비우는 탭뿐 아니라 덮어쓰는 탭(일정 · DG링크 · 김밥 날짜)과 지우는 주차 탭까지, 담은 탭은 **모두** 두 곳과 같아야 한다.
function dgaClearPlan_(ss, target, mark) {
  var stamp = dgaPractice_(ss, mark) || dgaStamp_(ss), stop = [], tabs = [], weeks = [], have = {};
  dgaKeepTabs_(ss).forEach(function (sh) {
    var n = sh.getName(), data = dgaTabData_(sh), copy = target.getSheetByName(n), why = copy && dgaKeepDiff_(data, copy);
    have[n] = true;
    if (DGA_WEEK_TAB.test(n)) weeks.push(n);
    if (!stamp.tabs[n]) stop.push("· '" + n + "' — DB 백업에 없습니다. DB 백업을 다시 하세요.");
    else if (dgaDigestOf_(data) !== stamp.tabs[n]) stop.push("· '" + n + "' — DB 백업 뒤에 바뀌었습니다. DB 백업을 다시 하세요.");
    if (!copy) stop.push("· '" + n + "' — 보관용에 없습니다. 다시 누르세요.");
    else if (why) stop.push("· '" + n + "' — 보관용과 다릅니다: " + why);
    if (DGA_CLEAR_TABS.indexOf(n) === -1) return;
    var cells = dgaClearArea_(sh, data).cells;
    if (cells) tabs.push({ name: n, cells: cells });
  });
  DGA_KEEP_TABS.forEach(function (n) { if (!have[n] && n !== DGA_ONSITE_TAB) stop.push("· '" + n + "' 탭이 없습니다."); });
  if (!tabs.length) stop.push('비울 내용이 없습니다.');
  if (stop.length) stop.unshift('아직 바꿀 수 없습니다. 아무것도 바꾸지 않았습니다.');
  return { stop: stop, tabs: tabs, weeks: weeks, stamp: stamp };
}

// ── 새 기수 준비의 도우미 ──

function dgaNotSwitching_() {
  var s = dgaClearState_(PropertiesService.getScriptProperties());
  if (s) throw new Error(s.cohort + ' → ' + s.next + " 바꾸기가 중간에 멈춰 있습니다. '3. 기수 바꾸기' 를 눌러 먼저 마치세요.");
}

// 'DG-2027 준비' · 'DG-2027 링크' 탭. tail = DGA_PREP_TAIL 또는 DGA_LINKS_TAIL. 없으면 null
function dgaPrepTab_(ss, tail) {
  return ss.getSheets().filter(function (sh) { return /^DG-\d{4} /.test(sh.getName()) && sh.getName().slice(7) === tail; })[0] || null;
}
function dgaPrepName_(ss) { return dgaPrepTab_(ss, DGA_PREP_TAIL).getName().slice(0, 7); }

// 바꾸는 중에 쓰는 두 탭. 하나라도 없으면 멈춘다
function dgaPrepNeed_(ss, state) {
  var p = { prep: ss.getSheetByName(state.next + DGA_PREP_TAIL), links: ss.getSheetByName(state.next + DGA_LINKS_TAIL) };
  if (!p.prep || !p.links) throw new Error("'" + state.next + (p.prep ? DGA_LINKS_TAIL : DGA_PREP_TAIL) + "' 탭이 없습니다. 파일 → 버전 기록에서 되찾은 뒤 다시 누르세요.");
  return p;
}

// 출석부(DB) 모양의 탭을 사람 단위로 읽는다.
//   people [{ row, id, team, role, cells, notes }] · weeks [{ date, label }] · typed 손으로 적는 열 · tpl { 수식 열: 본이 되는 줄 }
//   under = 날짜 아래에 손으로 적은 칸 수. 줄 · 열 번호는 row 만 1부터, 나머지는 0부터.
function dgaRows_(sheet, tz) {
  var t = dgaTabData_(sheet), L = dgaLayout_(t.values, tz), from = L.dates[0].col, first = L.head + 1, last = -1;
  var names = t.values[L.head].slice(0, from).map(function (v) { return String(v).trim().toLowerCase(); });
  var b = { sheet: sheet, values: t.values, formulas: t.formulas, head: L.head, note: L.note, from: from, span: L.dates[L.dates.length - 1].col - from + 1,
            weeks: L.dates.map(function (d) { return { date: d.date, label: d.label }; }), names: names,
            id: names.indexOf(DGA_ID_HEADER.toLowerCase()), team: names.indexOf('team'), role: names.indexOf('role'), people: [], tpl: {}, typed: [], under: 0,
            blank: function () { return names.map(function () { return ''; }); } };
  if (b.id === -1 || b.team === -1) throw new Error("'" + sheet.getName() + "' 의 머리글에서 '" + (b.id === -1 ? DGA_ID_HEADER : 'Team') + "' 을 찾지 못했습니다.");
  for (var r = first; r < t.values.length; r++) if (dgaId_(t.values[r][b.id])) last = r;
  if (last === -1) last = t.values.length - 1;

  // 수식 열 = 사람 줄의 절반 넘게 수식인 열. 한 줄만 다르게 고쳐 둔 것이 있어 가장 많은 모양을 본으로 삼는다
  names.forEach(function (_, c) {
    var shape = {}, n = 0, best = null;
    for (var r = first; r <= last; r++) {
      var f = t.formulas[r][c];
      if (!f) continue;
      var key = f.replace(new RegExp('(\\$?[A-Z]{1,3})' + (r + 1) + '(?![0-9])', 'g'), '$1{r}');
      shape[key] = shape[key] || { n: 0, row: r };
      n++;
      if (++shape[key].n > (best ? best.n : 0)) best = shape[key];
    }
    if (best && n * 2 > last - first + 1) b.tpl[c] = best.row;
    else b.typed.push(c);
  });

  for (r = first; r < t.values.length; r++) {
    var row = t.values[r], some = b.typed.some(function (c) { return row[c] !== '' && row[c] !== false; });
    if (some && dgaId_(row[b.id])) row[b.id] = dgaId_(row[b.id]);              // 띄어쓰기가 섞인 ID 는 수식이 못 찾는다
    if (some) b.people.push({ row: r + 1, id: dgaId_(row[b.id]), team: dgaPlain_(row[b.team]), role: b.role === -1 ? '' : dgaPlain_(row[b.role]), cells: row.slice(0, from), notes: t.notes[r].slice(0, from) });
    for (var c = from; c < from + b.span; c++) if ((row[c] !== '' && row[c] !== false && !t.formulas[r][c]) || t.notes[r][c]) b.under++;
  }
  return b;
}

function dgaHeadText_(b) { return b.names.join('|'); }
function dgaPlain_(v) { return String(v).replace(/\s+/g, ''); }

// 아이디를 한 꼴로 (doGet.js 의 DG_normalizeId_ 와 같은 규칙 — 폼 응답에는 띄어쓰기 · 괄호 · 전각 숫자가 섞인다)
function dgaId_(v) {
  return String(v == null ? '' : v).replace(/[Ａ-Ｚａ-ｚ０-９]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
    .normalize('NFC').replace(/[^a-zA-Z0-9가-힣]/g, '');
}

// 교적(DB참조)에 있는 ID. 탭이 없거나 아직 못 불러왔으면 null
function dgaKnown_(ss) {
  var sh = ss.getSheetByName('DB참조'), out = {}, n = 0;
  if (!sh) return null;
  var c = sh.getRange(1, 1, 1, sh.getMaxColumns()).getValues()[0].map(dgaPlain_).indexOf('이름');
  if (c === -1 || sh.getMaxRows() < 2) return null;
  sh.getRange(2, c + 1, sh.getMaxRows() - 1, 1).getValues().forEach(function (r) { var id = dgaId_(r[0]); if (id) { out[id] = true; n++; } });
  return n ? out : null;
}

// 조 차례: YF · YM · C · 남 · 여 · O · V, 그 안에서는 번호 순 (여2 다음에 여10). 조가 없으면 맨 뒤
function dgaTeamOrder_(a, b) {
  var key = function (t) {
    var m = String(t).match(/^(\D*)(\d*)(.*)$/), at = DGA_TEAM_ORDER.indexOf(m[1]);
    return [t ? 0 : 1, at === -1 ? DGA_TEAM_ORDER.length : at, m[1], Number(m[2] || 0), m[3]];
  };
  var x = key(a), y = key(b);
  for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  return 0;
}

// 조별로 모아 조 사이에 빈 줄(null)을 하나씩 둔다. 조 안에서는 조장 → 부조장 → 적은 차례
function dgaArrange_(people) {
  var rank = function (p) { return /부조장/.test(p.role) ? 1 : /조장/.test(p.role) ? 0 : 2; }, out = [];
  people.map(function (p, i) { return { p: p, i: i }; })
    .sort(function (a, b) { return dgaTeamOrder_(a.p.team, b.p.team) || rank(a.p) - rank(b.p) || a.i - b.i; })
    .forEach(function (x, i, all) { if (i && all[i - 1].p.team !== x.p.team) out.push(null); out.push(x.p); });
  return out;
}

// 손으로 적는 열을 list 대로 다시 쓴다 (null 과 남는 줄은 빈칸). b = 열 자리를 아는 dgaRows_ 의 결과. 돌려주는 것: 줄 수
function dgaPourRows_(b, sheet, list, spare) {
  var first = b.head + 2, have = sheet.getMaxRows() - b.head - 1, n = Math.max(have, list.length + spare);
  if (n > have) sheet.insertRowsAfter(sheet.getMaxRows() - 1, n - have);     // 마지막 줄 앞에 — 이 탭을 가리키는 범위가 같이 늘어난다
  dgaTeamRule_(sheet.getRange(first, b.team + 1, n, 1), list);
  for (var i = 0; i < b.typed.length; i++) {
    var top = b.typed[i], end = top;
    while (b.typed[i + 1] === end + 1) { end++; i++; }
    var values = [], notes = [];
    for (var k = 0; k < n; k++) {
      values.push(list[k] ? list[k].cells.slice(top, end + 1).map(dgaKeepText_) : b.blank().slice(top, end + 1));
      notes.push(list[k] ? list[k].notes.slice(top, end + 1) : b.blank().slice(top, end + 1));
    }
    var range = sheet.getRange(first, top + 1, n, end - top + 1);
    range.setValues(values);
    range.setNotes(notes);
    for (var c = top; c <= end; c++) if (c !== b.team) dgaBoxes_(sheet.getRange(first, c + 1, n, 1), list);
  }
  return n;
}

// 체크박스 열(Tel)이면 사람이 있는 줄에만 상자를 둔다. 명단이 바뀌면 빈 줄 자리도 바뀐다
function dgaBoxes_(range, list) {
  var rules = range.getDataValidations(), box = null;
  rules.forEach(function (r) { if (r[0] && r[0].getCriteriaType() === SpreadsheetApp.DataValidationCriteria.CHECKBOX) box = box || r[0]; });
  if (box && list.some(Boolean)) range.setDataValidations(rules.map(function (_, i) { return [list[i] ? box : null]; }));
}

// 조 칸의 고르기 목록에 새로 생긴 조를 더한다. 목록에 없는 글자는 스크립트가 적어도 거절된다
function dgaTeamRule_(range, list) {
  var rule = range.getCell(1, 1).getDataValidation();
  if (!rule || rule.getCriteriaType() !== SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return;
  var names = rule.getCriteriaValues()[0], more = [];
  list.forEach(function (p) { if (p && p.team && names.indexOf(p.team) === -1 && more.indexOf(p.team) === -1) more.push(p.team); });
  range.setDataValidation(more.length ? rule.copy().requireValueInList(names.concat(more), true).build() : rule);
}

// 수식 열을 첫 줄에 놓고 아래로 채운다. 본은 b(dgaRows_)의 가장 많은 모양이고, fix 로 글자를 고친 뒤 쓴다.
function dgaPourFormulas_(b, to, n, fix) {
  var first = b.head + 2, gen = function (c) { return /"성별"/.test(b.formulas[b.tpl[c]][c]) ? 0 : 1; };
  Object.keys(b.tpl).map(Number).sort(function (x, y) { return gen(x) - gen(y) || x - y; }).forEach(function (c) {
    var top = to.getRange(first, c + 1);
    if (to !== b.sheet || b.tpl[c] !== first - 1) b.sheet.getRange(b.tpl[c] + 1, c + 1).copyTo(top, SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
    var f = top.getFormula(), g = fix(f);
    if (g !== f) top.setFormula(g);
    if (n > 1) top.copyTo(to.getRange(first + 1, c + 1, n - 1, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  });
}

// ── 날짜 ──

function dgaAddDays_(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
function dgaIsSunday_(iso) { return new Date(iso + 'T00:00:00Z').getUTCDay() === 0; }
function dgaWeekKeys_(weeks) { return weeks.map(function (w) { return w.date + ' ' + dgaPlain_(w.label); }).join('|'); }
function dgaWeeksText_(weeks) {
  var rest = weeks.filter(function (w) { return DGA_SKIP_LABELS.indexOf(w.label) !== -1; });
  return '수업 ' + (weeks.length - rest.length) + '번 (' + weeks[0].date + ' ~ ' + weeks[weeks.length - 1].date + ')' +
         (rest.length ? ' · 쉬는 주 ' + rest.length + '번 (' + rest.map(function (w) { return Number(w.date.slice(5, 7)) + '/' + Number(w.date.slice(8)); }).join(', ') + ')' : '');
}
function dgaLessons_(dates) {
  var most = 0;
  dates.forEach(function (d) { var m = String(d.label).match(/^(\d+)\s*강$/); if (m) most = Math.max(most, Number(m[1])); });
  return most || dates.length;
}

// 창에 적은 날짜 → 'yyyy-MM-dd'. 연도가 없으면 after 뒤로 처음 오는 해. 주일이 아니면 멈춘다
function dgaSunday_(text, after) {
  var p = dgaParseDate_(String(text), DGA_TZ), show = "'" + String(text).trim() + "'";
  if (!p) throw new Error(show + " 를 날짜로 읽지 못했습니다. '2027-02-14' 나 '5/23' 처럼 적으세요.");
  var y = p.y || Number(after.slice(0, 4));
  if (!p.y && y + '-' + p.md <= after) y++;
  var iso = y + '-' + p.md;
  if (isNaN(Date.parse(iso + 'T00:00:00Z')) || dgaAddDays_(iso, 0) !== iso) throw new Error(show + ' 는 없는 날짜입니다.');
  if (!dgaIsSunday_(iso)) throw new Error(iso + ' 은 주일이 아닙니다. 달력을 보고 다시 적으세요.');
  return iso;
}

// 강의명 · 날짜 두 줄을 쓴다. head = 날짜 줄, first = 첫 날짜 열 (0부터), span = 지금 날짜가 차지한 열 수
// 늘어나면 마지막 날짜 열을 통째로 본떠 옆에 붙이고(서식 · 김밥 수식), 줄면 남는 옛 날짜를 지운다.
function dgaPutWeeks_(sheet, head, first, span, weeks, tz) {
  var n = weeks.length;
  if (n > span) dgaMoreCols_(sheet, head, first + span, n - span);
  sheet.getRange(head, first + 1, 2, n).setValues([
    weeks.map(function (w) { return dgaKeepText_(w.label); }),
    weeks.map(function (w) { return Utilities.parseDate(w.date, tz, 'yyyy-MM-dd'); })   // 스프레드시트의 시간대로. 스크립트의 것이면 하루가 밀린다
  ]);
  if (span > n) sheet.getRange(head, first + n + 1, 2, span - n).clearContent();
}

// last 열(1부터) 오른쪽에 같은 모양의 열을 k 개. 빈 열이 있으면 쓰고, 다른 내용이 있으면 그 앞에 넣는다.
// 강의명 · 날짜가 last 열과 똑같은 열은 지난번에 본떠 놓고 날짜를 적기 전에 끊긴 자리다 — 빈 열로 본다
function dgaMoreCols_(sheet, head, last, k) {
  var rows = sheet.getMaxRows(), room = Math.min(k, sheet.getMaxColumns() - last), free = 0;
  if (room > 0) {
    var r = sheet.getRange(1, last, rows, room + 1), v = r.getValues(), f = r.getFormulas();
    var open = function (c) {
      return [head - 1, head].every(function (i) { return v[i][c] !== '' && String(v[i][c]) === String(v[i][0]); }) ||
             v.every(function (row, i) { return row[c] === '' && f[i][c] === ''; });
    };
    while (free < room && open(free + 1)) free++;
  }
  if (free < k) sheet.insertColumnsAfter(last + free, k - free);
  sheet.getRange(1, last, rows, 1).copyTo(sheet.getRange(1, last + 1, rows, k), SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);
}

// 일정 · 돌봄일정 탭: 한 줄이 한 주다. weeks = 날짜가 적힌 줄 [{ row(1부터), date, label }]
function dgaPlanHead_(ss, name, tz) {
  var sheet = ss.getSheetByName(name), head = -1, date, top;
  if (!sheet) throw new Error("'" + name + "' 탭이 없습니다.");
  var v = sheet.getDataRange().getValues();
  for (var i = 0; i < Math.min(10, v.length) && head === -1; i++) {
    top = v[i].map(dgaPlain_);
    date = top.indexOf('날짜');
    if (date !== -1) head = i;
  }
  var lesson = head === -1 ? -1 : top.map(function (t) { return /DG$/i.test(t); }).indexOf(true);
  if (lesson === -1) throw new Error("'" + name + "' 의 위 10줄에서 '날짜' · '창세기 DG' 머리글을 찾지 못했습니다.");
  var p = { sheet: sheet, head: head, date: date, lesson: lesson, clear: [], weeks: [], used: 0 };
  ['기수', '새가족교육', '비고'].forEach(function (t) { if (top.indexOf(t) !== -1) p.clear.push(top.indexOf(t)); });
  v.slice(head + 1).forEach(function (row, k) {
    if ([date, lesson].concat(p.clear).some(function (c) { return row[c] !== ''; })) p.used = k + 1;
    var d = dgaParseDate_(row[date], tz);
    if (d && d.y) p.weeks.push({ row: head + 2 + k, date: d.y + '-' + d.md, label: row[lesson], bare: row.every(function (x, c) { return c === date || c === lesson || x === ''; }) });
  });
  return p;
}

// 새 기수의 주를 처음부터 깔고 기수 · 새가족 교육 · 비고는 비운다 (새가족 일정은 여기서 알 수 없다)
function dgaPlanNew_(ss, name, weeks, tz) {
  var p = dgaPlanHead_(ss, name, tz), sh = p.sheet, first = p.head + 2, n = Math.max(p.used, weeks.length), short = first - 1 + n - sh.getMaxRows();
  if (short > 0) sh.insertRowsAfter(sh.getMaxRows(), short);
  if (weeks.length > p.used && p.used) {
    sh.getRange(first + p.used - 1, 1, 1, sh.getMaxColumns()).copyTo(sh.getRange(first + p.used, 1, weeks.length - p.used, sh.getMaxColumns()), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
  }
  var put = function (c, of) {
    var list = [];
    for (var i = 0; i < n; i++) list.push([weeks[i] ? of(weeks[i]) : '']);
    sh.getRange(first, c + 1, n, 1).setValues(list);
  };
  p.clear.forEach(function (c) { put(c, function () { return ''; }); });
  put(p.date, function (w) { return Utilities.parseDate(w.date, tz, 'yyyy-MM-dd'); });
  put(p.lesson, function (w) { return dgaKeepText_(w.label); });
}

// 그날(from)부터의 강의명만 날짜에 맞춘다. 새가족 교육 · 비고 · 돌봄은 날짜를 따라가는 것이라 그대로 둔다
function dgaPlanShift_(ss, name, weeks, from, tz) {
  var p = dgaPlanHead_(ss, name, tz), sh = p.sheet, want = {}, end = p.head + 1;
  weeks.forEach(function (w) { if (w.date >= from) want[w.date] = w.label; });
  p.weeks.forEach(function (w) {
    end = Math.max(end, w.row);
    if (w.date < from) return;
    var label = want[w.date];
    delete want[w.date];
    if (label !== undefined) { if (dgaPlain_(label) !== dgaPlain_(w.label)) sh.getRange(w.row, p.lesson + 1).setValue(dgaKeepText_(label)); return; }
    if (w.label !== '') sh.getRange(w.row, p.lesson + 1).setValue('');
    if (w.bare) sh.getRange(w.row, p.date + 1).setValue('');
  });
  Object.keys(want).sort().forEach(function (d) {
    if (++end > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), 1);
    if (end > p.head + 2) sh.getRange(end - 1, p.date + 1).copyTo(sh.getRange(end, p.date + 1), SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
    sh.getRange(end, p.date + 1).setValue(Utilities.parseDate(d, tz, 'yyyy-MM-dd'));
    sh.getRange(end, p.lesson + 1).setValue(dgaKeepText_(want[d]));
  });
}

// ── 안내방 · 새 파일 ──

function dgaLinkHead_(sheet) {
  var v = sheet.getRange(1, 1, Math.min(5, sheet.getMaxRows()), sheet.getMaxColumns()).getValues();
  for (var i = 0; i < v.length; i++) {
    var low = v[i].map(function (x) { return dgaPlain_(x).toLowerCase(); }), find = function (names) { return low.map(function (x) { return names.indexOf(x) !== -1; }).indexOf(true); };
    var team = find(['team']), link = find(['link', '링크']);
    if (team !== -1 && link !== -1) return { head: i, team: team, link: link, place: find(['모임장소', '장소']) };
  }
  throw new Error("'" + sheet.getName() + "' 의 위 5줄에서 'Team' · 'Link' 머리글을 찾지 못했습니다.");
}

// { 조: { link, place } }
function dgaLinkMap_(sheet) {
  var h = dgaLinkHead_(sheet), out = {};
  sheet.getDataRange().getValues().slice(h.head + 1).forEach(function (row) {
    var t = dgaPlain_(row[h.team]);
    if (t) out[t] = { link: String(row[h.link]).trim(), place: h.place === -1 ? '?' : String(row[h.place]).trim() };
  });
  return out;
}

// 내 드라이브에 새 스프레드시트. 시간대 · 언어를 이 시트와 맞춘다 (다르면 날짜가 하루 밀린다)
function dgaNewBook_(ss, name) {
  var book = SpreadsheetApp.create(name);
  book.setSpreadsheetTimeZone(ss.getSpreadsheetTimeZone());
  book.setSpreadsheetLocale(ss.getSpreadsheetLocale());
  return book;
}

// 이번 기수를 담을 보관용 파일. 아직 없거나, 못 열거나, 다른 기수가 든 것이면 null
function dgaKeepBook_(props, mark) {
  var id = props.getProperty(DGA_PROP_KEEP), book = null;
  try { book = id && SpreadsheetApp.openById(id); } catch (e) {}
  var other = book && dgaMark_(book);
  return !book || (other && other.cohort !== mark.cohort) ? null : book;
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
function dgaClearArea_(sheet, data) {
  var name = sheet.getName(), t = data || dgaTabData_(sheet), key = DGA_CLEAR_HEADERS[name] || DGA_ID_HEADER, head = -1, col = -1;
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

// ID 가 적힌 머리글 줄(0부터)과 날짜 열들(0부터) · 그 강의명과 날짜(weeks). '.note' 가 없는 탭(김밥 · 하차)도 읽는다.
function dgaDateHead_(ss, name) {
  var sheet = ss.getSheetByName(name), tz = ss.getSpreadsheetTimeZone(), head = -1, cols = [];
  if (!sheet) throw new Error("'" + name + "' 탭이 없습니다.");
  var top = sheet.getRange(1, 1, Math.min(10, sheet.getMaxRows()), sheet.getMaxColumns()).getValues();
  for (var i = 0; i < top.length && head === -1; i++) {
    if (top[i].some(function (v) { return String(v).trim().toLowerCase() === DGA_ID_HEADER.toLowerCase(); })) head = i;
  }
  if (head < 1) throw new Error("'" + name + "' 의 위 10줄에서 '" + DGA_ID_HEADER + "' 머리글을 찾지 못했습니다.");
  var days = dgaDateCols_(top[head], tz), again = function (n) { return days[n].date === days[n - 1].date && top[head - 1][days[n].col] === top[head - 1][days[n - 1].col]; };
  while (days.length > 1 && again(days.length - 1)) days.pop();                // 열을 늘리다 끊긴 자리 (dgaMoreCols_ 가 다시 쓴다)
  cols = days.map(function (d) { return d.col; });
  if (!cols.length) throw new Error("'" + name + "' 의 머리글 줄에 날짜가 없습니다.");
  return { sheet: sheet, head: head, cols: cols, span: cols[cols.length - 1] - cols[0] + 1,
           weeks: days.map(function (d) { return { date: d.date, label: String(top[head - 1][d.col]).trim() }; }) };
}

// '현장참석' 탭: 없으면 만들고, 있으면 강의명 · 날짜 두 줄만 새 기수로 바꾼다.
// ⚠️ doGet.js 의 DG_makeOnsiteTab_ 과 **같은 모양**이어야 한다 (거기서는 첫 저장 때 만든다. verify-gas-archive 가 견준다).
function dgaMakeOnsite_(ss) {
  var from = dgaDateHead_(ss, DGA_ROSTER_TAB), first = from.cols[0], n = from.cols[from.cols.length - 1] - first + 1;
  var names = ['ID', 'Team', '현장조', '횟수'], k = names.length, sheet = ss.getSheetByName(DGA_ONSITE_TAB), at = k + 1;
  // 머리글(ID)은 맨 끝에 적는다. 없으면 만들다 끊긴 탭이다 — 처음부터 다시 만든다
  var fresh = !sheet || sheet.getRange(2, 1, 1, sheet.getMaxColumns()).getValues()[0].indexOf(DGA_ID_HEADER) === -1;
  if (!sheet) sheet = ss.insertSheet(DGA_ONSITE_TAB, ss.getSheets().length);
  if (!fresh) at = dgaDateHead_(ss, DGA_ONSITE_TAB).cols[0] + 1;               // 앞에 열을 더 넣어 두었을 수 있다
  var short = at - 1 + n - sheet.getMaxColumns();
  if (short > 0) sheet.insertColumnsAfter(sheet.getMaxColumns(), short);
  sheet.getRange(1, fresh ? 1 : at, sheet.getMaxRows(), fresh ? k + n : n).setNumberFormat('@');   // '1-2' 같은 조 이름이 날짜로 바뀌지 않게
  var two = from.sheet.getRange(from.head, first + 1, 2, n), to = sheet.getRange(1, at, 2, n);
  two.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_NORMAL, false);            // 날짜 칸이 숫자로 보이지 않게 서식까지
  two.copyTo(to, SpreadsheetApp.CopyPasteType.PASTE_VALUES, false);
  // 남는 옛 날짜는 새 날짜를 적은 뒤에 지운다. 먼저 지우면 그 사이에 멈췄을 때 날짜 자리를 못 찾는다
  if (sheet.getMaxColumns() >= at + n) sheet.getRange(1, at + n, 2, sheet.getMaxColumns() - at - n + 1).clearContent();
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
// lines = 깔 줄 수 (출석부(DB) 의 사람 줄 + 여분). 김밥 탭의 ID 는 출석부(DB) 의 줄을 그대로 비추므로 그만큼 깔고, 그 아래와 남는 날짜 열의 옛 수식은 지운다.
function dgaLunchFormulas_(ss, lines) {
  var h = dgaDateHead_(ss, DGA_LUNCH_TAB), sheet = h.sheet, head = h.head, last = head + lines, src = null, over = [];
  if (sheet.getMaxRows() < last + 1) sheet.insertRowsAfter(sheet.getMaxRows(), last + 1 - sheet.getMaxRows());
  var f = sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).getFormulas();
  var good = function (x) { return /"만"/.test(x); };
  for (var c = h.cols[0]; c < f[0].length; c++) {          // 새 기수의 수업이 줄었어도 옛 열에서 본을 찾는다
    for (var r = head + 1; r < f.length; r++) {
      if (!f[r][c]) continue;
      if (c > h.cols[h.cols.length - 1] && /현재_날짜/.test(f[r][c]) && over.indexOf(c) === -1) over.push(c);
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
  // 위쪽 장소별 합계도 본이 있는 열과 같게 (지난 기수 앞쪽 열은 세 번째 장소가 없고 합계가 두 곳만 더했다)
  if (head > 1) sheet.getRange(1, src.c + 1, head - 1, 1).copyTo(sheet.getRange(1, h.cols[0] + 1, head - 1, h.span), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  var team = sheet.getRange(head + 1, 1, 1, h.cols[0] + 1).getValues()[0].map(function (v) { return dgaPlain_(v).toLowerCase(); }).indexOf('team');
  if (team !== -1 && f[head + 1][team] && lines > 1) {
    sheet.getRange(head + 2, team + 1).copyTo(sheet.getRange(head + 3, team + 1, lines - 1, 1), SpreadsheetApp.CopyPasteType.PASTE_FORMULA, false);
  }
  if (sheet.getMaxRows() > last + 1) sheet.getRange(last + 2, h.cols[0] + 1, sheet.getMaxRows() - last - 1, h.span).clearContent();
  over.forEach(function (c) { sheet.getRange(1, c + 1, sheet.getMaxRows(), 1).clearContent(); });   // 날짜가 없으면 '12월' 신청으로 센다
  return '김밥 탭: 날짜 ' + h.cols.length + '열 가운데 ' + old.length + '열의 수식을 새로 맞췄습니다.' + note;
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
