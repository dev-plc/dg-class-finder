// 출석부 보관(dgArchive.gs) 검증 — 값만 옮기는가 · **똑같은 원본 탭만 지우는가**.
//
// 지우기는 되돌리기 어렵다. 보기용 사본과 한 칸이라도 다르거나, 노트가 다르거나, 남는 탭의
// 수식이 쓰거나, 끝까지 못 견줬으면 남아야 한다. '예' 를 누르기 전에는 하나도 지우지 않는다.
//
// 주차 사본 흐름: 출석부(DB) → 사본(메모 비움) → 메모 적기 → 필터 + 담당교역자 순 → 보기용으로 내보내기.
// 메모는 사본에만 있다 — 출석부(DB) 가 그 이름으로 나가 메모를 덮으면 안 되고, 출석부(DB) 에는 필터 · 정렬이
// 걸리면 안 된다 (행 순서가 앱의 조원 차례다). A2 를 과제제출.gs 가 출석 열로 착각하지 않는지도 본다.
//
// 새 기수 준비 흐름: DB 백업(doGet.js v39 — 작업 시트 + 보기용의 지난 주차 탭) → 보관용 → 비우기 → 새 기수 시작. 두 프로젝트의 코드를 같은 가짜 시트
// 위에서 이어 돌린다 — 백업 표시(지문)를 한쪽이 적고 다른 쪽이 읽으므로, 따로 보면 어긋난 것을 못 본다.
//
// verify-gas-lunch 처럼 구글 전역만 가짜로 채워 코드를 그대로 돌린다. 실제 시트가 아니다.
// 탭 이름 · 명단은 지어낸 것이다.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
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
const shiftRefs = (f, dr, dc) => f.replace(/(\$?)\b([A-Z]{1,2})(\$?)(\d+)\b/g, (_, a, col, b, row) => {
  let n = colNo(col) + 1 + (a ? 0 : dc), l = '';
  for (; n > 0; n = Math.floor((n - 1) / 26)) l = String.fromCharCode(65 + ((n - 1) % 26)) + l;
  return a + l + b + (Number(row) + (b ? 0 : dr));
});
class Sheet {
  constructor(ss, name, values, { formulas, notes, hidden = false } = {}) {
    const blank = () => values.map(row => row.map(() => ''));
    Object.assign(this, { ss, name, values, formulas: formulas || blank(), notes: notes || blank(), fmt: {}, hidden, spill: {} });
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
  getDataRange() { return this.getRange(1, 1, this.getMaxRows(), this.getMaxColumns()); }
  setFrozenRows(n) { this.frozenRows = n; }
  setFrozenColumns(n) { this.frozenCols = n; }
  showSheet() { this.hidden = false; }
  // 줄 · 열 넣고 빼기 (새 기수 준비). 구글처럼 머리글만 남기고 다 지우는 것은 막는다
  deleteRows(at, n) {
    if (this.locked) throw new Error('보호된 시트');
    if (at - 1 + n > this.values.length) throw new Error('없는 줄');
    for (const t of [this.values, this.formulas, this.notes]) t.splice(at - 1, n);
    if (this.ref) { const [a, b] = this.ref, gone = (x) => Math.max(0, Math.min(x, at + n) - at); this.ref = [a - gone(a), b - gone(b + 1)]; }
  }
  // ref = 다른 탭의 수식이 이 탭을 가리키는 줄 범위 [첫 줄, 끝 줄]. 구글처럼 범위 안에 넣으면 늘고, 지우면 준다
  insertRowsAfter(at, n) { if (this.ref) this.ref = this.ref.map(x => (x > at ? x + n : x)); for (const t of [this.values, this.formulas, this.notes]) t.splice(at, 0, ...Array.from({ length: n }, () => t[0].map(() => ''))); }
  insertColumnsAfter(at, n) { for (const t of [this.values, this.formulas, this.notes]) t.forEach(row => row.splice(at, 0, ...Array(n).fill(''))); }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    if (r < 1 || c < 1 || nr < 1 || nc < 1 || r - 1 + nr > sh.values.length || c - 1 + nc > sh.values[0].length) throw new Error(`범위 밖: ${sh.name} ${r},${c},${nr},${nc}`);
    const each = (fn) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(r - 1 + i, c - 1 + j, i, j); };
    const cut = (t) => t.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc));
    return {
      getValues: () => { if (nr > 10) sh.fullReads = (sh.fullReads || 0) + 1; return cut(sh.values); },
      getFormulas: () => { if (sh.unreadable) throw new Error('읽을 수 없음'); return cut(sh.formulas); },
      getNotes: () => cut(sh.notes),
      getValue: () => sh.values[r - 1][c - 1],
      setValue: (v) => { sh.values[r - 1][c - 1] = v; },
      setFormula: (t) => { sh.formulas[r - 1][c - 1] = t; sh.values[r - 1][c - 1] = '수식값'; },
      getFormula: () => sh.formulas[r - 1][c - 1],
      setNote: (t) => { sh.notes[r - 1][c - 1] = t; },
      setNumberFormat: (f) => each((R, C) => { sh.fmt[`${R},${C}`] = f; }),
      clearContent: () => { if (sh.locked) throw new Error('보호된 시트'); each((R, C) => { sh.values[R][C] = ''; sh.formulas[R][C] = ''; }); },
      clearNote: () => each((R, C) => { sh.notes[R][C] = ''; }),
      at: { sh, r, c, nr, nc },
      // 한 칸이면 받는 범위 전체에 채운다. 수식의 상대 참조는 옮긴 만큼 밀린다
      copyTo: (to, type) => { const d = to.at; for (let i = 0; i < d.nr; i++) for (let j = 0; j < d.nc; j++) {
        const R = r - 1 + (i % nr), C = c - 1 + (j % nc), R2 = d.r - 1 + i, C2 = d.c - 1 + j;
        if (type === 'NORMAL') d.sh.fmt[`${R2},${C2}`] = '옮긴 서식';
        if (type === 'VALUES') { d.sh.values[R2][C2] = sh.values[R][C]; d.sh.formulas[R2][C2] = ''; continue; }
        d.sh.formulas[R2][C2] = shiftRefs(sh.formulas[R][C], R2 - R, C2 - C); d.sh.values[R2][C2] = '수식값';
      } },
      createFilter: () => { if (sh.filter) throw new Error('이미 필터가 있다'); return (sh.filter = makeFilter(sh, r)); },
      setValues: (block) => block.forEach((row, i) => row.forEach((v, j) => {
        const R = r - 1 + i, C = c - 1 + j;
        sh.values[R][C] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v;
        if (!sh.formulas[R][C]) return;
        sh.formulas[R][C] = '';
        for (const [sr, sc] of sh.spill[`${R},${C}`] || []) sh.values[sr][sc] = '';      // 퍼진 값이 사라진다
      })) || { setFontWeight: () => {} },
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
  insertSheet(name, at) { const s = new Sheet(this, name, Array.from({ length: 12 }, () => Array(6).fill(''))); this.sheets.splice(at, 0, s); return s; }
  getActiveSheet() { return this.active || this.sheets[0]; }
  setActiveSheet(s) { this.active = s; }
  toast(text) { toasts.push(text); }
  getDeveloperMetadata() { return (this.meta || []).slice(); }
  addDeveloperMetadata(key, value, visibility) {
    if (visibility !== 'DOCUMENT') throw new Error('PROJECT 로 적으면 다른 프로젝트가 못 읽는다');
    const m = { key, value, getKey: () => key, getValue: () => m.value, setValue: (v) => { m.value = v; } };
    (this.meta ||= []).push(m);
  }
  names() { return this.sheets.map(s => s.name); }
}

