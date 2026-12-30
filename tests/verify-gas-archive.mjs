// 출석부 보관(dgArchive.gs) 검증 — 값만 옮기는가 · **똑같은 원본 탭만 지우는가**.
//
// 지우기는 되돌리기 어렵다. 보기용 사본과 한 칸이라도 다르거나, 노트가 다르거나, 남는 탭의
// 수식이 쓰거나, 끝까지 못 견줬으면 남아야 한다. '예' 를 누르기 전에는 하나도 지우지 않는다.
//
// 주차 사본 흐름: 출석부(DB) → 사본(메모 비움) → 메모 적기 → 필터 + 담당교역자 순 → 보기용으로 내보내기.
// 메모는 사본에만 있다 — 출석부(DB) 가 그 이름으로 나가 메모를 덮으면 안 되고, 출석부(DB) 에는 필터 · 정렬이
// 걸리면 안 된다 (행 순서가 앱의 조원 차례다). A2 를 과제소감문출석.gs 가 출석 열로 착각하지 않는지도 본다.
//
// 새 기수 준비 흐름: 준비 탭(명단 · 날짜 · 안내방) → DB 백업(doGet.js v39 — 작업 시트 + 보기용의 지난 주차 탭) → 기수 바꾸기
// (보관용 → 비우기 → 옮기기 → 표식 → 새 보기용). 두 프로젝트의 코드를 같은 가짜 시트 위에서 이어 돌린다 — 백업 표시(지문)를
// 한쪽이 적고 다른 쪽이 읽으므로, 따로 보면 어긋난 것을 못 본다. **어디서 끊겨도** 다시 누르면 같은 시트가 되는지도 본다.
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

