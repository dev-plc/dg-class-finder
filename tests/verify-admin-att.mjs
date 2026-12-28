// 관리자 출석 관리 화면 검증 — 사양서 검증 1~8번.
// Supabase / GAS 는 가짜 응답으로 대신한다 (컨테이너 밖으로 못 나간다).

import { serveRepo, launch, makeReporter, SHOT, asAdmin, ADMIN_TOKEN } from './lib/harness.mjs';
import { onsiteSave, onsiteTable } from './lib/onsite-fake.mjs';

const PORT = 8094;
const server = await serveRepo(PORT);

// --------------------------------------------------------------------------
// 가짜 데이터
// --------------------------------------------------------------------------
const COHORT = 'DG-2026';
const TODAY = '2026-08-12';

// Y1 5명 · Y2 3명
const MEMBERS = [
  { id: 'u1', name: '김조장', phone: '1001', team: 'Y1', team_no: 1, role: '조장' },
  { id: 'u2', name: '이수료', phone: '1002', team: 'Y1', team_no: 2, role: '조원' },  // ◎ 보유
  { id: 'u3', name: '박제외', phone: '1003', team: 'Y1', team_no: 3, role: '조원' },  // − 보유
  { id: 'u4', name: '최빈칸', phone: '1004', team: 'Y1', team_no: 4, role: '조원' },
  { id: 'u5', name: '정출석', phone: '1005', team: 'Y1', team_no: 5, role: '조원' },
  { id: 'u6', name: '강조장', phone: '2001', team: 'Y2', team_no: 1, role: '조장' },
  { id: 'u7', name: '윤조원', phone: '2002', team: 'Y2', team_no: 2, role: '조원' },
  { id: 'u8', name: '한돌봄', phone: '2003', team: 'Y2', team_no: 3, role: '조원' },  // 돌봄 보유
].map(m => ({ ...m, cohort_id: COHORT, location: '웨슬리홀', lunch: 'O', status: 'active', age: 30 }));

// 08/02 = 지난 회차, 08/09 = 가장 최근 지난 회차, 08/16 = 아직 안 지남
const SESSIONS = [
  { session_date: '2026-08-02', label: '08/02', name: '17강' },
  { session_date: '2026-08-09', label: '08/09', name: '18강' },
  { session_date: '2026-08-16', label: '08/16', name: '19강' },
];

// 08/09 기준: 정출석 O · 이수료 ◎ · 박제외 − · 한돌봄 돌봄 · 나머지 빈칸
let ATT = {
  '김조장1001': { '2026-08-02': 'O', '2026-08-09': '' },
  '이수료1002': { '2026-08-02': 'O', '2026-08-09': '◎' },
  '박제외1003': { '2026-08-02': 'O', '2026-08-09': '-' },
  '최빈칸1004': { '2026-08-02': 'X', '2026-08-09': '' },
  '정출석1005': { '2026-08-02': 'O', '2026-08-09': 'O' },
  '강조장2001': { '2026-08-02': 'O', '2026-08-09': '' },
  '윤조원2002': { '2026-08-02': 'O', '2026-08-09': '' },
  // 08/02 는 일부러 빈칸 — 맨 끝 '지난 회차 확인' 이 이 빈칸을 쓴다.
  '한돌봄2003': { '2026-08-02': '', '2026-08-09': '돌봄' },
};

// 시트가 DB 보다 앞선 칸 — 시트에 손으로 넣었고 10분 트리거가 아직 안 옮긴 값.
// 가짜 DB 는 모르고 가짜 GAS 만 안다 (검증 9).
const SHEET_AHEAD = {};

const posted = [];
const { ok, done } = makeReporter('관리자 출석 관리');

const browser = await launch();
const context = await browser.newContext({ viewport: { width: 900, height: 900 } });
const page = await context.newPage();

// 브라우저 시계를 고정한다. 관리자 화면은 GAS 를 부르지 않아서 '오늘' 을
// 브라우저에서 읽는다 — 안 고정하면 실제 날짜에 따라 기본 주차가 달라진다.
await page.clock.setFixedTime(new Date('2026-08-12T09:00:00Z'));

const dialogs = [];
// 기본은 승인. 맨 끝 '지난 회차 확인' 에서만 취소로 바꿔 본다.
let confirmAction = 'accept';
page.on('dialog', d => {
  dialogs.push({ type: d.type(), message: d.message() });
  // confirm 은 승인(또는 취소), alert 은 닫기
  (d.type() === 'confirm' && confirmAction === 'accept' ? d.accept() : d.dismiss())
    .catch(() => {});
});
page.on('console', m => { if (m.type() === 'error') console.log('   [console.error] ' + m.text()); });
page.on('pageerror', e => console.log('   [pageerror] ' + e.message));

