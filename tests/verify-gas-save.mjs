// GAS 저장 검증 — 시트를 먼저 고친 칸을 덮지 않는다 (v32 · seen) · 조장 확인(v35) · 김밥 신청(v37) · 온라인 성도의 현장참석(v38).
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
import { onsiteSave } from './lib/onsite-fake.mjs';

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
    if (onsiteDb && /\/rest\/v1\//.test(url)) return onsiteDb(url.split('/rest/v1/')[1], opts);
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
let onsiteDb = null;           // 현장참석 검증이 쓰는 가짜 DB (맨 아래)
let lunchDb = () => ({ getResponseCode: () => 404, getContentText: () => '{}' });
const SpreadsheetApp = {
  CopyPasteType: { PASTE_FORMULA: 'FORMULA', PASTE_NORMAL: 'NORMAL', PASTE_VALUES: 'VALUES' },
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
  return { doPost, doGet, DG_VERSION };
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

ok('GAS 버전 38', gas.DG_VERSION === 38, String(gas.DG_VERSION));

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

// ==========================================================================
// 온라인 성도의 현장참석 (v38)
//
// 한 번의 저장이 세 곳에 적힌다: '현장참석' 탭 · 출석부(DB) 출석 칸 · A열 메모. 셋이 같이 맞는지,
// 풀면 셋 다 돌아가는지, 남이 적은 것(과제 · 손 메모 · 다른 조의 체크)은 그대로인지를 본다.
//
// 가짜 시트는 구글처럼 군다: 글자(@) 칸이 아닌 곳에 '1-2' 를 적으면 날짜로 바뀌고, 글자 칸에 수식을 넣으면 글로 남는다.
// ==========================================================================
{
  const iso = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const day = (d) => new Date(d + 'T00:00:00Z');
  const WEEKS = [-14, -7, 0, 7, 14].map(iso), LABEL = ['28강', '29강', '자유교제', '30강', '31강'];
  const [W1, W2, NOW, W4, W5] = WEEKS;
  const PEOPLE = [['김온하나', '1001', 'O1', '온라인', '조원'], ['이온둘', '1002', 'O1', '온라인', '조원'], ['박온조장', '1003', 'O1', '온라인', '조장'], ['최온셋', '1004', 'O2', '온라인', ''],
    ['정현장', '2001', 'C3', '웨슬리홀', '조장'], ['한현장', '2002', 'C3', '웨슬리홀', '조원'], ['오부조', '2003', 'C5', '웨슬리홀', '서브튜터'], ['유분반', '2004', '1-2', '웨슬리홀', '조장']];
  const uuid = (name) => '00000000-0000-4000-8000-00000000' + PEOPLE.find(p => p[0] === name)[1];
  const idOf = (name) => name + PEOPLE.find(p => p[0] === name)[1];

  class Sheet {
    constructor(name, values, { rows = values.length, cols = values[0]?.length || 0 } = {}) {
      this.name = name; this.log = 0;
      const pad = (fill) => Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => (fill ? values[r]?.[c] ?? '' : '')));
      this.v = pad(true); this.f = pad(); this.n = pad(); this.fmt = pad();
    }
    all() { return [this.v, this.f, this.n, this.fmt]; }
    getMaxRows() { return this.v.length; }
    getMaxColumns() { return this.v[0].length; }
    used() { let r = 0, c = 0; this.v.forEach((row, i) => row.forEach((x, j) => { if (x !== '' || this.f[i][j]) { r = Math.max(r, i + 1); c = Math.max(c, j + 1); } })); return [r || 1, c || 1]; }
    getLastRow() { return this.used()[0]; }
    getLastColumn() { return this.used()[1]; }
    getDataRange() { return this.getRange(1, 1, ...this.used()); }
    insertRowsAfter(at, n) { for (const t of this.all()) t.splice(at, 0, ...Array.from({ length: n }, () => t[at - 1].map(x => (t === this.fmt ? x : '')))); }
    insertColumnsAfter(at, n) { for (const t of this.all()) t.forEach(row => row.splice(at, 0, ...Array(n).fill(''))); }
    setFrozenRows(n) { this.frozenRows = n; }
    setFrozenColumns(n) { this.frozenCols = n; }
    getRange(r, c, nr = 1, nc = 1) {
      const T = this;
      if (r < 1 || c < 1 || nr < 1 || nc < 1 || r - 1 + nr > T.v.length || c - 1 + nc > T.v[0].length) throw new Error(`범위 밖 ${T.name} ${r},${c},${nr},${nc}`);
      const cut = (t) => t.slice(r - 1, r - 1 + nr).map(row => row.slice(c - 1, c - 1 + nc));
      const each = (fn) => { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) fn(r - 1 + i, c - 1 + j, i, j); };
      const put = (R, C, v) => {
        if (T.f[R][C]) throw new Error(`수식 칸을 덮었다 ${T.name} ${R + 1},${C + 1}`);
        T.v[R][C] = typeof v === 'string' && /^\d{1,2}[-/]\d{1,2}$/.test(v) && T.fmt[R][C] !== '@' ? new Date(0) : v; T.log++;
      };
      const me = {
        at: { T, r, c }, getValues: () => cut(T.v), getNotes: () => cut(T.n), getFormula: () => T.f[r - 1][c - 1],
        setValue(v) { put(r - 1, c - 1, v); return me; }, setValues(b) { each((R, C, i, j) => put(R, C, b[i][j])); return me; },
        setFormula(t) { if (T.fmt[r - 1][c - 1] === '@') T.v[r - 1][c - 1] = t; else { T.f[r - 1][c - 1] = t; T.v[r - 1][c - 1] = 0; } T.log++; return me; },
        setNote(t) { T.n[r - 1][c - 1] = t; T.log++; return me; }, setFontWeight() { return me; },
        setNumberFormat(f) { each((R, C) => { T.fmt[R][C] = f; }); return me; },
        copyTo(to, type) { each((R, C, i, j) => { const d = to.at; d.T.v[d.r - 1 + i][d.c - 1 + j] = T.v[R][C]; if (type === 'NORMAL') d.T.fmt[d.r - 1 + i][d.c - 1 + j] = 'M/d'; }); },
      };
      return me;
    }
  }

  let book, roster, calls, dbDown;
  const setup = ({ att = {}, memo = {}, extra = [] } = {}) => {
    const rows = [...PEOPLE.map(([n, p, team, loc, role]) => [memo[n] || '', team, n + p, role, loc, ...WEEKS.map(w => att[n]?.[w] ?? '')]), ...extra];
    roster = new Sheet('출석부(DB)', [['DG-2026'], ['', '', '', '', '', ...LABEL], ['.note', 'Team', 'ID', 'role', 'Location', ...WEEKS.map(day)], ...rows], { cols: 10 });
    const sheets = [roster];
    book = { getSheetByName: (n) => sheets.find(s => s.name === n) || null, getSheets: () => sheets.slice(),
             insertSheet: (n, i) => { const s = new Sheet(n, [], { rows: 6, cols: 6 }); sheets.splice(i, 0, s); return s; } };
    lunchBook = book; calls = []; dbDown = null;
    for (const k of Object.keys(cacheStore)) delete cacheStore[k];
  };
  PROPS.DG_SUPABASE_URL = 'https://db.example'; PROPS.DG_SUPABASE_SERVICE_KEY = 'service-key';
  onsiteDb = (path, o) => {
    const send = (code, data) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(data) });
    if (path.startsWith('dg_members')) return send(200, PEOPLE.map(([name, phone]) => ({ id: uuid(name), name, phone })));
    const tab = book.getSheetByName('현장참석');
    calls.push({ name: path, args: JSON.parse(o.payload), key: o.headers.apikey, sheet: JSON.stringify(tab?.v) });
    return dbDown ? send(dbDown, { message: 'boom' }) : send(200, 1);
  };
  const LEAD = { name: '정현장', phone: '2001' }, SUB = { name: '오부조', phone: '2003' };
  const add = (name, state = 'came') => ({ name, uuid: uuid(name), state });
  const send = (people, { by = LEAD, session = NOW, admin = false } = {}) => post(admin ? { action: 'onsite', session, people, token: 'admin-token', by: null } : { action: 'onsite', session, people, by });
  const tab = () => book.getSheetByName('현장참석');
  const att = (name, w = NOW) => roster.v.find(r => r[2] === idOf(name))[5 + WEEKS.indexOf(w)];
  const memo = (name) => roster.v.find(r => r[2] === idOf(name))[0];
  const row = (name) => (tab() ? tab().v.findIndex(r => r[0] === idOf(name)) : -1);
  const line = (name) => (row(name) === -1 ? null : tab().v[row(name)].filter((_, c) => c !== 3).join('|'));
  const note = (name, w = NOW) => tab()?.n[row(name)]?.[4 + WEEKS.indexOf(w)];
  const snap = () => JSON.stringify([roster.v, tab()?.v]);

  // --- 조장이 이름으로 찾아 더한다 (처음 온 분) ---
  setup();
  let r = send([add('김온하나')]);
  ok('현장: 더하면 출석 O · 탭 · 메모 · 현장조가 한 번에 적힌다', r.success && r.saved === 1 && att('김온하나') === 'O' && line('김온하나') === '김온하나1001|O1|C3|||C3||' && memo('김온하나') === `O1, C3(현장:${+NOW.slice(5, 7)}/${+NOW.slice(8)})`, JSON.stringify([r, line('김온하나'), memo('김온하나')]));
  ok('현장: 답에 뒤 4자리와 현장조가 있다 (화면이 그대로 이어 쓴다)', JSON.stringify(r.people) === JSON.stringify([{ i: 0, phone: '1001', onsite: 'C3', state: 'came', team: 'C3', status: 'O', kept: false }]), JSON.stringify(r.people));
  const T = tab();
  ok('현장: 탭은 출석부(DB) 의 강의명 · 날짜 두 줄을 그대로 갖는다', T.v[0].slice(4).join() === LABEL.join() && T.v[1].slice(4).every((d, i) => +d === +day(WEEKS[i])) && T.v[1].slice(0, 4).join() === 'ID,Team,현장조,횟수' && T.frozenRows === 2 && T.frozenCols === 4, JSON.stringify(T.v.slice(0, 2)));
  ok('현장: 횟수는 수식이다 (예정은 빼고 센다)', T.f[2][3] === '=IF($A3="","",COUNTA(E3:3)-COUNTIF(E3:3,"*예정"))', T.f[2][3] || String(T.v[2][3]));
  ok('현장: 누르기 전 값은 그 칸의 메모에 남는다', note('김온하나') === '누르기 전 출석: 빈칸\n현장조 새로 정함', note('김온하나'));
  ok('현장: Team 칸은 안 바꾼다', roster.v.find(x => x[2] === idOf('김온하나'))[1] === 'O1');
  ok('현장: 시트에 적은 **뒤에** DB 에 넣는다', calls.length === 1 && calls[0].name === 'rpc/dg_onsite_apply' && calls[0].key === 'service-key' && calls[0].sheet.includes('김온하나1001')
     && JSON.stringify(calls[0].args) === JSON.stringify({ p_cohort: 'DG-2026', p_session: NOW, p_people: [{ id: uuid('김온하나'), onsite_team: 'C3', status: 'O', records: [{ session_date: NOW, onsite_team: 'C3', state: 'came' }] }] }), JSON.stringify(calls[0]?.args));
  T.log = 0; roster.log = 0;
  r = send([add('김온하나')]);
  ok('현장: 같은 것을 두 번 저장하면 시트에 아무것도 안 쓴다', r.success && !T.log && !roster.log, `${T.log} ${roster.log}`);
  r = send([add('김온하나', '')]);
  ok('현장: 풀면 출석 · 탭 · 메모 · 새로 정한 현장조가 다 돌아간다', r.success && att('김온하나') === '' && line('김온하나') === '김온하나1001|O1||||||' && memo('김온하나') === '' && note('김온하나') === '' && calls.at(-1).args.p_people[0].onsite_team === '' && calls.at(-1).args.p_people[0].status === '' && !calls.at(-1).args.p_people[0].records.length, JSON.stringify([r, line('김온하나'), memo('김온하나')]));

  // --- 이미 있던 것 지키기 ---
  setup({ att: { 김온하나: { [W2]: 'X' }, 이온둘: { [W2]: '과제' }, 최온셋: { [W2]: '돌봄' } }, memo: { 김온하나: '출장이 잦음\nO1, C3(현장:26,29강), C5(현장:24강)\n전화 부탁', 이온둘: '연락 안 됨' } });
  r = send([add('김온하나'), add('이온둘')], { session: W2 });
  ok('현장: 손으로 쌓던 메모에 이어 적고 다른 글은 그대로 둔다', memo('김온하나') === '출장이 잦음\nO1, C3(현장:26,29강), C5(현장:24강)\n전화 부탁' && memo('이온둘') === '연락 안 됨\nO1, C3(현장:29강)', JSON.stringify([memo('김온하나'), memo('이온둘')]));
  ok("현장: '과제' 는 덮지 않고 알린다 (현장 기록은 남는다)", att('이온둘', W2) === '과제' && r.people[1].kept === true && r.people[1].status === '과제' && line('이온둘') === '이온둘1002|O1|C3||C3|||' && note('이온둘', W2) === '현장조 새로 정함', JSON.stringify(r.people));
  send([add('김온하나')], { session: W1 });
  ok('현장: 강의 번호는 차례대로 넣는다', memo('김온하나').includes('C3(현장:26,28,29강), C5(현장:24강)'), memo('김온하나'));
  send([add('김온하나', ''), add('이온둘', '')], { session: W2 });
  ok('현장: 풀면 X 였던 출석은 X 로, 과제는 그대로', att('김온하나', W2) === 'X' && att('이온둘', W2) === '과제');
  ok('현장: 풀어도 손으로 적은 메모는 남는다', memo('이온둘') === '연락 안 됨' && memo('김온하나') === '출장이 잦음\nO1, C3(현장:26,28강), C5(현장:24강)\n전화 부탁', JSON.stringify([memo('김온하나'), memo('이온둘')]));
  send([add('최온셋')], { session: W2 });
  roster.v.find(x => x[2] === idOf('최온셋'))[6] = 'X';
  send([add('최온셋', '')], { session: W2 });
  ok('현장: 그새 다른 값으로 고친 출석은 풀어도 안 건드린다', att('최온셋', W2) === 'X');
  tab().v[row('최온셋')][4] = 'C5'; roster.v.find(x => x[2] === idOf('최온셋'))[5] = 'O';
  send([{ name: '최온셋', phone: '1004', state: '' }], { session: W1, admin: true });
  ok('현장: 탭에 손으로 적은 것을 풀 때는 출석을 안 건드린다 (누르기 전 값을 모른다)', att('최온셋', W1) === 'O' && tab().v[row('최온셋')][4] === '');

  setup({ memo: { 김온하나: 'O1, C3(현장 : 26, 27강)' } });
  send([add('김온하나')], { session: W2 });
  ok('현장: 손으로 띄어 적은 메모도 읽어 한 줄로 잇는다', memo('김온하나') === 'O1, C3(현장:26,27,29강)', memo('김온하나'));

  // --- 다른 현장조가 있는 분 · 관리자 ---
  setup();
  r = send([{ name: '이온둘', phone: '1002', onsite: 'C5', state: 'planned' }, { name: '최온셋', phone: '1004', onsite: '1-2', state: 'planned' }], { session: W4, admin: true });
  ok("현장: 관리자의 사전 배정은 'C5 예정' 으로 적히고 출석 · 메모는 안 바뀐다", r.success && line('이온둘') === '이온둘1002|O1|C5||||C5 예정|' && att('이온둘', W4) === '' && memo('이온둘') === '' && calls[0].args.p_people[0].records[0].state === 'planned', JSON.stringify([r, line('이온둘')]));
  ok("현장: '1-2' 같은 조 이름이 날짜로 바뀌지 않는다", line('최온셋') === '최온셋1004|O2|1-2||||1-2 예정|', line('최온셋'));
  r = send([add('이온둘')]);
  ok('현장: 이미 다른 현장조가 있으면 이번 주만 그 조로 적고 정한 조는 그대로', r.people[0].onsite === 'C5' && r.people[0].team === 'C3' && line('이온둘') === '이온둘1002|O1|C5|||C3|C5 예정|' && note('이온둘') === '누르기 전 출석: 빈칸', JSON.stringify([r.people, line('이온둘')]));
  let was = snap();
  r = send([add('이온둘')], { by: SUB });
  ok('현장: 다른 조에서 이미 체크한 분은 안 적고 어느 조인지 알린다', r.success && r.saved === 0 && r.people[0].taken === 'C3' && snap() === was, JSON.stringify(r));
  send([{ name: '이온둘', phone: '1002', onsite: '1-2' }], { admin: true });
  ok('현장: 현장조를 바꾸면 안 지난 예정은 따라가고, 간 기록은 그대로다', line('이온둘') === '이온둘1002|O1|1-2|||C3|1-2 예정|', line('이온둘'));
  r = send([add('이온둘', ''), add('박온조장')], { by: LEAD });
  ok('현장: 다른 기록이 있으면 풀어도 현장조는 남는다', r.success && line('이온둘') === '이온둘1002|O1|1-2||||1-2 예정|' && r.people[0].onsite === '1-2', JSON.stringify([r, line('이온둘')]));
  r = send([add('최온셋'), { name: '없는이', uuid: uuid('김온하나').replace('1001', '9999'), state: 'came' }]);
  ok('현장: 명단에 없는 분은 알려 주고 나머지는 저장한다', r.success && r.saved === 1 && r.missing.join() === '없는이', JSON.stringify(r));
  setup(); for (const n of ['김온하나', '이온둘', '박온조장', '최온셋']) r = send([add(n)]);
  r = send([{ name: '한현장', phone: '2002', onsite: 'C5' }], { admin: true });
  ok('현장: 줄이 모자라면 늘려서 적는다', r.success && tab().v.length === 7 && line('한현장') === '한현장2002|C3|C5|||||' && tab().f[6][3].includes('$A7'), JSON.stringify([r, tab().v.length, line('한현장')]));

  // --- 거절 — 아무것도 안 적는다 ---
  const refuse = (label, want, people, opt, prep = () => {}, make) => {
    setup(make); send([add('김온하나')], { session: W2 }); prep(); was = snap(); calls = [];
    const x = send(people, opt);
    ok(`현장 거절: ${label}`, x.success === false && want.test(x.message) && snap() === was && !calls.length && lockHeld === 0, JSON.stringify(x));
  };
  refuse('온라인 조가 아닌 사람', /온라인 조의 분만/, [add('이온둘'), add('한현장')]);
  refuse('조장이 아니다', /조장 · 서브튜터만/, [add('이온둘')], { by: { name: '한현장', phone: '2002' } });
  refuse('온라인 조의 조장', /현장조의 조장이/, [add('이온둘')], { by: { name: '박온조장', phone: '1003' } });
  refuse('누가 보냈는지 없다', /명단에서 찾지 못했습니다/, [add('이온둘')], { by: null });
  refuse('조장이 사전 배정', /관리자만/, [add('이온둘', 'planned')], { session: W4 });
  refuse('조장이 현장조 바꾸기', /관리자만/, [{ ...add('이온둘'), onsite: 'C5' }]);
  refuse('앞날의 현장 참석', /아직 안 지난/, [add('이온둘')], { session: W4 });
  refuse('지난 주의 사전 배정', /지난 주차/, [{ name: '이온둘', phone: '1002', onsite: 'C3', state: 'planned' }], { session: W2, admin: true });
  refuse('수업일이 아닌 날', /시트에 없는 회차/, [add('이온둘')], { session: iso(-3) });
  refuse('현장조 없이 현장 참석 (관리자)', /현장조를 먼저/, [{ name: '이온둘', phone: '1002', state: 'came' }], { admin: true });
  refuse('명단에 없는 현장조', /명단에 없는 현장조/, [{ name: '이온둘', phone: '1002', onsite: 'C9' }], { admin: true });
  refuse('온라인 조를 현장조로', /명단에 없는 현장조/, [{ name: '이온둘', phone: '1002', onsite: 'O2' }], { admin: true });
  refuse('같은 분이 두 번', /두 번/, [add('이온둘'), { name: '이온둘', phone: '1002', state: '' }]);
  refuse('시트에 같은 ID 가 두 줄', /같은 ID 가 두 줄/, [add('이온둘')], {}, () => {}, { extra: [['', 'O2', idOf('이온둘'), '', '온라인', '', '', '', '', '']] });
  refuse('기수 표식이 없다 (비운 시트)', /기수 표식/, [add('이온둘')], {}, () => { roster.v[0][0] = ''; for (const k of Object.keys(cacheStore)) delete cacheStore[k]; });
  refuse('탭의 머리글이 망가졌다', /머리글/, [add('이온둘')], {}, () => { tab().v[1][0] = '이름'; });

  // --- DB 실패 ---
  setup(); dbDown = 500;
  r = send([add('김온하나')]);
  ok("현장: DB 만 실패하면 성공이라 하지 않고 '한 번 더' 를 알린다", r.success === false && r.code === 'onsite-db' && /한 번 더/.test(r.message) && att('김온하나') === 'O' && lockHeld === 0, JSON.stringify(r));
  dbDown = null; tab().log = 0; roster.log = 0; r = send([add('김온하나')]);
  ok('현장: 한 번 더 누르면 시트는 그대로고 DB 에 다 들어간다', r.success && !tab().log && !roster.log && calls.at(-1).args.p_people[0].status === 'O' && calls.at(-1).args.p_people[0].onsite_team === 'C3');
  dbDown = 404;
  ok('현장: DB 함수가 없으면 무엇을 실행할지 알린다', /dg_onsite\.sql/.test(send([add('이온둘')]).message));

  // --- 동기화가 읽는 것 ---
  setup();
  const read = () => JSON.parse(gas.doGet({ parameter: {} }).text);
  r = read();
  ok('현장: 탭이 없으면 그렇다고만 한다 (동기화가 지우지 않게)', r.success && JSON.stringify(r.onsite) === '{"reason":"no-sheet"}', JSON.stringify(r.onsite || r));
  send([add('김온하나')]); send([{ name: '이온둘', phone: '1002', onsite: '1-2', state: 'planned' }], { session: W4, admin: true });
  tab().v[row('김온하나')][5] = ' c 5 '; tab().v[row('김온하나')][4] = '모르는조';
  r = read().onsite;
  ok('현장: 탭을 읽어 준다 — 손으로 적은 것도, 띄어쓰기 · 대소문자는 너그럽게', JSON.stringify(r.byId[idOf('김온하나')]) === JSON.stringify({ team: 'C3', records: { [W2]: { team: 'C5', state: 'came' }, [NOW]: { team: 'C3', state: 'came' } } })
     && JSON.stringify(r.byId[idOf('이온둘')]) === JSON.stringify({ team: '1-2', records: { [W4]: { team: '1-2', state: 'planned' } } }) && r.dates.join() === WEEKS.join(), JSON.stringify(r));
  ok('현장: 명단에 없는 조 이름은 몇 칸인지 알린다', r.unknown === 1, String(r.unknown));
  tab().v[1] = tab().v[1].map((v, c) => (c > 3 ? '' : v));
  ok('현장: 날짜를 못 읽으면 까닭을 준다', read().onsite.reason === 'no-dates');

  // --- 무작위: 화면 검증의 가짜 서버(onsite-fake)와 답 · 결과가 같다. 지난 결과가 다음 저장에 이어진다 ---
  let seed = 20261228;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n, pick = (a) => a[rnd(a.length)];
  const wrong = [], tally = { done: 0, refused: 0, taken: 0 };
  for (let round = 0; round < 40 && !wrong.length; round++) {
    const marks = Object.fromEntries(PEOPLE.map(([n]) => [n, Object.fromEntries(WEEKS.map(w => [w, pick(['', '', 'O', 'X', '과제'])]))]));
    setup({ att: marks });
    const fx = { sessions: WEEKS.map(session_date => ({ session_date })), attendance: PEOPLE.flatMap(([n]) => WEEKS.filter(w => marks[n][w]).map(w => ({ member_id: uuid(n), session_date: w, status: marks[n][w] }))),
                 members: PEOPLE.map(([name, phone, team, location, role]) => ({ id: uuid(name), name, phone, team, location, role, cohort_id: 'DG-2026' })) };
    for (let k = 0; k < 25; k++) {
      const admin = !!rnd(2), session = pick(WEEKS), by = pick([LEAD, SUB, { name: '유분반', phone: '2004' }]);
      const who = PEOPLE.map(p => p[0]).filter(n => (n.includes('온') ? !rnd(3) : !rnd(40)));
      const people = who.map((name) => {
        const p = rnd(2) ? { name, uuid: uuid(name) } : { name, phone: idOf(name).slice(-4) };
        const state = pick(admin ? ['came', 'planned', '', undefined] : ['came', 'came', '']), onsite = admin ? pick(['C3', 'C5', '1-2', undefined, undefined, '']) : undefined;
        return { ...p, ...(state === undefined ? {} : { state }), ...(onsite === undefined ? {} : { onsite }) };
      });
      if (!people.length) continue;
      const real = send(people, { by, session, admin });
      const mock = onsiteSave(fx, { session, people, by: admin ? undefined : by }, NOW, { admin });
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
      const inSheet = {}, inFake = {};
      for (const [n] of PEOPLE) {
        const i = tab() ? row(n) : -1;
        inSheet[n] = [i === -1 ? '' : tab().v[i][2], ...WEEKS.map((w, c) => [i === -1 ? '' : tab().v[i][4 + c], att(n, w)].join())];
        inFake[n] = [fx.onsite.teams[uuid(n)] || '', ...WEEKS.map((w) => { const x = fx.onsite.records.find(q => q.member_id === uuid(n) && q.session_date === w);
          return [x ? x.onsite_team + (x.state === 'planned' ? ' 예정' : '') : '', fx.attendance.find(a => a.member_id === uuid(n) && a.session_date === w)?.status || ''].join(); })];
        const came = fx.onsite.records.filter(q => q.member_id === uuid(n) && q.state === 'came').length;
        if (!!memo(n) !== !!came) wrong.push({ round, k, n, memo: memo(n), came });
      }
      if (real.success !== mock.success || !same(real.people, mock.people) || !same(inSheet, inFake)) wrong.push({ round, k, admin, session, people, real, mock, diff: PEOPLE.map(p => p[0]).filter(n => !same(inSheet[n], inFake[n])).map(n => [n, inSheet[n], inFake[n]]) });
      if (real.success && real.people.some(p => !p.taken)) {
        for (const p of calls.at(-1).args.p_people) {                       // DB 에 보낸 것 = 시트에 적힌 것
          const want = fx.onsite.records.filter(q => q.member_id === p.id).sort((a, b) => a.session_date.localeCompare(b.session_date)).map(({ session_date, onsite_team, state }) => ({ session_date, onsite_team, state }));
          if (!same(p.records, want) || p.onsite_team !== (fx.onsite.teams[p.id] || '')) wrong.push({ round, k, p, want });
        }
      }
      real.success ? (tally.done++, tally.taken += real.people.filter(p => p.taken).length) : tally.refused++;
      if (wrong.length) break;
    }
  }
  ok('현장: 무작위로 이어서 저장해도 가짜 서버와 답 · 시트 · DB 가 같다', !wrong.length && tally.done > 300 && tally.taken > 20 && tally.refused > 50, JSON.stringify(wrong[0] || tally));
  lunchBook = null; onsiteDb = null;
  delete PROPS.DG_SUPABASE_SERVICE_KEY;
}

// --- Supabase 속성이 없으면 확인할 길이 없다 → 거절 (열어 두지 않는다) -----------
delete PROPS.DG_SUPABASE_URL;
for (const k of Object.keys(cacheStore)) delete cacheStore[k];
res = post({ action: 'sync', token: 'admin-token' });
ok('확인할 길이 없으면 거절한다 (열어 두지 않는다)', res.code === 'admin-required', JSON.stringify(res));

done();
