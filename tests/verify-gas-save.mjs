// GAS 저장 검증 — 시트를 먼저 고친 칸을 덮지 않는다 (v32 · seen) · 조장 확인(v35) · 김밥 신청(v37).
//
// 앱은 출결을 DB 에서 읽는데 DB 는 시트보다 최대 10분 뒤처진다 (10분 트리거).
// 그 사이 시트에 손으로 넣은 O 를 앱은 빈칸으로 보여주고, 조장이 그대로 저장하면
// X 가 나가 시트의 O 가 말없이 덮였다. 그래서 앱이 사람마다 '화면에 띄웠던 값'
// (seen)을 함께 보내고, GAS 는 시트의 지금 칸이 그 값과 다르면 쓰지 않는다.
//
// verify-gas-lunch 처럼 구글 전역만 가짜로 채워 doPost 를 그대로 돌린다.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, makeReporter } from './lib/harness.mjs';

const SRC = join(ROOT, 'scripts', 'gas', 'doGet.js');
const src = readFileSync(SRC, 'utf8');

const { ok, done } = makeReporter('GAS 저장');

const Utilities = {
  formatDate(d, tz, fmt) {
    const p = (n) => String(n).padStart(2, '0');
    const y = d.getUTCFullYear(), m = p(d.getUTCMonth() + 1), day = p(d.getUTCDate());
    return fmt === 'yyyy-MM-dd' ? `${y}-${m}-${day}` : `${m}/${day}`;
  },
  // 관리자 확인(v34)이 캐시 열쇠를 만들 때 쓴다. 진짜 해시일 필요는 없다 — 토큰마다 다르면 된다.
  DigestAlgorithm: { SHA_256: 'sha256' },
  computeDigest: (algo, text) => Array.from(Buffer.from(String(text))),
  base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
};
// 스크립트 속성. 비어 있으면 DB 밀어넣기는 건너뛴다 (dbPushed: false) — 앞쪽 검증은 시트만 본다.
// 관리자 확인(v34) 검증에서 Supabase 속성을 채운다.
const PROPS = {};
const PropertiesService = { getScriptProperties: () => ({ getProperty: (k) => PROPS[k] ?? null }) };
// Supabase 대역 — /auth/v1/user 에 토큰을 물으면 누구의 것인지 답한다.
const TOKENS = {
  'admin-token': { status: 200, user: { app_metadata: { dg_admin: true } } },
  'guest-token': { status: 200, user: { app_metadata: {} } },            // 로그인은 됐지만 관리자 표시가 없다
  'fake-meta-token': { status: 200, user: { user_metadata: { dg_admin: true }, app_metadata: {} } },
};
const authAsked = [];
const UrlFetchApp = {
  fetch(url, opts) {
    const token = String(opts?.headers?.Authorization || '').replace(/^Bearer /, '');
    if (/\/auth\/v1\/user$/.test(url)) {
      authAsked.push(token);
      const hit = TOKENS[token] || { status: 401, user: { message: 'invalid JWT' } };
      return { getResponseCode: () => hit.status, getContentText: () => JSON.stringify(hit.user) };
    }
    if (/\/rpc\/dg_lunch_/.test(url)) return lunchDb(url.split('/rpc/')[1], JSON.parse(opts.payload), opts.headers.apikey);
    // 그 밖(DB 밀어넣기 등)은 이 검증의 관심사가 아니다.
    return { getResponseCode: () => 500, getContentText: () => '{}' };
  },
};
const cacheStore = {};
const CacheService = {
  getScriptCache: () => ({
    get: (k) => (k in cacheStore ? cacheStore[k] : null),
    put: (k, v) => { cacheStore[k] = v; },
  }),
};
const ContentService = {
  MimeType: { JSON: 'json' },
  createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
};
let lockHeld = 0;
const LockService = {
  getScriptLock: () => ({
    tryLock: () => { lockHeld++; return true; },
    releaseLock: () => { lockHeld--; },
  }),
};
const Logger = { log: () => {} };

// 출석부 탭 — 머리글: id · 이름 · team · role · 회차 둘 (날짜 값 칸). 지난 회차라야 쓸 수 있다.
// team · role 은 조장 확인(v35)이 본다. Y1 의 조장은 김조장, Y2 의 조장은 다른조장이다.
const D1 = new Date(Date.UTC(2026, 9, 25));   // 2026-10-25
const D2 = new Date(Date.UTC(2026, 10, 1));   // 2026-11-01
const S = '2026-11-01';
let values;
const writes = [];
function resetSheet() {
  writes.length = 0;
  values = [
    ['DG-2026', '', '', '', '', ''],
    ['id', '이름', 'Team', 'Role', D1, D2],
    ['김조장1111', '김조장', 'Y1', '조장', 'O', 'O'],
    ['이조원2222', '이조원', 'Y1', '조원', 'O', 'O'],    // 시트에 손으로 O — DB 에는 아직 없다
    ['박돌봄3333', '박돌봄', 'Y1', '조원', 'O', '돌봄'],
    ['최빈칸4444', '최빈칸', 'Y1', '',     'O', ''],
    ['정엑스5555', '정엑스', 'Y1', '조원', 'O', 'X'],
    ['다른조장6666', '다른조장', 'Y2', '조장', 'O', ''],
    ['다른조원7777', '다른조원', 'Y2', '조원', 'O', ''],
    ['정서브8888', '정서브', 'Y2', '서브튜터', 'O', ''],
  ];
}
let lunchBook = null;          // 김밥 신청 검증이 쓰는 가짜 시트 (맨 아래)
let lunchDb = () => ({ getResponseCode: () => 404, getContentText: () => '{}' });
const SpreadsheetApp = {
  CopyPasteType: { PASTE_FORMULA: 'FORMULA' },
  openById: () => lunchBook || ({
    getSheetByName: () => ({
      getDataRange: () => ({ getValues: () => values }),
      getRange: (r, c) => ({
        setValue(v) { values[r - 1][c - 1] = v; writes.push({ r, c, v }); return this; },
      }),
    }),
  }),
  flush() {},
};

