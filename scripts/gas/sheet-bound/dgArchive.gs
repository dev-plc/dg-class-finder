// 출석부(DB) 시트에 **직접 붙은** 스크립트. 배포 대상이 아니다 — 저장만 하면 된다.
// (dev 계정의 독립 프로젝트 — scripts/gas/doGet.js · 웹앱 — 와 다른 프로젝트다)
// 저장소의 사본이므로, 고치면 시트 쪽 GAS 에도 그대로 붙여넣을 것.
// 자세한 것은 scripts/gas/sheet-bound/README.md '출석부 보관'
//
// 출석부 보관 · 결석자 확인 (DG)
//   dgArchive v3 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · 결석자 확인이 A2 에 적은 강의를 따른다)
//     ⚠️ 과제제출.gs 도 같이 바꿔 붙인다 — 옛것은 A2 의 '35강' 을 출석 열로 착각한다
//   dgArchive v2 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12-27 · '옮긴 원본 탭 지우기' 추가)
//   dgArchive v1 — 출석부(DB) 시트에 붙은 프로젝트 (2026-12 · classfinder archiveAttendance.js 에서 옮김)
//
// 매주 출석부(DB) 탭을 **다른 스프레드시트(보기용)에 값만** 보관한다. 작업 시트에는 아무것도 늘지 않는다.
// 작업 시트 안에 주차별 사본 탭을 수식째 쌓으면 사람마다 IMPORTRANGE 가 따라 들어와 시트가 무거워진다.
// classfinder 는 8,000개에서 열기가 2~3분 걸려 동기화가 실패했다. DG 는 2026-12 기준 이미 약 42,000개다
// (결석자(N강) · 출석부(N강) 탭) — 메뉴 '지난 주차 탭 옮기기 (값만)' 로 보기용 시트에 옮긴 뒤
// '옮긴 원본 탭 지우기 (확인 후)' 로 원본을 지운다.
//
// ⚠️ 보기용 시트의 주소 · 실명을 이 코드나 저장소 문서 · 커밋에 적지 않는다. 주소는 메뉴 창에만
//    붙여 넣는다 (스크립트 속성에 저장된다).
// ⚠️ onOpen 을 여기서 만들지 않는다. onOpen.gs 의 onOpen 안에서 dgaAddMenu(); 한 줄로 부른다.
// 전역 이름은 전부 dga / DGA_ 로 시작한다 (같은 프로젝트의 다른 파일과 안 부딪히게).

var DGA_VERSION = 3;

// ── 시트에 맞춰 고칠 곳 ─────────────────────────────────────────────
var DGA_ROSTER_TAB  = '출석부(DB)';           // 지금 쓰는 출석부 탭 이름 (2026-12 확인)
var DGA_ID_HEADER   = 'ID';                   // 머리글 줄을 찾는 열 이름 (위 10줄 안)
var DGA_NOTE_HEADER = '.note';                // 특이사항 메모 열
var DGA_SKIP_LABELS = ['휴강', '자유교제'];   // 보관할 강의로 고르지 않는 강의명
var DGA_FLAG_STATUS = ['X', 'x', '과제'];     // 결석자 확인에 걸리는 값
var DGA_WEEKDAY     = 'SATURDAY';             // 자동 보관 요일 (ScriptApp.WeekDay 이름)
var DGA_HOUR        = 21;                     // 자동 보관 시각 (21 = 밤 9~10시 사이)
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
    .addItem('결석자·특이사항 확인', 'dgaAbsenceFilter')
    .addItem('필터 해제', 'dgaAbsenceFilterClear')
    .addSeparator()
    .addItem('지금 보관', 'dgaArchiveNow')
    .addItem('보기용 시트 지정 (과정마다 한 번)', 'dgaSetTarget')
    .addItem('자동 보관 끄기', 'dgaArchiveOff')
    .addSeparator()
    .addItem('지난 주차 탭 옮기기 (값만)', 'dgaMoveOldTabs')
    .addItem('옮긴 원본 탭 지우기 (확인 후)', 'dgaDeleteMovedTabs')
    .addItem('점검 (읽기만)', 'dgaCheck')
    .addToUi();
}