// 화면은 이제 출결을 DB 에서 읽는다. 동기화도 GAS 10분 트리거도 '빈칸만'
// 건너뛰고 시트에 적힌 값을 그대로 넣으므로 ◎ · − · 돌봄 도 DB 에 들어 있다.
const restCalls = [];
await page.route('**/rest/v1/**', route => {
  const url = new URL(route.request().url());
  const table = url.pathname.split('/').pop();
  restCalls.push({ table, search: url.search });
  let body = [];
  if (table === 'dg_members') {
    body = url.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS;
  } else if (table === 'dg_sessions') {
    body = SESSIONS;
  } else if (table === 'dg_attendance') {
    if (url.search.includes('inner')) {
      // 전 회차 이력 (getAttendanceHistory). 빈칸→X 를 가릴 때 '이 사람에게
      // 기록이 아예 없나' 를 이걸로 판단한다.
      body = MEMBERS.flatMap(m => Object.entries(ATT[`${m.name}${m.phone}`] || {})
        .filter(([, st]) => st !== '')
        .map(([d, st]) => ({ member_id: m.id, session_date: d, status: st })));
    } else {
      const date = (url.searchParams.get('session_date') || '').replace('eq.', '');
      body = MEMBERS
        .map(m => ({ member_id: m.id, status: ATT[`${m.name}${m.phone}`]?.[date] ?? '' }))
        .filter(r => r.status !== '');   // 빈칸은 행 자체가 없다 (동기화가 건너뛴다)
    }
  }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});

const gasPayload = () => ({
  success: true, version: 23,
  today: TODAY,
  currentSession: '2026-08-09',
  sessions: SESSIONS.map(s => ({ key: s.label, date: s.session_date, label: s.name })),
  data: MEMBERS.map(m => ({
    id: `${m.name}${m.phone}`, name: m.name, phone: m.phone, team: m.team,
    attendanceByDate: ATT[`${m.name}${m.phone}`] || {},
  })),
  locationMap: {}, teamLinkMap: {}, cohortHint: COHORT,
});

let gasGetCount = 0;
await page.route('**/script.google.com/**', route => {
  const req = route.request();
  if (req.method() !== 'POST') gasGetCount++;
  if (req.method() === 'POST') {
    const body = JSON.parse(req.postData() || '{}');
    posted.push(body);
    // GAS(v32) 처럼 동작한다: O/X/빈칸 이 아닌 칸은 두고(kept) 오고,
    // 시트의 지금 칸이 화면이 본 값(seen)과 다르면 쓰지 않고 돌려준다(changed).
    const kept = [];
    const changed = [];
    let saved = 0;
    for (const b of body.batch || []) {
      const id = `${b.name}${b.phone}`;
      const cur = String(SHEET_AHEAD[id]?.[body.session] ?? ATT[id]?.[body.session] ?? '').trim();
      if (!['O', 'X', ''].includes(cur.toUpperCase())) { kept.push(`${id}(${cur})`); continue; }
      if (b.seen !== undefined && cur.toUpperCase() !== String(b.seen).toUpperCase()
          && cur.toUpperCase() !== b.status) {
        changed.push({ id, current: cur.toUpperCase() });
        continue;
      }
      ATT[id][body.session] = b.status;
      saved++;
    }
    return route.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ success: true, session: body.session, saved, missing: [], kept, changed }) });
  }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(gasPayload()) });
});

await asAdmin(page, { members: MEMBERS });
await page.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
// 조별 탭은 숨어 있으므로 '보일 때까지' 가 아니라 '생길 때까지' 기다린다
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });

// --- 탭 열기 --------------------------------------------------------------
restCalls.length = 0;
const t0 = Date.now();
await page.click('.tab-btn[data-tab="attendance"]');
await page.waitForSelector('#attList .att-row', { timeout: 15000 });
const openMs = Date.now() - t0;

// --- 성능: 시트 전체를 읽지 않는다 ----------------------------------------
ok('탭을 열 때 GAS(시트 전체) 호출 없음', gasGetCount === 0, `${gasGetCount}회`);
// 화면 로드 시 도는 배경 refresh 의 '오늘 출결' 조회는 따로다 (dg_members!inner).
const attQ = restCalls.filter(c => c.table === 'dg_attendance' && !c.search.includes('inner'));
ok('고른 회차 하나만 조회', attQ.length === 1 && attQ[0].search.includes('session_date=eq.2026-08-09'),
   attQ.map(c => c.search).join(' | '));
ok('탭이 바로 열림', openMs < 2000, `${openMs}ms`);

// 배경 갱신을 실제 경로로 일으킨다. 모듈은 싱글턴이라 같은 ?v= 로 import 하면
// 화면이 쓰고 있는 것과 같은 인스턴스가 나온다 — 테스트용 훅을 코드에 심지 않는다.
const ASSET_V = await page.evaluate(() =>
  document.querySelector('script[src*="admin.js"]').src.match(/v=(\d+)/)[1]);
// 새 출결이 DB 에 들어왔고(10분 트리거) 배경 갱신이 돈 것 — 그 회차를 다시 읽고 refresh.
// (예전에는 refreshAttendance() 로 GAS 를 불렀다. v131 에서 그 길을 없앴다.)
async function refreshFromServer() {
  await page.evaluate(async (v) => {
    const mod = await import(`./scripts/members-data.js?v=${v}`);
    await mod.loadAttendanceForSession('2026-08-09');
    await mod.refresh();
  }, ASSET_V);
}