const stubs = { Utilities, PropertiesService, SpreadsheetApp, LockService, ContentService,
                ScriptApp: {}, UrlFetchApp, CacheService,
                Session: { getScriptTimeZone: () => 'Asia/Seoul' }, Logger };
const gas = new Function(...Object.keys(stubs), `
  ${src}
  return { doPost, DG_VERSION };
`)(...Object.values(stubs));

// 저장하는 사람(by)을 안 적으면 Y1 의 조장 김조장으로 보낸다 — 앞쪽 검증(seen 등)은
// '조장이 자기 조를 저장한다' 는 평소 상황을 본다. `by: null` 을 주면 아예 안 보낸다.
const TUTOR = { name: '김조장', phone: '1111' };
const post = (body) => {
  const full = body.action || 'by' in body ? { ...body } : { ...body, by: TUTOR };
  if (full.by === null) delete full.by;
  return JSON.parse(gas.doPost({ postData: { contents: JSON.stringify(full) } }).text);
};
const cell = (id) => values.find(r => r[0] === id)[5];

ok('GAS 버전 37', gas.DG_VERSION === 37, String(gas.DG_VERSION));

// --- 1. 시트 O · 화면은 빈칸으로 봤다 · 보낸 값 X → 덮지 않는다 -------------------
resetSheet();
let res = post({ session: S, batch: [
  { name: '김조장', phone: '1111', status: 'O', seen: 'O' },
  { name: '이조원', phone: '2222', status: 'X', seen: '' },
] });
ok('시트가 먼저 바뀐 칸은 그대로 (O 가 X 로 안 덮인다)', cell('이조원2222') === 'O', cell('이조원2222'));
ok('그 사람은 changed 로 돌아온다',
   JSON.stringify(res.changed) === JSON.stringify([{ id: '이조원2222', current: 'O' }]),
   JSON.stringify(res.changed));
ok('seen 이 시트와 같으면 쓴다', res.saved === 1 && cell('김조장1111') === 'O', JSON.stringify(res));
ok('성공으로 응답한다', res.success === true, JSON.stringify(res));
ok('잠금을 풀고 끝난다', lockHeld === 0, String(lockHeld));

// --- 2. 전원이 changed 여도 실패가 아니다 ---------------------------------
resetSheet();
res = post({ session: S, batch: [{ name: '이조원', phone: '2222', status: 'X', seen: '' }] });
ok('전원이 changed 여도 success', res.success === true && res.saved === 0 && res.changed.length === 1,
   JSON.stringify(res));
ok('아무것도 안 썼다', writes.length === 0, JSON.stringify(writes));

// --- 3. 빈칸을 빈칸으로 봤다 → 쓴다 · X 를 X 로 봤다 → O 로 쓴다 ----------------
resetSheet();
res = post({ session: S, batch: [
  { name: '최빈칸', phone: '4444', status: 'X', seen: '' },
  { name: '정엑스', phone: '5555', status: 'O', seen: 'X' },
] });
ok('본 값이 그대로면 쓴다 (빈칸 → X · X → O)',
   cell('최빈칸4444') === 'X' && cell('정엑스5555') === 'O' && res.saved === 2 && !res.changed.length,
   JSON.stringify(res));

// --- 4. 보내려는 값이 이미 시트에 있으면 막지 않는다 -------------------------
resetSheet();
res = post({ session: S, batch: [{ name: '이조원', phone: '2222', status: 'O', seen: '' }] });
ok('이미 같은 값이면 changed 가 아니다', res.saved === 1 && !res.changed.length, JSON.stringify(res));

// --- 5. seen 이 없으면(옛 화면) 예전처럼 쓴다 -------------------------------
resetSheet();
res = post({ session: S, batch: [{ name: '이조원', phone: '2222', status: 'X' }] });
ok('seen 이 없으면 예전처럼 덮는다 (하위 호환)', cell('이조원2222') === 'X' && res.saved === 1,
   JSON.stringify(res));

// --- 6. 돌봄 칸은 seen 과 상관없이 kept ------------------------------------
resetSheet();
res = post({ session: S, batch: [
  { name: '박돌봄', phone: '3333', status: 'X', seen: '' },
  { name: '박돌봄', phone: '3333', status: 'O', seen: '돌봄' },
] });
ok('돌봄 칸은 kept — seen 과 상관없다',
   cell('박돌봄3333') === '돌봄' && res.kept.length === 2 && !res.changed.length, JSON.stringify(res));