// ── 가짜 Apps Script 전역 ────────────────────────────────────────────
const formatDate = (d, tz, f) => {
  if (f === 'Z') return '+0900';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(d).map(x => [x.type, x.value]));
  return f.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute).replace('ss', p.second);
};
const props = {}, books = {}, alerts = [], menu = [], toasts = [], dialogs = [];
let active, answer = 'NO', onAsk = null, typed = null, onSleep = null;
const ui = {
  ButtonSet: { OK: 'OK', YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' }, Button: { YES: 'YES', NO: 'NO', OK: 'OK' },
  alert: (title, text, buttons) => {
    alerts.push({ title, text, buttons });
    if (buttons !== 'YES_NO') return 'OK';
    onAsk?.();
    return answer;
  },
  // typed 에 적어 둔 글자를 넣고 확인을 누른다. null 이면 취소
  prompt: (title, text) => {
    alerts.push({ title, text, buttons: 'PROMPT' });
    onAsk?.();
    return { getSelectedButton: () => (typed === null ? 'CANCEL' : 'OK'), getResponseText: () => typed };
  },
  showModalDialog: (html, title) => { dialogs.push({ html: html.html, title }); },
  createMenu: () => { const m = { addItem: (t, fn) => { menu.push([t, fn]); return m; }, addSeparator: () => m, addToUi: () => {} }; return m; },
};
const Utilities = {
  formatDate, sleep: (ms) => onSleep?.(ms),
  DigestAlgorithm: { MD5: 'md5', SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  computeDigest: (algo, text) => [...createHash(algo).update(String(text), 'utf8').digest()], base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
};
const SHEET_ENUMS = { CopyPasteType: { PASTE_FORMULA: 'FORMULA', PASTE_NORMAL: 'NORMAL', PASTE_VALUES: 'VALUES' }, DeveloperMetadataVisibility: { DOCUMENT: 'DOCUMENT', PROJECT: 'PROJECT' } };
const ctx = {
  Utilities,
  HtmlService: { createHtmlOutput: (html) => { const o = { html, setWidth: () => o, setHeight: () => o }; return o; } },
  SpreadsheetApp: { ...SHEET_ENUMS, getActive: () => active, flush: () => {}, getUi: () => ui,
    openById: (id) => { if (!books[id]) throw new Error('권한 없음'); return books[id]; },
    newFilterCriteria: () => ({ whenFormulaSatisfied: (f) => ({ build: () => f }) }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: (k) => { delete props[k]; } }) },
  ScriptApp: { getProjectTriggers: () => [], WeekDay: { SATURDAY: 'SATURDAY' }, newTrigger: () => { const t = { timeBased: () => t, onWeekDay: () => t, atHour: () => t, inTimezone: () => t, create: () => {} }; return t; } }, Logger: { log: () => {} },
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

// ── 5. 새 기수 준비 — 백업(doGet.js) → 보관용 → 비우기 → 시작 ───────────────
// 온라인 성도의 현장참석 — 주차 사본의 메모에 저절로 적힌다 (v9)
{
  const HEAD = ['ID', 'Team', '현장조', '횟수', kst('2026-12-06'), kst('2026-12-13'), kst('2027-01-03')];
  const make = (edit) => {
    const b = rosterBook();
    b.db.values[2][1] = 'Team'; b.db.values.slice(3).forEach((row, i) => { row[1] = i < 3 ? 'O1' : 'O2'; });
    const t = new Sheet(b.book, '현장참석', [['', '', '', '', '자유교제', '12강', '3강'], HEAD.slice(), ['a', 'O1', 'C3', 1, '', 'C3', ''], [' b ', 'O1', 'C3', 0, '', 'C3 예정', ''], ['c', 'O1', 'C5', 1, 'C5', '', ''], ['e', 'O2', 'C5', 1, '', 'C3', '']]);
    b.book.sheets.push(t); edit?.(t);
    ctx.dgaMakeWeek();
    return { w: b.book.getSheetByName('출석부(12강)'), db: b.db, text: alerts.at(-1).text };
  };
  let m = make();
  ok('현장참석: 그 주에 온 분의 메모에만 적는다 (예정 · 다른 주는 아니다)', m.w.values.slice(3).map(r => r[0]).join('|') === '온라인 O1 → C3 현장참석|||'+'|온라인 O2 → C3 현장참석' && /온 2명은 메모 열에/.test(m.text) && m.db.values[3][0] === 'DB메모', m.w.values.slice(3).map(r => r[0]).join('|') + m.text);
  m = make((t) => { t.values[1][5] = '날짜 아님'; });
  ok('현장참석: 그 주의 열이 없으면 사본은 만들고 못 적었다고 알린다', m.w && m.w.values.slice(3).every(r => r[0] === '') && /2026-12-13 열을 찾지 못해/.test(m.text), m.text);
  m = make((t) => { t.values = [['']]; t.formulas = [['']]; });
  ok('현장참석: 탭이 비어 있어도 사본은 만든다', !!m.w && /열을 찾지 못해/.test(m.text), m.text);
}

// 두 스크립트가 함께 지켜야 하는 것: 담는 탭 목록 · 지문 계산 · 표시 열쇠가 같다
const web = readFileSync(join(ROOT, 'scripts', 'gas', 'doGet.js'), 'utf8');
const body = (text, name) => text.slice(text.indexOf(`function ${name}(`)).split('\n}\n')[0].replace(name, '');
const list = (text, name) => new RegExp(`var ${name}\\s*= ([^;]+);`).exec(text)?.[1];
ok('두 스크립트의 지문 계산이 글자까지 같다', body(web, 'DG_typedDigest_').length > 300 && body(web, 'DG_typedDigest_') === body(src, 'dgaTypedDigest_'));
ok('담는 탭 · 주차 탭 이름 · 표시 열쇠가 같다',
  [['DG_ARCHIVE_TABS', 'DGA_KEEP_TABS'], ['DG_ARCHIVE_WEEK_TAB', 'DGA_WEEK_TAB'], ['DG_ARCHIVE_STAMP_KEY', 'DGA_STAMP_KEY'], ['DG_ARCHIVE_VIEW_KEY', 'DGA_VIEW_KEY']]
    .every(([a, b]) => list(web, a) && list(web, a) === list(src, b)), list(src, 'DGA_WEEK_TAB'));

// 가짜 Supabase — 표 두 개. JSON 으로 오가므로 Date 같은 것이 그대로 넘어가지 않는다. 한 번에 1000줄까지만 준다.
let runs, rowsDb, harm;
const rest = (url, o) => {
  const send = (code, data) => ({ getResponseCode: () => code, getContentText: () => (data === undefined ? '' : JSON.stringify(data)) });
  const u = new URL(url), q = u.searchParams, eq = (k) => q.get(k)?.replace(/^eq\./, ''), data = o.payload && JSON.parse(o.payload);
  if (u.pathname === '/auth/v1/user') return send(200, { app_metadata: { dg_admin: o.headers.Authorization === 'Bearer admin-token' } });
  if (harm?.sql) return send(404, { message: 'relation does not exist' });
  if (u.pathname === '/rest/v1/dg_archive_runs') {
    if (o.method === 'post') { const run = { id: randomUUID(), finished_at: null, tabs: {}, ...data }; runs.push(run); return send(201, [run]); }
    const hit = runs.filter(r => r.id === eq('id'));
    if (o.method === 'patch') { hit.forEach(r => Object.assign(r, data)); return send(204); }
    return send(200, hit);
  }
  const mine = (r) => r.run_id === eq('run_id') && r.tab === eq('tab');
  if (o.method === 'delete') { rowsDb = rowsDb.filter(r => !mine(r)); return send(204); }
  if (o.method === 'post') {
    if (data.length > 500 || data.some(d => rowsDb.some(r => r.run_id === d.run_id && r.tab === d.tab && r.row_no === d.row_no))) return send(409, {});
    if (harm?.twist) data[1].cells[0] = '다른 값';
    rowsDb.push(...(harm?.lose ? data.slice(0, -1) : data)); return send(201);
  }
  const all = rowsDb.filter(mine).sort((a, b) => a.row_no - b.row_no);
  return send(200, all.slice(+q.get('offset'), +q.get('offset') + Math.min(1000, +q.get('limit'))));
};
const cache = {};
const WORK_ID = /DG_SHEET_ID = "([^"]+)"/.exec(web)[1];
const gas = { SpreadsheetApp: { ...SHEET_ENUMS, flush: () => {},
    openById: (id) => { if (id === WORK_ID) return active; if (!books[id] || books[id].closed) throw new Error('권한 없음'); return books[id]; } }, Utilities, UrlFetchApp: { fetch: rest },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => ({ DG_SUPABASE_URL: 'https://db.test', DG_SUPABASE_SERVICE_KEY: 'k' })[k] ?? null }) },
  CacheService: { getScriptCache: () => ({ get: k => cache[k] ?? null, put: (k, v) => { cache[k] = v; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => {} }) }, Session: { getScriptTimeZone: () => 'America/New_York' },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) }, Logger: { log: () => {} }, ScriptApp: {},
  Date, JSON, Math, String, Number, Error, RegExp, Object, Array, encodeURIComponent };
