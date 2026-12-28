// 출석부 보관(dgArchive.gs) 검증 — 값만 옮기는가 · **똑같은 원본 탭만 지우는가**.
//
// 지우기는 되돌리기 어렵다. 보기용 사본과 한 칸이라도 다르거나, 노트가 다르거나, 남는 탭의
// 수식이 쓰거나, 끝까지 못 견줬으면 남아야 한다. '예' 를 누르기 전에는 하나도 지우지 않는다.
//
// 주차 사본 흐름: 출석부(DB) → 사본(메모 비움) → 메모 적기 → 필터 + 담당교역자 순 → 보기용으로 내보내기.
// 메모는 사본에만 있다 — 출석부(DB) 가 그 이름으로 나가 메모를 덮으면 안 되고, 출석부(DB) 에는 필터 · 정렬이
// 걸리면 안 된다 (행 순서가 앱의 조원 차례다). A2 를 과제제출.gs 가 출석 열로 착각하지 않는지도 본다.
//
// verify-gas-lunch 처럼 구글 전역만 가짜로 채워 코드를 그대로 돌린다. 실제 시트가 아니다.
// 탭 이름 · 명단은 지어낸 것이다.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT, makeReporter, launch } from './lib/harness.mjs';

const { ok, done } = makeReporter('출석부 보관');
const src = readFileSync(join(ROOT, 'scripts', 'gas', 'sheet-bound', 'dgArchive.gs'), 'utf8');

// ── 가짜 시트 ────────────────────────────────────────────────────────
const colNo = (l) => [...l].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
// 필터 — 맞춤 수식에서 두 열을 읽어 실제로 거르고, 정렬은 보이는 줄끼리만 한다 (구글 시트처럼)
const makeFilter = (sh, top) => ({
  top, criteria: {}, remove() { sh.filter = null; },
  setColumnFilterCriteria(col, crit) { this.criteria[col] = crit; },
  shown() {
    const m = /TO_TEXT\(\$([A-Z]+)\d+\)\)\)>0, REGEXMATCH\(TRIM\(TO_TEXT\(\$([A-Z]+)\d+\)\), "(.+)"\)\)$/.exec(Object.values(this.criteria)[0] || '');
    const rows = sh.values.map((_, i) => i).slice(top);
    return m ? rows.filter(i => String(sh.values[i][colNo(m[1])]).trim() || new RegExp(m[3]).test(String(sh.values[i][colNo(m[2])]).trim())) : rows;
  },
  sort(col, asc) {
    const at = this.shown(), rows = at.map(i => sh.values[i]);
    rows.sort((a, b) => (asc ? 1 : -1) * String(a[col - 1]).localeCompare(String(b[col - 1]), 'ko'));
    at.forEach((i, k) => { sh.values[i] = rows[k]; });
  },
});
class Sheet {
  constructor(ss, name, values, { formulas, notes, hidden = false } = {}) {
    const blank = () => values.map(row => row.map(() => ''));
    Object.assign(this, { ss, name, values, formulas: formulas || blank(), notes: notes || blank(), hidden, spill: {} });
  }
  getName() { return this.name; }
  setName(n) { this.name = n; }
  getType() { return 'GRID'; }
  getMaxRows() { return this.values.length; }
  getMaxColumns() { return this.values[0].length; }
  getLastRow() { return this.values.length; }
  getLastColumn() { return this.values[0].length; }
  getFilter() { return this.filter || null; }
  isSheetHidden() { return this.hidden; }
  showSheet() { this.hidden = false; }
  getRange(r, c, nr, nc) {
    const sh = this;
    const cut = (t) => t.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc));
    return {
      getValues: () => { if (nr > 10) sh.fullReads = (sh.fullReads || 0) + 1; return cut(sh.values); },
      getFormulas: () => { if (sh.unreadable) throw new Error('읽을 수 없음'); return cut(sh.formulas); },
      getNotes: () => cut(sh.notes),
      getValue: () => sh.values[r - 1][c - 1],
      setValue: (v) => { sh.values[r - 1][c - 1] = v; },
      clearContent: () => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) sh.values[r - 1 + i][c - 1 + j] = ''; },
      createFilter: () => { if (sh.filter) throw new Error('이미 필터가 있다'); return (sh.filter = makeFilter(sh, r)); },
      setValues: (block) => block.forEach((row, i) => row.forEach((v, j) => {
        const R = r - 1 + i, C = c - 1 + j;
        sh.values[R][C] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
        if (!sh.formulas[R][C]) return;
        sh.formulas[R][C] = '';
        for (const [sr, sc] of sh.spill[`${R},${C}`] || []) sh.values[sr][sc] = '';      // 퍼진 값이 사라진다
      })),
    };
  }
  // 다른 파일로 복사 — 수식은 그대로, 값은 '그 파일에서 다시 계산된' 틀린 값
  copyTo(target) {
    const copy = new Sheet(target, this.name + '의 사본',
      this.values.map((row, r) => row.map((x, c) => (this.formulas[r][c] ? '미등록' : x instanceof Date ? new Date(+x) : x))),
      { formulas: this.formulas.map(row => row.slice()), notes: this.notes.map(row => row.slice()), hidden: this.hidden });
    copy.spill = structuredClone(this.spill);
    if (this.filter) { copy.filter = makeFilter(copy, this.filter.top); Object.assign(copy.filter.criteria, this.filter.criteria); }
    target.sheets.push(copy);
    return copy;
  }
}
class Book {
  constructor(name, id) { Object.assign(this, { name, id, sheets: [] }); }
  getName() { return this.name; }
  getId() { return this.id; }
  getSheets() { return this.sheets.slice(); }
  getSheetByName(n) { return this.sheets.find(s => s.name === n) || null; }
  deleteSheet(s) { if (s.locked) throw new Error('보호된 시트'); this.sheets = this.sheets.filter(x => x !== s); }
  getSpreadsheetTimeZone() { return 'Asia/Seoul'; }
  getActiveSheet() { return this.active || this.sheets[0]; }
  setActiveSheet(s) { this.active = s; }
  toast(text) { toasts.push(text); }
  names() { return this.sheets.map(s => s.name); }
}