// --- 7. 대소문자 · 공백은 같은 값으로 본다 ----------------------------------
resetSheet();
values[3][5] = ' o ';
res = post({ session: S, batch: [{ name: '이조원', phone: '2222', status: 'X', seen: 'O' }] });
ok("시트의 ' o ' 와 seen 'O' 는 같은 값", cell('이조원2222') === 'X' && res.saved === 1, JSON.stringify(res));

// ==========================================================================
// 관리자만 할 수 있는 것 (v34) — 동기화 실행 · 기록 지우기
//
// doPost 는 누구나 부를 수 있다. 주소만 알면 동기화를 돌리고 지난 회차 기록을 빈칸으로
// 지울 수 있었다. 앱이 관리자 로그인 토큰을 body.token 으로 보내고, GAS 가 그것을
// Supabase 에 물어 관리자 표시(app_metadata.dg_admin)를 확인한다.
// ==========================================================================
PROPS.DG_SUPABASE_URL = 'https://example.supabase.co';
PROPS.DG_SUPABASE_SERVICE_KEY = 'service-key-not-real';
const erase = (extra = {}) => post({ session: S, batch: [
  { name: '김조장', phone: '1111', status: '', seen: 'O' },
  { name: '최빈칸', phone: '4444', status: 'X', seen: '' },
], ...extra });

// --- 기록 지우기 (빈 값) -----------------------------------------------------
for (const [label, extra] of [['토큰 없음', {}], ['지어낸 토큰', { token: 'made-up' }],
                              ['관리자 표시 없는 계정', { token: 'guest-token' }],
                              // user_metadata 는 사용자가 스스로 바꿀 수 있는 칸이다 — 거기 적힌 것은 안 믿는다
                              ['스스로 붙인 표시(user_metadata)', { token: 'fake-meta-token' }]]) {
  resetSheet();
  res = erase(extra);
  ok(`지우는 저장 — ${label}: 거절한다`, res.success === false && res.code === 'admin-required', JSON.stringify(res));
  ok(`지우는 저장 — ${label}: 시트를 하나도 안 바꾼다 (O/X 도 같이 안 쓴다)`,
     writes.length === 0 && cell('김조장1111') === 'O' && cell('최빈칸4444') === '', JSON.stringify(writes));
}
ok('거절하고도 잠금을 남기지 않는다', lockHeld === 0, String(lockHeld));

resetSheet();
res = erase({ token: 'admin-token' });
ok('지우는 저장 — 관리자 토큰이면 쓴다',
   res.success === true && cell('김조장1111') === '' && cell('최빈칸4444') === 'X', JSON.stringify(res));

// --- O/X 저장은 토큰 없이도 된다 (조장 화면) ----------------------------------
resetSheet();
res = post({ session: S, batch: [{ name: '최빈칸', phone: '4444', status: 'O', seen: '' }] });
ok('O/X 저장은 토큰 없이도 된다 (조장 화면)', res.success === true && cell('최빈칸4444') === 'O', JSON.stringify(res));

// --- 동기화 실행 -------------------------------------------------------------
res = post({ action: 'sync' });
ok('동기화 실행 — 토큰 없이는 거절', res.success === false && res.code === 'admin-required', JSON.stringify(res));
res = post({ action: 'sync', token: 'guest-token' });
ok('동기화 실행 — 관리자 표시 없는 계정은 거절', res.code === 'admin-required', JSON.stringify(res));
res = post({ action: 'sync', token: 'admin-token' });
// 여기서는 GitHub 토큰 속성이 없어 그 다음 단계에서 멈춘다 — 관리자 확인은 지나갔다는 뜻이다.
ok('동기화 실행 — 관리자 토큰이면 다음 단계로 간다',
   res.code !== 'admin-required' && /DG_GH_TOKEN/.test(res.message || ''), JSON.stringify(res));

// --- 확인 결과 캐시 -----------------------------------------------------------
// 저장할 때마다 Supabase 에 묻지 않는다 (맞다는 답만 5분). 아니라는 답은 매번 다시 묻는다 —
// 방금 로그인한 사람을 5분 동안 막으면 안 된다.
authAsked.length = 0;
post({ action: 'sync', token: 'admin-token' });
post({ action: 'sync', token: 'admin-token' });
ok('맞다는 답은 캐시한다 (다시 안 묻는다)', authAsked.length === 0, `${authAsked.length}회 물음`);
post({ action: 'sync', token: 'guest-token' });
post({ action: 'sync', token: 'guest-token' });
ok('아니라는 답은 캐시하지 않는다', authAsked.length === 2, `${authAsked.length}회 물음`);
ok('캐시 열쇠에 토큰을 그대로 쓰지 않는다',
   Object.keys(cacheStore).length > 0 && Object.keys(cacheStore).every(k => !k.includes('admin-token')),
   Object.keys(cacheStore).join(','));