// 검증 8: 조를 '전체' 로 두면 조별로 묶여 나오는가
const teamValue = await page.$eval('#attTeamPicker', el => el.value);
const groups = await page.$$eval('.att-group-head', els => els.map(e => e.textContent.trim().split(' ')[0]));
ok('8. 조 전체 → 조별로 묶여 나옴', teamValue === '' && groups.join(',') === 'Y1,Y2',
   `team="${teamValue}" groups=${groups.join(',')}`);

const rowCount = await page.$$eval('#attList .att-row', els => els.length);
ok('   전원 8명이 한 화면에', rowCount === 8, `${rowCount}행`);

// 검증 6(기본값): 가장 최근 지난 강의가 기본
const sess = await page.$eval('#attSessionPicker', el => el.value);
// 오늘 08/12 기준 08/09(3일 전) · 08/16(4일 뒤) → 08/09
ok('6. 기본 주차 = 오늘과 가장 가까운 회차', sess === '2026-08-09', sess);

// 검증 7: 관리자는 전 주차(미래 포함)를 본다
const opts = await page.$$eval('#attSessionPicker option', els => els.map(e => e.value));
ok('7. 주차 목록에 전 주차(미래 포함)', opts.length === 3 && opts.includes('2026-08-16'), opts.join(','));
ok('주차 목록이 오름차순', opts.join(',') === '2026-08-02,2026-08-09,2026-08-16', opts.join(','));

// --- 보호 값 --------------------------------------------------------------
const locks = await page.$$eval('.att-row.locked', els => els.map(e => ({
  name: e.querySelector('.att-name').textContent.trim(),
  lock: e.querySelector('.att-lock')?.textContent.trim() || '',
  buttons: e.querySelectorAll('.att-state').length,
})));
ok('◎ − 돌봄 은 버튼 없이 읽기 전용',
   locks.length === 3 && locks.every(l => l.buttons === 0),
   locks.map(l => `${l.name}:${l.lock}`).join(' '));

await page.screenshot({ path: `${SHOT}/dg-admin-att-open.png`, fullPage: true });

// 검증 5: 미기록을 결석으로 세지 않는가
const summary0 = await page.$eval('#attSummary', el => el.textContent.replace(/\s+/g, ' ').trim());
ok('5. 미기록 ≠ 결석 (결석 0 · 미기록 4)',
   /출석 1/.test(summary0) && /결석 0/.test(summary0) && /미기록 4/.test(summary0), summary0);

// --- 검증 1: 두 명 찍고 저장 → 바뀐 두 명만 전송 ---------------------------
posted.length = 0;
await page.click('.att-state[data-uuid="u1"][data-status="O"]');
await page.click('.att-state[data-uuid="u4"][data-status="X"]');
await page.waitForTimeout(150);

ok('   변경 줄에 파란 띠', await page.$eval('.att-row.changed', el => !!el).catch(() => false));
const unmarkedBar = await page.$$eval('.att-row.unmarked', els => els.length);
ok('   미기록 줄에 주황 띠', unmarkedBar === 2, `${unmarkedBar}줄`);

// ⚠️ 지금은 조가 '전체' 다. 그 상태에서는 **빈칸을 건드리지 않는다** —
// 한 명을 고치려다 기수 전원에게 X 를 쓰는 일이 실제로 있었다.
const saveTextAll = await page.$eval('#attSaveBtn', el => el.textContent.trim());
ok('   전체 보기에서는 바뀐 사람만 (빈칸 제외)', saveTextAll === '2명 저장', saveTextAll);
const saveInfoAll = await page.$eval('#attSaveInfo', el => el.textContent.trim());
ok('   전체에서는 빈칸을 안 건드린다고 알린다',
   /전체 보기에서는 빈칸을 건드리지 않습니다/.test(saveInfoAll), saveInfoAll);

await page.click('#attSaveBtn');
await page.waitForTimeout(800);

const body1 = posted[0];
const st1 = Object.fromEntries((body1?.batch || []).map(b => [b.name, b.status]));
ok('1. 전체 보기에서는 바뀐 두 명만 전송', !!body1 && body1.batch.length === 2,
   body1 ? JSON.stringify(body1.batch) : '(요청 없음)');
ok('1. 손대지 않은 빈칸은 안 나간다',
   !('강조장' in st1) && !('윤조원' in st1), JSON.stringify(st1));
// seen = 화면이 읽어 온 값. GAS(v32)가 시트의 지금 칸과 견준다.
const seen1 = Object.fromEntries((body1?.batch || []).map(b => [b.name, b.seen]));
ok('1. 사람마다 화면이 본 값(seen)을 함께 보낸다',
   seen1['김조장'] === '' && seen1['최빈칸'] === '', JSON.stringify(seen1));

// --- 조를 고르면 그 조의 빈칸은 예전처럼 함께 나간다 -----------------------
//
// 전체에서 안 건드리는 것은 '범위가 기수 전원' 이라서다. 조를 좁히면
// 눈으로 확인할 수 있는 크기이므로 원래 동작을 그대로 둔다.
posted.length = 0;
await page.selectOption('#attTeamPicker', 'Y2');
await page.waitForTimeout(300);
await page.click('.att-state[data-uuid="u6"][data-status="O"]');   // 강조장
await page.waitForTimeout(200);
const saveInfoTeam = await page.$eval('#attSaveInfo', el => el.textContent.trim());
ok('   조를 고르면 빈칸이 함께 나간다고 알린다',
   /빈칸 1명은 결석/.test(saveInfoTeam), saveInfoTeam);

