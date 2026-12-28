// 출석부(DB) 시트에 **직접 붙은** 스크립트. 배포 대상이 아니다 — 저장만 하면 된다.
// (dev 계정의 독립 프로젝트 — scripts/gas/doGet.js · 웹앱 — 와 다른 프로젝트다)
// 저장소의 사본이므로, 고치면 시트 쪽 GAS 에도 그대로 붙여넣을 것.
// 자세한 것은 scripts/gas/sheet-bound/README.md '출석부 보관'
//
// 출석부 보관 · 결석자 확인 (DG)
//   dgArchive v10 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-28 · 지난 주차 탭 옮기기: 깨진 담당교역자를 지금 명단으로
//     채움 · 강의 순서대로 · 백업 탭은 숨긴 채로. v7 ~ v9 는 새 기수 준비용이라 번호만 건너뛴다)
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

var DGA_VERSION = 10;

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
// ────────────────────────────────────────────────────────────────────

var DGA_PROP_TARGET = 'DG_ARCHIVE_TARGET';    // 보기용 스프레드시트 ID (코드에 적지 않고 여기 기억한다)
var DGA_PROP_DATES  = 'DG_ARCHIVE_DATES';     // 그 보기용 시트를 지정한 과정의 수업 날짜들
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
  props.setProperty(DGA_PROP_DATES, JSON.stringify(dgaKeys_(layout)));
  dgaRemoveTrigger_();
  ScriptApp.newTrigger(DGA_WEEKLY_FN).timeBased()
    .onWeekDay(ScriptApp.WeekDay[DGA_WEEKDAY]).atHour(DGA_HOUR).inTimezone(DGA_TZ).create();

  var msg = '보기용 시트: ' + target.getName() + '\n매주 ' + dgaWhen_() + '에 그 주 사본을 자동으로 내보냅니다 (사본이 없으면 건너뜁니다).' + dgaZoneWarn_(ss, target);
  if (ui.alert('보기용 시트 지정', msg + '\n\n지금 한 번 내보낼까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) dgaArchiveNow();
  return msg;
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
             '만든 뒤에 출석부(DB) 에서 바뀐 출석은 이 탭에 따라오지 않습니다.' +
             (done.errors ? '\n⚠️ 출석부(DB) 에서 이미 오류였던 칸이 ' + done.errors + '개 있습니다.' : '') + '\n' + clock.text()
  };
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
  var now = dgaThisWeek_(ss).name;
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