vm.createContext(gas);
vm.runInContext(web, gas);
const call = (msg, token = 'admin-token') => JSON.parse(gas.doPost({ postData: { contents: JSON.stringify({ action: 'archive', token, ...msg }) } }).text);
const backup = () => {
  const s1 = call({ step: 'start' });
  if (!s1.success) return s1;
  for (const t of s1.tabs) { const r = call({ step: 'tab', run: s1.run, tab: t }); if (!r.success) return r; }
  return { ...s1, ...call({ step: 'finish', run: s1.run }) };
};

// 지어낸 이번 기수. 실제 시트의 꼴을 따른다 — 김밥 앞쪽 열은 옛 수식, 폼 응답 탭은 아래까지 수식이 깔려 있다
const GOOD = '=LET(현재_항목, H$5, 현재_날짜, H$6, IF(RIGHT(항목, 1) = "만", IF(현재_항목 = LEFT(항목, LEN(항목) - 1), 1, 0)))';
// '새 기수 시작' 뒤의 수식 (v8) — 날짜로 적은 신청('8/2만')도 읽는다
const BYDATE = '=LET(현재_항목, H$5, 현재_날짜, H$6, IF(RIGHT(항목, 1) = "만", IF(OR(현재_항목 = LEFT(항목, LEN(항목) - 1), TEXT(현재_날짜, "m/d") = LEFT(항목, LEN(항목) - 1)), 1, 0)))';
const OLDF = '=IF(현재_날짜=F$6, $E7, 0)';
const D3 = ['2026-12-20', '2026-12-27', '2027-01-03'];
const course = () => {
  const book = new Book('출석부', 'R'); active = book;
  const add = (name, values, fx = {}, notes = {}) => {
    const w = Math.max(...values.map(r => r.length));
    const v = values.map(r => [...r, ...Array(w - r.length).fill('')]), f = v.map(r => r.map(() => '')), n = v.map(r => r.map(() => ''));
    for (const [k, t] of Object.entries(fx)) { const [r, c] = k.split(','); f[r][c] = t; if (v[r][c] === '') v[r][c] = '수식값'; }
    for (const [k, t] of Object.entries(notes)) { const [r, c] = k.split(','); n[r][c] = t; }
    const s = new Sheet(book, name, v, { formulas: f, notes: n }); s.getDataRange = () => s.getRange(1, 1, s.getMaxRows(), s.getMaxColumns());
    book.sheets.push(s); return s;
  };
  const dates = D3.map(kst), who = ['가나1111', '다라2222', '마바3333'];
  add('출석부(DB)', [['DG-2026'], ['', '', '', '', '', '', '', '35강', '36강', '37강'], ['.note', '담당교역자', 'Team', 'ID', 'Tel', 'role', 'Age', ...dates],
    ['장기 결석', '', 'YF1', who[0], true, '조장', '', 'O', 'X', ''], ['', '', 'YF1', who[1], false, '', '', 'O', '과제', ''], ['', '', 'YM1', who[2], true, '조장', '', 'O', 'O', ''],
    ['', '', '', '', false, '', '', '', '', '']],
    Object.fromEntries([3, 4, 5].flatMap(r => [[`${r},1`, `=XLOOKUP(D${r + 1},x)`], [`${r},6`, `=AGE(D${r + 1})`]])), { '3,8': '독감', '6,9': '빈 칸의 노트' });
  add('DG신청', [['타임스탬프', '이메일', 'Team', 'ID', '김밥', '수량', '시작주차', '담당교역자'], ...who.map((id, i) => [new Date(Date.UTC(2026, 2, 1, 3, i)), 'a@test', '', id, '신청', 1, '3월,4월', i ? '' : '옛 담당']),
    ['', '', '', '', '신청', '', '', ''], ['', '', '', '', '', '', '', '']], Object.fromEntries([1, 2, 3, 4, 5].flatMap(r => [[`${r},2`, `=T(D${r + 1})`], ...(r > 1 ? [[`${r},7`, `=L${r + 1}`]] : [])])));
  add('과제제출', [['타임스탬프', 'Team', '아이디', '연락처', '성별', '몇 강인가요?', '어떤 과제인가요?'], ['', '', who[1], '0102', '', '36강', '과제'], ['', '', '', '', '', '36강', '과제'], ['', '', '', '', '', '', '']], { '1,1': '=T(C2)', '2,1': '=T(C3)', '3,1': '=T(C4)' });
  const people = who.map(id => ['', '', '', 'YF1', id, '', '', '']);
  add('김밥', [['', '', '', '합계', '', '', '', ''], [], [], [], ['', '', '', '', '', '35강', '36강', '37강'], ['1차(시작일)', '2차(시작일)', '수량', 'Team', 'ID', ...dates], ...people],
    Object.fromEntries([['0,5', '=SUM(F7:F9)'], ...[6, 7, 8].flatMap(r => [[`${r},5`, shiftRefs(OLDF, r - 6, 0)], [`${r},6`, shiftRefs(r === 6 ? OLDF : GOOD, r - 6, r === 6 ? 1 : -1)], [`${r},7`, GOOD]])]));
  add('하차', [[], ['', '', '', '35강', '36강', '37강'], ['.note', 'ID', 'Age', ...dates], ['이사', '사아4444', '', 'O', '', ''], ['', '자차5555', 30, 'X', '', ''], ['', '타파6666', '', 'O', '', '']], { '3,2': '=AGE(B4)', '5,2': '=AGE(B6)' });   // 나이가 손 값 · 수식으로 섞여 있다
  add('돌봄일정', [[], ['', '기수', '새가족 교육', '날짜', '창세기 DG', '비고', '돌봄'], ['', '53기', '1주', dates[0], '35강', '', ''], ['', '', '2주', dates[1], '36강', '장소 변경', who[2]]]);
  add('일정', [[], ['', '기수', '새가족 교육', '날짜'], ['', '53기', '1주', dates[0]]]);
  add('DG링크', [['Team', '링크'], ['YF1', 'https://t.me/+old']]);
  add('출석부(36강)', [['DG-2026', ''], ['.note', 'ID'], ['독감', who[0]]]);
  add('시트2', [['메모']]);
  const keep = new Book('보관용', 'K'.repeat(25)), view = new Book('보기용', 'V'.repeat(25));
  for (const b of [keep, view]) { b.sheets.push(new Sheet(b, '시트1', [['']])); books[b.id] = b; }
  runs = []; rowsDb = []; harm = null; answer = 'YES'; typed = null; onAsk = null; onSleep = null; alerts.length = 0; today('2027-01-04');
  for (const k of ['DG_CLEAR_STATE', 'DG_ARCHIVE_DATES']) delete props[k];
  props.DG_KEEP_TARGET = keep.id; setView(view.id);
  return { book, keep, view, at: (n) => book.getSheetByName(n) };
};
const shot = (b) => JSON.stringify(b.sheets.map(s => [s.name, s.values, s.formulas, s.notes]));
const last = () => alerts.at(-1)?.text || '';
const stamp = (b) => b.meta?.find(m => m.key === 'dg_archive_stamp');
const sheetUrl = (id) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const setView = (id) => { typed = sheetUrl(id); answer = 'NO'; ctx.dgaSetTarget(); typed = null; answer = 'YES'; alerts.length = 0; };   // 메뉴 '보기용 시트 지정'
const clear = (word = 'DG-2026') => { typed = word; const r = ctx.dgaClearCourse(); typed = null; return r; };