await page.click('#attSaveBtn');
await page.waitForTimeout(800);
const stTeam = Object.fromEntries((posted[0]?.batch || []).map(b => [b.name, b.status]));
ok('   그 조의 빈칸만 X 로 나간다',
   stTeam['강조장'] === 'O' && stTeam['윤조원'] === 'X' && !('최빈칸' in stTeam),
   JSON.stringify(stTeam));
await page.selectOption('#attTeamPicker', '');
await page.waitForTimeout(300);
ok('1. 찍은 값은 그대로', st1['김조장'] === 'O' && st1['최빈칸'] === 'X', JSON.stringify(st1));
// 강조장은 손으로 O 를 눌렀고, 윤조원은 손대지 않은 빈칸이라 X 로 함께 나갔다.
ok('1. 시트에도 그대로 들어간다',
   ATT['강조장2001']['2026-08-09'] === 'O' && ATT['윤조원2002']['2026-08-09'] === 'X',
   `강조장=${ATT['강조장2001']['2026-08-09']} 윤조원=${ATT['윤조원2002']['2026-08-09']}`);
ok('1. 회차가 함께 전송', body1?.session === '2026-08-09', body1?.session);
ok('1. ◎ − 돌봄 인 사람은 전송에 없음',
   !!body1 && !body1.batch.some(b => ['이수료', '박제외', '한돌봄'].includes(b.name)),
   body1 ? body1.batch.map(b => b.name).join(',') : '');

// --- 검증 2: ◎ 가 있는 조에서 '빈칸 → 결석' -------------------------------
//
// 위 저장으로 빈칸이 하나도 남지 않았다. 강조장(O)을 눌러 비워 둔다 —
// O → X → 빈칸. 같은 버튼을 다시 누르면 지워진다.
await page.click('.att-state[data-uuid="u6"][data-status="X"]');
await page.waitForTimeout(120);
await page.click('.att-state[data-uuid="u6"][data-status="X"]');
await page.waitForTimeout(150);

dialogs.length = 0;
await page.click('#attBlankAbsentBtn');
await page.waitForTimeout(300);

const confirmMsg = dialogs.find(d => d.type === 'confirm')?.message || '';
ok('2. 빈칸→결석 은 확인을 묻는다', !!confirmMsg, confirmMsg.split('\n')[0]);
ok('2. 대상 명단을 보여준다', /강조장/.test(confirmMsg), confirmMsg.replace(/\n/g, ' | '));

const afterBlank = await page.evaluate(() => {
  const out = {};
  document.querySelectorAll('.att-row').forEach(r => {
    const name = r.querySelector('.att-name').textContent.trim();
    const on = r.querySelector('.att-state.on');
    out[name] = r.classList.contains('locked')
      ? r.querySelector('.att-lock').textContent.replace('🔒', '').trim()
      : (on ? on.dataset.status : '');
  });
  return out;
});
ok('2. ◎ 는 그대로', afterBlank['이수료'] === '◎', JSON.stringify(afterBlank));
ok('2. − 도 그대로', afterBlank['박제외'] === '−' || afterBlank['박제외'] === '-', afterBlank['박제외']);
ok('2. 빈칸이던 사람만 X 로', afterBlank['강조장'] === 'X' && afterBlank['윤조원'] === 'X',
   JSON.stringify(afterBlank));

// --- 검증 3: 같은 버튼 다시 눌러 빈칸 → 저장 → 기록 삭제 -------------------
posted.length = 0;
await page.click('#attRevertBtn');           // 위 일괄 변경은 버린다
await page.waitForTimeout(200);
await page.click('.att-state[data-uuid="u1"][data-status="O"]');   // 방금 저장한 O 를 다시 눌러 해제
await page.waitForTimeout(150);
const cleared = await page.$$eval('.att-row.changed .att-state.on', els => els.length);
ok('3. 같은 버튼 재클릭 → 빈칸', cleared === 0, `${cleared}개 남음`);

await page.click('#attSaveBtn');
await page.waitForTimeout(800);
// 사람이 일부러 지운 칸은 '결석' 이 아니라 '기록 없음' 이다.
// 여기서 X 로 바꿔 버리면 '전체 지우기' 로 잘못 찍은 것을 되돌릴 수가 없다.
const st3 = Object.fromEntries((posted[0]?.batch || []).map(b => [b.name, b.status]));
ok('3. 일부러 지운 칸은 빈 값으로 전송', st3['김조장'] === '',
   JSON.stringify(posted[0]?.batch));
// 기록을 지우는 저장은 관리자만 할 수 있다 (GAS v34). 앱이 로그인 토큰을 함께 보낸다.
ok('3. 지우는 저장에 관리자 토큰이 실린다', posted[0]?.token === ADMIN_TOKEN, JSON.stringify(Object.keys(posted[0] || {})));
ok('3. 시트에서 기록이 지워짐', ATT['김조장1001']['2026-08-09'] === '',
   JSON.stringify(ATT['김조장1001']));