// 보기용 스프레드시트를 정한다. 매주 자동 보관도 여기서 건다.
function dgaSetTarget() {
  var ui = SpreadsheetApp.getUi();
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  var layout = dgaRead_(ss).layout;

  var r = ui.prompt('보기용 시트 지정',
    '출석부를 값만 복사해 둘 스프레드시트의 주소(URL)를 붙여 넣으세요.\n' +
    '이 과정 동안은 다시 묻지 않습니다. 매주 ' + dgaWhen_() + '에 자동으로 복사합니다.',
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

  var msg = '보기용 시트: ' + target.getName() + '\n매주 ' + dgaWhen_() + '에 자동으로 복사합니다.' + dgaZoneWarn_(ss, target);
  if (ui.alert('보기용 시트 지정', msg + '\n\n지금 한 번 복사할까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) dgaArchiveNow();
  return msg;
}

function dgaArchiveNow() {
  var ui = SpreadsheetApp.getUi();
  var res = dgaCopy_();
  if (!res.needTarget) { ui.alert('출석부 보관', res.message, ui.ButtonSet.OK); return res.message; }
  if (ui.alert('보기용 시트가 아직 없습니다', '지금 지정할까요?', ui.ButtonSet.YES_NO) === ui.Button.YES) return dgaSetTarget();
  return res.message;
}

// 트리거가 부른다. 창을 띄울 수 없다. 실패는 삼키지 않고 오류로 끝낸다 → 구글이 실패 메일을 보낸다.
function dgaArchiveWeekly() {
  var res = dgaCopy_();
  Logger.log(res.message);
  return res.message;
}

function dgaArchiveOff() {
  var n = dgaRemoveTrigger_();
  var msg = n ? '자동 보관을 껐습니다. 다시 켜려면 보기용 시트 지정을 하세요.' : '내 계정으로 켠 자동 보관이 없습니다.';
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
// 복사
// ============================================================================

function dgaCopy_() {
  var ss = SpreadsheetApp.getActive();
  var props = PropertiesService.getScriptProperties();
  var targetId = props.getProperty(DGA_PROP_TARGET);
  if (!targetId) return { needTarget: true, message: '보기용 시트가 정해지지 않아 건너뜁니다.' };

  var src = dgaRead_(ss);
  dgaCheckCourse_(src.layout, props);                     // 다른 과정의 시트면 여기서 멈춘다
  var pick = dgaLatest_(src.layout);
  if (!pick) return { message: '아직 지난 수업이 없어 복사하지 않았습니다.' };
  var name = '출석부(' + pick.name + ')';

  var target = SpreadsheetApp.openById(targetId);
  var copy = src.sheet.copyTo(target);                    // 서식 · 조건부서식 · 열 너비 · 병합 · 틀 고정까지 옮긴다
  var done;
  try {
    var f = copy.getFilter();
    if (f) f.remove();                                    // 보관본은 전체가 보이게 (걸린 채로 두려면 이 두 줄을 지운다)
    done = dgaFreeze_(copy, src.values, src.formulas);
  } catch (e) {
    try { target.deleteSheet(copy); } catch (e2) {}       // 반쯤 된 탭을 남기지 않는다. 먼저 있던 탭은 그대로다
    throw e;
  }
  var old = target.getSheetByName(name);
  if (old) target.deleteSheet(old);                       // 새 탭이 다 된 뒤에만 옛 탭을 지운다
  copy.setName(name);
  props.setProperty(DGA_PROP_DATES, JSON.stringify(dgaKeys_(src.layout)));

  return {
    name: name,
    message: target.getName() + " 에 '" + name + "' 탭을 " + (old ? '최신으로 바꿨습니다' : '만들었습니다') +
             ' (' + pick.date + ' 수업 기준, 수식 ' + done.formulas + '칸을 값으로).' +
             (done.errors ? '\n⚠️ 작업 시트에서 이미 오류였던 칸이 ' + done.errors + '개 있습니다.' : '')
  };
}

// 복사본의 수식을 '작업 시트에서 계산된 값' 으로 바꾼다.
//   · 복사본에서 다시 읽어 굳히지 않는다. 보기용 파일에는 참조하던 탭이 없어 값이 이미 틀려 있다.
//   · 수식이 든 칸만 쓴다. 전부 다시 쓰면 '0123' · '08/09' 같은 글자가 숫자 · 날짜로 바뀐다.
function dgaFreeze_(copy, values, formulas) {
  var isFormula = function (r, c) { return formulas[r][c] !== ''; };
  var n = dgaWriteRuns_(copy, values, isFormula);
  SpreadsheetApp.flush();

  // ARRAYFORMULA · QUERY 처럼 옆 칸까지 퍼지던 값은 첫 칸을 바꾸면 사라진다. 비어 버린 칸을 원본 값으로 채운다.
  var range = copy.getRange(1, 1, values.length, values[0].length);
  var after = range.getValues();
  dgaWriteRuns_(copy, values, function (r, c) { return after[r][c] === '' && values[r][c] !== ''; });
  SpreadsheetApp.flush();

  var left = 0, errors = 0;
  range.getFormulas().forEach(function (row) { row.forEach(function (f) { if (f !== '') left++; }); });
  if (left) throw new Error('보기용 탭에 수식이 ' + left + '칸 남아 멈췄습니다.');
  values.forEach(function (row) { row.forEach(function (v) { if (/^(#(REF|N\/A|VALUE|NAME\?|ERROR|DIV\/0)!?|Loading\.\.\.|로드 중)/.test(String(v))) errors++; }); });
  return { formulas: n, errors: errors };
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
  var tabs = dgaOldTabs_(ss);
  var moved = [], skipped = [], errors = 0, imports = 0;
  for (var i = 0; i < tabs.length; i++) {
    var sh = tabs[i], name = sh.getName();
    // 보기용 시트에 같은 이름이 있으면 건너뛴다 — 이미 옮겼거나 매주 자동 보관이 만든 탭이다.
    // 그래서 여러 번 눌러도 늘지 않고, 한도에 걸려 멈춘 뒤 다시 누르면 남은 것부터 한다.
    if (target.getSheetByName(name)) { skipped.push(name); continue; }
    if (moved.length && Date.now() - start > DGA_MOVE_BUDGET_MS) {
      var rest = tabs.slice(i).filter(function (t) { return !target.getSheetByName(t.getName()); }).length;
      return dgaMoveReport_(moved, skipped, errors, imports, rest);
    }
    var src = dgaReadSheet_(sh);
    src.formulas.forEach(function (row) { row.forEach(function (f) { if (/IMPORTRANGE/i.test(f)) imports++; }); });
    var copy = sh.copyTo(target);
    var done;
    try {
      var f = copy.getFilter();
      if (f) f.remove();
      done = dgaFreeze_(copy, src.values, src.formulas);
    } catch (e) {
      try { target.deleteSheet(copy); } catch (e2) {}     // 반쯤 된 탭을 남기지 않는다
      throw new Error("'" + name + "' 을 옮기다 멈췄습니다. 그 앞의 " + moved.length + '개는 옮겨졌습니다.\n' + e.message);
    }
    if (copy.isSheetHidden()) copy.showSheet();           // 보기용에서는 다 보이게
    copy.setName(name);
    moved.push(name);
    errors += done.errors;
  }
  return dgaMoveReport_(moved, skipped, errors, imports, 0);
}

function dgaMoveReport_(moved, skipped, errors, imports, rest) {
  var L = [];
  L.push('옮긴 탭 ' + moved.length + '개' + (moved.length ? ': ' + moved.join(', ') : ''));
  if (skipped.length) L.push('보기용에 이미 있어 건너뜀 ' + skipped.length + '개: ' + skipped.join(', '));
  if (moved.length) L.push('옮긴 탭에 있던 IMPORTRANGE 수식 ' + imports + '개 (보기용에서는 값으로 바뀌었다)');
  if (errors) L.push('⚠️ 작업 시트에서 이미 오류였던 칸 ' + errors + '개 — 그 값 그대로 옮겼습니다.');
  if (rest) L.push('⏸ 실행 시간이 다 되어 멈췄습니다. 남은 탭 ' + rest + '개 — 메뉴를 한 번 더 누르세요.');
  else L.push("다 옮겼습니다. 작업 시트의 원본 탭은 그대로 있습니다. 보기용 시트에서 내용을 확인한 뒤 '옮긴 원본 탭 지우기' 를 누르세요.");
  return { moved: moved, skipped: skipped, rest: rest, message: L.join('\n') };
}

// 옮길 탭 — 이름이 DGA_OLD_TAB_PATTERNS 중 하나에 맞는 탭 (숨김 탭 포함). 출석부 탭 자체는 빼고.
function dgaOldTabs_(ss) {
  return ss.getSheets().filter(function (sh) {
    var n = sh.getName();
    return n !== DGA_ROSTER_TAB && DGA_OLD_TAB_PATTERNS.some(function (p) { return p.test(n); });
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

// 메모가 있거나, 고른 수업이 DGA_FLAG_STATUS 인 줄만 보이게 한다.
// 고른 수업 = A2 에 적은 강의 ('35강' · '35' · '12/20'). 비어 있으면 가장 최근 수업 (dgaPick_).
// 필터는 A2 를 고쳐도 저절로 안 바뀐다 — 고친 뒤 메뉴를 다시 누른다.
// ⚠️ 시트 기본 필터라 이 탭을 보는 모두에게 걸리고, 먼저 걸려 있던 필터는 없어진다.
// ⚠️ 필터가 걸린 채로 '🛠️ 출석부 관리 → 시트 자동 정리'(행 정렬)를 돌리지 않는다. 먼저 필터 해제.
function dgaAbsenceFilter() {
  var ss = SpreadsheetApp.getActive();
  var src = dgaRead_(ss), sheet = src.sheet, layout = src.layout;
  var pick = dgaPick_(src, ss.getSpreadsheetTimeZone());  // 못 찾으면 여기서 멈춘다 — 걸려 있던 필터는 그대로

  var old = sheet.getFilter();
  if (old) old.remove();
  var headRow = layout.head + 1, first = headRow + 1;
  var filter = sheet.getRange(headRow, 1, Math.max(sheet.getLastRow() - headRow + 1, 2), sheet.getLastColumn()).createFilter();
  // 맞춤 수식은 첫 데이터 줄 기준으로 적는다 (줄마다 행 번호가 따라 바뀐다)
  var formula = '=OR(LEN(TRIM(TO_TEXT($' + dgaCol_(layout.note + 1) + first + ')))>0, ' +
                'REGEXMATCH(TRIM(TO_TEXT($' + dgaCol_(pick.col + 1) + first + ')), "^(' + DGA_FLAG_STATUS.join('|') + ')$"))';
  filter.setColumnFilterCriteria(layout.note + 1, SpreadsheetApp.newFilterCriteria().whenFormulaSatisfied(formula).build());

  var n = 0;
  for (var r = layout.head + 1; r < src.values.length; r++) {
    if (String(src.values[r][layout.note]).trim() || DGA_FLAG_STATUS.indexOf(String(src.values[r][pick.col]).trim()) !== -1) n++;
  }
  var msg = pick.name + ' (' + pick.date + ' · ' + pick.from + ') 기준 ' + n + '줄만 보입니다. 이 탭을 보는 모두에게 걸립니다. 다 보면 필터 해제를 누르세요.';
  ss.toast(msg, '결석자 · 특이사항', 10);
  return msg;
}

function dgaAbsenceFilterClear() {
  var ss = SpreadsheetApp.getActive();
  var sheet = ss.getSheetByName(DGA_ROSTER_TAB);
  var f = sheet && sheet.getFilter();
  if (f) f.remove();
  var msg = f ? '필터를 풀었습니다.' : '걸린 필터가 없습니다.';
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
    var src = dgaRead_(ss), d = src.layout.dates, pick = dgaLatest_(src.layout);
    L.push("출석부 탭: '" + DGA_ROSTER_TAB + "' · 머리글 " + (src.layout.head + 1) + '행 · 메모 ' + dgaCol_(src.layout.note + 1) + '열');
    L.push('수업 날짜: ' + d.length + '개 (' + d[0].date + ' ~ ' + d[d.length - 1].date + ')');
    L.push('지금 보관하면: ' + (pick ? "'출석부(" + pick.name + ")' (" + pick.date + ')' : '지난 수업 없음'));
    var chk = dgaPick_(src, ss.getSpreadsheetTimeZone());
    L.push('결석자 확인 기준: ' + chk.name + ' (' + chk.date + ' · ' + chk.from + ')');
  } catch (e) { L.push('❌ ' + e.message); }

  var id = PropertiesService.getScriptProperties().getProperty(DGA_PROP_TARGET);
  if (!id) L.push('보기용 시트: 아직 지정 안 함');
  else {
    try { var t = SpreadsheetApp.openById(id); L.push('보기용 시트: ' + t.getName() + dgaZoneWarn_(ss, t)); }
    catch (e) { L.push('보기용 시트: ❌ 열 수 없음'); }
  }
  var trig = ScriptApp.getProjectTriggers().filter(function (x) { return x.getHandlerFunction() === DGA_WEEKLY_FN; }).length;
  L.push('자동 보관 (내 계정): ' + (trig ? '켜짐 · 매주 ' + dgaWhen_() : '꺼짐'));
  L.push('지난 주차 탭 옮기기 대상: ' + dgaOldTabs_(ss).length + '개');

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
  var sheet = ss.getSheetByName(DGA_ROSTER_TAB);
  if (!sheet) throw new Error("'" + DGA_ROSTER_TAB + "' 탭이 없습니다. 코드 위쪽 DGA_ROSTER_TAB 을 지금 쓰는 탭 이름으로 고치세요.");
  var src = dgaReadSheet_(sheet);
  src.layout = dgaLayout_(src.values, ss.getSpreadsheetTimeZone());
  return src;
}

// 탭 전체의 값과 수식 (빈 칸까지 — 복사본의 크기와 같게)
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

// 결석자 확인에 쓸 수업. A2(강의명 줄의 .note 칸)에 적은 것을 찾고, 비어 있으면 가장 최근 수업.
//   강의명 그대로('35강') → 숫자만('35') → 날짜('12/20' — 시트가 날짜로 바꿔 놓은 것도) → 강의명 일부 차례로 본다.
//   '자유교제' 처럼 여러 번 있는 이름은 지난 것 중 가장 최근 것. 못 찾거나 헷갈리면 짐작하지 않고 알린다.
function dgaPick_(src, tz) {
  var layout = src.layout, dates = layout.dates;
  var cell = dgaCol_(layout.note + 1) + layout.head;      // 'A2'
  var raw = layout.head ? src.values[layout.head - 1][layout.note] : '';
  var squeeze = function (v) { return String(v).replace(/\s+/g, ''); };
  var want = raw instanceof Date ? '' : squeeze(raw);
  if (!want && !(raw instanceof Date)) {
    var last = dgaLatest_(layout);
    if (!last) throw new Error('지난 수업 날짜를 찾지 못했습니다.');
    return { col: last.col, date: last.date, name: last.name, from: cell + ' 가 비어 최근 수업' };
  }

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
  if (!hit.length) throw new Error(cell + " 의 '" + want + "' 에 맞는 강의를 찾지 못했습니다. '35강' 이나 '12/20' 처럼 적거나, 비우면 최근 수업으로 봅니다.");

  var today = dgaToday_();
  var past = hit.filter(function (d) { return d.date <= today; });
  var best = past.length ? past.reduce(function (a, b) { return b.date > a.date ? b : a; }) : hit[0];
  return { col: best.col, date: best.date, name: best.label || best.md, from: cell + ' 에 적은 강의' };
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