{
  const c = course(), before = shot(c.book);
  ok('백업: 관리자 토큰이 없으면 거절하고 아무것도 안 담는다', call({ step: 'start' }, 'guest').code === 'admin-required' && !runs.length);
  const res = backup();
  ok('백업: 여덟 탭과 주차 탭을 담고, 뺀 탭을 알린다', res.success && res.tabs === 9 && res.skipped.join() === '시트2' && !!runs[0].finished_at, JSON.stringify(res));
  ok('백업: 시트의 칸은 하나도 안 바뀐다', shot(c.book) === before);
  const line = (tab, n) => rowsDb.find(r => r.tab === tab && r.row_no === n);
  ok('백업: 줄 그대로 · 노트 · 체크박스 · 시트 시간대의 날짜',
    JSON.stringify(line('출석부(DB)', 4).cells.slice(2, 9)) === JSON.stringify(['YF1', '가나1111', true, '조장', '수식값', 'O', 'X']) && JSON.stringify(line('출석부(DB)', 4).notes) === '[[9,"독감"]]'
    && line('출석부(DB)', 3).cells[7] === '2026-12-20' && line('DG신청', 2).cells[0] === '2026-03-01 12:00:00', JSON.stringify([line('출석부(DB)', 3).cells[7], line('DG신청', 2).cells[0]]));
  ok('백업: 값이 없는 줄에 달린 노트도 담는다', JSON.stringify(line('출석부(DB)', 7)?.notes) === '[[10,"빈 칸의 노트"]]');
  const again = backup();
  ok('백업: 다시 하면 새 백업이 하나 더 생기고 표시는 하나다', again.success && runs.length === 2 && c.book.meta.filter(m => m.key === 'dg_archive_stamp').length === 1 && JSON.parse(stamp(c.book).value).run === runs[1].id);
}
{
  const c = course(), s1 = call({ step: 'start' });
  call({ step: 'tab', run: s1.run, tab: '김밥' });
  ok('백업: 빠진 탭이 있으면 끝 표시를 안 한다', /아직 담지 않은 탭/.test(call({ step: 'finish', run: s1.run }).message) && !stamp(c.book));
  ok('백업: 같은 탭을 또 담아도 줄이 겹치지 않는다', call({ step: 'tab', run: s1.run, tab: '김밥' }).success && rowsDb.filter(r => r.tab === '김밥').length === 6, rowsDb.filter(r => r.tab === '김밥').length);
  harm = { lose: true };
  let r = backup();
  ok('백업: DB 에 덜 들어가면 알아챈다', !r.success && /줄만 들어갔습니다/.test(r.message) && !stamp(c.book), r.message);
  harm = { twist: true }; r = backup();
  ok('백업: 한 칸이라도 다르게 들어가면 몇 행인지 말하고 멈춘다', !r.success && /\d+행이 DB 에 다르게/.test(r.message) && !/다른 값/.test(r.message) && !stamp(c.book), r.message);
  harm = { sql: true };
  ok('백업: 표가 없으면 무엇을 실행할지 알린다', /dg_archive\.sql/.test(backup().message));
  harm = null; c.at('DG신청').name = 'DG신청2';
  ok('백업: 있어야 할 탭이 없으면 멈춘다', /'DG신청' 탭이 없습니다/.test(backup().message));
  c.at('DG신청2').name = 'DG신청'; c.at('출석부(DB)').values[0][0] = '';
  ok('백업: 기수 표식이 없으면(이미 비운 시트) 안 한다', call({ step: 'start' }).code === 'no-cohort' && call({ step: 'tab', run: s1.run, tab: '김밥' }).code === 'no-cohort');
}
{
  const c = course(), big = c.at('과제제출');
  big.insertRowsAfter(4, 2300); for (let i = 4; i < 2304; i++) big.values[i][2] = '이름' + i;
  const res = backup();
  ok('백업: 1000줄이 넘는 탭도 다 담고 다 견준다', res.success && rowsDb.filter(r => r.tab === '과제제출').length === 2304, JSON.stringify(res));
}
{
  // 지난 주차의 결석 사유는 보기용에만 있다 (v39)
  const c = course(), put = (name, values, o) => c.view.sheets.push(new Sheet(c.view, name, values, o));
  put('1강 출석부_260329', [['.note', 'ID', kst('2026-03-29')], ['여행', '가나1111', 'X']]);
  put('결석자(9강)', [['.note', 'ID', '장소'], ['입원', '다라2222', '3층'], ['', '', '']], { hidden: true, notes: [['', '', ''], ['', '심방함', ''], ['', '', '']], formulas: [['', '', ''], ['', '', '=X'], ['', '', '']] });
  put('출석부(36강)', [['지난 사본', 'ID']]); put('DG링크', [['옛 링크']]); put('출석부(DB)_8월개편작업', [['옛 명단']]);
  const before = shot(c.view), res = backup(), rowsOf = (t) => rowsDb.filter(r => r.tab === t);
  ok('백업: 보기용의 지난 주차 탭도 담는다 — 손으로 복사한 이름 · 숨긴 탭까지', res.success && res.tabs === 11 && res.view === 2 && rowsOf('결석자(9강)').length === 2 && rowsOf('1강 출석부_260329')[1].cells.join() === '여행,가나1111,X', JSON.stringify(res));
  ok('백업: 보기용 탭도 값 · 셀 노트 · 날짜 그대로', rowsOf('결석자(9강)')[1].cells.join() === '입원,다라2222,3층' && JSON.stringify(rowsOf('결석자(9강)')[1].notes) === '[[2,"심방함"]]' && rowsOf('1강 출석부_260329')[0].cells[2] === '2026-03-29');
  ok('백업: 같은 이름이면 작업 시트 것을 담고, 주차 탭이 아닌 것은 안 담는다', rowsOf('출석부(36강)').length === 3 && !rowsDb.some(r => /지난 사본|옛 링크|옛 명단/.test(r.cells.join())) && rowsOf('DG링크')[1].cells[1] === 'https://t.me/+old');
  ok('백업: 보기용은 하나도 안 바뀐다', shot(c.view) === before && !c.view.meta);
  ok('백업: 비우기가 볼 지문에는 작업 시트의 탭만 있다', Object.keys(JSON.parse(stamp(c.book).value).tabs).length === 9 && runs[0].tabs['결석자(9강)'].view === true);
  ctx.dgaKeepAll(); clear();
  ok('백업: 보기용까지 담은 뒤에도 비우기가 열린다', c.at('출석부(DB)').values[0][0] === '' && /1\. 출석부\(DB\) 의 강의명/.test(last()), last());
}
{
  // 보기용을 못 읽으면 결석 사유가 빠진 백업이 된다. 시작도 하지 않아야 한다
  const c = course(), why = () => { const r = call({ step: 'start' }); return !r.success && !runs.length ? r.message : '시작했다'; };
  c.view.closed = true;
  ok('백업: 보기용을 못 열면 시작하지 않고 공유를 보라고 한다', /dev 계정이 '뷰어'/.test(why()), why());
  c.view.closed = false; const meta = c.book.meta; c.book.meta = [];
  ok('백업: 보기용을 지정하지 않았으면 그 메뉴를 알린다', /어느 것인지 모릅니다.*보기용 시트 지정/.test(why()), why());
  c.book.meta = meta; c.at('출석부(DB)').values[0][0] = 'DG-2027';
  ok('백업: 지난 기수 때 지정한 보기용이면 멈춘다', /DG-2026 때 지정한 것/.test(why()), why());
  setView(c.view.id);
  ok('보기용 지정: 다시 하면 그 기수 것으로 바뀌고 표시는 하나다', call({ step: 'start' }).success && c.book.meta.length === 1 && props.DG_ARCHIVE_TARGET === c.view.id);
  runs.length = 0; const s1 = call({ step: 'start' });
  for (const t of s1.tabs) call({ step: 'tab', run: s1.run, tab: t });
  c.view.sheets.push(new Sheet(c.view, '출석부(35강)', [['ID']]));
  ok('백업: 하는 동안 보기용에 주차 탭이 늘었으면 끝 표시를 안 한다', /담지 않은 탭.*출석부\(35강\)/.test(call({ step: 'finish', run: s1.run }).message) && !stamp(c.book));
  ok('백업: 목록에 없는 탭은 거절한다', [['시트2'], ['시트1'], ['출석부(99강)']].every(([t]) => /백업할 탭이 아닙니다/.test(call({ step: 'tab', run: s1.run, tab: t }).message)));
}
{
  const c = course(), set = (v) => { typed = v; alerts.length = 0; ctx.dgaSetKeep(); typed = null; return last(); };
  delete props.DG_KEEP_TARGET;
  c.book.id = 'R'.repeat(25); books[c.book.id] = c.book;
  ok('보관용 지정: 이 시트 자신 · 보기용 · 못 여는 주소는 거절', /지금 이 출석부/.test(set(sheetUrl(c.book.id))) && /보기용 시트의 주소/.test(set(sheetUrl(c.view.id))) && /열 수 없습니다/.test(set(sheetUrl('X'.repeat(25)))) && !props.DG_KEEP_TARGET);
  ctx.dgaKeepAll();
  ok('보관용 지정 전이면 먼저 하라고 한다', /'보관용 시트 지정' 을 먼저/.test(last()));
  ok('보관용 지정: 다른 시트면 기억한다', /보관용 시트: 보관용/.test(set(sheetUrl(c.keep.id))) && props.DG_KEEP_TARGET === c.keep.id);

  const before = shot(c.book), first = ctx.dgaKeepAll_(c.book, c.keep, Date.now() - 600000);
  ok('보관용: 시간이 다 되면 멈추고 한 번 더 누르라고 한다', first.made.length === 1 && first.rest === 8 && /한 번 더/.test(first.message));
  ctx.dgaKeepAll();
  const k = c.keep.getSheetByName('출석부(DB)');
  ok('보관용: 나머지를 이어서 넣는다 — 값 · 노트 그대로, 수식 없음', c.keep.sheets.length === 10 && c.keep.sheets.every(s => s.formulas.flat().every(f => !f)) && k.notes[3][8] === '독감' && k.values[3][6] === '수식값' && /이미 똑같이 들어 있는 탭 1개/.test(last()), last());
  ok('보관용: 이 시트는 그대로', shot(c.book) === before);
  c.at('하차').values[3][0] = '유학';
  ctx.dgaKeepAll();
  ok('보관용: 다시 누르면 바뀐 탭만 새로 넣는다', c.keep.sheets.length === 10 && c.keep.getSheetByName('하차').values[3][0] === '유학' && /넣은 탭 1개: 하차/.test(last()), last());
  k.values[0][0] = 'DG-2025';
  ctx.dgaKeepAll();
  ok('보관용: 다른 기수가 든 시트에는 섞지 않는다', /다른 기수\('DG-2025'\)/.test(last()));
}