// --- 검증 4: 배경 갱신이 오면 새 값으로 (편집 중이 아닐 때) ---------------
ATT['정출석1005']['2026-08-09'] = 'X';    // 서버 쪽에서 값이 바뀌었다고 가정
await refreshFromServer();
await page.waitForTimeout(500);

const afterRefresh = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.att-row')]
    .find(x => x.querySelector('.att-name').textContent.trim() === '정출석');
  return r.querySelector('.att-state.on')?.dataset.status || '';
});
ok('4. 편집 중이 아니면 새 값으로 갱신', afterRefresh === 'X', `현재 ${afterRefresh}`);
const staleHidden = await page.$eval('#attStaleNotice', el => el.style.display === 'none');
ok('4. 경고는 뜨지 않음', staleHidden);

// --- 검증 5: 편집 중 배경 갱신 → 입력 유지 + 경고 -------------------------
await page.click('.att-state[data-uuid="u4"][data-status="O"]');   // 편집 시작
await page.waitForTimeout(150);
ATT['윤조원2002']['2026-08-09'] = 'O';
await refreshFromServer();
await page.waitForTimeout(500);

const draftKept = await page.evaluate(() => {
  const r = [...document.querySelectorAll('.att-row')]
    .find(x => x.querySelector('.att-name').textContent.trim() === '최빈칸');
  return r.querySelector('.att-state.on')?.dataset.status || '';
});
ok('5. 편집 중 갱신이 와도 입력이 유지됨', draftKept === 'O', `현재 ${draftKept}`);
const staleShown = await page.$eval('#attStaleNotice', el => el.style.display !== 'none');
ok('5. 대신 경고가 뜬다', staleShown);

// --- 검증 6: 수업 전 주차 → 결석 0, 미기록 N ------------------------------
dialogs.length = 0;
await page.selectOption('#attSessionPicker', '2026-08-16');
await page.waitForTimeout(400);
const futureSummary = await page.$eval('#attSummary', el => el.textContent.replace(/\s+/g, ' ').trim());
ok('6. 수업 전 주차 → 결석 0 · 미기록 8', /결석 0/.test(futureSummary) && /미기록 8/.test(futureSummary),
   futureSummary);
const saveDisabled = await page.$eval('#attSaveBtn', el => el.disabled);
ok('7. 미래 회차는 저장 불가', saveDisabled);
const btnsDisabled = await page.$$eval('.att-state', els => els.every(e => e.disabled));
ok('7. 미래 회차는 버튼도 잠김', btnsDisabled);

// --- 주차를 바꾸면 그 회차만 다시 읽는가 -----------------------------------
restCalls.length = 0;
const gasBefore = gasGetCount;
await page.selectOption('#attSessionPicker', '2026-08-09');
await page.waitForTimeout(500);
const switchQ = restCalls.filter(c => c.table === 'dg_attendance');
ok('주차를 바꾸면 그 회차만 다시 읽는다',
   switchQ.length === 1 && switchQ[0].search.includes('session_date=eq.2026-08-09'),
   switchQ.map(c => c.search).join(' | '));
ok('주차 전환에도 GAS 호출 없음', gasGetCount === gasBefore, `${gasGetCount - gasBefore}회`);
ok('읽은 시각이 표시된다',
   /읽음/.test(await page.$eval('#attLoadedAt', el => el.textContent)),
   await page.$eval('#attLoadedAt', el => el.textContent));

// --- 검증 7: 주차 변경 시 저장 안 한 변경이 있으면 묻는가 -----------------
await page.click('.att-state[data-uuid="u4"][data-status="X"]');
await page.waitForTimeout(150);

dialogs.length = 0;
await page.selectOption('#attSessionPicker', '2026-08-02');
await page.waitForTimeout(400);
ok('7. 주차 변경 시 저장 안 한 변경을 묻는다',
   dialogs.some(d => d.type === 'confirm' && /저장하지 않은/.test(d.message)),
   dialogs.map(d => d.message.split('\n')[0]).join(' | '));

// --- 주차·조 기억 ----------------------------------------------------------
await page.selectOption('#attTeamPicker', 'Y2');
await page.waitForTimeout(300);
const prefs = await page.evaluate(() => localStorage.getItem('dg_admin_att_v1'));
ok('6. 고른 주차·조를 기억', /2026-08-02/.test(prefs || '') && /Y2/.test(prefs || ''), prefs);

const y2rows = await page.$$eval('#attList .att-row', els => els.length);
ok('   조를 고르면 그 조만', y2rows === 3, `${y2rows}행`);

// --- 검증 8: 지난 회차에 빈칸→X 를 쓰면 묻는다 ----------------------------
//
// 명단은 늘 오늘의 것이다. 그것으로 지난 회차를 채우면 그때 명단에 없던
// 사람에게까지 X 가 나간다 — 이번에 처음 합류한 사람들이 지난 회차 결석으로
// 찍힌 것이 이 경로였다. 막지는 않는다. 지난 주차 정정이 이 탭의 주 업무다.
// (지금 08/02 · Y2 를 고른 상태다. 한돌봄이 그 회차에 빈칸이다.)
posted.length = 0;
await page.click('.att-state[data-uuid="u6"][data-status="X"]');   // 강조장 → X
await page.waitForTimeout(200);