// ==========================================================================
// 조장만, 자기 조만 (v35)
//
// 예전에는 이름+뒤 4자리만 맞으면 누구의 출석이든 O/X 로 쓸 수 있었다 (명단이 공개여서
// 그 값은 누구나 알았다). 앱이 저장하는 사람을 body.by 로 보내고, GAS 가 시트 명단에서
// 그 사람의 역할과 조를 본다.
// ==========================================================================
const oneX = (who, extra = {}) => post({ session: S, batch: [
  { name: who.name, phone: who.phone, status: 'X', seen: who.seen ?? '' }], ...extra });
const BLANK_Y1 = { name: '최빈칸', phone: '4444', seen: '' };
const BLANK_Y2 = { name: '다른조원', phone: '7777', seen: '' };

for (const [label, extra, target] of [
  ['저장하는 사람을 안 보냄 (옛 화면 · 주소를 직접 부름)', { by: null }, BLANK_Y1],
  ['명단에 없는 사람', { by: { name: '없는사람', phone: '0000' } }, BLANK_Y1],
  ['번호가 다른 사람', { by: { name: '김조장', phone: '1112' } }, BLANK_Y1],
  ['조원 (역할이 조원)', { by: { name: '이조원', phone: '2222' } }, BLANK_Y1],
  ['역할이 빈 사람', { by: { name: '최빈칸', phone: '4444' } }, BLANK_Y1],
  ['다른 조의 조장', { by: { name: '다른조장', phone: '6666' } }, BLANK_Y1],
  ['조장이 남의 조 사람을', { by: TUTOR }, BLANK_Y2],
]) {
  resetSheet();
  res = oneX(target, extra);
  ok(`조장 확인 — ${label}: 거절한다`, res.success === false && res.code === 'not-tutor', JSON.stringify(res));
  ok(`조장 확인 — ${label}: 시트를 안 바꾼다`, writes.length === 0, JSON.stringify(writes));
}
ok('거절하고도 잠금을 남기지 않는다 (조장 확인)', lockHeld === 0, String(lockHeld));

// 자기 조 사람과 남의 조 사람이 섞이면 **전부** 안 쓴다 (반만 쓰면 화면과 시트가 어긋난다).
resetSheet();
res = post({ session: S, batch: [
  { name: '최빈칸', phone: '4444', status: 'X', seen: '' },
  { name: '다른조원', phone: '7777', status: 'X', seen: '' }] });
ok('남의 조 사람이 하나라도 섞이면 전부 안 쓴다',
   res.code === 'not-tutor' && writes.length === 0 && cell('최빈칸4444') === '', JSON.stringify(res));

resetSheet();
res = oneX(BLANK_Y1);
ok('조장이 자기 조 사람을 저장한다', res.success === true && cell('최빈칸4444') === 'X', JSON.stringify(res));
resetSheet();
res = oneX(BLANK_Y2, { by: { name: '정서브', phone: '8888' } });
ok('서브튜터도 자기 조를 저장한다', res.success === true && cell('다른조원7777') === 'X', JSON.stringify(res));
resetSheet();
res = oneX(BLANK_Y2, { by: { name: ' 다른 조장 ', phone: '６６６６'.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)) } });
ok('이름의 공백은 다듬어 본다', res.success === true, JSON.stringify(res));
// 명단에 없는 사람이 섞인 것은 예전처럼 missing 으로 돌려준다 (거절이 아니다).
resetSheet();
res = post({ session: S, batch: [
  { name: '최빈칸', phone: '4444', status: 'X', seen: '' },
  { name: '유령', phone: '0001', status: 'X', seen: '' }] });
ok('명단에 없는 사람은 missing 으로 (나머지는 쓴다)',
   res.success === true && res.saved === 1 && res.missing.length === 1, JSON.stringify(res));

// 관리자 토큰이 있으면 조와 상관없이 쓴다 (관리자 화면 — by 를 안 보낸다).
resetSheet();
res = post({ session: S, token: 'admin-token', by: null, batch: [
  { name: '최빈칸', phone: '4444', status: 'X', seen: '' },
  { name: '다른조원', phone: '7777', status: 'O', seen: '' }] });
ok('관리자 토큰이면 조와 상관없이 쓴다',
   res.success === true && cell('최빈칸4444') === 'X' && cell('다른조원7777') === 'O', JSON.stringify(res));
resetSheet();
res = oneX(BLANK_Y1, { by: null, token: 'guest-token' });
ok('관리자 표시 없는 토큰은 조장 확인을 건너뛰지 못한다', res.code === 'not-tutor' && writes.length === 0, JSON.stringify(res));

// team · role 열을 못 찾으면 확인할 길이 없다 → 거절 (열어 두지 않는다).
resetSheet();
values[1][2] = '조';          // 머리글이 'team' 이 아니다
res = oneX(BLANK_Y1);
ok('team · role 열이 없으면 거절한다 (열어 두지 않는다)',
   res.code === 'not-tutor' && /team/.test(res.message) && writes.length === 0, JSON.stringify(res));