// 쓰기 몇 번째에서 끊을까 (실행 시간 초과 흉내). 0 이면 안 끊는다.
// 진짜 시간 초과는 try 로 못 막는다 — 끊긴 뒤에는 시트에도 스크립트 속성에도 아무것도 못 쓴다.
let fuse = 0, writes = 0, dead = false;
const alive = () => { if (dead) throw new Error('시간 초과'); };
const burn = () => { alive(); writes++; if (fuse && --fuse === 0) { dead = true; alive(); } };
const who = (mail) => ({ getEmail: () => mail });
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
// 줄을 넣거나 빼면 구글은 같은 탭을 가리키는 수식의 줄 번호를 따라 옮긴다. 다른 탭('X'!A1)을 가리키는 것은 그대로다
const moveRefs = (f, move) => f.replace(/((?:'[^']*'|[\w가-힣]+)!)?\$?\b[A-Z]{1,2}\$?\d+(?::\$?[A-Z]{1,2}\$?\d+)?/g, (t, other) => (other ? t : t.replace(/(\$?[A-Z]{1,2}\$?)(\d+)/g, (_, col, row) => col + move(Number(row)))));
class Sheet {
  constructor(ss, name, values, { formulas, notes, hidden = false } = {}) {
    const blank = () => values.map(row => row.map(() => ''));
    Object.assign(this, { ss, name, values, formulas: formulas || blank(), notes: notes || blank(), fmt: {}, hidden, spill: {}, rules: {} });   // rules: { '줄,열': 데이터 확인 규칙 }
  }
  getName() { return this.name; }
  getParent() { return this.ss; }
  setName(n) { burn(); this.name = n; }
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
    burn();
    if (this.locked) throw new Error('보호된 시트');
    if (at - 1 + n > this.values.length) throw new Error('없는 줄');
    for (const t of [this.values, this.formulas, this.notes]) t.splice(at - 1, n);
    this.moved((x) => (x >= at + n ? x - n : x));
    if (this.ref) { const [a, b] = this.ref, gone = (x) => Math.max(0, Math.min(x, at + n) - at); this.ref = [a - gone(a), b - gone(b + 1)]; }
  }
  moved(move) { this.formulas.forEach(row => row.forEach((f, c) => { if (f) row[c] = moveRefs(f, move); })); }
  // ref = 다른 탭의 수식이 이 탭을 가리키는 줄 범위 [첫 줄, 끝 줄]. 구글처럼 범위 안에 넣으면 늘고, 지우면 준다
  insertRowsAfter(at, n) { burn(); if (this.ref) this.ref = this.ref.map(x => (x > at ? x + n : x)); for (const t of [this.values, this.formulas, this.notes]) t.splice(at, 0, ...Array.from({ length: n }, () => t[0].map(() => ''))); this.moved((x) => (x > at ? x + n : x)); }
  insertColumnsAfter(at, n) { burn(); for (const t of [this.values, this.formulas, this.notes]) t.forEach(row => row.splice(at, 0, ...Array(n).fill(''))); }
  getRange(r, c, nr = 1, nc = 1) {
    const sh = this;
    if (r < 1 || c < 1 || nr < 1 || nc < 1 || r - 1 + nr > sh.values.length || c - 1 + nc > sh.values[0].length) throw new Error(`범위 밖: ${sh.name} ${r},${c},${nr},${nc}`);
    const each = (fn) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(r - 1 + i, c - 1 + j, i, j); };
    // 고르기 목록에 없는 글자는 구글이 거절한다 (스크립트가 적어도)
    const obey = (R, C, v) => { const rule = sh.rules[`${R},${C}`]; if (rule?.list && v !== '' && !rule.list.includes(v)) throw new Error('데이터 확인 규칙 위반'); };
    const cut = (t) => t.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc));
    return {
      getValues: () => { if (nr > 10) sh.fullReads = (sh.fullReads || 0) + 1; return cut(sh.values); },
      getFormulas: () => { if (sh.unreadable) throw new Error('읽을 수 없음'); return cut(sh.formulas); },
      getNotes: () => cut(sh.notes),
      getValue: () => sh.values[r - 1][c - 1],
      setValue: (v) => { burn(); obey(r - 1, c - 1, v); sh.values[r - 1][c - 1] = typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v; sh.formulas[r - 1][c - 1] = ''; },
      getCell: (i, j) => sh.getRange(r + i - 1, c + j - 1),
      getDataValidation: () => sh.rules[`${r - 1},${c - 1}`] || null,
      getDataValidations: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => sh.rules[`${r - 1 + i},${c - 1 + j}`] || null)),
      setDataValidation: (rule) => each((R, C) => { sh.rules[`${R},${C}`] = rule; }),
      setDataValidations: (rules) => each((R, C, i, j) => { sh.rules[`${R},${C}`] = rules[i][j]; }),
      setNotes: (t) => { burn(); each((R, C, i, j) => { sh.notes[R][C] = t[i][j]; }); },
      setFormula: (t) => { burn(); sh.formulas[r - 1][c - 1] = t; sh.values[r - 1][c - 1] = '수식값'; },
      getFormula: () => sh.formulas[r - 1][c - 1],
      setNote: (t) => { sh.notes[r - 1][c - 1] = t; },
      setNumberFormat: (f) => each((R, C) => { sh.fmt[`${R},${C}`] = f; }),
      clearContent: () => { burn(); if (sh.locked) throw new Error('보호된 시트'); each((R, C) => { sh.values[R][C] = ''; sh.formulas[R][C] = ''; }); },
      clearNote: () => each((R, C) => { sh.notes[R][C] = ''; }),
      at: { sh, r, c, nr, nc },
      // 한 칸이면 받는 범위 전체에 채운다. 수식의 상대 참조는 옮긴 만큼 밀린다
      copyTo: (to, type) => { burn(); const d = to.at; for (let i = 0; i < d.nr; i++) for (let j = 0; j < d.nc; j++) {
        const R = r - 1 + (i % nr), C = c - 1 + (j % nc), R2 = d.r - 1 + i, C2 = d.c - 1 + j;
        if (type === 'NORMAL' || type === 'FORMAT') d.sh.fmt[`${R2},${C2}`] = '옮긴 서식';
        if (type === 'FORMAT') continue;
        if (type === 'NORMAL') d.sh.notes[R2][C2] = sh.notes[R][C];
        if (type === 'VALUES') { d.sh.values[R2][C2] = sh.values[R][C]; d.sh.formulas[R2][C2] = ''; continue; }
        d.sh.formulas[R2][C2] = shiftRefs(sh.formulas[R][C], R2 - R, C2 - C); d.sh.values[R2][C2] = sh.formulas[R][C] ? '수식값' : sh.values[R][C];
      } },
      createFilter: () => { if (sh.filter) throw new Error('이미 필터가 있다'); return (sh.filter = makeFilter(sh, r)); },
      setValues: (block) => burn() || block.forEach((row, i) => row.forEach((v, j) => {
        const R = r - 1 + i, C = c - 1 + j;
        obey(R, C, v);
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
    copy.spill = structuredClone(this.spill); copy.rules = { ...this.rules }; burn();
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
  deleteSheet(s) { burn(); if (s.locked) throw new Error('보호된 시트'); this.sheets = this.sheets.filter(x => x !== s); }
  getSpreadsheetTimeZone() { return this.tz || 'Asia/Seoul'; }
  setSpreadsheetTimeZone(z) { this.tz = z; }
  getSpreadsheetLocale() { return this.locale || 'ko_KR'; }
  setSpreadsheetLocale(l) { this.locale = l; }
  getUrl() { return 'https://docs.google.com/spreadsheets/d/' + this.id; }
  getOwner() { return who('owner@test'); }
  getViewers() { return (this.see || []).map(who); }
  getEditors() { return (this.edit || []).map(who); }
  addViewers(list) { this.see = [...(this.see || []), ...list]; }
  addEditors(list) { this.edit = [...(this.edit || []), ...list]; }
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
let triggers = 0, made = 0;                 // SpreadsheetApp.create 로 만든 파일 수
let active, answer = 'NO', onAsk = null, typed = null, onSleep = null;
const ui = {
  ButtonSet: { OK: 'OK', YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' }, Button: { YES: 'YES', NO: 'NO', OK: 'OK' },
  alert: (title, text, buttons) => {
    alerts.push({ title, text, buttons });
    if (buttons !== 'YES_NO') return 'OK';
    onAsk?.();
    return typeof answer === 'function' ? answer(text) : answer;
  },
  // typed 에 적어 둔 글자를 넣고 확인을 누른다. null 이면 취소. 배열이면 창마다 하나씩 쓴다
  prompt: (title, text) => {
    alerts.push({ title, text, buttons: 'PROMPT' });
    onAsk?.();
    const t = Array.isArray(typed) ? typed.shift() ?? null : typed;
    return { getSelectedButton: () => (t === null ? 'CANCEL' : 'OK'), getResponseText: () => t };
  },
  showModalDialog: (html, title) => { dialogs.push({ html: html.html, title }); },
  createMenu: () => { const m = { addItem: (t, fn) => { menu.push([t, fn]); return m; }, addSeparator: () => m, addToUi: () => {} }; return m; },
};
const Utilities = {
  formatDate, parseDate: (s, tz, f) => { if (tz !== 'Asia/Seoul' || f !== 'yyyy-MM-dd') throw new Error('시트의 시간대로 읽어야 한다'); return new Date(s + 'T00:00:00+09:00'); }, sleep: (ms) => onSleep?.(ms),
  DigestAlgorithm: { MD5: 'md5', SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
  computeDigest: (algo, text) => [...createHash(algo).update(String(text), 'utf8').digest()], base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
};
const SHEET_ENUMS = { CopyPasteType: { PASTE_FORMULA: 'FORMULA', PASTE_NORMAL: 'NORMAL', PASTE_VALUES: 'VALUES', PASTE_FORMAT: 'FORMAT' }, DataValidationCriteria: { VALUE_IN_LIST: 'LIST', CHECKBOX: 'BOX' }, DeveloperMetadataVisibility: { DOCUMENT: 'DOCUMENT', PROJECT: 'PROJECT' } };
const ctx = {
  Utilities,
  HtmlService: { createHtmlOutput: (html) => { const o = { html, setWidth: () => o, setHeight: () => o }; return o; } },
  SpreadsheetApp: { ...SHEET_ENUMS, getActive: () => active, flush: () => {}, getUi: () => ui,
    openById: (id) => { if (!books[id]) throw new Error('권한 없음'); return books[id]; },
    create: (name) => { const b = new Book(name, 'NEW' + String(++made).padStart(22, '0')); b.sheets.push(new Sheet(b, '시트1', [['']])); return (books[b.id] = b); },
    newFilterCriteria: () => ({ whenFormulaSatisfied: (f) => ({ build: () => f }) }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { alive(); props[k] = v; }, deleteProperty: (k) => { alive(); delete props[k]; } }) },
  ScriptApp: { getProjectTriggers: () => [], WeekDay: { SATURDAY: 'SATURDAY' }, newTrigger: () => { const t = { timeBased: () => t, onWeekDay: () => t, atHour: () => t, inTimezone: () => t, create: () => { triggers++; } }; return t; } }, Logger: { log: () => {} },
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

// ── 2-3. 과제소감문출석.gs — 진짜 출석 열을 찾는가 · 낸 날짜로 기수를 가리는가 ─────────
{
  const code = readFileSync(join(ROOT, 'scripts', 'gas', 'sheet-bound', '과제소감문출석.gs'), 'utf8');
  const hw = { SpreadsheetApp: { getActiveSpreadsheet: () => active, getUi: () => ui }, Utilities, String, Date, Math, RegExp };
  vm.createContext(hw);
  vm.runInContext(code, hw);
  const D = (d, time = '00:00:00') => new Date(`${d}T${time}+09:00`), HW = '과제+소감문';
  const setup = (rows, days = ['2027-11-28', '2027-12-05']) => {
    const book = new Book('출석부', 'R'); active = book;
    const pad = (a, n) => [...a, ...Array(n - a.length).fill('')];
    const db = new Sheet(book, '출석부(DB)', [
      pad(['DG-2027'], 18), [...pad(['35강'], 16), '34강', '35강'], [...pad(['.note'], 9), 'ID', ...Array(6).fill(''), ...days.map(d => (d ? D(d) : ''))],
      [...pad([''], 9), '가나1111', ...Array(6).fill(''), 'X', 'X'], [...pad([''], 9), '다라2222', ...Array(6).fill(''), 'O', 'x'], [...pad([''], 9), '마바3333', ...Array(6).fill(''), 'X', '◎'],
    ]);
    const form = new Sheet(book, '과제제출', [Array(7).fill('h'), ...rows.map(([when, id, lec, kind = HW]) => [when, '', id, '', '', lec, kind])]);
    book.sheets.push(db, form);
    const cells = () => db.values.slice(3).map(r => r[16] + r[17]).join(' ');
    // 구글이 넘기는 것과 같은 꼴 — 고친 범위
    const edit = (r, c, nr = 1, nc = 1, sheet = form) => hw.onEdit({ range: { getSheet: () => sheet, getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc } });
    return { db, form, cells, edit };
  };
  const day = (v) => (v instanceof Date ? formatDate(v, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') : v);

  let s = setup([[D('2027-12-05'), '가나 1111', '35강']]);
  hw.processAttendance(s.form, 2);
  ok("A2 가 '35강' 이어도 과제가 35강 칸에 들어간다", s.cells() === 'X과제 Ox X◎' && s.db.values[3][0] === '', s.cells());
  s = setup([[D('2027-12-05'), '가나 1111', '35강']]);
  hw.syncAllAttendance();
  ok("'전체 결석 일괄 동기화' 도 같다", s.cells() === 'X과제 Ox X◎' && s.db.values[3][0] === '', s.cells());

  // 같은 사람이 지난 기수(2026)에도 같은 강의를 냈다
  const mixed = [[D('2026-12-20', '19:30:00'), '가나1111', '35강'], [D('2026-12-13'), '마바3333', '34강'], [D('2027-12-06', '08:00:00'), '다라2222', '35강']];
  s = setup(mixed); alerts.length = 0;
  hw.syncAllAttendance();
  ok('과제: 지난 기수에 낸 같은 강의는 붙지 않고, 이번 기수 것만 붙는다', s.cells() === 'XX O과제 X◎', s.cells());
  ok('과제: 몇 건을 건너뛰었는지 알린다', /^1개의[\s\S]*지난 기수 때 낸 과제 2건은 건너뛰었습니다/.test(alerts.at(-1)?.title), alerts.at(-1)?.title);
  s = setup([mixed[0]]);
  hw.onFormSubmit({ range: { getSheet: () => s.form, getRow: () => 2 } });
  ok('과제: 폼으로 들어와도 같다 (뒤늦게 들어온 지난 기수 과제)', s.cells() === 'XX Ox X◎', s.cells());
  s = setup([[D('2027-12-04', '23:59:59'), '가나1111', '35강']]);
  hw.onFormSubmit({ range: { getSheet: () => s.form, getRow: () => 2 } });
  ok('과제: 폼으로 들어온 이번 기수 과제는 바로 붙는다', s.cells() === 'X과제 Ox X◎', s.cells());
  s = setup([[D('2027-11-14'), '가나1111', '35강'], [D('2027-11-06', '23:59:59'), '가나1111', '34강']]);
  hw.syncAllAttendance();
  ok('과제: 수업 3주 전 그날부터 이번 기수다 (하루 전은 아니다)', s.cells() === 'X과제 Ox X◎', s.cells());
  s = setup([['', '가나1111', '35강'], ['모름', '가나1111', '34강']]);
  hw.syncAllAttendance();
  ok('과제: 날짜를 모르면 지금 기수로 본다', s.cells() === '과제과제 Ox X◎', s.cells());
  s = setup([mixed[0]], ['', '']);
  hw.syncAllAttendance();
  ok('과제: 출석부에 수업 날짜가 없어도 멈추지 않는다', s.cells() === 'X과제 Ox X◎', s.cells());

  s = setup([[D('2027-12-05'), '마바3333', '35강'], [D('2027-12-05'), '다라2222', '34강']]);
  hw.syncAllAttendance();
  ok("과제: '◎' 와 'O' 는 덮지 않는다", s.cells() === 'XX Ox X◎', s.cells());

  // 손으로 넣은 줄의 날짜
  const now = formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd') + ' 00:00:00';
  s = setup([['', '가나1111', '35강'], [D('2027-12-05', '10:00:00'), '다라2222', '35강'], ['', '', ''], ['', '마바3333', '34강', '과제']], [now.slice(0, 10), now.slice(0, 10)]);
  s.edit(2, 1, 4, 7);
  ok('손 입력: 붙여넣은 줄 모두에 오늘 날짜가 적힌다 — 이미 있는 날짜 · 아이디 없는 줄은 그대로', [2, 3, 4, 5].map(r => day(s.form.values[r - 1][0])).join('|') === [now, '2027-12-05 10:00:00', '', now].join('|'), s.form.values.slice(1).map(r => day(r[0])).join(' | '));
  ok('손 입력: 붙여넣은 줄을 모두 반영한다 (첫 줄만이 아니다)', s.cells() === 'X과제 O과제 X◎', s.cells());
  const serial = (ymd) => new Date(Date.UTC(1899, 11, 30) + ymd * 864e5 - 9 * 3600e3);      // 날짜 형식인 칸에 260823 을 적으면 이렇게 온다 (2614년)
  s = setup([[270823, '가나1111', '35강'], [serial(271205), '가나1111', '35강'], ['20271206', '다라2222', '35강'], [46257, '마바3333', '34강'], [270231, '가나1111', '34강'], [823, '가나1111', '34강']]);
  s.edit(2, 1, 6, 1);
  ok("손 입력: '260823' 처럼 적은 것을 진짜 날짜로 고친다", s.form.values.slice(1, 5).map(r => day(r[0])).join('|') === ['2027-08-23', '2027-12-05', '2027-12-06', '2026-08-23'].map(d => d + ' 00:00:00').join('|'), s.form.values.slice(1).map(r => day(r[0])).join(' | '));
  ok('손 입력: 없는 날짜는 건드리지 않는다', s.form.values[5][0] === 270231 && s.form.values[6][0] === 823);
  ok('손 입력: 고친 날짜로 기수를 가린다 (8월에 낸 35강은 지난 기수)', s.cells() === '과제과제 O과제 X◎', s.cells());
  s = setup([['', '가나1111', '35강']]);
  s.edit(2, 1);
  ok('손 입력: A열만 지운 것은 다시 채우지 않는다', s.form.values[1][0] === '');
  s = setup([[D('2027-12-05'), '가나1111', '35강']]); writes = 0;
  s.edit(1, 1, 1, 7); s.edit(4, 1, 1, 7, s.db);
  ok('손 입력: 머리글 · 다른 탭을 고친 것에는 아무것도 안 한다', writes === 0 && s.cells() === 'XX Ox X◎', `${writes}번 씀`);
  s = setup([[D('2027-12-05'), '가나1111', '35강', '과제']]); writes = 0;
  s.edit(2, 1, 1, 7);
  ok("손 입력: '과제' 만 낸 것은 결석을 메우지 않는다 · 출석부를 읽지도 않는다", writes === 0 && !s.db.fullReads && s.cells() === 'XX Ox X◎', s.cells());

  // 시트와 동기화가 같은 숫자를 쓰는가 — 다르면 시트는 '과제' 인데 앱에는 제출이 없다
  const lead = (text) => /HOMEWORK_LEAD_DAYS = (\d+)/.exec(text)?.[1];
  const both = [code, readFileSync(join(ROOT, 'scripts', 'sync-sheet-to-db.mjs'), 'utf8')].map(lead);
  ok('과제: 시트 스크립트와 동기화의 기준 날수가 같다', both[0] === '21' && both[1] === '21', both.join(' · '));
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

// ── 5. DB 백업 (doGet.js) ───────────────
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
    Object.fromEntries([['0,5', '=SUM(F1:F2)'], ['0,6', '=SUM(G7:G9)'], ['0,7', '=SUM(H7:H9)'], ['1,7', '=COUNT(H7:H9)'], ...[6, 7, 8].flatMap(r => [[`${r},5`, shiftRefs(OLDF, r - 6, 0)], [`${r},6`, shiftRefs(r === 6 ? OLDF : GOOD, r - 6, r === 6 ? 1 : -1)], [`${r},7`, GOOD]])]));
  add('하차', [[], ['', '', '', '35강', '36강', '37강'], ['.note', 'ID', 'Age', ...dates], ['이사', '사아4444', '', 'O', '', ''], ['', '자차5555', 30, 'X', '', ''], ['', '타파6666', '', 'O', '', '']], { '3,2': '=AGE(B4)', '5,2': '=AGE(B6)' });   // 나이가 손 값 · 수식으로 섞여 있다
  add('돌봄일정', [[], ['', '기수', '새가족 교육', '날짜', '창세기 DG', '비고', '돌봄'], ['', '53기', '1주', dates[0], '35강', '', ''], ['', '', '2주', dates[1], '36강', '장소 변경', who[2]]]);
  add('일정', [[], ['', '기수', '새가족 교육', '날짜', '창세기 DG', '비고'], ['', '53기', '1주', dates[0], '34강', '수련회'], ['', '', '', dates[1], '35강', '']]);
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
  ok('백업: 같은 탭을 또 담아도 줄이 겹치지 않는다', call({ step: 'tab', run: s1.run, tab: '김밥' }).success && rowsDb.filter(r => r.tab === '김밥').length === 7, rowsDb.filter(r => r.tab === '김밥').length);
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
  ctx.dgaKeepAll_(c.book, c.keep, Date.now());
  ok('백업: 보기용까지 담은 뒤에도 비우기가 열린다', !ctx.dgaClearPlan_(c.book, c.keep, { cohort: 'DG-2026' }).stop.length);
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
// ── 6. 새 기수 준비 — 준비 탭 → 기수 바꾸기 (v13) ───────────────────────────
// 실제 출석부(DB) 처럼 수식 열이 여섯인 명단. 조 사이에 빈 줄이 있고, 한 줄은 장소 수식이 다르게 고쳐져 있다
const FX = {
  3: r => `=IF(TRIM(H${r})="","",LET(참조DB,'DB참조'!$A$1:$Z$1000,교구DB,'교구담당참조'!$A$1:$Z$100,TRIM(H${r})))`,
  4: r => (r === 5 ? '="손으로 고친 장소"' : `=LET(찾을팀,G${r},팀_범위,'DG링크'!$A$3:$A308,장소_범위,'DG링크'!$C$3:$C308,XLOOKUP(찾을팀,팀_범위,장소_범위))`),
  5: r => `=IF(H${r}="","",IF(G${r}=OFFSET(G${r},-1,0),OFFSET(F${r},-1,0)+1,1))`,
  10: r => `=IF(TRIM($H${r})="","",LET(참조DB,'DB참조'!$A$1:$Z$1000,성별열,MATCH("성별",헤더,0),INDEX(참조DB,$H${r},성별열)))`,
  11: r => `=IFERROR(LET(외부DB,IMPORTRANGE("x","DB!A:Z"),만나이열,MATCH("만나이",헤더,0),INDEX(외부DB,$H${r},만나이열)),"")`,
  13: r => `=IFERROR(LET(외부DB,IMPORTRANGE("x","DB!A:Z"),결혼열,MATCH("결혼상태",헤더,0),INDEX(외부DB,$H${r},결혼열)),"")`,
};
const HEADS = ['.note', 'Telegram', '안내문자', '담당교역자', 'Location', 'No.', 'Team', 'ID', 'Tel', 'role', 'Gen', 'Age', '연락처', '결혼'];
const NOW = [['YF1', '가나1111', '조장'], ['YF1', '다라2222', ''], null, ['YM1', '마바3333', '조장'], null, ['여2', '사아4444', '조장'], null, ['여10', '자차5555', '부조장'], ['여10', '카타6666', '조장'], null, ['O1', '파하7777', '']];
const put = (book, name, values, o = {}) => {
  const w = Math.max(...values.map(r => r.length)), s = new Sheet(book, name, values.map(r => [...r, ...Array(w - r.length).fill('')]), {});
  for (const [k, t] of Object.entries(o.fx || {})) { const [r, c] = k.split(','); s.formulas[r][c] = t; s.values[r][c] = '수식값'; }
  const old = book.sheets.findIndex(x => x.name === name);
  if (old === -1) book.sheets.push(s); else book.sheets[old] = s;
  return s;
};
const real = () => {
  const c = course(), dates = D3.map(kst), fx = {};
  for (let r = 3; r < 16; r++) for (const k of Object.keys(FX)) if (k !== '5' || NOW[r - 3]) fx[`${r},${k}`] = FX[k](r + 1);
  const db = put(c.book, '출석부(DB)', [['DG-2026'], ['36강', ...Array(13).fill(''), '35강', '36강', '37강'], [...HEADS, ...dates],
    ...Array.from({ length: 13 }, (_, i) => { const p = NOW[i], v = Array(17).fill(''); if (p) Object.assign(v, { 0: i ? '' : '장기 결석', 6: p[0], 7: p[1], 8: true, 9: p[2], 14: 'O', 15: 'X' }); return v; })], { fx });
  for (let r = 3; r < 16; r++) { db.rules[`${r},6`] = teamRule(['YF1', 'YM1', '여2', '여10', 'O1', '미배정']); if (NOW[r - 3]) db.rules[`${r},8`] = { getCriteriaType: () => 'BOX' }; }
  db.notes[3][15] = '독감';
  put(c.book, 'DG링크', [['안내방'], ['Team', 'Link', '모임장소', 'Location', 'Map'], ...['YF1', 'YM1', '여2', '여10', 'O1', '온라인DG 안내방'].map((t, i) => [t, 'https://t.me/+old' + i, i === 5 ? '' : i + '층', i < 2 ? '본당' + i : '', '']) ], { fx: { '2,4': '=THUMB(F3)' } });
  put(c.book, 'DB참조', [['이름', '성별', '만나이'], ...['가나1111', '다라2222', '마바3333', '사아4444', '자차5555', '카타6666', '파하7777', '새별 1234', '한솔5678'].map(n => [n, '여', 30])]);
  // 가짜 기수는 2026-12-20 에 시작한다. 그날부터 90일(2027-03-20) 뒤의 응답만 새 신청이다
  put(c.book, '신청 응답', [['타임스탬프', 'No.', '1. 아이디', '2. 연락처', '3. 생년월일'], [kst('2026-03-10'), 1, '옛날0000', '', ''], [kst('2027-03-28'), 2, '새별 1234', '', ''], [kst('2027-03-29'), 3, '(한솔)５678', '', ''], [kst('2027-03-29'), 4, '다라2222', '', ''], [kst('2027-03-30'), 5, '새별1234', '', '']]);
  const sheets = ['출석부(DB)', 'DG링크'].map(c.at);
  c.links = sheets[1]; c.db = sheets[0];
  setView(c.view.id);
  return c;
};
const teamRule = (list) => ({ list, getCriteriaType: () => 'LIST', getCriteriaValues: () => [list, true], copy: () => { let l = list; const b = { requireValueInList: (x) => { l = x; return b; }, build: () => teamRule(l) }; return b; } });
const prep = (...answers) => { typed = answers; alerts.length = 0; ctx.dgaPrep(); typed = null; return last(); };
const P = '2027-02-14';                                   // 새 기수의 첫 수업
const book = (c) => JSON.stringify(c.book.sheets.filter(s => !/^DG-/.test(s.name)).map(s => [s.name, s.values, s.formulas, s.notes]));
const idsOf = (sh, col = 7) => sh.values.slice(3).map(r => r[col]).join(' ').trimEnd().replace(/ {2,}/g, ' / ');

{
  const c = real(), before = book(c);
  ok('준비: 주일이 아니면 · 없는 날짜면 · 글자면 만들지 않는다', /2027-02-15 은 주일이 아닙니다/.test(prep('2027-02-15')) && /없는 날짜입니다/.test(prep('2027-02-30')) && /날짜로 읽지 못했습니다/.test(prep('이월')) && !c.at('DG-2027 준비'), last());
  ok('준비: 지금 기수 마지막 수업보다 앞이거나 같은 해면 멈춘다', /마지막 수업\(2027-01-03\)보다 뒤여야/.test(prep('2026-12-27')) && /이름이 지금과 같아집니다/.test((c.db.values[0][0] = 'DG-2027', prep(P))) && !c.at('DG-2027 준비'), last());
  c.db.values[0][0] = 'DG-2026';
  ok('준비: 쉬는 주가 기간 밖이면 멈춘다', /기간\(2027-02-14 ~ 2027-10-24\) 밖입니다: 2028-02-06/.test(prep(P, '2028-02-06')), last());
  ok('준비: 그만두면 아무것도 안 만든다', prep() === '새 기수의 첫 수업 날짜를 적으세요 (예: 2027-02-14).\n1강부터 37강까지 매 주일로 채웁니다. 나중에 다시 적을 수 있습니다.' && book(c) === before && c.book.sheets.every(s => !/^DG-/.test(s.name)), last());

  prep('2/14', '5/23, 9/12', '4'); if (!c.at('DG-2027 준비')) throw new Error(last());
  const p = c.at('DG-2027 준비'), l = c.at('DG-2027 링크'), w = p.values[1].slice(14).map((t, i) => t + ' ' + new Date(+p.values[2][14 + i] + 324e5).toISOString().slice(0, 10));
  ok('준비: 1강 ~ 37강이 매주 깔리고 쉬는 주는 자유교제', w.length === 39 && w[0] === '1강 2027-02-14' && w[13] === '14강 2027-05-16' && w[14] === '자유교제 2027-05-23' && w[15] === '15강 2027-05-30' && w[30] === '자유교제 2027-09-12' && w[38] === '37강 2027-11-07', w.join(' · '));
  ok('준비: 이번 기수의 탭은 하나도 안 바뀐다', book(c) === before);
  ok('준비: 사람 · 출석 · 노트는 비어 있고 머리글은 그대로', p.values.slice(3).every((r, i) => r.every((x, j) => x === '' || p.formulas[i + 3][j])) && !p.notes.flat().some(Boolean) && p.values[2].slice(0, 14).join() === HEADS.join() && p.values[1][0] === '');
  ok('준비: A1 이 표식으로 읽히지 않는다', p.values[0][0] === 'DG-2027 준비' && !/^DG[-\s]?\d{4}$/i.test(p.values[0][0]));
  const f = p.formulas[3];
  ok('준비 수식: 교적을 1,000번째 줄까지만 보던 것이 끝까지 본다', f[3].includes("'DB참조'!$A:$Z") && f[10].includes("'DB참조'!$A:$Z") && !/Z\$1000/.test(p.formulas.flat().join()) && f[3].includes("'교구담당참조'!$A$1:$Z$100"), f[3]);
  ok('준비 수식: 나이 · 결혼은 외부 파일 대신 DB참조에서', f[11] === f[10].split('성별').join('만나이') && f[13] === f[10].split('성별').join('결혼상태') && !/IMPORTRANGE/.test(p.formulas.flat().join()), f[11]);
  ok('준비 수식: 장소는 새 링크 탭에서 끝까지 (한 줄만 다르게 고친 것은 안 따른다)', f[4] === `=LET(찾을팀,G4,팀_범위,'DG-2027 링크'!$A$3:$A,장소_범위,'DG-2027 링크'!$C$3:$C,XLOOKUP(찾을팀,팀_범위,장소_범위))`, f[4]);
  ok('준비 수식: 모든 줄이 자기 줄을 본다', p.formulas.slice(3).every((r, i) => Object.keys(FX).every(k => r[k] === shiftRefs(f[k], i, 0))));
  ok('준비 링크: 안내방 주소만 비고 조 · 장소 · 그림 수식은 남는다', l.values.slice(2).every(r => r[1] === '') && l.values.slice(2).map(r => r[0] + r[2]).join() === 'YF10층,YM11층,여22층,여103층,O14층,온라인DG 안내방' && l.formulas[2][4] === '=THUMB(F3)' && l.values[1][1] === 'Link');

  ok('명단: 조장 · 부조장만 — 조 · 역할까지, 조 사이 빈 줄', /조장 · 부조장에서 5명/.test(prep('2')) && idsOf(p) === '가나1111 / 마바3333 / 사아4444 / 카타6666 자차5555' && p.values.slice(3, 11).map(r => r[6] + r[9]).join() === 'YF1조장,,YM1조장,,여2조장,,여10조장,여10부조장', idsOf(p) + last());
  prep('1');
  ok('명단: 신청 폼 — 지난 신청 기간의 응답은 빼고, 아이디를 고르게, 겹치면 한 번만', /신청 응답'에서 3명을 더했습니다/.test(last()) && /적어야 하는 분 3명/.test(last()) && idsOf(p) === '가나1111 / 마바3333 / 사아4444 / 카타6666 자차5555 / 새별1234 한솔5678 다라2222', idsOf(p) + last());
  const row = (id) => p.values.find(r => r[7] === id);
  row('한솔5678')[6] = 'YF1'; row('한솔5678')[0] = '새가족'; row('새별1234')[6] = '남6'; p.notes[p.values.indexOf(row('한솔5678'))][7] = '전화함';
  for (let r = 3; r < p.values.length; r++) p.rules[`${r},6`] = teamRule(['YF1', 'YM1', '여2', '여10', 'O1', '남6']);
  prep('3');
  ok('명단: 지금 명단 전부 — 있는 분은 두고 빈 조만 채운다. 적어 둔 메모 · 노트도 따라온다', /지금 명단에서 1명/.test(last()) && /6명은 그대로 두었습니다 \(1명은 비어 있던 조/.test(last())
    && idsOf(p) === '가나1111 한솔5678 다라2222 / 마바3333 / 새별1234 / 사아4444 / 카타6666 자차5555 / 파하7777' && row('한솔5678')[0] === '새가족' && p.notes[p.values.indexOf(row('한솔5678'))][7] === '전화함' && p.notes.flat().filter(Boolean).length === 1, idsOf(p) + last());
  ok('명단: 체크박스는 사람 줄에만, 줄마다 수식', p.values.slice(3).every((r, i) => !!p.rules[`${i + 3},8`] === !!r[7]) && p.formulas.slice(3).every((r, i) => Object.keys(FX).every(k => r[k] === shiftRefs(f[k], i, 0))));
  prep('4');
  ok('명단: 정리만 하면 그대로', idsOf(p) === '가나1111 한솔5678 다라2222 / 마바3333 / 새별1234 / 사아4444 / 카타6666 자차5555 / 파하7777' && /조별로 모았습니다/.test(last()));
  prep('5', '2/21', '');
  ok('준비: 첫 수업 날짜를 다시 적으면 날짜만 다시 깐다 (남는 옛 날짜는 지운다)', p.values[1].slice(14).join().replace(/,+$/, '') === Array.from({ length: 37 }, (_, i) => i + 1 + '강').join() && +p.values[2][14] === +kst('2027-02-21') && p.values[2][52] === '' && idsOf(p).startsWith('가나1111'), last());
  ok('준비: 모르는 번호면 알린다', /1 에서 5 까지/.test(prep('9')));
  c.book.deleteSheet(l); prep('4');
  ok('준비: 링크 탭을 지웠으면 다시 만든다', !!c.at('DG-2027 링크'));
  c.at('신청 응답').values.splice(2);
  c.at('신청 응답').formulas.splice(2);
  ok('명단: 새 응답이 없으면 어떤 탭을 찾는지 알린다', /2027-03-20 뒤에 들어온 신청 응답이 없습니다/.test(prep('1')) || /뒤에 들어온 신청 응답이 없습니다[\s\S]*생년월일/.test(last()), last());
  ok('준비: 이번 기수의 다른 탭은 끝까지 그대로', JSON.stringify(c.book.sheets.filter(s => !/^DG-|신청 응답/.test(s.name)).map(s => [s.name, s.values, s.formulas, s.notes])) === JSON.stringify(JSON.parse(before).filter(s => s[0] !== '신청 응답')));
}

// 준비를 마친 상태: 명단 전부 + 새 안내방 주소. first · rest 로 날짜를 고른다
const planned = (c, { first = P, rest = '5/23' } = {}) => {
  prep(first, rest, '3');
  c.p = c.at('DG-2027 준비'); c.l = c.at('DG-2027 링크');
  c.l.values.slice(2).forEach((r, i) => { r[1] = 'https://t.me/+new' + i; });
  alerts.length = 0;
  return c;
};
const check = () => { alerts.length = 0; ctx.dgaCourseCheck(); return last(); };
{
  const c = real(), before = shot(c.book);
  ok('확인: 처음엔 준비 탭부터 하라고 한다', /지금 기수: DG-2026/.test(check()) && /다음 할 일: '1\. 준비 탭 만들기/.test(last()) && shot(c.book) === before, last());
  planned(c); const b2 = shot(c.book);
  ok('확인: 다 되었으면 요약과 다음 할 일만 — 아무것도 안 쓴다', /새 기수: DG-2027 · 수업 37번 \(2027-02-14 ~ 2027-10-31\) · 쉬는 주 1번 \(5\/23\) · 5조 7명/.test(check()) && !/❌/.test(last()) && /'DB 에 백업' 을 누르세요/.test(last()) && shot(c.book) === b2, last());
  today('2027-01-02');
  ok('확인: 마지막 수업 전이면 그 뒤에 할 일을 알린다', /마지막 수업\(2027-01-03\) 뒤에/.test(check()), last());
  today('2027-01-04'); backup();
  ok('확인: 백업까지 했으면 바꾸라고 한다', /다음 할 일: '3\. 기수 바꾸기' 를 누르세요/.test(check()), last());
  c.db.values[3][15] = 'O';
  ok('확인: 백업 뒤에 바뀐 탭을 알린다', /뒤에 바뀐 탭이 있습니다: 출석부\(DB\)/.test(check()), last());
  const v = c.p.values, who2 = (id) => v.find(r => r[7] === id);
  who2('다라2222')[7] = '가나1111'; who2('마바3333')[7] = '숫자없음'; who2('파하7777')[7] = ''; who2('사아4444')[7] = '모르는9999'; who2('카타6666')[6] = '남9'; who2('자차5555')[6] = '';
  v[3][16] = 'O'; c.l.values[2][1] = ''; c.l.values[4][1] = 'https://t.me/+old2'; c.l.values[4][2] = '';
  const t = check();
  ok('확인: 고칠 것 — ID 꼴 · 겹침 · 빈 ID · 날짜 아래 값. 줄 번호만 알린다', /❌ 고칠 것/.test(t) && /ID 가 없는 줄: 14행/.test(t) && /4자리' 가 아닙니다: 7행/.test(t) && /두 번 있습니다: 5행/.test(t) && /날짜 아래에 값이 1칸/.test(t) && !/가나|모르는|자차/.test(t) && /❌ 를 고친 뒤/.test(t), t);
  ok('확인: 살필 것 — 조 없음 · 교적에 없음 · 조장 없음 · 안내방 · 장소', /조\(Team\)가 빈 분: 12행/.test(t) && /교적\(DB참조\)에 없는 ID[^\n]*: 9행/.test(t) && !/조장이 없는 조/.test(t) && /링크 탭에 없는 조 1개: 남9/.test(t) && /안내방 주소가 빈 조 1개: YF1/.test(t) && /장소가 빈 조 1개: 여2/.test(t) && /안내방 주소 그대로인 조 1개: 여2/.test(t), t);
  backup(); const b3 = shot(c.book); typed = 'DG-2026'; ctx.dgaSwitch(); typed = null;
  ok('바꾸기 거절: 고칠 것이 남았으면 아무것도 안 바꾼다', /아직 바꿀 수 없습니다/.test(last()) && shot(c.book) === b3 && !props.DG_CLEAR_STATE);
  const bad = (what, change, want) => { const x = planned(real()); change(x); ok('확인: ' + what, want.test(check()), last()); };
  bad('날짜 차례가 바뀌었다', x => { [x.p.values[2][15], x.p.values[2][16]] = [x.p.values[2][16], x.p.values[2][15]]; }, /차례대로가 아닙니다/);
  bad('주일이 아니다', x => { x.p.values[2][15] = kst('2027-02-22'); }, /주일이 아닌 날짜: 2027-02-22/);
  bad('강의명이 비었거나 겹친다', x => { x.p.values[1][15] = '1강'; x.p.values[1][16] = ''; }, /강의명이 비었거나 두 번[^\n]*2027-02-21 '1강', 2027-02-28 빈칸/);
  bad('열을 넣거나 뺐다', x => { x.p.values[2][1] = '메모2'; }, /머리글[^\n]*다릅니다/);
  bad('조장 없는 조', x => { x.p.values.find(r => r[7] === '마바3333')[9] = ''; }, /조장이 없는 조: YM1, O1/);
  bad('일정 탭의 머리글이 없으면 바꾸기 전에 알린다', x => { x.at('일정').values[1][4] = ''; }, /'일정' 의 위 10줄에서/);
}

// 백업 → 준비 → 바꾸기
const ready = (o) => { const c = real(); planned(c, o); backup(); alerts.length = 0; answer = 'YES'; return c; };
const go = (word = 'DG-2026') => { typed = word; const r = ctx.dgaSwitch(); typed = null; return r; };
const stopAt = (step) => { const was = ctx[step]; ctx[step] = () => { throw new Error('여기까지'); }; return () => { ctx[step] = was; }; };
{
  const refuse = (what, change, want, make = ready) => {
    const c = make(); change(c); const before = shot(c.book); go();
    ok('바꾸기 거절: ' + what, want.test(last()) && shot(c.book) === before && !props.DG_CLEAR_STATE, last());
  };
  refuse('준비 탭이 없다', () => {}, /준비 탭이 없습니다/, real);
  refuse('마지막 수업 전이다', () => today('2027-01-02'), /아직 안 지났습니다/);
  refuse('DB 백업을 안 했다', () => {}, /DB 백업이 없습니다/, () => planned(real()));
  refuse('다른 기수의 백업이다', c => { c.db.values[0][0] = 'DG-2025'; }, /DB 백업이 없습니다/);
  refuse('백업한 뒤 출석 한 칸이 바뀌었다', c => { c.db.values[4][15] = 'O'; }, /'출석부\(DB\)' — DB 백업 뒤에 바뀌었습니다/);
  refuse('백업한 뒤 셀 노트가 바뀌었다', c => { c.db.notes[4][15] = '출장'; }, /'출석부\(DB\)' — DB 백업 뒤에 바뀌었습니다/);
  refuse('백업한 뒤 폼 응답이 들어왔다', c => { c.at('DG신청').values[5][3] = '자차5555'; }, /'DG신청' — DB 백업 뒤에 바뀌었습니다/);
  refuse('덮어쓸 일정 · DG링크 가 바뀌었다', c => { c.at('일정').values[2][2] = '2주'; c.links.values[2][1] = 'x'; }, /'일정' — DB 백업 뒤에[\s\S]*'DG링크' — DB 백업 뒤에/);
  refuse('지울 주차 탭이 바뀌었다', c => { c.at('출석부(36강)').values[2][0] = '감기'; }, /'출석부\(36강\)' — DB 백업 뒤에/);
  refuse('백업 뒤에 생긴 주차 탭이 있다', c => { put(c.book, '출석부(37강)', [['ID']]); }, /'출석부\(37강\)' — DB 백업에 없습니다/);

  const c = ready(), before = shot(c.book);
  ok('바꾸기: 취소하면 그대로', /취소 — 바꾼 것이 없습니다/.test(go(null)) && shot(c.book) === before);
  ok('바꾸기: 무엇을 비우고 지우고 넣는지 보여 준다', /DG-2026 를 비우고 DG-2027 로/.test(last()) && /출석부\(DB\) \d+칸/.test(last()) && /지우는 주차 탭 1개: 출석부\(36강\)/.test(last()) && /5조 7명/.test(last()) && !/김밥 \d|DG링크 \d/.test(last()), last());
  go('네');
  ok('바꾸기: 표식을 그대로 안 적으면 안 바꾼다', /글자가 달라/.test(last()) && shot(c.book) === before);
  onAsk = () => { if (alerts.at(-1).buttons === 'PROMPT') { c.at('하차').values[3][0] = '방금 고침'; onAsk = null; } };
  go();
  ok('바꾸기: 창이 떠 있는 동안 바뀌었으면 안 바꾼다', /'하차' 이 방금 바뀌었습니다/.test(last()) && c.db.values[0][0] === 'DG-2026' && c.db.values[3][7] === '가나1111');
}
{
  // 보관용 — 없으면 새로 만들고, 있으면 이어 쓰고, 다른 기수가 들었으면 섞지 않는다
  const c = ready(), before = shot(c.book), start = made;
  delete props.DG_KEEP_TARGET;
  answer = 'NO'; go();
  ok('보관용: 만들지 묻는다 — 아니요면 아무것도 안 한다', /'DG-2026 보관용 \(비공개\)' 파일을 새로/.test(last()) && made === start && shot(c.book) === before);
  answer = 'YES'; go(null);
  const keep = books[props.DG_KEEP_TARGET], k = keep.getSheetByName('출석부(DB)');
  ok('보관용: 새 파일에 값 · 노트를 넣는다. 수식은 없고, 이 시트는 그대로', keep.name === 'DG-2026 보관용 (비공개)' && keep.tz === 'Asia/Seoul' && keep.sheets.length === 10 && keep.sheets.every(s => s.formulas.flat().every(f => !f)) && k.notes[3][15] === '독감' && k.values[3][3] === '수식값' && shot(c.book) === before, keep.names().join());
  go(null);
  ok('보관용: 다시 눌러도 파일이 늘지 않는다', made === start + 1 && keep.sheets.length === 10);
  k.values[4][0] = '누가 고침'; keep.getSheetByName('하차').formulas[3][2] = '=X';
  go(null);
  ok('보관용: 원본과 달라진 탭은 새로 넣는다', keep.getSheetByName('출석부(DB)').values[4][0] === '' && keep.sheets.every(s => s.formulas.flat().every(f => !f)));
  const plan = (edit) => { edit(); return ctx.dgaClearPlan_(c.book, keep, { cohort: 'DG-2026' }).stop.join('\n'); };
  ok('보관용: 한 칸이라도 다르면 비우지 않는다 (주소만 알린다)', /'과제제출' — 보관용과 다릅니다: 값 1칸 \(D2\)/.test(plan(() => { keep.getSheetByName('과제제출').values[1][3] = '0999'; })) && /'김밥' — 보관용에 없습니다/.test(plan(() => keep.deleteSheet(keep.getSheetByName('김밥')))));
  keep.getSheetByName('출석부(DB)').values[0][0] = 'DG-2025';
  go(null);
  ok('보관용: 다른 기수가 든 파일에는 섞지 않고 새로 만든다', made === start + 2 && props.DG_KEEP_TARGET !== keep.id && keep.getSheetByName('출석부(DB)').values[0][0] === 'DG-2025');
  const first = ctx.dgaKeepAll_(c.book, new Book('빈 파일', 'E'.repeat(25)), Date.now() - 600000);
  ok('보관용: 시간이 다 되면 멈추고 남은 탭을 알린다', first.made.length === 1 && first.rest === 8 && /남은 탭 8개/.test(first.message), JSON.stringify(first));
}
// 비우기만 떼어 본다 (넣기 전에 멈춘다)
{
  const c = ready(), others = () => JSON.stringify(['김밥', '일정', 'DG링크', '출석부(36강)', '시트2', 'DG-2027 준비', 'DG-2027 링크'].map(n => c.at(n)).map(s => [s.values, s.formulas, s.notes])), was = others(), v = c.at;
  const heads = JSON.stringify(c.db.values.slice(1, 3)), fx = JSON.stringify(c.db.formulas);
  let atWait = null;
  onSleep = (ms) => { atWait = { ms, mark: c.db.values[0][0], id: c.db.values[3][7] }; };
  v('DG신청').ref = [2, 6]; v('과제제출').ref = [2, 4];
  const back = stopAt('dgaStepFill_'); go(); back();
  ok('비우기: 표식부터 지우고, 돌던 동기화가 끝나길 기다린 뒤에 비운다', atWait?.mark === '' && atWait.id === '가나1111' && atWait.ms >= 30000, JSON.stringify(atWait));
  ok('비우기: 출석부(DB) 의 손으로 적은 칸과 노트만 비운다 — 머리글 · 날짜 · 수식 · 줄 수는 남는다', JSON.stringify(c.db.values.slice(1, 3)) === heads && JSON.stringify(c.db.formulas) === fx && c.db.values.slice(3).every((r, i) => r.every((x, j) => x === '' || c.db.formulas[i + 3][j])) && !c.db.notes.flat().some(Boolean), last());
  ok('비우기: 폼 응답 탭은 줄 수 · 수식을 되돌리고, 그 탭을 가리키던 범위도 그대로다', JSON.stringify(v('DG신청').formulas.slice(1).map(r => [r[2], r[7]])) === JSON.stringify([2, 3, 4, 5, 6].map(n => [`=T(D${n})`, `=L${n}`])) && JSON.stringify(v('과제제출').formulas.slice(1).map(r => r[1])) === JSON.stringify(['=T(C2)', '=T(C3)', '=T(C4)']) && v('과제제출').values.slice(1).every(r => [0, 2, 3, 4, 5, 6].every(j => r[j] === '')) && [v('DG신청').ref, v('과제제출').ref].join(' ') === '2,6 2,4');
  ok('비우기: 하차 · 돌봄일정은 사람 쪽만', v('하차').values.slice(3).map(r => r.join('')).join('|') === '수식값||수식값' && v('하차').values[1][3] === '35강' && v('돌봄일정').values[3].slice(0, 5).join('|') === ['', '', '2주', kst(D3[1]), '36강'].join('|') && v('돌봄일정').values[3].slice(5).join('') === '');
  ok('비우기: 그 밖의 탭과 준비 탭은 안 건드린다', others() === was);
  ok('비운 뒤에는 백업이 거절된다 (빈 시트가 백업 표시를 덮지 않는다)', backup().code === 'no-cohort' && runs.length === 1);
  ok('멈춘 동안: 확인이 남은 일을 알리고, 준비 · 쉬는 주는 막는다', /표식 없음/.test(check()) && /남은 일: 명단 · 안내방 넣기 → 날짜 맞추기/.test(last()) && /한 번 더 누르세요/.test(last()) && /중간에 멈춰 있습니다/.test(prep('4')) && (typed = '5/23', ctx.dgaRestWeek(), typed = null, /중간에 멈춰 있습니다/.test(last())), last());
  answer = 'NO'; ctx.dgaSwitch();
  ok('멈춘 동안: 이어서 할지 묻고, 아니요면 그대로', /DG-2026 → DG-2027 바꾸기가 중간에/.test(last()) && c.db.values[0][0] === '' && !!props.DG_CLEAR_STATE);
  answer = 'YES'; ctx.dgaSwitch();
  ok('멈춘 동안: 예면 이어서 끝낸다', c.db.values[0][0] === 'DG-2027' && !props.DG_CLEAR_STATE && !c.at('DG-2027 준비'), last());
}
// 끝까지
const NEWW = ctx.dgaPlanWeeks_(P, ['2027-05-23'], 37);
const weeksOn = (s, r, k) => s.values[r].slice(k).map((t, i) => t + ' ' + (s.values[r + 1][k + i] ? new Date(+s.values[r + 1][k + i] + 324e5).toISOString().slice(0, 10) : '')).join('|').replace(/[| ]+$/, '');
const WANT = NEWW.map(w => w.label + ' ' + w.date).join('|');
{
  const c = ready();
  c.view.see = ['a@test', 'b@test']; c.view.edit = ['c@test', 'owner@test'];
  c.db.ref = [4, 16];
  const books0 = made, t0 = triggers, links = JSON.stringify(c.l.values), who = idsOf(c.p), pf = c.p.formulas[3].slice();
  go();
  const db = c.db, L = c.at('DG링크'), lunch = c.at('김밥'), view = books[props.DG_ARCHIVE_TARGET];
  ok("바꾸기: 'DG-2027' 표식을 적고 준비 탭 · 주차 탭을 지운다", db.values[0][0] === 'DG-2027' && !props.DG_CLEAR_STATE && !c.book.names().some(n => /^DG-|출석부\(36강\)/.test(n)) && !!c.at('시트2') && !!c.at('신청 응답'), c.book.names().join() + last());
  ok('바꾸기: 명단이 준비한 그대로다 — 조 · 역할 · 빈 줄 · 체크박스', idsOf(db) === who && db.values[3][6] === 'YF1' && db.values[3][9] === '조장' && db.values.slice(3).every((r, i) => !!db.rules[`${i + 3},8`] === !!r[7] && !r[8]) && db.values.slice(3).every(r => r.slice(14).every(x => x === '')), idsOf(db));
  ok('바꾸기: 수식은 새것이고 장소는 다시 DG링크 에서 읽는다', Object.keys(FX).every(k => db.formulas.slice(3).every((r, i) => r[k] === shiftRefs(pf[k].replace("'DG-2027 링크'", "'DG링크'").replace("'DG-2027 링크'", "'DG링크'"), i, 0))) && !/IMPORTRANGE|1000/.test(db.formulas.flat().join()), db.formulas[3][4]);
  ok('바꾸기: 출석부(DB) 의 줄을 지우지 않는다 (가리키던 범위가 줄지 않는다)', db.ref[0] === 4 && db.ref[1] >= 16, db.ref.join());
  ok('바꾸기: DG링크 가 새 안내방 · 장소로 바뀐다 (그림 수식까지)', links.replace('미등록', '수식값') === JSON.stringify(L.values) && L.formulas[2][4] === '=THUMB(F3)');
  ok('바꾸기: 출석부(DB) · 김밥 · 하차 · 현장참석의 강의명 · 날짜가 같다', weeksOn(db, 1, 14) === WANT && weeksOn(lunch, 4, 5) === WANT && weeksOn(c.at('하차'), 1, 3) === WANT && weeksOn(c.at('현장참석'), 0, 4) === WANT, weeksOn(lunch, 4, 5));
  const body = lunch.formulas.slice(6, 6 + db.values.length - 3);
  ok('바꾸기: 김밥은 모든 날짜 열이 새 수식이고 자기 열을 본다 · 위쪽 합계도 모든 열이 같다 · 명단 줄 수만큼', body.length === db.values.length - 3 && body.every((r, i) => NEWW.every((_, k) => r[5 + k] === shiftRefs(BYDATE, i, k - 2))) && NEWW.every((_, k) => lunch.formulas[0][5 + k] === shiftRefs('=SUM(F7:F9)', 0, k) && lunch.formulas[1][5 + k] === shiftRefs('=COUNT(F7:F9)', 0, k)), JSON.stringify([lunch.formulas[0].slice(5, 9), body.at(-1)?.slice(5, 7), body.length, db.values.length]));
  for (const n of ['일정', '돌봄일정']) {
    const s = c.at(n), rows = s.values.slice(2).filter(r => r[3]);
    ok(`바꾸기: ${n} 의 날짜 · 강의명이 새 기수이고 새가족 칸은 비어 있다`, rows.map(r => r[4] + ' ' + new Date(+r[3] + 324e5).toISOString().slice(0, 10)).join('|') === WANT && s.values.slice(2).every(r => !r[1] && !r[2] && !r[5] && !r[6]) && s.values[1][2] === '새가족 교육', JSON.stringify(s.values[2]));
  }
  ok('바꾸기: 새 보기용을 만들어 지정하고 자동 내보내기를 켠다', made === books0 + 1 && view.name === 'DG-2027 출석부 (보기용)' && triggers === t0 + 1 && JSON.parse(c.book.meta.find(m => m.key === 'dg_archive_view').value).cohort === 'DG-2027' && JSON.parse(props.DG_ARCHIVE_DATES).length === 38);
  ok('바꾸기: 예라고 하면 지난 보기용을 보던 분들을 같은 권한으로 넣는다 (주인은 뺀다 · 주소는 안 보인다)', view.see.join() === 'a@test,b@test' && view.edit.join() === 'c@test' && !alerts.some(a => /@test/.test(a.text)) && alerts.some(a => /보기 2명 · 편집 1명/.test(a.text)));
  ok('바꾸기: 이어서 할 일을 알린다', /'DG-2027' 로 바꿨습니다/.test(last()) && /시트에서 지금 가져오기/.test(last()) && /dev 계정을 '뷰어'/.test(last()) && /새가족 교육/.test(last()) && last().includes(view.getUrl()), last());
  ok('바꾸기: 새 기수로 다시 백업할 수 있다', backup().cohort === 'DG-2027');
  ok('첫 수업 전의 자동 내보내기는 조용히 넘어간다', ctx.dgaArchiveWeekly() === '아직 첫 수업 전입니다.');
  go();
  ok('바꾸기: 끝난 뒤 다시 누르면 준비 탭부터 하라고 한다', /준비 탭이 없습니다/.test(last()) && db.values[0][0] === 'DG-2027');
}
{
  const c = ready(); c.view.see = ['a@test'];
  answer = (text) => (/보던 분들/.test(text) ? 'NO' : 'YES');
  go(); answer = 'YES';
  ok('바꾸기: 아니요면 아무도 넣지 않는다', !books[props.DG_ARCHIVE_TARGET].see && c.db.values[0][0] === 'DG-2027');
}
{
  // 수업이 줄고 사람이 늘어난 기수 · 새로 생긴 조. 실제처럼 줄이 모자라면 안쪽에 넣는다
  const c = real(); planned(c, { rest: '' });
  const p = c.p;
  for (const s of [c.db, p, c.at('김밥'), c.at('하차'), c.at('일정'), c.at('돌봄일정')]) s.big = s.values.length;
  Object.keys(p.rules).filter(k => k.endsWith(',6')).forEach(k => { p.rules[k] = null; });
  for (let i = 0; i < 30; i++) { const r = p.values.findIndex((x, k) => k > 3 && !x[7] && !x[6]); p.values[r][6] = i % 2 ? '남6' : '남10'; p.values[r][7] = '새' + '가나다라마바사아자차'[i % 10] + (3000 + i); if (i < 2) p.values[r][9] = '조장'; }
  for (let k = 16; k < p.values[1].length; k++) { p.values[1][k] = ''; p.values[2][k] = ''; }
  c.db.ref = [4, 16]; backup(); go();
  const db = c.db, lunch = c.at('김밥');
  ok('바꾸기: 줄이 모자라면 안쪽에 넣고 새 조를 고르기 목록에 더한다', db.values[0][0] === 'DG-2027' && db.values.slice(3).filter(r => r[7]).length === 37 && db.ref[1] > 16 && db.rules['3,6'].list.includes('남6') && idsOf(db, 6).split(' / ').map(t => t.split(' ')[0]).join() === 'YF1,YM1,남6,남10,여2,여10,O1', last() + idsOf(db, 6));
  ok('바꾸기: 수업이 줄면 남는 옛 날짜와 김밥 수식을 지운다', weeksOn(db, 1, 14) === '1강 2027-02-14|2강 2027-02-21' && weeksOn(lunch, 4, 5) === '1강 2027-02-14|2강 2027-02-21' && lunch.formulas.every(r => !r[7]) && lunch.formulas[6][5] === shiftRefs(BYDATE, 0, -2) && c.at('하차').values[2][5] === '');
}
{
  // 어디서 끊겨도 다시 누르면 같은 시트가 된다 — 쓰기 하나하나에서 끊어 본다
  const run = (cutAt) => {
    const c = ready(); made = 1000; delete props.DG_KEEP_TARGET;
    writes = 0; fuse = cutAt; go(); const cut = dead, n = writes; fuse = 0; dead = false;
    let tries = 0; while ((!c.db.values[0][0].endsWith('2027') || props.DG_CLEAR_STATE) && tries++ < 3) go();
    return { n, cut, tries, same: JSON.stringify(c.book.sheets.map(s => [s.name, s.values, s.formulas, s.notes])), files: made - 1000, keep: books[props.DG_KEEP_TARGET]?.names().filter(x => !/의 사본$/.test(x)).join(), left: props.DG_CLEAR_STATE };
  };
  const whole = run(0), off = [];
  for (let k = 1; k <= whole.n; k++) { const r = run(k); if (r.same !== whole.same || r.left || r.files > 2 || r.keep !== whole.keep) off.push(`${k}(${r.tries}번·파일${r.files})`); }
  ok(`이어 하기: 쓰기 ${whole.n}곳 어디서 끊겨도 다시 누르면 같은 결과 · 파일은 둘뿐`, whole.n > 60 && !off.length, off.slice(0, 12).join(' '));
}
{
  // 시간이 다 되면 단계 사이에서 멈춘다
  const c = ready(), real0 = ctx.dgaStepClear_;
  ctx.dgaStepClear_ = (ss, state, save) => real0(ss, state, save, 0);
  go();
  ok('시간이 다 되면 멈추고 남은 일을 알린다', /⏸ 실행 시간이 다 되어/.test(last()) && /남은 일: 지난 기수 비우기 →/.test(last()) && JSON.parse(props.DG_CLEAR_STATE).left.length > 0, last());
  ctx.dgaStepClear_ = real0; go();
  ok('다시 누르면 끝난다', c.db.values[0][0] === 'DG-2027');
}
{
  // 넣은 뒤에 누가 고쳤으면 표식을 적지 않는다
  const c = ready(), back = stopAt('dgaStepMark_'); go(); back();
  c.db.values[3][7] = '누가고침9999'; go();
  ok('표식 거절: 준비한 것과 다르면 안 적는다 (이름은 안 보인다)', c.db.values[0][0] === '' && /새 표식을 적지 않았습니다/.test(last()) && /명단 1칸/.test(last()) && !/누가고침/.test(last()), last());
  go();
  ok('다시 누르면 넣기부터 다시 해서 끝낸다', c.db.values[0][0] === 'DG-2027' && c.db.values[3][7] === '가나1111', last());
  // 새 표식을 적은 순간 끊겼다 — 앱은 벌써 새 기수로 읽고, 그새 출석이 적힐 수 있다
  const d = ready(), mark = ctx.dgaStepMark_;
  ctx.dgaStepMark_ = (...a) => { mark(...a); throw new Error('여기까지'); }; go(); ctx.dgaStepMark_ = mark;
  d.db.values[3][14] = 'O'; go();
  ok('표식을 적은 뒤에 멈췄으면 그새 적힌 출석을 건드리지 않는다', d.db.values[3][14] === 'O' && !props.DG_CLEAR_STATE && !d.at('DG-2027 준비'), last());
}
{
  // 연습용 사본 — 파일 이름에 '연습'. DB 백업이 없어도, 마지막 수업 전에도 돌려 볼 수 있다. 남의 권한 · 자동 내보내기는 안 건드린다
  const c = planned(real()); c.book.name = '출석부 연습'; delete props.DG_KEEP_TARGET; delete props.DG_ARCHIVE_TARGET; today('2026-12-29'); c.view.see = ['a@test'];
  const t0 = triggers; let slept = false; onSleep = () => { slept = true; };
  go();
  ok('연습: DB 백업 · 마지막 수업 전이어도 끝까지 돌고, 파일 이름에 연습이 붙는다', c.db.values[0][0] === 'DG-2027' && !runs.length && books[props.DG_KEEP_TARGET].name === '연습 DG-2026 보관용 (비공개)' && books[props.DG_ARCHIVE_TARGET].name === '연습 DG-2027 출석부 (보기용)' && alerts.some(a => /연습용 사본이라 DB 백업은 보지 않고/.test(a.text)), last());
  ok('연습: 자동 내보내기를 안 켜고, 아무도 안 넣고, 기다리지 않는다', triggers === t0 && !books[props.DG_ARCHIVE_TARGET].see && !slept && /이 사본과 이름이 '연습'/.test(last()));
}

// ── 7. 쉬는 주 넣기 · 빼기 ────────────────────────────────────────────────
{
  // 새 기수 6주가 지난 때: 3월 28일까지 출석이 있다
  const c = ready(); go(); today('2027-04-01'); const db = c.db;
  db.values[3][14] = 'O'; db.values[4][19] = 'X'; c.at('일정').values[2][2] = '1주'; c.at('돌봄일정').values[12][6] = '가나1111';
  const rest = (d) => { typed = d; alerts.length = 0; ctx.dgaRestWeek(); typed = null; return last(); };
  const face = () => shot(c.book), first = face();
  answer = 'NO'; rest('4/18');
  ok('쉬는 주: 무엇이 바뀌는지 보여 주고, 아니요면 그대로', /쉬는 주를 넣습니다: 2027-04-18 10강 → 자유교제\n/.test(last()) && /2027-10-31 → 2027-11-07/.test(last()) && /김밥 · 하차 · 현장참석 · 출석부\(DB\) · 일정 · 돌봄일정/.test(last()) && face() === first, last());
  answer = 'YES'; rest('4/18');
  const want = ctx.dgaPlanWeeks_(P, ['2027-04-18', '2027-05-23'], 37).map(x => x.label + ' ' + x.date).join('|');      // 처음부터 두 주를 쉬기로 한 것과 같다
  const all4 = (x) => [weeksOn(db, 1, 14), weeksOn(c.at('김밥'), 4, 5), weeksOn(c.at('하차'), 1, 3), weeksOn(c.at('현장참석'), 0, 4)].every(t => t === x);
  ok('쉬는 주: 그날이 자유교제가 되고 뒤의 강의가 한 주씩 밀린다. 5/23 의 쉬는 주는 안 밀린다 (네 탭 모두)', want.includes('자유교제 2027-05-23|') && want.includes('9강 2027-04-11|자유교제 2027-04-18|10강 2027-04-25') && want.endsWith('37강 2027-11-07') && all4(want), weeksOn(c.at('현장참석'), 0, 4));
  ok('쉬는 주: 새로 생긴 김밥 열에도 수식이 있고, 앞의 출석은 그대로', c.at('김밥').formulas[6][43] === shiftRefs(BYDATE, 0, 36) && c.at('김밥').formulas[0][43] === shiftRefs('=SUM(F7:F9)', 0, 38) && db.values[3][14] === 'O' && db.values[4][19] === 'X', c.at('김밥').formulas[6][43]);
  const s = c.at('일정').values.slice(2).filter(r => r[3]), g = c.at('돌봄일정').values;
  ok('쉬는 주: 일정 · 돌봄일정은 강의명만 밀리고 새가족 · 돌봄은 날짜에 남는다', s.map(r => r[4] + ' ' + new Date(+r[3] + 324e5).toISOString().slice(0, 10)).join('|') === want && s[0][2] === '1주' && g[12][6] === '가나1111' && +g[12][3] === +kst('2027-04-25'), JSON.stringify(g[12]));
  rest('4/18');
  ok('쉬는 주: 같은 날을 다시 적으면 빼고, 처음과 똑같아진다', /쉬는 주를 뺍니다: 2027-04-18 자유교제 → 10강\n/.test(alerts.at(-2).text) && all4(WANT) && JSON.stringify(JSON.parse(face()).map(([n, v, f]) => [n, v.map(r => r.join('\t').trimEnd()).join('\n').trimEnd(), f.flat().filter(Boolean).join()])) === JSON.stringify(JSON.parse(first).map(([n, v, f]) => [n, v.map(r => r.join('\t').trimEnd()).join('\n').trimEnd(), f.flat().filter(Boolean).join()])), last());
  const b2 = face();
  ok('쉬는 주: 이미 지난 날 · 수업이 없는 날은 거절한다', /앞으로의 수업 날짜에 없습니다/.test(rest('3/7')) && /없습니다/.test(rest('4/19')) && /읽지 못했습니다/.test(rest('다음주')) && face() === b2, last());
  c.at('현장참석').values[2][14] = 'C3 예정';
  ok('쉬는 주: 그 뒤로 적은 것이 있으면 어느 탭인지 알리고 멈춘다', /이미 적은 값이 있어 옮기지 않았습니다: 현장참석 1칸/.test(rest('4/18')) && weeksOn(db, 1, 14) === WANT, last());
  c.at('현장참석').values[2][14] = ''; c.at('하차').values[1][8] = '딴 이름';
  ok('쉬는 주: 탭의 날짜가 이미 어긋나 있으면 덮지 않는다', /'하차' 탭의 날짜가 출석부\(DB\) 와 다릅니다/.test(rest('4/18')));
  c.at('하차').values[1][8] = '6강';
  // 중간에 끊겨도 다시 누르면 끝난다
  let bad = 0; const start = face();
  writes = 0; rest('4/18'); const n = writes, goal = face(); rest('4/18');
  for (let k = 1; k <= n; k++) {
    fuse = k; rest('4/18'); fuse = 0; dead = false;
    if (weeksOn(db, 1, 14) !== want) rest('4/18');
    if (!all4(want)) bad++;
    rest('4/18'); if (!all4(WANT)) bad++;
  }
  ok(`쉬는 주: 쓰기 ${n}곳 어디서 끊겨도 다시 누르면 맞는다`, n > 10 && !bad, bad);

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), tail = ctx.dgaPlanWeeks_(P, ['2027-05-23'], 15);        // 쉬는 주가 마지막 강의 바로 앞이다
  ok('쉬는 주: 마지막 강의 바로 앞이 쉬는 주여도 넣었다 빼면 처음과 같다', tail.length === 16 && [0, 5, 13, 15].every(i => same(ctx.dgaShiftWeeks_(ctx.dgaShiftWeeks_(tail, i, false), i, true), tail)) && ctx.dgaShiftWeeks_(tail, 5, false).filter(x => x.label === '자유교제').map(x => x.date).join() === '2027-03-21,2027-05-23');

  prep('2028-02-13', '', '4');
  rest('5/28');
  ok('쉬는 주: 준비 탭에만 있는 날짜면 준비 탭만 고친다', weeksOn(c.at('DG-2028 준비'), 1, 14).includes('15강 2028-05-21|자유교제 2028-05-28|16강 2028-06-04') && weeksOn(db, 1, 14) === WANT && /고치는 탭: DG-2028 준비\n/.test(alerts.at(-2).text), last());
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

  const c = real(), t = madeByWeb(c.book);
  Object.assign(t.values[2], ['가나1111', 'O1', 'C3', '수식값', 'C3', '', 'C3 예정']); t.formulas[2][3] = '=IF($A3="","",COUNTA(E3:3))'; t.notes[2][4] = '누르기 전 출석: X';
  planned(c, { rest: '' });
  const res = backup(), back = stopAt('dgaStepFill_');
  go(); back();
  ok('현장참석: 있으면 DB 백업과 보관용에 들어간다', res.success && res.tabs === 10 && rowsDb.some(r => r.tab === '현장참석' && r.cells[0] === '가나1111') && c.keep.getSheetByName('현장참석')?.notes[2][4] === '누르기 전 출석: X', JSON.stringify(res));
  ok('현장참석: 비우면 기록 · 누르기 전 값 메모가 없어지고 머리글 · 횟수 수식은 남는다', t.values[2].every((x, i) => i === 3 || x === '') && t.formulas[2][3] && !t.notes.flat().some(Boolean) && t.values[1][2] === '현장조', JSON.stringify([t.values[2], t.notes[2]]));
  go();
  ok('현장참석: 새 기수의 날짜 두 줄로 바뀐다', c.at('현장참석') === t && weeksOn(t, 0, 4) === ctx.dgaPlanWeeks_(P, [], 37).map(x => x.label + ' ' + x.date).join('|') && t.values[1][0] === 'ID', last());
}

done();