dialogs.length = 0;
confirmAction = 'dismiss';
await page.click('#attSaveBtn');
await page.waitForTimeout(700);
ok('8. 지난 회차에 빈칸을 채울 땐 확인을 묻는다',
   dialogs.some(d => d.type === 'confirm' && /지난 회차/.test(d.message)),
   dialogs.map(d => d.message.split('\n')[0]).join(' | '));
ok('8. 취소하면 아무것도 안 보낸다', posted.length === 0, `요청 ${posted.length}건`);

dialogs.length = 0;
confirmAction = 'accept';
await page.click('#attSaveBtn');
await page.waitForTimeout(800);
const st8 = Object.fromEntries((posted[0]?.batch || []).map(b => [b.name, b.status]));
ok('8. 승인하면 빈칸까지 함께 나간다',
   st8['강조장'] === 'X' && st8['한돌봄'] === 'X', JSON.stringify(st8));

// --- 검증 9: 시트를 먼저 고친 칸 — 빈칸→X 가 시트의 O 를 덮지 않는다 ---------
//
// DB 는 시트보다 최대 10분 뒤처진다. 그 사이 시트에 손으로 넣은 O 를 화면은 빈칸으로
// 보고, 조를 고른 채 저장하면 빈칸→X 가 그 O 를 덮었다.
await page.selectOption('#attSessionPicker', '2026-08-09');
await page.waitForTimeout(800);
await page.selectOption('#attTeamPicker', 'Y1');
await page.waitForTimeout(300);
SHEET_AHEAD['김조장1001'] = { '2026-08-09': 'O' };   // DB 에는 아직 빈칸
const rowState = (name) => page.evaluate((n) => {
  const r = [...document.querySelectorAll('.att-row')]
    .find(x => x.querySelector('.att-name').textContent.trim() === n);
  return r?.querySelector('.att-state.on')?.dataset.status || '';
}, name);
ok('9. 화면은 김조장을 빈칸으로 본다 (DB)', await rowState('김조장') === '', await rowState('김조장'));

posted.length = 0;
dialogs.length = 0;
await page.click('.att-state[data-uuid="u4"][data-status="O"]');   // 최빈칸 → O (무엇이든 하나 고친다)
await page.waitForTimeout(150);
await page.click('#attSaveBtn');
await page.waitForTimeout(900);
const b9 = (posted[0]?.batch || []).find(b => b.name === '김조장');
ok('9. 빈칸이라 X · seen 빈칸으로 나간다', b9?.status === 'X' && b9?.seen === '', JSON.stringify(b9));
ok('9. 시트의 O 는 그대로', SHEET_AHEAD['김조장1001']['2026-08-09'] === 'O'
   && ATT['김조장1001']['2026-08-09'] === '', JSON.stringify(ATT['김조장1001']));
ok('9. 그 줄은 시트 값(O)으로 다시 그린다', await rowState('김조장') === 'O', await rowState('김조장'));
ok('9. 그렇게 했다고 알린다',
   dialogs.some(d => /시트에서 먼저 바뀐 1명/.test(d.message) && /김조장\(O\)/.test(d.message)),
   dialogs.map(d => d.message).join(' | '));
ok('9. 나머지는 저장된다', ATT['최빈칸1004']['2026-08-09'] === 'O', ATT['최빈칸1004']['2026-08-09']);

await page.screenshot({ path: `${SHOT}/dg-admin-att.png`, fullPage: true });