// 기수 마무리 백업(v36)도 관리자만. 담는 내용은 verify-gas-archive 가 시트 쪽과 이어서 본다.
for (const [who, token] of [['토큰 없음', undefined], ['관리자 표시 없음', 'guest-token'], ['가짜 표시', 'fake-meta-token'], ['엉뚱한 토큰', 'nope']]) {
  for (const step of ['start', 'tab', 'finish']) {
    res = post({ action: 'archive', step, tab: '출석부(DB)', run: '00000000-0000-0000-0000-000000000000', token });
    if (res.code !== 'admin-required') break;
  }
  ok(`백업은 관리자만 — ${who}`, res.success === false && res.code === 'admin-required', JSON.stringify(res));
}

// ==========================================================================
// 김밥 신청 (v37) — 앱에서 받은 신청을 DG신청 탭에 적고, 이어서 DB 에 넣는다
//
// 시트의 김밥 탭은 DG신청을 **수식으로** 읽는다. 그래서 '무엇을 적었나' 가 아니라 '김밥 탭이 무엇을
// 읽게 되나' 를 본다. 아래 sheetReads 는 그 수식(실제 시트 + dgArchive v8)을 그대로 옮긴 것이다.
// GAS 의 DG_lunchItemDates_ 와 따로 적었다 — 같은 것을 쓰면 틀려도 같이 틀린다.
// ==========================================================================
{
  const at = (iso) => new Date(iso + 'T00:00:00Z');
  const CLASS = [];                               // 2027-02-07 부터 40주. 자유교제가 8 · 9 · 11월에 한 번씩
  const FREE = ['2027-08-01', '2027-09-05', '2027-11-07'];
  for (let i = 0, n = 0; i < 40; i++) {
    const d = new Date(at('2027-02-07').getTime() + i * 7 * 864e5).toISOString().slice(0, 10);
    CLASS.push({ date: d, label: FREE.includes(d) ? '자유교제' : `${++n}강` });
  }
  const inMonth = (m) => CLASS.filter(d => d.date.startsWith(m)).map(d => d.date);
  const PEOPLE = [['김하나', '1234', 'YF1', '조장'], ['이두리', '0077', 'YF1', '조원'], ['박세나', '3333', 'YF1', ''], ['최네오', '4444', 'YF1', '조원'],
                  ['정다솔', '5555', 'YM1', '조장'], ['한여름', '6666', 'YM1', '조원']];
  const HEAD = ['타임스탬프', '이메일 주소', 'Team', 'ID', '김밥', '김밥수량 [수량]', '시작주차', '담당교역자', '요청사항'];

  class Tab {
    constructor(name, values, formulas) { this.name = name; this.v = values; this.f = formulas || values.map(r => r.map(() => '')); this.log = []; this.typed = false; }
    getMaxRows() { return this.v.length; }
    getLastRow() { return this.v.length; }
    getLastColumn() { return this.v[0].length; }
    getDataRange() { return this.getRange(1, 1, this.v.length, this.v[0].length); }
    insertRowsAfter(r, n) { for (const t of [this.v, this.f]) t.splice(r, 0, ...Array.from({ length: n }, () => t[0].map(() => ''))); }
    getRange(r, c, nr = 1, nc = 1) {
      const T = this;
      if (r < 1 || c < 1 || nr < 1 || nc < 1 || r - 1 + nr > T.v.length || c - 1 + nc > T.v[0].length) throw new Error(`범위 밖 ${T.name} ${r},${c},${nr},${nc}`);
      const cut = (t) => t.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc));
      const write = (R, C, v) => {
        if (T.f[R][C]) throw new Error(`수식 칸을 덮었다 ${R + 1},${C + 1}`);
        T.v[R][C] = T.spoil ? T.spoil(v) : v; T.log.push([R + 1, C + 1, v]);
      };
      return {
        at: [T, r, c, nr, nc],
        getValues: () => cut(T.v), getFormulas: () => cut(T.f),
        setValue(v) { write(r - 1, c - 1, v); return this; },
        setValues(b) { b.forEach((row, i) => row.forEach((v, j) => write(r - 1 + i, c - 1 + j, v))); return this; },
        setNumberFormat() { if (T.typed) throw new Error('형식이 정해진 열입니다'); return this; },
        copyTo(to) { const [t, r2, c2, n2] = to.at; for (let i = 0; i < n2; i++) t.f[r2 - 1 + i][c2 - 1] = T.f[r - 1][c - 1].replace(/\d+/, String(r2 + i)); },
      };
    }
  }
  let req, roster, kim, calls, dbFail, win;
  const open = (month, dates) => ({ mode: 'auto', open: true, month, dates: dates || inMonth(month) });
  const setup = (rows = [], { spare = 3 } = {}) => {
    roster = new Tab('출석부(DB)', [['DG-2027', '', '', '', ...CLASS.map(() => '')], ['', '', '', '', ...CLASS.map(d => d.label)], ['Team', 'role', 'ID', 'Tel', ...CLASS.map(d => at(d.date))],
      ...PEOPLE.map(([n, p, t, role]) => [t, role, n + p, '', ...CLASS.map(() => '')])]);
    kim = new Tab('김밥', [['', '합계', ...CLASS.map(() => '')], ['', '', ...CLASS.map(d => d.label)], ['Team', 'ID', ...CLASS.map(d => at(d.date))]]);
    const all = [HEAD.slice(), ...rows.map(([id, on, week]) => ['', '', '조', id, on, '', week, '', '']), ...Array.from({ length: spare }, () => ['', '', '', '', '신청', '', '', '', ''])];
    req = new Tab('DG신청', all, all.map((r, i) => r.map((_, c) => (i && (c === 2 || c === 7) ? `=T(D${i + 1})` : ''))));
    const tabs = { '출석부(DB)': roster, 'DG신청': req, 김밥: kim };
    lunchBook = { getSheetByName: (n) => tabs[n] || null };
    calls = []; dbFail = null; win = open('2027-03');
  };
  lunchDb = (name, args, key) => {
    calls.push({ name, args, key, sheet: JSON.stringify(req.v) });
    const code = dbFail && dbFail(name) || 200;
    const body = name === 'dg_lunch_window' ? win : { saved: args.p_people.length, missing: [] };
    return { getResponseCode: () => code, getContentText: () => JSON.stringify(code === 200 ? body : { message: 'boom' }) };
  };
  const LEAD = { name: '김하나', phone: '1234' };
  const P = (name, dates) => ({ name, phone: PEOPLE.find(p => p[0] === name)[1], dates });
  const send = (people, extra = {}) => post({ action: 'lunch', month: '2027-03', people, by: LEAD, ...extra });
  const ID = (name) => name + PEOPLE.find(p => p[0] === name)[1];

  // 김밥 탭 수식 그대로: 그 사람 ID 가 똑같고 김밥이 '신청' 인 줄의 시작주차를 쉼표로 나눠 본다
  const sheetReads = (id) => {
    const items = req.v.slice(1).filter(r => r[3] === id && r[4] === '신청').map(r => String(r[6])).join(',').split(',').map(s => s.trim()).filter(Boolean);
    return CLASS.filter(({ date, label }) => items.some((item) => {
      const month = Number(date.slice(5, 7)), md = `${month}/${Number(date.slice(8))}`;
      if (item.endsWith('월')) return Number(item.replace('월', '')) === month;
      if (item.endsWith('만')) return label === item.slice(0, -1) || md === item.slice(0, -1);
      const first = CLASS.find(d => d.label === item);
      return !!first && Number(first.date.slice(5, 7)) === month && date >= first.date;
    })).map(d => d.date);
  };
  const line = (r) => req.v[r - 1].slice(3, 7).join('|');
  const MAR = inMonth('2027-03'), TWO = MAR.slice(0, 2);
  const SVC = 'service-key';
  PROPS.DG_SUPABASE_URL = 'https://db.example'; PROPS.DG_SUPABASE_SERVICE_KEY = SVC;

  setup([['옛사람9999', '신청', '3월']]);
  res = send([P('김하나', MAR), P('이두리', []), P('박세나', MAR)]);
  ok('김밥: 새 신청은 마지막 줄 아래에 폼과 같은 꼴로 적는다', res.success && res.saved === 3 && line(3) === '김하나1234|신청||3월' && line(4) === '박세나3333|신청||3월'
     && req.v[2][1] === '앱' && req.v[2][0] instanceof Date, JSON.stringify([res, req.v.slice(1, 6)]));
  ok('김밥: 신청 안 하는 사람은 줄을 안 만든다 (DB 에는 넣는다)', !req.v.some(r => r[3] === ID('이두리')) && calls.at(-1).args.p_people.some(p => p.name === '이두리' && !p.dates.length));
  ok('김밥: 시트에 적은 **뒤에** DB 에 넣는다', calls.map(c => c.name).join() === 'dg_lunch_window,dg_lunch_apply' && calls[1].sheet.includes('박세나3333') && calls[1].key === SVC
     && calls[1].args.p_cohort === 'DG-2027' && calls[1].args.p_month === '2027-03' && calls[1].args.p_by_admin === false, JSON.stringify(calls[1].args));
  ok('김밥: 앞자리가 0 인 번호도 그대로 간다', calls[1].args.p_people.find(p => p.name === '이두리').phone === '0077');
  let was = JSON.stringify(req.v); req.log = [];
  send([P('김하나', MAR), P('이두리', []), P('박세나', MAR)]);
  ok('김밥: 같은 것을 두 번 저장하면 시트에 아무것도 안 쓴다', !req.log.length && JSON.stringify(req.v) === was && calls.at(-1).name === 'dg_lunch_apply');
  win = open('2027-03', TWO);
  send([P('김하나', TWO), P('박세나', [])]);
  ok("김밥: 두 주만은 '5강만,6강만' · 뺀 사람은 그 줄이 미신청이 된다", line(3) === '김하나1234|신청||5강만,6강만' && line(4) === '박세나3333|미신청||3월', line(3) + ' / ' + line(4));
  send([P('박세나', TWO)]);
  ok('김밥: 다시 신청하면 그 줄을 되살린다 (줄이 안 는다)', line(4) === '박세나3333|신청||5강만,6강만' && !req.v[4][3]);
  ok('김밥: 수식 칸은 그대로 있다', req.f.slice(1).every((r, i) => r[2] === `=T(D${i + 2})` && r[7] === `=T(D${i + 2})`));

  setup([], { spare: 0 });
  send([P('김하나', MAR), P('이두리', MAR)]);
  ok('김밥: 빈 줄이 없으면 늘려서 적는다', req.v.length === 3 && line(2) === '김하나1234|신청||3월' && line(3) === '이두리0077|신청||3월', JSON.stringify(req.v));
  setup([['옛사람9999', '신청', '3월']], { spare: 0 });
  send([P('김하나', MAR), P('이두리', MAR)]);
  ok('김밥: 늘린 줄에도 윗줄의 수식을 옮긴다', req.f[2][2] === '=T(D3)' && req.f[3][7] === '=T(D4)', JSON.stringify(req.f));

  win = open('2027-08'); const AUG = inMonth('2027-08');
  setup([['김하나1234', '신청', '3월,4월,8월'], ['이두리0077', '신청', '자유교제만'], ['박세나3333', '신청', '8월'], ['박세나3333', '신청', '8월']]);
  win = open('2027-08', AUG.slice(0, 1));
  send([P('김하나', []), P('이두리', AUG.slice(0, 1)), P('박세나', AUG.slice(0, 1)), P('최네오', AUG.slice(0, 1))], { month: '2027-08' });
  ok('김밥: 여러 달을 한 줄에 낸 사람은 그 달만 빠진다', line(2) === '김하나1234|신청||3월,4월', line(2));
  ok('김밥: 자유교제는 이름이 겹치므로 날짜로 적는다 (다른 달 자유교제는 안 딸려 온다)', line(6) === '최네오4444|신청||8/1만' && sheetReads(ID('최네오')).join() === '2027-08-01', line(6));
  ok("김밥: 이미 '자유교제만' 으로 낸 사람은 그 주가 들어 있으니 안 건드린다", line(3) === '이두리0077|신청||자유교제만');
  ok('김밥: 같은 달을 두 번 낸 줄은 하나만 신청으로 남는다', line(4) === '박세나3333|신청||8/1만' && line(5) === '박세나3333|미신청||8월', line(4) + ' / ' + line(5));
  send([P('이두리', [])], { month: '2027-08' });
  ok('김밥: 여러 달에 걸린 항목에서 한 달만 빼면 다른 달은 날짜로 남는다', line(3) === '이두리0077|신청||9/5만,11/7만', line(3));

  // --- 거절 ---
  const refuse = (label, code, people, extra = {}, prep = () => {}) => {
    setup([['김하나1234', '신청', '3월']]); prep(); was = JSON.stringify(req.v);
    const r = send(people, extra);
    ok(`김밥 거절: ${label}`, r.success === false && r.code === code && JSON.stringify(req.v) === was && !calls.some(c => c.name === 'dg_lunch_apply') && lockHeld === 0, JSON.stringify(r));
  };
  refuse('남의 조 사람이 섞였다', 'not-tutor', [P('이두리', MAR), P('한여름', MAR)]);
  refuse('조장이 아니다', 'not-tutor', [P('이두리', MAR)], { by: P('이두리') });
  refuse('누가 보냈는지 없다', 'not-tutor', [P('이두리', MAR)], { by: undefined });
  refuse('받지 않는 때다', 'lunch-closed', [P('이두리', MAR)], {}, () => { win = { mode: 'auto', open: false, month: '2027-03', dates: MAR }; });
  refuse('다른 달을 받는 중이다', 'lunch-closed', [P('이두리', inMonth('2027-04'))], { month: '2027-04' });
  refuse('기간 밖의 주다', 'lunch-closed', [P('이두리', MAR)], {}, () => { win = open('2027-03', TWO); });
  refuse('날짜 칸이 빠졌다 (있던 신청을 지우지 않는다)', 'lunch', [{ name: '김하나', phone: '1234' }]);
  refuse('100명이 넘는다', 'lunch', Array.from({ length: 101 }, () => P('이두리', MAR)));
  refuse('관리자라도 수업일이 아닌 날', 'lunch', [P('이두리', ['2027-03-08'])], { token: 'admin-token', by: undefined });
  refuse('관리자 표시 없는 토큰으로 마감 뒤에', 'lunch-closed', [P('이두리', MAR)], { token: 'guest-token', by: undefined }, () => { win = { mode: 'closed', open: false, month: null }; });
  refuse('기수 표식이 없다 (비운 시트)', 'no-cohort', [P('이두리', MAR)], {}, () => { roster.v[0][0] = ''; });
  for (const [label, prep] of [['열 이름이 바뀌었다', () => { req.v[0][6] = '주차'; }], ['DB 함수가 없다', () => { dbFail = () => 404; }]]) {
    setup([['김하나1234', '신청', '3월']]); prep(); was = JSON.stringify(req.v); res = send([P('이두리', MAR)]);
    ok(`김밥 거절: ${label} — 무엇을 할지 알린다`, res.success === false && /시작주차|dg_lunch_request\.sql/.test(res.message) && JSON.stringify(req.v) === was && lockHeld === 0, res.message);
  }

  // --- 관리자 · 실패 ---
  setup(); win = { mode: 'closed', open: false, month: null };
  res = send([P('한여름', MAR.slice(3)), P('이두리', TWO)], { token: 'admin-token', by: undefined });
  ok('김밥: 관리자는 마감 뒤에도 · 어느 조든 · 어느 주든 고친다', res.success && res.saved === 2 && sheetReads(ID('한여름')).join() === MAR[3] && calls.at(-1).args.p_by_admin === true, JSON.stringify(res));
  setup();
  res = send([P('이두리', MAR)], { token: 'admin-token' });
  ok('김밥: 관리자로 로그인한 브라우저에서 조장 화면을 쓰면 조장이 넣은 것으로 남는다', res.success && calls.at(-1).args.p_by_admin === false);
  setup();
  res = send([P('이두리', MAR), { name: '없는이', phone: '0000', dates: MAR }]);
  ok('김밥: 명단에 없는 사람은 알려 주고 나머지는 저장한다', res.success && res.saved === 1 && res.missing.join() === '없는이0000' && calls.at(-1).args.p_people.length === 1);
  setup(); dbFail = (n) => (n === 'dg_lunch_apply' ? 500 : 200);
  res = send([P('이두리', MAR)]);
  ok("김밥: DB 만 실패하면 성공이라 하지 않고 '한 번 더' 를 알린다", res.success === false && res.code === 'lunch-db' && /한 번 더/.test(res.message) && line(2) === '이두리0077|신청||3월');
  dbFail = null; req.log = []; res = send([P('이두리', MAR)]);
  ok('김밥: 한 번 더 누르면 줄이 늘지 않고 끝난다', res.success && !req.log.length);
  setup(); req.typed = true;
  ok('김밥: 표(Table)의 형식이 정해진 열이어도 적힌다', send([P('이두리', MAR)]).success && line(2) === '이두리0077|신청||3월');
  setup(); req.spoil = (v) => (v === '3월' ? at('2027-03-01') : v);
  res = send([P('이두리', MAR)]);
  ok("김밥: 시트가 '3월' 을 날짜로 바꿔 버리면 성공이라 하지 않는다", res.success === false && /2행/.test(res.message) && !calls.some(c => c.name === 'dg_lunch_apply'), res.message);
  setup(); PROPS.DG_SUPABASE_URL = ''; was = JSON.stringify(req.v);
  ok('김밥: Supabase 속성이 없으면 시트에도 안 적는다', send([P('이두리', MAR)]).success === false && JSON.stringify(req.v) === was);
  PROPS.DG_SUPABASE_URL = 'https://db.example';

  // --- 무작위로 600번 — 저장한 뒤 김밥 탭이 읽는 날짜가 **신청한 그대로**이고, 다른 것은 안 바뀐다 ---
  let seed = 20270207;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const pick = (a) => a[rnd(a.length)];
  const item = () => pick([() => `${2 + rnd(10)}월`, () => `${1 + rnd(37)}강만`, () => `${1 + rnd(37)}강`, () => '자유교제만', () => '8/1만', () => '사정 있음'])();
  const wrong = [];
  for (let round = 0; round < 60 && !wrong.length; round++) {
    setup(Array.from({ length: rnd(9) }, () => [ID(pick(PEOPLE)[0]), pick(['신청', '신청', '미신청', '']), Array.from({ length: 1 + rnd(3) }, item).join(pick([',', ', ']))]));
    for (let k = 0; k < 10; k++) {
      const month = pick([...new Set(CLASS.map(d => d.date.slice(0, 7)))]);
      const who = PEOPLE.map(p => p[0]).filter(() => rnd(2));
      if (!who.length) continue;
      const wants = who.map(n => P(n, pick([[], inMonth(month), inMonth(month).filter(() => rnd(2))])));
      const before = Object.fromEntries(PEOPLE.map(([n]) => [n, sheetReads(ID(n))]));
      const lines = req.v.length, ids = req.v.map(r => r[3]).filter(Boolean).length, from = JSON.stringify(req.v);
      const r = send(wants, { month, token: 'admin-token', by: undefined });
      const added = req.v.map(x => x[3]).filter(Boolean).length - ids;
      for (const [n] of PEOPLE) {
        const w = wants.find(x => x.name === n);
        const expect = w ? [...before[n].filter(d => !d.startsWith(month)), ...w.dates].sort() : before[n];
        if (sheetReads(ID(n)).join() !== expect.join()) wrong.push({ round, k, n, month, want: w?.dates, got: sheetReads(ID(n)), from: JSON.parse(from).slice(1), to: req.v.slice(1) });
      }
      if (!r.success || req.v.length < lines || added < 0 || added > wants.length) wrong.push({ round, k, r, added });
    }
  }
  ok('김밥: 무작위 600번 — 김밥 탭이 읽는 날짜가 신청한 그대로고, 다른 달 · 다른 사람은 안 바뀐다', !wrong.length, JSON.stringify(wrong[0]));
  lunchBook = null;
  delete PROPS.DG_SUPABASE_SERVICE_KEY;
}

// --- Supabase 속성이 없으면 확인할 길이 없다 → 거절 (열어 두지 않는다) -----------
delete PROPS.DG_SUPABASE_URL;
for (const k of Object.keys(cacheStore)) delete cacheStore[k];
res = post({ action: 'sync', token: 'admin-token' });
ok('확인할 길이 없으면 거절한다 (열어 두지 않는다)', res.code === 'admin-required', JSON.stringify(res));

done();