// ── 가짜 Apps Script 전역 ────────────────────────────────────────────
const formatDate = (d, tz, f) => {
  if (f === 'Z') return '+0900';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
const props = {}, books = {}, alerts = [], menu = [], toasts = [], dialogs = [];
let active, answer = 'NO', onAsk = null;
const ui = {
  ButtonSet: { OK: 'OK', YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' }, Button: { YES: 'YES', NO: 'NO', OK: 'OK' },
  alert: (title, text, buttons) => {
    alerts.push({ title, text, buttons });
    if (buttons !== 'YES_NO') return 'OK';
    onAsk?.();
    return answer;
  },
  showModalDialog: (html, title) => { dialogs.push({ html: html.html, title }); },
  createMenu: () => { const m = { addItem: (t, fn) => { menu.push([t, fn]); return m; }, addSeparator: () => m, addToUi: () => {} }; return m; },
};
const ctx = {
  Utilities: { formatDate },
  HtmlService: { createHtmlOutput: (html) => { const o = { html, setWidth: () => o, setHeight: () => o }; return o; } },
  SpreadsheetApp: { getActive: () => active, flush: () => {}, openById: (id) => books[id], getUi: () => ui,
    newFilterCriteria: () => ({ whenFormulaSatisfied: (f) => ({ build: () => f }) }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  ScriptApp: { getProjectTriggers: () => [] }, Logger: { log: () => {} },
  Date, JSON, Math, String, Number, Error, RegExp, Object, Array,
};
vm.createContext(ctx);
vm.runInContext(src, ctx);
const today = (d) => vm.runInContext(`dgaToday_ = function () { return '${d}'; };`, ctx);

// ── 1. 메뉴 ──────────────────────────────────────────────────────────
ctx.dgaAddMenu();
ok('메뉴가 부르는 함수가 다 있다', menu.every(([, fn]) => typeof ctx[fn] === 'function'), menu.map(m => m[1]).join(' '));
const at = (t) => menu.findIndex(m => m[0].startsWith(t));
ok('지우기는 옮기기 바로 아래', at('옮긴 원본 탭 지우기') === at('지난 주차 탭 옮기기') + 1);

// ── 2. 머리글 · 이번 강의 ─────────────────────────────────────────────
const kst = (d) => new Date(d + 'T00:00:00+09:00');
const sheetRows = [
  ['', '', '', '1강', '2강', '자유교제', '3강', '4강'],
  ['.note', 'ID', '이름', kst('2026-12-06'), kst('2026-12-13'), kst('2026-12-20'), kst('2026-12-27'), kst('2027-01-03')],
  ['', '가나1111', '가나', 'O', 'X', '', '', ''],
];
const L = ctx.dgaLayout_(sheetRows, 'Asia/Seoul');
ok('머리글 줄 · 메모 열 · 날짜 5개', L.head === 1 && L.note === 0 && L.dates.length === 5 && L.dates[4].date === '2027-01-03');
const latest = (d) => { today(d); return ctx.dgaLatest_(L).name; };
ok('자유교제 주는 건너뛰고 직전 강의', latest('2026-12-26') === '2강', latest('2026-12-26'));
ok('수업 당일에는 그날 강의를 고른다', latest('2026-12-27') === '3강', latest('2026-12-27'));

// ── 2-2. 주차 사본 흐름 ────────────────────────────────────────────────
const AGE = '=IFERROR(IMPORTRANGE("x","DB!A1"),0)';
// 출석부(DB): A 메모 · B 담당교역자 · C ID · D 나이(수식) · E~ 강의
const rosterBook = () => {
  const book = new Book('출석부', 'R'); active = book;
  const values = [
    ['DG-2026', '', '', '', '', '', '', '', '', ''],
    ['', '', '', '', '1강', '2강', '자유교제', '12강', '자유교제', '3강'],
    ['.note', '담당교역자', 'ID', 'Age', kst('2026-11-22'), kst('2026-11-29'), kst('2026-12-06'), kst('2026-12-13'), kst('2026-12-20'), kst('2027-01-03')],
    ['DB메모', '다목사', 'a', 31, 'X', 'O', 'O', 'O', 'X', ''],
    ['', '가목사', 'b', 32, 'O', 'O', 'O', 'O', 'O', ''],
    ['', '나목사', 'c', 33, 'O', '과제', 'O', 'x', 'O', ''],
    ['', '가목사', 'd', 34, 'O', '돌봄', 'O', 'O', 'O', ''],
    ['', '가목사', 'e', 35, 'O', 'X', 'X', 'X', 'O', ''],
  ];
  const formulas = values.map((r, i) => r.map((_, c) => (i > 2 && c === 3 ? AGE : '')));
  const db = new Sheet(book, '출석부(DB)', values, { formulas });
  book.sheets.push(db);
  const view = new Book('보기용', 'V'); view.sheets.push(new Sheet(view, '시트1', [['']])); books.V = view;
  props.DG_ARCHIVE_TARGET = 'V'; delete props.DG_ARCHIVE_DATES; alerts.length = 0; toasts.length = 0; onAsk = null;
  today('2026-12-26');
  return { book, db, view, snap: JSON.stringify([values, formulas]) };
};
const ids = (sh) => sh.filter.shown().map(i => sh.values[i][2]).join('');
const same = (b) => JSON.stringify([b.db.values, b.db.formulas]) === b.snap && !b.db.filter;
{
  const b = rosterBook();
  answer = 'NO';
  ctx.dgaAbsenceFilter();
  ok('사본이 없으면 만들지 묻는다 — 아니요면 아무것도 안 한다', /'출석부\(12강\)' 탭이 없습니다/.test(alerts[0]?.text) && b.book.sheets.length === 1 && same(b));

  ctx.dgaMakeWeek();
  const w = b.book.getSheetByName('출석부(12강)');
  ok('이번 주 사본을 만들고 그 탭을 연다', !!w && b.book.getActiveSheet() === w && w.values[1][0] === '12강', w?.values[1][0]);
  ok('사본의 메모 열은 비어 있다 — 머리글은 그대로', w.values.slice(3).every(r => r[0] === '') && w.values[2][0] === '.note');
  ok('사본에 수식(IMPORTRANGE)이 없고 값은 맞다', w.formulas.flat().every(f => !f) && w.values[3][3] === 31);
  ok('출석부(DB) 는 그대로 (메모 · 수식 · 필터 없음)', same(b));
  w.values[4][0] = '출장';                                                    // b(가목사) 에게 사유를 적는다
  ctx.dgaMakeWeek();
  ok('이미 있으면 덮지 않는다', b.book.sheets.length === 2 && w.values[4][0] === '출장' && /이미 있어/.test(alerts.at(-1).text));

  const msg = ctx.dgaAbsenceFilter();
  ok('메모 · X · x · 과제 줄만 보인다', w.filter && [...ids(w)].sort().join('') === 'bce', w.filter && ids(w));
  ok('담당교역자 오름차순 (같은 교역자 안은 원래 차례)', ids(w) === 'bec', ids(w));
  ok('몇 줄인지 · 무엇 순인지 알린다', /'출석부\(12강\)' — 12강 .* 3줄, 담당교역자 순/.test(msg) && toasts.at(-1) === msg, msg);
  ok('머리글(3행)부터 건다 — A2 는 늘 보인다', w.filter.top === 3);
  ok('출석부(DB) 의 순서 · 필터는 안 건드린다', same(b));
  ctx.dgaAbsenceFilter();
  ok('다시 눌러도 같다', ids(w) === 'bec');

  b.book.setActiveSheet(b.db);
  ctx.dgaAbsenceFilter();
  ok('출석부(DB) 를 보며 눌러도 이번 주 사본에 건다', b.book.getActiveSheet() === w && same(b));

  // 내보내기 — 사본이 메모 · 필터째 간다
  answer = 'YES';
  ctx.dgaArchiveNow();
  let v = b.view.getSheetByName('출석부(12강)');
  ok('보기용에 사본이 나간다 — 메모 · 정렬 · 필터 그대로', v && ids(v) === 'bec' && v.values.flat().includes('출장') && !v.values.flat().includes('DB메모'));
  w.values.find(r => r[2] === 'e')[0] = '입원';
  answer = 'NO'; ctx.dgaArchiveNow();
  ok('이미 있으면 바꿀지 묻는다 — 아니요면 그대로', /이미 있습니다/.test(alerts.at(-1).text) && !b.view.getSheetByName('출석부(12강)').values.flat().includes('입원'));
  answer = 'YES'; ctx.dgaArchiveNow();
  v = b.view.getSheetByName('출석부(12강)');
  ok('예면 새 사본으로 바꾼다 (탭은 하나)', v.values.flat().includes('입원') && b.view.sheets.length === 2, b.view.names().join(' · '));

  ctx.dgaArchiveWeekly();
  ok('자동 내보내기도 사본을 보낸다', b.view.getSheetByName('출석부(12강)').values.flat().includes('입원'));
  b.book.deleteSheet(w); b.book.active = null;
  const auto = ctx.dgaArchiveWeekly();
  ok('사본이 없으면 출석부(DB) 로 대신하지 않는다 — 보기용의 메모가 남는다', /사본 탭이 없어/.test(auto) && b.view.getSheetByName('출석부(12강)').values.flat().includes('입원'), auto);
}
{
  // 손으로 만든 지난 사본(수식 있음)에서 A2 를 바꿔 가며
  const b = rosterBook();
  const w = b.db.copyTo(b.book); w.name = '출석부(2강)'; w.values = b.db.values.map(r => r.slice()); b.book.setActiveSheet(w);
  w.formulas = w.formulas.map(r => r.map(() => ''));
  const run = (v) => { w.values[1][0] = v; alerts.length = 0; const msg = ctx.dgaAbsenceFilter(); return alerts.length ? { err: alerts[0].text } : { msg, col: /TO_TEXT\(\$([B-Z]+)4/.exec(w.filter.criteria[1])[1] }; };
  let r = run('');
  ok('A2 가 비면 탭 이름의 강의', r.col === 'F' && /2강 \(2026-11-29 · 탭 이름의 강의\)/.test(r.msg), r.msg || r.err);
  ok("A2 에 '2강' — 12강이 아니라 2강", run('2강').col === 'F');
  ok('A2 가 탭 이름보다 먼저다', run('12강').col === 'H');
  ok('숫자만(2) · 띄어쓰기( 2 강 )도 된다', run(2).col === 'F' && run(' 2 강 ').col === 'F');
  ok("날짜 — '11/22' 글자, 시트가 날짜로 바꾼 값, 해가 다르게 바뀐 값", ['11/22', kst('2026-11-22'), kst('2027-11-22')].every(v => run(v).col === 'E'));
  ok('자유교제처럼 여럿이면 지난 것 중 가장 최근', run('자유교제').col === 'I' && run('교제').col === 'I');
  run('2강');
  const before = w.filter, miss = run('99강'), many = run('강');
  ok('없는 강의면 짐작하지 않고 창으로 알린다', /하지 못했습니다[\s\S]*A2 의 '99강' 에 맞는 강의를 찾지 못했습니다/.test(miss.err), miss.err);
  ok('여러 강의에 맞으면 정확히 적으라고 한다', /여럿입니다/.test(many.err));
  ok('못 찾았을 때 걸려 있던 필터는 그대로', w.filter === before);
  ok('출석부(DB) 는 그대로', same(b));

  ctx.dgaAbsenceFilterClear();
  ok('필터 해제는 보고 있는 탭의 것을 푼다', !w.filter);
  b.db.filter = makeFilter(b.db, 3);                                           // v3 가 출석부(DB) 에 걸어 둔 필터
  ctx.dgaCheck();
  ok('점검이 출석부(DB) 에 남은 필터를 알린다', /'출석부\(DB\)' 에 필터가 걸려 있습니다/.test(alerts.at(-1).text) && /이번 주 사본: '출석부\(12강\)' \(2026-12-13\) 아직 없음/.test(alerts.at(-1).text) && !/❌/.test(alerts.at(-1).text));
  ctx.dgaAbsenceFilterClear();
  ok('필터 해제는 출석부(DB) 에 남은 것도 푼다', !b.db.filter);
  let err = ''; try { ctx.dgaFilterSort_(b.db, 'Asia/Seoul', ctx.dgaReadSheet_(b.db)); } catch (e) { err = e.message; }
  ok('출석부(DB) 에는 시켜도 안 건다', /걸지 않습니다/.test(err) && same(b));
}
{
  // 손으로 복사한 사본 — 수식이 그대로 있다. 정렬 전에 값으로 바꾼다 (물어보고)
  const b = rosterBook();
  const w = b.db.copyTo(b.book); w.name = '출석부(12강)'; w.values = b.db.values.map(r => r.slice()); b.book.setActiveSheet(w);
  w.values[3][3] = '0123'; w.values[4][1] = '확인필요'; w.formulas[4][1] = '=X';
  const n = w.formulas.flat().filter(Boolean).length, before = JSON.stringify([w.values, w.formulas]);
  let seen = '';
  answer = 'NO'; onAsk = () => { seen = JSON.stringify([w.values, w.formulas]); };
  ctx.dgaAbsenceFilter(); onAsk = null;
  ok('수식이 있는 사본이면 몇 칸인지 알리고 묻는다', alerts.length === 1 && alerts[0].text.includes('수식이 ' + n + '칸') && seen === before, alerts[0]?.text);
  ok("담당교역자가 '확인필요' 로 굳는다고 미리 알린다", /담당교역자 1칸이 '확인필요'/.test(alerts[0].text));
  ok('아니요면 수식을 남기고 정렬만 한다', w.formulas.flat().filter(Boolean).length === n && !!w.filter);

  w.values = JSON.parse(before)[0].map((r, i) => (i === 2 ? b.db.values[2].slice() : r)); w.filter = null; alerts.length = 0;
  answer = 'YES';
  const msg = ctx.dgaAbsenceFilter();
  ok('예면 값으로 바꾼 뒤 정렬한다 — 값 · 글자(0123)는 그대로', w.formulas.flat().every(f => !f) && w.values.find(r => r[2] === 'a')[3] === '0123' && w.values.find(r => r[2] === 'c')[3] === 33 && !!w.filter);
  ok('걸린 시간을 단계별로 알린다', /걸린 시간 \d+초 \(읽기 \d+, 값으로 \d+, 필터 · 정렬 \d+\)/.test(msg), msg);
  alerts.length = 0; ctx.dgaAbsenceFilter();
  ok('한 번 바꾸면 다시 묻지 않는다', alerts.length === 0);

  b.db.values.push(...Array.from({ length: 9 }, () => b.db.values[0].map(() => ''))); b.db.formulas.push(...Array.from({ length: 9 }, () => b.db.values[0].map(() => '')));
  b.db.fullReads = 0;
  ctx.dgaAbsenceFilter(); ctx.dgaArchiveNow(); ctx.dgaCheck();
  b.book.setActiveSheet(b.db); ctx.dgaAbsenceFilter();
  ok('사본 작업에는 출석부(DB) 를 통째로 읽지 않는다', b.db.fullReads === 0, b.db.fullReads);
}
{
  const b = rosterBook();
  b.db.values[2][1] = '교역자';                                                // 열 이름이 바뀌었다
  ctx.dgaMakeWeek();
  ok("'담당교역자' 열이 없으면 거르기만 하고 알린다", /정렬은 못 했습니다/.test(ctx.dgaAbsenceFilter()) && !!b.book.getActiveSheet().filter);
}

// ── 2-2-1. 공유내용 복사 ───────────────────────────────────────────────
{
  const b = rosterBook();
  ctx.dgaShareCopy();
  ok('공유: 사본이 없으면 만들라고 알린다', /사본 탭이 없습니다/.test(alerts[0]?.text) && !dialogs.length);
  const w = b.db.copyTo(b.book); w.name = '출석부(12강)'; b.book.setActiveSheet(w);
  // 열 차례가 공유 차례와 다르게: A 메모 · B 담당교역자 · C ID · D Team
  w.values = b.db.values.map(r => r.slice()); w.values[2][3] = 'Team';
  w.values.slice(3).forEach((r, i) => { r[0] = ''; r[3] = 'YF' + (i + 1); });
  w.values[3][0] = '출장 <b>&"둘째 줄"\n이어서'; w.values[7][0] = ' 입원 ';
  w.values.push(['교역자 없음', '', 'f', 'YF6', '', '', '', '', '', '']); w.formulas.push(w.values[0].map(() => ''));
  const before = JSON.stringify(w.values), T = '\t';
  ctx.dgaShareCopy();
  const want = ['가목사' + T + 'YF5' + T + 'e' + T + '입원', '', '나목사' + T + 'YF3' + T + 'c', '',
    '다목사' + T + 'YF1' + T + 'a' + T + '출장 <b>&"둘째 줄" 이어서', '', T + 'YF6' + T + 'f' + T + '교역자 없음'].join('\n');
  const got = ctx.dgaShareText_(w, 'Asia/Seoul');
  ok('공유: 담당교역자 · Team · ID · .note 차례, 교역자가 바뀔 때마다 빈 줄', got.text === want, JSON.stringify(got.text));
  ok('공유: 시트는 안 바꾼다 (정렬 · 필터 없음)', JSON.stringify(w.values) === before && !w.filter);
  ctx.dgaAbsenceFilter();
  ok('공유: 2번 메뉴에서 보이는 줄과 같은 사람', [...got.text.matchAll(/\tYF\d\t(\w)/g)].map(m => m[1]).sort().join('') === [...ids(w)].sort().join(''), ids(w));

  // 진짜 브라우저에서 창을 띄우고 '복사' 를 눌러 다른 칸에 붙여 본다 (구글처럼 iframe 안에서)
  const browser = await launch();
  try {
    const page = await browser.newPage();
    await page.setContent('<textarea id="paste"></textarea><iframe id="d" sandbox="allow-scripts allow-same-origin allow-modals" style="width:720px;height:520px"></iframe>');
    await page.evaluate((h) => { document.getElementById('d').srcdoc = h; }, dialogs.at(-1).html);
    const f = page.frameLocator('#d');
    await f.locator('#b').click();
    ok('공유: 복사했다고 알린다', /복사했습니다/.test(await f.locator('#m').textContent()));
    await page.locator('#paste').click();
    await page.keyboard.press('ControlOrMeta+V');
    const pasted = await page.locator('#paste').inputValue();
    ok('공유: 붙여 넣은 글이 그대로다 (탭 · 빈 줄 · <b> · 따옴표)', pasted === want, JSON.stringify(pasted));
    if (process.env.DG_SHARE_SHOT) await page.locator('#d').screenshot({ path: process.env.DG_SHARE_SHOT });
  } finally { await browser.close(); }

  w.values[2][3] = '조'; alerts.length = 0;
  ctx.dgaShareCopy();
  ok('공유: 열 이름이 바뀌었으면 어느 열인지 알린다', /'Team' 머리글을 찾지 못했습니다/.test(alerts[0]?.text), alerts[0]?.text);
  w.values = w.values.slice(0, 3).concat([['', '가목사', 'z', 'YF1', 'O', 'O', 'O', 'O', 'O', 'O']]); w.values[2][3] = 'Team'; alerts.length = 0; dialogs.length = 0;
  ctx.dgaShareCopy();
  ok('공유: 해당하는 줄이 없으면 빈 창 대신 알린다', /줄이 없습니다/.test(alerts[0]?.text) && !dialogs.length);
}

// ── 2-3. 과제제출.gs — A2 에 강의명이 있어도 진짜 출석 열을 찾는다 ─────────
{
  const hw = { SpreadsheetApp: { getActiveSpreadsheet: () => active, getUi: () => ui }, String };
  vm.createContext(hw);
  vm.runInContext(readFileSync(join(ROOT, 'scripts', 'gas', 'sheet-bound', '과제제출.gs'), 'utf8'), hw);
  const setup = () => {
    const book = new Book('출석부', 'R'); active = book;
    const pad = (a, n) => [...a, ...Array(n - a.length).fill('')];
    const db = new Sheet(book, '출석부(DB)', [
      pad(['DG-2026'], 18), [...pad(['35강'], 16), '34강', '35강'], [...pad(['.note'], 9), 'ID', ...Array(6).fill(''), 'd1', 'd2'],
      [...pad([''], 9), '가나1111', ...Array(6).fill(''), 'X', 'X'],
    ]);
    const form = new Sheet(book, '과제제출', [Array(7).fill('h'), ['', '', '가나 1111', '', '', '35강', '과제+소감문']]);
    for (const s of [db, form]) { s.getDataRange = () => s.getRange(1, 1, s.getMaxRows(), s.getMaxColumns()); book.sheets.push(s); }
    return { db, form };
  };
  let { db, form } = setup();
  hw.processAttendance(form, 2);
  ok("A2 가 '35강' 이어도 과제가 35강 칸에 들어간다", db.values[3][17] === '과제' && db.values[3][16] === 'X' && db.values[3][0] === '', JSON.stringify([db.values[3][0], db.values[3][16], db.values[3][17]]));
  ({ db, form } = setup());
  hw.syncAllAttendance();
  ok("'전체 결석 일괄 동기화' 도 같다", db.values[3][17] === '과제' && db.values[3][0] === '');
}

// ── 3. 옮기기 ────────────────────────────────────────────────────────
// 4×4 탭: B 는 IMPORTRANGE, C 는 글자 '0101', D 는 날짜. A2 에 노트가 하나 있다.
const IMPORT = '=IFERROR(IMPORTRANGE("x","DB!A1"),0)';
const tab = (book, name, opt = {}) => {
  const values = [['ID', '나이', '연락처', '날짜'], ['가나1111', 31, '0101', kst('2026-08-09')], ['다라2222', 42, '0102', kst('2026-08-16')], ['', '', '', '']];
  const formulas = values.map((row, r) => row.map((_, c) => (r === 1 || r === 2 ? (c === 1 ? IMPORT : '') : '')));
  const notes = values.map((row, r) => row.map((_, c) => (r === 1 && c === 0 ? '노트' : '')));
  const s = new Sheet(book, name, values, { formulas, notes, hidden: opt.hidden });
  book.sheets.push(s);
  return s;
};
const OLD = ['결석자(1강)', '결석자(2강)', '출석부(3강)', '출석부(4강)', '출석부(DB) 백업(1)', '출석부(DB)_8월개편작업'];
const KEEP = ['출석부(DB)', '출석부(테스트)', '하차', '김밥', '출석부(5강)'];   // 5강 = 이번 주 사본 (아직 적는 중)
const fresh = () => {
  const work = new Book('작업', 'W'), view = new Book('보기용', 'V');
  [...KEEP, ...OLD].forEach(n => tab(work, n, { hidden: OLD.includes(n) && n !== '출석부(4강)' }));
  const db = work.getSheetByName('출석부(DB)');
  db.values = [['', '', '4강', '5강'], ['.note', 'ID', kst('2026-12-13'), kst('2026-12-20')], ['', '가나1111', 'O', 'X'], ['', '', '', '']];
  today('2026-12-26');
  tab(view, '시트1');
  books.V = view; active = work; props.DG_ARCHIVE_TARGET = 'V'; alerts.length = 0; onAsk = null;
  return { work, view };
};
const moved = () => { const b = fresh(); ctx.dgaMoveOld_(b.work, b.view, Date.now()); return b; };

{
  const { work, view } = fresh();
  ok('옮길 탭만 고른다 (출석부(DB) · 테스트 · 이번 주 사본은 아님)', ctx.dgaOldTabs_(work).map(s => s.name).join() === OLD.join());
  const r = ctx.dgaMoveOld_(work, view, Date.now());
  const v = view.getSheetByName('결석자(1강)');
  ok('다 옮기고, 끝났다고 말한다', r.moved.length === 6 && !r.rest && /다 옮겼습니다/.test(r.message) && /옮긴 원본 탭 지우기/.test(r.message));
  ok('옮기기는 원본을 하나도 안 지운다', work.sheets.length === 11);
  ok('수식 칸은 작업 시트의 값으로, 수식은 안 남는다', v.values[1][1] === 31 && v.formulas.flat().every(f => !f));
  ok("글자 '0101' · 노트가 그대로 · 숨김은 풀린다", v.values[1][2] === '0101' && v.notes[1][0] === '노트' && !v.hidden);
  const again = ctx.dgaMoveOld_(work, view, Date.now());
  ok('다시 눌러도 늘지 않는다', !again.moved.length && again.skipped.length === 6);
}
{
  const { work, view } = fresh();
  const r = ctx.dgaMoveOld_(work, view, Date.now() - 600000);
  ok('시간이 다 되면 멈추고 한 번 더 누르라고 한다', r.moved.length === 1 && r.rest === 5 && /한 번 더/.test(r.message) && !/다 옮겼습니다/.test(r.message));
}
{
  const book = new Book('t', 't');
  const sp = new Sheet(book, '퍼짐', [['A', 'B'], [1, 2], [3, 4]], { formulas: [['', ''], ['=ARRAYFORMULA(x)', ''], ['', '']] });
  sp.spill = { '1,0': [[1, 1], [2, 0], [2, 1]] };
  const copy = sp.copyTo(book);
  ctx.dgaFreeze_(copy, sp.values.map(r => r.slice()), sp.formulas.map(r => r.slice()));
  ok('퍼진 값(ARRAYFORMULA)까지 채운다', JSON.stringify(copy.values) === JSON.stringify(sp.values), JSON.stringify(copy.values));
}

// ── 3-2. 깨진 담당교역자 · 차례 · 백업 탭 (v10) ───────────────────────
// 참조 탭이 바뀌어 28~35강 원본의 담당교역자가 전부 '미등록' · '확인필요' 가 됐다. 옮길 때 지금 명단으로 채운다.
const STAFF_IDS = ['가나1111', '다라2222', '마바3333', '사아4444', '자차5555'];
const staffTab = (book, name, staff, { hidden = true, fixed = false } = {}) => {
  const values = [['', '', '', ''], ['', '', '', ''], ['.note', '담당교역자', 'ID', '성별'], ...STAFF_IDS.map((id, i) => ['', staff[i], id, '여']), ['', '', '', '']];
  const formulas = values.map((row, r) => row.map((_, c) => (c === 1 && r > 2 && r < 8 && !fixed ? '=IF(VLOOKUP(x),"확인필요")' : '')));
  const s = new Sheet(book, name, values, { formulas, hidden });
  book.sheets.push(s);
  return s;
};
const staffBook = () => {
  const work = new Book('작업', 'W'), view = new Book('보기용', 'V');
  tab(view, '시트1');
  const db = staffTab(work, '출석부(DB)', ['', '', '', '', ''], { hidden: false, fixed: true });
  // 가나 = 김목 · 다라 = 이목 (시트에는 띄어쓰기가 있다) · 마바 = 여기서도 깨짐 · 사아 = 명단에 없음 · 자차 = 박목
  db.values = [['', '', '', '5강'], ['', '', '', ''], ['.note', '담당교역자', 'ID', kst('2026-12-20')],
    ['', '김목', '가나1111', 'O'], ['', '이목', '다라 2222', 'O'], ['', '미등록', '마바3333', 'O'], ['', '박목', '자차5555', 'O']];
  db.formulas = db.values.map(row => row.map(() => '')); db.notes = db.values.map(row => row.map(() => ''));
  staffTab(work, '출석부(12강)', ['미등록', '확인필요', '확인필요', '미등록', '최목']);
  staffTab(work, '출석부(DB) 백업(1)', ['최목', '최목', '최목', '최목', '최목']);
  staffTab(work, '결석자(9강)', ['미등록', '최목', '최목', '최목', '최목'], { fixed: true });
  staffTab(work, '결석자(10강)', ['최목', '최목', '최목', '최목', '최목']);
  today('2026-12-26');
  books.V = view; active = work; props.DG_ARCHIVE_TARGET = 'V'; alerts.length = 0; onAsk = null;
  return { work, view };
};
const staffOf = (book, name) => book.getSheetByName(name).values.slice(3, 8).map(r => r[1]).join();
{
  const b = staffBook(), before = JSON.stringify(b.work.sheets.map(s => [s.values, s.formulas]));
  const r = ctx.dgaMoveOld_(b.work, b.view, Date.now());
  ok("깨진 담당교역자만 지금 명단으로 채운다 — 명단에 없거나 거기서도 깨졌으면 그대로, 멀쩡한 '최목' 도 그대로",
     staffOf(b.view, '출석부(12강)') === '김목,이목,확인필요,미등록,최목', staffOf(b.view, '출석부(12강)'));
  ok('수식이 아니라 글자로 적힌 미등록도 채운다', staffOf(b.view, '결석자(9강)') === '김목,최목,최목,최목,최목', staffOf(b.view, '결석자(9강)'));
  ok('채운 수 · 남은 수 · 지금 기준이라는 말', /3칸을 출석부\(DB\) 의 지금 값으로/.test(r.message) && /지금 기준/.test(r.message) && /남은 칸 2개/.test(r.message), r.message);
  ok('작업 시트의 원본은 한 칸도 안 바뀐다', JSON.stringify(b.work.sheets.map(s => [s.values, s.formulas])) === before);
  ok('강의 순서대로 옮기고 백업은 맨 뒤 (9강 → 10강 → 12강)',
     b.view.names().join() === '시트1,결석자(9강),결석자(10강),출석부(12강),출석부(DB) 백업(1)', b.view.names().join());
  ok('주차 탭은 보이게, 백업 탭은 숨긴 채로', b.view.sheets.filter(s => s.hidden).map(s => s.name).join() === '출석부(DB) 백업(1)');
  ok('원본 지우기는 DB 백업 뒤에 하라고 알린다', /DB 백업을 한 뒤에/.test(r.message));
  ok('안내에 이름 · ID 를 띄우지 않는다', !/목|[0-9]{4}/.test(r.message.replace(/출석부\(DB\)/g, '')), r.message);

  const p = ctx.dgaDeletePlan_(b.work, b.view, Date.now());
  ok('채운 탭도 지우기에서 같은 탭으로 본다', p.del.length === 4 && !p.keep.length, JSON.stringify(p.keep));
  b.view.getSheetByName('출석부(12강)').values[7][1] = '김목';                   // 원본이 멀쩡한 담당교역자가 다르다
  b.view.getSheetByName('결석자(9강)').values[3][1] = '';                       // 채운 칸을 누가 비웠다
  b.view.getSheetByName('결석자(10강)').values[4][3] = '남';                     // 다른 열이 다르다
  const q = ctx.dgaDeletePlan_(b.work, b.view, Date.now());
  ok('그 밖의 칸은 한 칸만 달라도 남긴다', q.del.join() === '출석부(DB) 백업(1)' && q.keep.length === 3 && q.keep.every(k => /1칸 다릅니다/.test(k.why)), JSON.stringify(q.keep));
}
{
  const b = staffBook();
  b.work.sheets = b.work.sheets.filter(s => s.name !== '출석부(DB)');
  const db = tab(b.work, '출석부(DB)');                                         // 담당교역자 열이 없는 명단
  db.values = [['', '', '4강', '5강'], ['.note', 'ID', kst('2026-12-13'), kst('2026-12-20')], ['', '가나1111', 'O', 'X'], ['', '', '', '']];
  const r = ctx.dgaMoveOld_(b.work, b.view, Date.now());
  ok('명단에서 못 찾으면 그대로 옮긴다 (멈추지 않는다)', r.moved.length === 4 && staffOf(b.view, '출석부(12강)') === '미등록,확인필요,확인필요,미등록,최목');
}

// ── 4. 지우기 ────────────────────────────────────────────────────────
const plan = (b, start = Date.now()) => ctx.dgaDeletePlan_(b.work, b.view, start);
const why = (p, n) => p.keep.find(k => k.name === n)?.why || '';

{
  const b = moved();
  const p = plan(b);
  ok('똑같이 옮긴 탭은 다 고른다 (숨김 탭 · 날짜 · 글자 0101 포함)', p.del.join() === OLD.join() && !p.keep.length, JSON.stringify(p.keep));

  answer = 'NO';
  const res = ctx.dgaDeleteMovedTabs();
  const ask = alerts.find(a => a.buttons === 'YES_NO');
  ok('지우기 전에 묻고, 탭 이름을 다 보여 준다', !!ask && OLD.every(n => ask.text.includes(n)) && /6개/.test(ask.text));
  ok('모두에게서 사라진다 · 다른 파일은 모른다고 알린다', /모두에게서 사라집니다/.test(ask.text) && /다른 스프레드시트 파일/.test(ask.text));
  ok("'아니요' 면 하나도 안 지운다", b.work.sheets.length === 11 && /취소/.test(res));

  answer = 'YES';
  ctx.dgaDeleteMovedTabs();
  ok("'예' 면 고른 탭만 지운다 — 출석부(DB) 등은 그대로", b.work.names().join() === KEEP.join(), b.work.names().join(' · '));
  ok('보기용 시트는 건드리지 않는다', OLD.every(n => b.view.getSheetByName(n)) && b.view.sheets.length === 7);
  ok('지운 수와 점검하라는 말', /지운 탭 6개/.test(alerts.at(-1).text) && /점검/.test(alerts.at(-1).text));

  alerts.length = 0;
  ctx.dgaDeleteMovedTabs();
  ok('지울 것이 없으면 묻지 않고 알린다', alerts.length === 1 && alerts[0].buttons === 'OK' && /지울 탭이 없습니다/.test(alerts[0].text));
}
{
  const b = moved();
  b.work.getSheetByName('결석자(1강)').values[2][1] = 43;                       // 옮긴 뒤 원본 값이 바뀌었다
  b.view.getSheetByName('결석자(2강)').notes[1][0] = '';                        // 노트가 사본에 없다
  b.view.deleteSheet(b.view.getSheetByName('출석부(3강)'));                     // 사본이 없다
  b.view.getSheetByName('출석부(4강)').formulas[1][1] = IMPORT;                 // 손으로 복사한 탭 (수식이 남음)
  b.view.getSheetByName('출석부(DB) 백업(1)').values.pop();                     // 빈 줄만 적다 — 같은 것으로 본다
  const p = plan(b);
  ok('값이 한 칸 다르면 남긴다 — 칸 주소만 알린다', /1칸 다릅니다 \(B3\)/.test(why(p, '결석자(1강)')), why(p, '결석자(1강)'));
  ok('노트가 다르면 남긴다', /노트가 1칸 다릅니다 \(A2\)/.test(why(p, '결석자(2강)')), why(p, '결석자(2강)'));
  ok('보기용에 없으면 남긴다', /보기용 시트에 없습니다/.test(why(p, '출석부(3강)')));
  ok('보기용 탭에 수식이 있으면 남긴다', /수식이 있습니다/.test(why(p, '출석부(4강)')));
  ok('나머지 둘만 지운다', p.del.join() === '출석부(DB) 백업(1),출석부(DB)_8월개편작업', p.del.join(' · '));

  answer = 'YES'; alerts.length = 0;
  ctx.dgaDeleteMovedTabs();
  ok('다른 탭은 실제로 남는다', ['결석자(1강)', '결석자(2강)', '출석부(3강)', '출석부(4강)'].every(n => b.work.getSheetByName(n)) && b.work.sheets.length === 9);
  ok('창에 명단 내용을 띄우지 않는다', !alerts.some(a => /가나1111|다라2222|0101/.test(a.text)));
}
{
  const b = moved();
  b.view.getSheetByName('출석부(3강)').values.splice(2, 1);                     // 사본에 줄이 하나 모자란다
  ok('사본에 줄이 모자라면 남긴다', /값이 \d+칸 다릅니다/.test(why(plan(b), '출석부(3강)')), why(plan(b), '출석부(3강)'));
}
{
  const b = moved();
  b.work.getSheetByName('하차').formulas[3][0] = "='결석자(1강)'!A2";
  b.work.getSheetByName('결석자(1강)').formulas[3][3] = '=INDIRECT("출석부(3강)!A1")';
  const p = plan(b);
  ok('남는 탭의 수식이 쓰면 남긴다', /'하차' 탭의 수식이 씁니다/.test(why(p, '결석자(1강)')), why(p, '결석자(1강)'));
  ok('그렇게 남은 탭이 쓰는 탭도 남긴다 (INDIRECT 포함)', /'결석자\(1강\)' 탭/.test(why(p, '출석부(3강)')), why(p, '출석부(3강)'));
  ok('상관없는 탭은 지운다', p.del.length === 4, p.del.join(' · '));
}
{
  const b = moved();
  b.work.getSheetByName('결석자(1강)').formulas[3][3] = "='결석자(2강)'!A1";
  ok('같이 지울 탭끼리 쓰는 것은 막지 않는다', plan(b).del.length === 6);
}
{
  const b = moved();
  const p = plan(b, Date.now() - 600000);
  ok('시간이 다 되면 견준 것까지만', p.del.length === 1 && p.rest === 5, `${p.del.length} · 남은 ${p.rest}`);
  b.work.getSheetByName('출석부(4강)').formulas[3][3] = "='결석자(1강)'!A1";
  const q = plan(b, Date.now() - 600000);
  ok('못 견준 탭이 쓰는 탭은 지우지 않는다', !q.del.length && /출석부\(4강\)/.test(why(q, '결석자(1강)')), why(q, '결석자(1강)'));
}
{
  const b = moved();
  b.work.getSheetByName('김밥').unreadable = true;
  let err = '';
  answer = 'YES';
  try { ctx.dgaDeleteMovedTabs(); } catch (e) { err = e.message; }
  ok('수식을 못 읽은 탭이 있으면 멈추고 안 지운다', !!err && b.work.sheets.length === 11, err);
}
{
  const b = moved();
  b.work.getSheetByName('결석자(2강)').locked = true;
  answer = 'YES';
  onAsk = () => b.view.deleteSheet(b.view.getSheetByName('결석자(1강)'));        // 확인 창이 떠 있는 동안 사본이 지워졌다
  ctx.dgaDeleteMovedTabs();
  const text = alerts.at(-1).text;
  ok('확인하는 사이 사본이 없어졌으면 안 지운다', !!b.work.getSheetByName('결석자(1강)') && /결석자\(1강\) — 보기용 시트에 없습니다/.test(text));
  ok('하나를 못 지워도 나머지는 지우고 이유를 알린다', b.work.names().join() === [...KEEP, '결석자(1강)', '결석자(2강)'].join() && /보호된 시트/.test(text) && /지운 탭 4개/.test(text));
}
{
  const b = moved();
  ['출석부(DB)', '하차', '출석부(5강)'].forEach(n => tab(b.view, n));             // 사본이 있어도 — 이름만으로 막아야 한다
  const r = ctx.dgaDeleteTabs_(b.work, b.view, ['출석부(DB)', '하차', '출석부(5강)']);
  ok('출석부(DB) · 하차 · 이번 주 사본은 시켜도 안 지운다', !r.deleted.length && b.work.sheets.length === 11);
}
{
  const b = fresh();
  delete props.DG_ARCHIVE_TARGET;
  answer = 'YES';
  ctx.dgaDeleteMovedTabs();
  ok('보기용 시트를 안 정했으면 안내만 한다', b.work.sheets.length === 11 && /보기용 시트가 아직 없습니다/.test(alerts[0].text));
}

done();