// 비워도 되는 상태까지: 백업 → 보관
const ready = () => { const c = course(); backup(); ctx.dgaKeepAll(); alerts.length = 0; return c; };
{
  const refuse = (what, change, want, prep = ready) => {
    const c = prep(); change(c); const before = shot(c.book); clear();
    ok('비우기 거절: ' + what, want.test(last()) && shot(c.book) === before && !props.DG_CLEAR_STATE, last());
  };
  refuse('DB 백업을 안 했다', () => {}, /DB 백업이 없습니다/, () => { const c = course(); ctx.dgaKeepAll(); return c; });
  refuse('보관용에 안 넣었다', () => {}, /보관용에 없습니다/, () => { const c = course(); backup(); return c; });
  refuse('백업한 뒤 출석 한 칸이 바뀌었다', c => { c.at('출석부(DB)').values[4][9] = 'O'; }, /'출석부\(DB\)' — DB 백업 뒤에 바뀌었습니다/);
  refuse('백업한 뒤 셀 노트가 바뀌었다', c => { c.at('출석부(DB)').notes[4][8] = '출장'; }, /'출석부\(DB\)' — DB 백업 뒤에 바뀌었습니다/);
  refuse('백업한 뒤 폼 응답이 들어왔다', c => { c.at('DG신청').values[5][3] = '자차5555'; }, /'DG신청' — DB 백업 뒤에 바뀌었습니다/);
  refuse('보관용의 한 칸이 다르다 (주소만 알린다)', c => { c.keep.getSheetByName('과제제출').values[1][3] = '0999'; }, /'과제제출' — 보관용과 다릅니다: 값 1칸 \(D2\)/);
  refuse('보관용에 수식이 남아 있다', c => { c.keep.getSheetByName('하차').formulas[3][2] = '=X'; }, /'하차' — 보관용과 다릅니다: 보관용 탭에 수식이/);
  refuse('백업 뒤에 생긴 주차 탭이 있다', c => { const s = new Sheet(c.book, '출석부(37강)', [['ID']]); c.book.sheets.push(s); }, /'출석부\(37강\)' — DB 백업에 없습니다/);
  refuse('다른 기수의 백업이다', c => { c.at('출석부(DB)').values[0][0] = 'DG-2028'; }, /DB 백업이 없습니다/);

  const c = ready(), before = shot(c.book);
  ok('비우기: 취소하면 그대로', /취소/.test(clear(null)) && shot(c.book) === before);
  ok('비우기: 무엇을 몇 칸 비우는지 보여 준다', /DG-2026 를 비웁니다/.test(last()) && /· 출석부\(DB\) \d+칸/.test(last()) && /· 과제제출 \d+칸/.test(last()) && !/· 김밥|· DG링크/.test(last()), last());
  clear('네');
  ok('비우기: 표식을 그대로 안 적으면 안 비운다', /글자가 달라/.test(last()) && shot(c.book) === before);
  onAsk = () => { c.at('하차').values[3][0] = '방금 고침'; onAsk = null; };
  clear();
  ok('비우기: 창이 떠 있는 동안 바뀌었으면 안 비운다', /'하차' 이 방금 바뀌었습니다/.test(last()) && c.at('출석부(DB)').values[0][0] === 'DG-2026' && c.at('출석부(DB)').values[3][3] === '가나1111');
}
const cleared = (c) => {
  const v = (n) => c.at(n), db = v('출석부(DB)');
  return {
    roster: db.values.slice(3).every((r, i) => r.every((x, j) => db.formulas[i + 3][j] || x === '')) && db.formulas.flat().filter(Boolean).length === 6 && db.notes.flat().every(n => !n),
    head: db.values[1][7] === '35강' && +db.values[2][7] === +kst(D3[0]) && db.values[2][3] === 'ID',
    apply: JSON.stringify(v('DG신청').formulas.slice(1).map(r => [r[2], r[7]])) === JSON.stringify([2, 3, 4, 5, 6].map(n => [`=T(D${n})`, `=L${n}`])) && v('DG신청').values.slice(1).every(r => [0, 1, 3, 4, 5, 6].every(j => r[j] === '')) && v('DG신청').values[0][3] === 'ID',
    hw: JSON.stringify(v('과제제출').formulas.slice(1).map(r => r[1])) === JSON.stringify(['=T(C2)', '=T(C3)', '=T(C4)']) && v('과제제출').values.slice(1).every(r => [0, 2, 3, 4, 5, 6].every(j => r[j] === '')),
    out: v('하차').values.slice(3).map(r => r.join('')).join('|') === '수식값||수식값' && v('하차').formulas.map(r => r[2]).join('|') === '|||=AGE(B4)||=AGE(B6)' && v('하차').values[1][3] === '35강',
    care: v('돌봄일정').values[3].slice(0, 5).join('|') === ['', '', '2주', kst(D3[1]), '36강'].join('|') && v('돌봄일정').values[3].slice(5).join('') === '',
  };
};
const all = (o) => Object.values(o).every(Boolean);
{
  const c = ready(), others = () => JSON.stringify(['김밥', '일정', 'DG링크', '출석부(36강)', '시트2'].map(n => c.at(n)).map(s => [s.values, s.formulas, s.notes])), was = others();
  let atWait = null;
  onSleep = (ms) => { atWait = { ms, mark: c.at('출석부(DB)').values[0][0], id: c.at('출석부(DB)').values[3][3] }; };
  const kept = shot(c.keep);
  c.at('DG신청').ref = [2, 6]; c.at('과제제출').ref = [2, 4];
  clear();
  ok('비우기: 폼 응답 탭을 가리키던 범위가 줄어들지 않는다', [c.at('DG신청').ref, c.at('과제제출').ref].join(' ') === '2,6 2,4', [c.at('DG신청').ref, c.at('과제제출').ref].join(' '));
  ok('비우기: 표식부터 지우고, 돌던 동기화가 끝나길 기다린 뒤에 비운다', atWait?.mark === '' && atWait.id === '가나1111' && atWait.ms >= 30000, JSON.stringify(atWait));
  ok('비우기: 손으로 적은 칸과 노트만 비운다 — 머리글 · 날짜 · 수식 · 줄 수는 남는다', all(cleared(c)), JSON.stringify(cleared(c)));
  ok('비우기: 김밥 · 일정 · DG링크 · 주차 탭은 안 건드린다', others() === was);
  ok('비우기: 보관용은 그대로', shot(c.keep) === kept);
  ok('비우기: 다음에 할 일을 알린다', /1\. 출석부\(DB\) 의 강의명 · 날짜/.test(last()) && /3\. DG링크/.test(last()), last());
  ok('비운 뒤에는 백업이 거절된다 (빈 시트가 백업 표시를 덮지 않는다)', backup().code === 'no-cohort' && runs.length === 1);
  clear();
  ok('비우기: 다시 누르면 이미 비웠다고 한다', /이미 비웠습니다/.test(last()));

  // 새 기수 시작
  const db = c.at('출석부(DB)'), start = () => { alerts.length = 0; ctx.dgaStartCourse(); return alerts.map(a => a.text).join('\n'); };
  let t = start();
  ok('시작 거절: 날짜 · 명단 · 표식이 지난 기수 그대로 · 주차 탭이 남았다', /지난 기수 마지막 수업\(2027-01-03\)보다 뒤/.test(t) && /명단\(ID\)이 비어/.test(t) && /지난 기수와 같아집니다/.test(t) && /주차 탭이 남아 있습니다: 출석부\(36강\)/.test(t) && db.values[0][0] === '', t);
  const NEW = ['2027-02-14', '2027-02-21', '2027-02-28', '2027-03-07'];
  db.insertColumnsAfter(10, 1);
  NEW.forEach((d, i) => { db.values[1][7 + i] = (i + 1) + '강'; db.values[2][7 + i] = kst(d); });
  db.values[3][2] = 'YF1'; db.values[3][3] = '새별1234'; db.values[3][5] = '조장';
  db.values[4][2] = 'YF2'; db.values[4][3] = '새별1234'; db.values[5][3] = '숫자없음'; db.values[5][8] = 'O';
  c.book.deleteSheet(c.at('출석부(36강)'));
  t = start();
  ok('시작 거절: ID 중복 · ID 꼴 · 남은 출석 값 (줄 번호만 알린다)', /같은 ID 가 두 번 있습니다: 5행/.test(t) && /ID 가 '이름\+뒤 4자리' 가 아닙니다: 6행/.test(t) && /출석 값이 1칸/.test(t) && !/새별/.test(t) && db.values[0][0] === '', t);
  db.values[4][3] = '한솔5678'; db.values[5][3] = '가람9012'; db.values[5][8] = '';
  [db.values[2][8], db.values[2][9]] = [db.values[2][9], db.values[2][8]];
  ok('시작 거절: 날짜가 차례대로가 아니다', /날짜가 차례대로가 아닙니다/.test(start()));
  [db.values[2][8], db.values[2][9]] = [db.values[2][9], db.values[2][8]];
  answer = 'NO'; t = start();
  ok('시작: 아니요면 표식을 안 적는다', db.values[0][0] === '' && +c.at('김밥').values[5][5] === +kst(D3[0]));
  ok('시작: 조장 없는 조 · 조가 빈 사람 · 지난 기수 안내방 링크 · 늘어난 수업을 알린다', /조장이 없는 조: YF2/.test(t) && /조\(Team\)가 빈 사람: 6행/.test(t) && /DG링크 가 지난 기수 그대로/.test(t) && /1번 많습니다/.test(t) && /수업 4번 \(2027-02-14 ~ 2027-03-07\) · 2조 3명/.test(t), t);
  answer = 'YES'; c.at('DG링크').values[1][1] = 'https://t.me/+new'; t = start();
  ok('시작: 링크를 바꿨으면 그 경고는 없다', !/DG링크 가/.test(t));
  ok("시작: 'DG-2027' 표식을 적는다", db.values[0][0] === 'DG-2027' && !props.DG_CLEAR_STATE, t);
  const lunch = c.at('김밥'), out = c.at('하차');
  ok('시작: 김밥 · 하차 탭의 강의명 · 날짜가 출석부(DB) 와 같아진다 (늘어난 열까지)', [[lunch, 4, 5], [out, 1, 3]].every(([s, r, k]) => NEW.every((d, i) => s.values[r][k + i] === (i + 1) + '강' && +s.values[r + 1][k + i] === +kst(d))));
  ok('시작: 김밥의 모든 날짜 열이 새 수식이고 자기 열을 본다', [5, 6, 7, 8].every(k => [6, 7, 8].every(r => lunch.formulas[r][k] === shiftRefs(BYDATE, 0, k - 7))) && lunch.formulas[0][5] === '=SUM(F7:F9)', JSON.stringify(lunch.formulas.slice(6).map(r => r.slice(5))));
  ok('시작: 보기용을 새 기수 것으로 다시 지정하기 전에는 백업이 멈춘다', /DG-2026 때 지정한 것/.test(backup().message));
  setView(c.view.id);
  ok('시작: 새 기수로 다시 백업할 수 있다', backup().cohort === 'DG-2027');
  start();
  ok('시작: 두 번 누르면 막는다', /이미 표식이 있습니다/.test(last()));
}
{
  // 수업이 줄어든 기수 — 옛 날짜가 남으면 김밥이 지난 날짜로 들어간다
  const c = ready(); clear(); c.book.deleteSheet(c.at('출석부(36강)'));
  const db = c.at('출석부(DB)');
  ['2027-02-14', '2027-02-21'].forEach((d, i) => { db.values[1][7 + i] = (i + 1) + '강'; db.values[2][7 + i] = kst(d); }); db.values[1][9] = ''; db.values[2][9] = '';
  Object.assign(db.values[3], { 2: 'YF1', 3: '새별1234', 5: '조장' });
  ctx.dgaStartCourse();
  const l = c.at('김밥');
  ok('시작: 수업이 줄었으면 김밥 · 하차의 남는 옛 날짜를 지운다', db.values[0][0] === 'DG-2027' && l.values[5].slice(5).map(v => +v || '').join() === [+kst('2027-02-14'), +kst('2027-02-21'), ''].join() && c.at('하차').values[2][5] === '' && l.formulas[6][5] === shiftRefs(BYDATE, 0, -2), last());
}
{
  const c = ready();
  c.at('과제제출').locked = true;
  clear();
  ok('비우기: 중간에 막히면 어디까지 했는지 남긴다', /보호된 시트/.test(last()) && JSON.parse(props.DG_CLEAR_STATE).left[0] === '과제제출' && c.at('출석부(DB)').values[0][0] === '');
  ctx.dgaStartCourse();
  ok('비우기가 덜 끝났으면 시작할 수 없다', /비우기가 아직 안 끝났습니다/.test(last()));
  ctx.dgaCourseCheck();
  ok('점검: 남은 탭을 알린다', /기수 표식: 없음/.test(last()) && /남은 탭 과제제출, 하차, 돌봄일정/.test(last()), last());
  c.at('과제제출').locked = false;
  ctx.dgaClearCourse();
  ok('비우기: 다시 누르면 남은 탭부터 이어서 끝낸다', all(cleared(c)) && !JSON.parse(props.DG_CLEAR_STATE).left.length, JSON.stringify(cleared(c)));
}
{
  // 폼 응답 탭을 지우다가 줄까지 지우고 멈췄다 — 이어서 돌리면 줄 수 · 수식이 돌아온다
  const c = ready(), s = c.at('DG신청'), real = s.insertRowsAfter;
  s.insertRowsAfter = () => { throw new Error('시간 초과'); };
  clear();
  s.insertRowsAfter = real;
  ctx.dgaClearCourse();
  ok('비우기: 줄을 지운 뒤 멈췄어도 이어서 하면 온전하다', all(cleared(c)), JSON.stringify(cleared(c)));
}
{
  // 연습용 사본 — 파일 이름에 '연습'. DB 백업이 없어도 돌려 볼 수 있지만 보관용과는 같아야 한다
  const c = course(); c.book.name = '출석부 연습';
  clear();
  ok('연습: 보관용에 안 넣었으면 사본에서도 안 비운다', /보관용에 없습니다/.test(last()) && c.at('출석부(DB)').values[0][0] === 'DG-2026');
  ctx.dgaKeepAll(); clear();
  ok('연습: DB 백업 없이 비워 볼 수 있고, 안 봤다고 알린다', all(cleared(c)) && !runs.length && alerts.some(a => /연습용 사본이라 DB 백업은 보지 않고/.test(a.text)), last());
}
{
  const c = course(), before = shot(c.book);
  ctx.dgaCourseCheck();
  ok('점검: 처음엔 무엇이 빠졌는지', /기수 표식: DG-2026/.test(last()) && /DB 백업: 아직 없음/.test(last()));
  backup(); ctx.dgaKeepAll(); ctx.dgaCourseCheck();
  ok('점검: 비울 수 있으면 그렇다고 한다 · 아무것도 안 쓴다', /✅ 비울 수 있습니다/.test(last()) && shot(c.book) === before, last());
}

