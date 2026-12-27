// 출석부 보관(dgArchive.gs) 검증 — 값만 옮기는가 · **똑같은 원본 탭만 지우는가**.
//
// 지우기는 되돌리기 어렵다. 보기용 사본과 한 칸이라도 다르거나, 노트가 다르거나, 남는 탭의
// 수식이 쓰거나, 끝까지 못 견줬으면 남아야 한다. '예' 를 누르기 전에는 하나도 지우지 않는다.
//
// verify-gas-lunch 처럼 구글 전역만 가짜로 채워 코드를 그대로 돌린다. 실제 시트가 아니다.
// 탭 이름 · 명단은 지어낸 것이다.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT, makeReporter } from './lib/harness.mjs';

const { ok, done } = makeReporter('출석부 보관');
const src = readFileSync(join(ROOT, 'scripts', 'gas', 'sheet-bound', 'dgArchive.gs'), 'utf8');

// ── 가짜 시트 ────────────────────────────────────────────────────────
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
  getFilter() { return null; }
  isSheetHidden() { return this.hidden; }
  showSheet() { this.hidden = false; }
  getRange(r, c, nr, nc) {
    const sh = this;
    const cut = (t) => t.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc));
    return {
      getValues: () => cut(sh.values),
      getFormulas: () => { if (sh.unreadable) throw new Error('읽을 수 없음'); return cut(sh.formulas); },
      getNotes: () => cut(sh.notes),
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
  toast() {}
  names() { return this.sheets.map(s => s.name); }
}

// ── 가짜 Apps Script 전역 ────────────────────────────────────────────
const formatDate = (d, tz, f) => {
  if (f === 'Z') return '+0900';
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
};
const props = {}, books = {}, alerts = [], menu = [];
let active, answer = 'NO', onAsk = null;
const ui = {
  ButtonSet: { OK: 'OK', YES_NO: 'YES_NO', OK_CANCEL: 'OK_CANCEL' }, Button: { YES: 'YES', NO: 'NO', OK: 'OK' },
  alert: (title, text, buttons) => {
    alerts.push({ title, text, buttons });
    if (buttons !== 'YES_NO') return 'OK';
    onAsk?.();
    return answer;
  },
  createMenu: () => { const m = { addItem: (t, fn) => { menu.push([t, fn]); return m; }, addSeparator: () => m, addToUi: () => {} }; return m; },
};
const ctx = {
  Utilities: { formatDate },
  SpreadsheetApp: { getActive: () => active, flush: () => {}, openById: (id) => books[id], getUi: () => ui },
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
const KEEP = ['출석부(DB)', '출석부(테스트)', '하차', '김밥'];
const fresh = () => {
  const work = new Book('작업', 'W'), view = new Book('보기용', 'V');
  [...KEEP, ...OLD].forEach(n => tab(work, n, { hidden: OLD.includes(n) && n !== '출석부(4강)' }));
  tab(view, '시트1');
  books.V = view; active = work; props.DG_ARCHIVE_TARGET = 'V'; alerts.length = 0; onAsk = null;
  return { work, view };
};
const moved = () => { const b = fresh(); ctx.dgaMoveOld_(b.work, b.view, Date.now()); return b; };

{
  const { work, view } = fresh();
  ok('옮길 탭만 고른다 (출석부(DB) · 출석부(테스트)는 아님)', ctx.dgaOldTabs_(work).map(s => s.name).join() === OLD.join());
  const r = ctx.dgaMoveOld_(work, view, Date.now());
  const v = view.getSheetByName('결석자(1강)');
  ok('다 옮기고, 끝났다고 말한다', r.moved.length === 6 && !r.rest && /다 옮겼습니다/.test(r.message) && /옮긴 원본 탭 지우기/.test(r.message));
  ok('옮기기는 원본을 하나도 안 지운다', work.sheets.length === 10);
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
  ok("'아니요' 면 하나도 안 지운다", b.work.sheets.length === 10 && /취소/.test(res));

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
  ok('다른 탭은 실제로 남는다', ['결석자(1강)', '결석자(2강)', '출석부(3강)', '출석부(4강)'].every(n => b.work.getSheetByName(n)) && b.work.sheets.length === 8);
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
  ok('수식을 못 읽은 탭이 있으면 멈추고 안 지운다', !!err && b.work.sheets.length === 10, err);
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
  ['출석부(DB)', '하차'].forEach(n => tab(b.view, n));                           // 사본이 있어도 — 이름만으로 막아야 한다
  const r = ctx.dgaDeleteTabs_(b.work, b.view, ['출석부(DB)', '하차']);
  ok('출석부(DB) · 하차는 시켜도 안 지운다', !r.deleted.length && b.work.sheets.length === 10);
}
{
  const b = fresh();
  delete props.DG_ARCHIVE_TARGET;
  answer = 'YES';
  ctx.dgaDeleteMovedTabs();
  ok('보기용 시트를 안 정했으면 안내만 한다', b.work.sheets.length === 10 && /보기용 시트가 아직 없습니다/.test(alerts[0].text));
}

done();