// ==========================================================================
// 온라인 → 현장 (v145) — 현장조 정하기 · 사전 배정 · 현장 참석, 그리고 종이 출석부. 규칙은 docs/RULES.md
//
// 조장이 더한 것 → 관리자 화면 → 그 주의 종이까지 한 줄로 이어 본다.
// ==========================================================================
{
  const mk = (id, name, team, no, role = '조원', location = '웨슬리홀') => ({ id, cohort_id: COHORT, name, phone: String(3000 + Number(id.slice(1))), team, team_no: no, location, role, lunch: 'O', status: 'active', age: 30 });
  const people = [...Array.from({ length: 12 }, (_, i) => mk(`c${i + 1}`, `현장원${i + 1}`, 'C3', i + 1, i ? '조원' : '조장')), mk('c20', '오부조', 'C5', 1, '조장'),
    mk('c31', '홍가람', 'O1', 1, '조원', '온라인'), mk('c32', '문하늘', 'O1', 2, '조원', '온라인'), mk('c33', '백다온', 'O2', 1, '조원', '온라인'), mk('c34', '서이든', 'O2', 2, '조장', '온라인')];
  const PAST = '2026-08-09', NEXT = '2026-08-16';
  const ofx = { members: people, sessions: SESSIONS, attendance: [{ member_id: 'c33', session_date: PAST, status: '과제' }],
                onsite: { teams: { c31: 'C3' }, records: [{ member_id: 'c31', session_date: '2026-08-02', onsite_team: 'C5', state: 'came', prev: '' }] } };
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-08-12T09:00:00Z'));
  const said = [], errs = [], sent = [];
  let answer = true, down = false;
  p.on('dialog', d => { said.push(d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
  p.on('pageerror', e => errs.push(e.message));
  await p.route('**/rest/v1/**', (route) => {
    const u = new URL(route.request().url()), t = u.pathname.split('/').pop(), date = (u.searchParams.get('session_date') || '').replace('eq.', '');
    if (down && t.startsWith('dg_onsite')) return route.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"PGRST205","message":"no table"}' });
    const body = t === 'dg_members' ? (u.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : people) : t === 'dg_sessions' ? SESSIONS
      : t === 'dg_attendance' ? ofx.attendance.filter(a => !/^\d{4}/.test(date) || a.session_date === date) : onsiteTable(ofx, t) || [];
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p.route('**/script.google.com/**', (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (body.action === 'onsite') sent.push(body);
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body.action === 'onsite' ? onsiteSave(ofx, body, TODAY, { admin: body.token === ADMIN_TOKEN }) : { success: true, today: TODAY }) });
  });
  await asAdmin(p, { members: people });
  const open = async () => {
    await p.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
    await p.waitForFunction(() => document.querySelectorAll('.team-card').length > 0);
    await p.click('.tab-btn[data-tab="attendance"]'); await p.click('[data-att-mode="onsite"]'); await p.waitForTimeout(300);
  };
  const k = (key) => p.locator(`[data-k="${key}"]`);
  const see = () => p.evaluate(() => {
    const t = (e) => (e ? e.innerText.replace(/\s+/g, ' ').trim() : null), r = document.getElementById('onsitePanel');
    return { hidden: r.hidden, team: !document.getElementById('attTeamPanel').hidden, session: r.querySelector('[data-k="session"]')?.value, all: t(r), sum: t(r.querySelector('.os-sum')), bar: t(r.querySelector('.os-bar')),
      rows: Object.fromEntries([...r.querySelectorAll('.os-row')].map(x => [x.querySelector('b').textContent, { text: t(x), place: x.querySelector('select').value, on: [...x.querySelectorAll('[aria-pressed="true"]')].map(b => b.className.replace(/os-btn |\s*on\b/g, '').trim()).join(), off: [...x.querySelectorAll('.os-btn:disabled')].length }])) };
  });
  await open();
  let v = await see();
  ok('현장: 출석 관리 안에서 바꿔 본다 — 조별 출석은 가려진다', !v.hidden && !v.team && v.session === PAST, JSON.stringify([v.hidden, v.team, v.session]));
  ok('현장: 정해진 분은 위에, 아직인 분은 접어 둔다', Object.keys(v.rows).join() === '홍가람' && /현장조가 정해진 분 1/.test(v.all) && /아직 정하지 않은 분 3/.test(v.all), v.all);
  await k('hist-c31').click();
  ok('현장: 지난 기록은 눌러서 본다 (그때 간 조로)', /현장에 1번 · 최근 17강/.test((await see()).rows.홍가람.text) && /17강 8\/2 · C5/.test((await see()).rows.홍가람.text), (await see()).rows.홍가람.text);
  await k('rest').click(); await k('q').fill('ㅁㅎㄴ'); v = await see();
  ok('현장: 아직인 분은 이름 · 초성으로 좁히고, 현장조를 고르기 전에는 못 누른다', Object.keys(v.rows).join() === '홍가람,문하늘' && /현장조를 먼저 고르세요/.test(v.rows.문하늘.text), JSON.stringify(v.rows));
  ok('현장: 고를 수 있는 현장조에 온라인 조는 없다', (await k('team-c32').locator('option').allInnerTexts()).join() === '현장조 고르기,C3 · 웨슬리홀,C5 · 웨슬리홀', (await k('team-c32').locator('option').allInnerTexts()).join());
  await k('team-c32').selectOption('C3'); v = await see();
  ok('현장: 지난 주에는 사전 배정을 못 누른다', v.rows.문하늘.off === 1 && await k('planned-c32').isDisabled() && /1명 바뀜 · 저장 전/.test(v.bar), JSON.stringify(v.rows.문하늘));
  await k('came-c32').click(); await k('q').fill('백다'); await k('team-c33').selectOption('C5'); await k('came-c33').click();
  v = await see();
  ok('현장: 저장 전에 몇 명이 어느 조인지 보인다', /현장 참석 2명/.test(v.sum) && /C3 1 · C5 1/.test(v.sum) && /2명 저장$/.test(v.bar), v.sum + v.bar);
  answer = false; await k('session').selectOption(NEXT); v = await see();
  ok('현장: 저장 안 한 것이 있으면 주차를 바꾸기 전에 묻는다', /저장하지 않은 변경 2명/.test(said.join()) && v.session === PAST && v.rows.문하늘.on === 'came', said.join());
  await p.click('[data-att-mode="team"]'); await p.click('[data-att-mode="onsite"]');
  ok('현장: 조별 출석에 다녀와도 고르던 것이 남는다', (await see()).rows.문하늘.on === 'came');
  answer = true; await k('save').click(); await p.waitForTimeout(400); v = await see();
  ok('현장: 저장은 바뀐 것만, 관리자 토큰으로 나간다', sent.length === 1 && sent[0].token === ADMIN_TOKEN && !sent[0].by && JSON.stringify(sent[0].people) === JSON.stringify([{ name: '문하늘', phone: '3032', state: 'came', onsite: 'C3' }, { name: '백다온', phone: '3033', state: 'came', onsite: 'C5' }]), JSON.stringify(sent[0]));
  ok("현장: 출석 칸이 '과제' 여서 O 를 안 넣은 분을 알린다", /2명 저장했습니다. 출석 칸에 다른 표기가 있어 O 를 넣지 않은 분: 백다온\(3033\) 과제/.test(v.bar) && /출석 칸이 '과제'입니다/.test(v.rows.백다온.text) && !/출석 칸이/.test(v.rows.문하늘.text), v.bar + JSON.stringify(v.rows));
  ok('현장: 출석은 온라인 조 줄에 들어간다', ofx.attendance.some(a => a.member_id === 'c32' && a.session_date === PAST && a.status === 'O'));

  // 조장이 더한 분이 그대로 보인다 · 고르는 중이면 덮지 않는다
  onsiteSave(ofx, { session: PAST, by: { name: '오부조', phone: '3020' }, people: [{ name: '서이든', uuid: 'c34', state: 'came' }] }, TODAY);
  await p.click('.tab-btn[data-tab="members"]'); await p.click('.tab-btn[data-tab="attendance"]'); await p.waitForTimeout(300); v = await see();
  ok('현장: 조장이 이름으로 더한 분이 여기 바로 나온다 (현장조까지)', v.rows.서이든?.on === 'came' && v.rows.서이든.place === 'C5', JSON.stringify(v.rows.서이든));

  // 다음 주: 기억한 현장조 · 사전 배정
  await k('session').selectOption(NEXT); await p.waitForTimeout(300); v = await see();
  ok('현장: 다음 주에도 현장조는 그대로고 표시는 비어 있다', v.rows.문하늘.place === 'C3' && !Object.values(v.rows).some(r => r.on), JSON.stringify(v.rows));
  ok('현장: 앞날에는 현장 참석을 못 누른다', await k('came-c32').isDisabled() && !(await k('planned-c32').isDisabled()));
  await k('planned-c32').click(); await k('planned-c31').click(); await k('save').click(); await p.waitForTimeout(400);
  ok('현장: 사전 배정은 출석을 넣지 않는다', !ofx.attendance.some(a => a.session_date === NEXT) && ofx.onsite.records.filter(r => r.state === 'planned').length === 2);
  await p.screenshot({ path: `${SHOT}/dg-admin-onsite.png`, fullPage: true });

  // 종이 — 그 주에 처리한 분만, 현장조 맨 아래에
  await p.click('.tab-btn[data-tab="print"]'); await p.waitForSelector('.pr-sheet');
  const paper = async (date) => {
    await p.selectOption('#prSessionPicker', date); await p.waitForTimeout(500);
    return p.$$eval('.pr-sheet', els => Object.fromEntries(els.map(e => [e.dataset.team, { sub: e.querySelector('.pr-sub').textContent, rows: [...e.querySelectorAll('tbody tr')].map(r => (r.classList.contains('pr-guest') ? '손님 ' : '') + r.innerText.replace(/\s+/g, ' ').trim()),
      fill: parseFloat(e.querySelector('.pr-page').style.getPropertyValue('--pr-row')) * e.querySelectorAll('tbody tr').length + 3 + parseFloat(e.querySelector('.pr-page').style.getPropertyValue('--pr-note')) }])));
  };
  let sheet = await paper(NEXT);
  const guests = (t) => sheet[t].rows.filter(r => r.startsWith('손님'));
  ok('종이: 그 주에 처리한 분만 현장조 맨 아래에 나온다', guests('C3').join('|') === '손님 + 홍가람3031 온라인 · O1 온라인에서 참석|손님 + 문하늘3032 온라인 · O1 온라인에서 참석' && sheet.C3.rows.slice(-2).every(r => r.startsWith('손님')) && !guests('C5').length, JSON.stringify(guests('C3')));
  ok('종이: 인원수에는 안 넣고 따로 적는다', /인원 12명/.test(sheet.C3.sub) && /온라인에서 2명/.test(sheet.C3.sub) && !/온라인에서/.test(sheet.C5.sub), sheet.C3.sub);
  ok('종이: 줄이 늘어도 A4 한 장을 넘지 않는다', sheet.C3.fill <= 233 && sheet.C3.fill > 225, String(sheet.C3.fill));
  ok('종이: 온라인 조의 장에는 그대로 있다', sheet.O1.rows.length === 2 && !guests('O1').length);
  sheet = await paper(PAST);
  ok('종이: 다른 주는 그 주에 온 분만', guests('C3').length === 1 && /문하늘/.test(guests('C3')[0]) && guests('C5').length === 2, JSON.stringify([guests('C3'), guests('C5')]));

  // 표가 아직 없을 때 (SQL 을 안 돌렸다)
  down = true; await open(); v = await see();
  ok('현장: 표가 없으면 무엇을 실행할지 알린다', /dg_onsite\.sql/.test(v.all), v.all);
  await p.click('.tab-btn[data-tab="print"]'); await p.waitForSelector('.pr-sheet'); sheet = await paper(NEXT);
  ok('종이: 표가 없어도 출석부는 예전처럼 나온다', sheet.C3.rows.length === 12 && !guests('C3').length);
  ok('현장: 화면 오류가 없다', !errs.length, errs.join());
  await ctx.close();
}

await browser.close();
server.close();

done();