// '현장참석' 탭(v9 · 웹앱 v38) — 있으면 백업 · 보관 · 비우기 · 새 기수에 들어가고, 없으면 새 기수에 만든다. 두 스크립트가 만드는 탭이 같다
{
  const madeByWeb = (book) => {
    const db = book.getSheetByName('출석부(DB)');
    gas.DG_makeOnsiteTab_(book, db, 2, gas.DG_buildSessions(db.values[2], 'Asia/Seoul'));
    return book.getSheetByName('현장참석');
  };
  const face = (t) => JSON.stringify([t.values, t.formulas, t.fmt, t.frozenRows, t.frozenCols]);
  const a = course(), b = course();
  ctx.dgaMakeOnsite_(b.book);
  const w = madeByWeb(a.book), m = b.at('현장참석');
  ok('현장참석: 두 스크립트가 만드는 탭이 칸 · 서식까지 같다', face(w) === face(m) && m.values[0].slice(4).join() === '35강,36강,37강' && +m.values[1][4] === +kst(D3[0]) && m.fmt['2,2'] === '@' && m.fmt['2,3'] === '0', face(m).slice(0, 400));

  const c = course(), t = madeByWeb(c.book);
  Object.assign(t.values[2], ['가나1111', 'O1', 'C3', '수식값', 'C3', '', 'C3 예정']); t.formulas[2][3] = '=IF($A3="","",COUNTA(E3:3))'; t.notes[2][4] = '누르기 전 출석: X';
  const res = backup();
  ok('현장참석: 있으면 DB 백업과 보관용에 들어간다', res.success && res.tabs === 10 && rowsDb.some(r => r.tab === '현장참석' && r.cells[0] === '가나1111') && (ctx.dgaKeepAll(), c.keep.getSheetByName('현장참석')?.notes[2][4] === '누르기 전 출석: X'), JSON.stringify(res));
  clear();
  ok('현장참석: 비우면 기록 · 누르기 전 값 메모가 없어지고 머리글 · 횟수 수식은 남는다', t.values[2].every((x, i) => i === 3 || x === '') && t.formulas[2][3] && !t.notes.flat().some(Boolean) && t.values[1][2] === '현장조', JSON.stringify([t.values[2], t.notes[2]]));
  const start = (book) => {
    book.deleteSheet(book.getSheetByName('출석부(36강)'));
    const db = book.getSheetByName('출석부(DB)');
    ['2027-02-14', '2027-02-21'].forEach((d, i) => { db.values[1][7 + i] = (i + 1) + '강'; db.values[2][7 + i] = kst(d); }); db.values[1][9] = ''; db.values[2][9] = '';
    Object.assign(db.values[3], { 2: 'YF1', 3: '새별1234', 5: '조장' });
    ctx.dgaStartCourse();
    return book.getSheetByName('현장참석');
  };
  start(c.book);
  ok('현장참석: 새 기수를 시작하면 날짜 두 줄이 바뀌고 남는 옛 날짜는 지워진다', t.values[0].slice(4).join() === '1강,2강,' && t.values[1].slice(4).map(v => +v || '').join() === [+kst('2027-02-14'), +kst('2027-02-21'), ''].join() && t.values[1][0] === 'ID', JSON.stringify(t.values.slice(0, 2)));
  const d = ready(); clear();
  const born = start(d.book);
  ok('현장참석: 한 번도 안 썼으면 새 기수를 시작할 때 만든다', d.at('출석부(DB)').values[0][0] === 'DG-2027' && born?.values[1].slice(0, 4).join() === 'ID,Team,현장조,횟수' && +born.values[1][5] === +kst('2027-02-21'), last());
}

done();
