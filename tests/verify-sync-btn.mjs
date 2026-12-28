// 관리자 페이지의 '시트에서 지금 가져오기' · '화면 새로 고침' 검증.

import { readFileSync } from 'node:fs';

import { serveRepo, launch, makeReporter, ROOT, asAdmin, ADMIN_TOKEN } from './lib/harness.mjs';

const PORT = 8095;
const server = await serveRepo(PORT);

const COHORT = 'DG-2026';
let MEMBERS = [
  { id: 'u1', cohort_id: COHORT, name: '김조장', phone: '1001', team: 'Y1', team_no: 1,
    role: '조장', location: '웨슬리홀', lunch: 'O', status: 'active', age: 30 },
];
const SESSIONS = [{ session_date: '2026-08-09', label: '08/09', name: '18강' }];

const { ok, done } = makeReporter('시트 동기화 버튼');

const browser = await launch();
const page = await (await browser.newContext()).newPage();
page.on('pageerror', e => console.log('   [pageerror] ' + e.message));

let memberFetches = 0;
// 마지막 동기화 줄이 무엇을 보여주는지 갈아 끼우며 본다.
let syncLogRows = [{
  finished_at: '2026-08-22T04:20:00Z',
  members: 242, attendance: 4884, lunch: 1738, homework: 3800, seconds: 153,
}];
await page.route('**/rest/v1/**', route => {
  const url = new URL(route.request().url());
  const table = url.pathname.split('/').pop();
  let body = [];
  if (table === 'dg_members') {
    if (url.searchParams.get('select') === 'cohort_id') body = [{ cohort_id: COHORT }];
    else { memberFetches++; body = MEMBERS; }
  } else if (table === 'dg_sessions') body = SESSIONS;
  else if (table === 'dg_sync_log') body = syncLogRows;
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});

// GAS 는 동기화 요청만 받는다
const posts = [];
let gasReply = { success: true, version: 24, message: '동기화를 요청했습니다. 보통 1~2분 걸립니다.' };
await page.route('**/script.google.com/**', route => {
  const req = route.request();
  if (req.method() === 'POST') {
    posts.push({
      contentType: req.headers()['content-type'] || '',
      body: JSON.parse(req.postData() || '{}'),
    });
    return route.fulfill({ status: 200, contentType: 'application/json',
                           body: JSON.stringify(gasReply) });
  }
  route.fulfill({ status: 200, contentType: 'application/json',
                  body: JSON.stringify({ success: true }) });
});

await asAdmin(page);
await page.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });

// 화면 진입 애니메이션이 끝날 때까지 기다렸다가 본다.
// 한 번만 찍으면 애니메이션 중간을 집어 '안 보인다' 가 나온다.
const syncVisible = await page.locator('#syncBtn')
  .waitFor({ state: 'visible', timeout: 10000 }).then(() => true).catch(() => false);
const syncEnabled = await page.locator('#syncBtn').isEnabled();
ok('동기화 버튼이 보이고 누를 수 있다', syncVisible && syncEnabled,
   `visible=${syncVisible} enabled=${syncEnabled}`);

// --- 가져오기 -------------------------------------------------------------
await page.click('#syncBtn');
await page.waitForTimeout(600);

ok('GAS 로 action:sync 를 보낸다', posts[0]?.body?.action === 'sync',
   JSON.stringify(posts[0]?.body));
ok('CORS preflight 를 피하려 text/plain 으로 보낸다',
   /text\/plain/.test(posts[0]?.contentType || ''), posts[0]?.contentType);
// GitHub 토큰은 GAS 의 스크립트 속성에만 있다 — 앱은 그것을 모르고 보내지도 않는다.
ok('GitHub 토큰을 앱에서 보내지 않는다',
   !JSON.stringify(posts[0]?.body || {}).match(/ghp_|github_pat/i),
   JSON.stringify(posts[0]?.body));
// 앱이 보내는 것은 **관리자 로그인 토큰**이다 (v134). GAS(v34~)가 그것을 Supabase 에
// 물어 관리자인지 확인한 뒤에만 동기화를 돌린다 — 예전에는 주소만 알면 누구나 돌렸다.
ok('관리자 로그인 토큰을 함께 보낸다', posts[0]?.body?.token === ADMIN_TOKEN,
   JSON.stringify(posts[0]?.body));

const info1 = await page.$eval('#syncInfo', el => el.textContent.trim());
// '눌러 주세요' 가 아니라 '저절로' 다 — 끝 표시(dg_sync_log)를 보고 화면이 스스로 읽는다.
ok('가져오는 중이라고 말한다', /가져오는 중입니다 · 0초 지남/.test(info1) && /저절로 새로 읽습니다/.test(info1), info1);

ok('연타 방지 — 버튼이 잠긴다', await page.$eval('#syncBtn', el => el.disabled));

// --- 마지막 동기화 줄 ------------------------------------------------------
//
// 이 줄이 없어서 dg_sync_log 에 한 줄도 안 쌓이는 채로 51일이 지나도 아무도
// 몰랐다 — 시퀀스 권한이 빠져 insert 가 막혔는데 Actions 로그에만 찍혔다.
await page.waitForFunction(
  () => (document.getElementById('syncLast')?.textContent || '').length > 0,
  null, { timeout: 10000 });
const last1 = await page.$eval('#syncLast', el => el.textContent.trim());
// ko-KR 로 찍으므로 '8. 22. 오후 1:20' 꼴이다. 04:20 UTC = 13:20 KST.
ok('마지막 동기화 시각을 보여준다',
   /마지막 동기화/.test(last1) && /8\.\s*22\./.test(last1) && /1:20/.test(last1), last1);
ok('걸린 시간을 적는다', /2분 33초 걸림/.test(last1), last1);
ok('얼마나 지났는지 적는다', /\(\d+일 전\)/.test(last1), last1);
ok('건수까지 적는다', /출석 4884/.test(last1) && /과제 3800/.test(last1), last1);
ok('평소에는 경고가 아니다',
   !(await page.$eval('#syncLast', el => el.className)).includes('warn'),
   await page.$eval('#syncLast', el => el.className));

// **줄이 하나도 없으면 경고.** 이것이 이번에 놓쳤던 바로 그 상태다 —
// 표는 있는데 시퀀스 권한이 없어 insert 가 막혀 영영 비어 있었다.
syncLogRows = [];
const p3 = await (await browser.newContext()).newPage();
await p3.route('**/rest/v1/**', route => {
  const t = new URL(route.request().url()).pathname.split('/').pop();
  const body = t === 'dg_members'
    ? (new URL(route.request().url()).searchParams.get('select') === 'cohort_id'
        ? [{ cohort_id: COHORT }] : MEMBERS)
    : t === 'dg_sessions' ? SESSIONS : [];
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});
await p3.route('**/script.google.com/**', route =>
  route.fulfill({ status: 200, contentType: 'application/json',
                  body: JSON.stringify({ success: true, data: [], sessions: [] }) }));
await asAdmin(p3);
await p3.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
await p3.waitForFunction(
  () => (document.getElementById('syncLast')?.textContent || '').length > 0,
  null, { timeout: 15000 });
const lastNone = await p3.$eval('#syncLast', el =>
  ({ text: el.textContent.trim(), cls: el.className }));
ok('기록이 없으면 경고로 알린다',
   /동기화 기록이 없습니다/.test(lastNone.text) && lastNone.cls.includes('warn'),
   JSON.stringify(lastNone));
ok('무엇을 해야 하는지까지 적는다', /dg_sync_log\.sql/.test(lastNone.text), lastNone.text);
await p3.context().close();

// --- 김밥을 못 읽은 동기화 --------------------------------------------------
//
// 2026-10 실제로 난 일: 김밥 탭의 id 머리글이 6행으로 밀려 GAS 가 김밥을 못
// 읽었다. 동기화는 김밥을 넣지도 지우지도 않고 lunch 를 null 로 남긴다.
// 예전에는 이 줄이 '김밥 0' 을 그냥 숫자로 보여줘서 열흘 동안 아무도 몰랐다.
const lastLineWith = async (row) => {
  const pg = await (await browser.newContext()).newPage();
  await pg.route('**/rest/v1/**', route => {
    const u = new URL(route.request().url());
    const t = u.pathname.split('/').pop();
    const body = t === 'dg_members'
      ? (u.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS)
      : t === 'dg_sessions' ? SESSIONS
      : t === 'dg_sync_log' ? [row] : [];
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await pg.route('**/script.google.com/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json',
                    body: JSON.stringify({ success: true, data: [], sessions: [] }) }));
  await asAdmin(pg);
  await pg.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
  await pg.waitForFunction(
    () => (document.getElementById('syncLast')?.textContent || '').length > 0,
    null, { timeout: 15000 });
  const got = await pg.$eval('#syncLast', el => ({ text: el.textContent.trim(), cls: el.className }));
  await pg.context().close();
  return got;
};

const unread = await lastLineWith({
  finished_at: '2026-10-17T10:50:51Z', members: 253, attendance: 5387, lunch: null, homework: 4266,
});
ok('김밥을 못 읽은 동기화는 빨갛게 알린다',
   /김밥을 못 읽었습니다/.test(unread.text) && unread.cls.includes('warn'), JSON.stringify(unread));
ok('무엇을 봐야 하는지 적는다 — 탭 이름 · id 머리글 · 날짜 머리글',
   /탭 이름/.test(unread.text) && /id 머리글/.test(unread.text) && /10\/18/.test(unread.text),
   unread.text);
ok('앱의 김밥이 옛것이라고 말한다', /지난번 그대로/.test(unread.text), unread.text);

// 신청이 정말 0건인 것은 고장이 아니다 — 그냥 숫자다.
const zero = await lastLineWith({
  finished_at: '2026-10-17T10:50:51Z', members: 253, attendance: 5387, lunch: 0, homework: 4266,
});
ok("'김밥 0' 은 경고가 아니다 (못 읽음과 다르다)",
   !zero.cls.includes('warn') && /김밥 0/.test(zero.text), JSON.stringify(zero));
// 예전 줄에는 걸린 시간이 없다. 0초라고 지어내지 않는다.
ok('걸린 시간을 모르면 적지 않는다', !/걸림|null|undefined/.test(zero.text), zero.text);

// --- 실패 응답 -------------------------------------------------------------
gasReply = { success: false, version: 24, message: '워크플로를 찾지 못했습니다 (a/b · x.yml).' };
await page.evaluate(() => { document.getElementById('syncBtn').disabled = false; });
await page.click('#syncBtn');
await page.waitForTimeout(600);
const info2 = await page.$eval('#syncInfo', el => el.textContent.trim());
const cls2 = await page.$eval('#syncInfo', el => el.className);
ok('실패 사유를 그대로 보여준다', /워크플로를 찾지 못했습니다/.test(info2), info2);

// GAS 가 관리자 토큰을 거절했다 (만료 · 표시가 떼인 계정). 할 일은 다시 로그인하는 것이다.
gasReply = { success: false, version: 34, code: 'admin-required', message: '관리자 로그인이 필요합니다.' };
await page.evaluate(() => { document.getElementById('syncBtn').disabled = false; });
await page.click('#syncBtn');
await page.waitForTimeout(600);
const infoAdmin = await page.$eval('#syncInfo', el => el.textContent.trim());
ok('관리자 확인에 걸리면 다시 로그인하라고 말한다', /다시 로그인/.test(infoAdmin), infoAdmin);
ok('실패는 실패로 표시된다', cls2.includes('fail'), cls2);

// --- 화면 새로 고침 --------------------------------------------------------
MEMBERS = [...MEMBERS, {
  id: 'u2', cohort_id: COHORT, name: '새로온이', phone: '1002', team: 'Y1', team_no: 2,
  role: '조원', location: '웨슬리홀', lunch: 'X', status: 'active', age: 31,
}];
const before = memberFetches;
await page.click('#syncReloadBtn');
await page.waitForTimeout(900);

ok('새로 고침이 데이터를 다시 읽는다', memberFetches > before, `${memberFetches - before}회`);
const names = await page.$$eval('.member-card-id', els => els.map(e => e.textContent.trim()));
ok('추가된 인원이 화면에 나온다', names.some(n => n.includes('새로온이')), names.join(', '));
const info3 = await page.$eval('#syncInfo', el => el.textContent.trim());
ok('새로 고침 결과를 알린다', /읽었습니다/.test(info3), info3);

// --- 자동 동기화 주기 --------------------------------------------------------
//
// 과제·김밥·명단은 이 워크플로로만 DB 에 들어온다 (GAS 10분 트리거는 출석만).
// 하루 한 번이던 때는 낮에 낸 과제가 다음 날까지 앱에 안 보였다.
const yml = readFileSync(`${ROOT}/.github/workflows/sync-db.yml`, 'utf8');
const cron = (yml.match(/cron:\s*'([^']+)'/) || [])[1] || '';
ok('예약 실행이 하루 한 번보다 잦다', cron === '20 */2 * * *', cron || '(없음)');
ok('정각은 피한다 — GitHub 예약은 정각에 30~45분씩 밀린다',
   !/^0\s/.test(cron), cron);

// 화면이 알려주는 다음 시각이 그 cron 과 같아야 한다. 두 곳이 어긋나면
// 화면이 거짓말을 하고, 사람은 오지 않을 시각을 기다린다.
//
// 시계를 고정하고 실제 화면 문구를 읽는다 — 규칙을 검증 쪽에 옮겨 적으면
// 화면이 틀려도 검증은 통과한다.
async function syncInfoAt(iso) {
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.clock.setFixedTime(new Date(iso));
  await p2.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    let body = [];
    if (table === 'dg_members') {
      body = url.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS;
    } else if (table === 'dg_sessions') body = SESSIONS;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p2.route('**/script.google.com/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json',
                    body: JSON.stringify({ success: true }) }));
  await asAdmin(p2);
  await p2.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
  await p2.waitForFunction(() => document.getElementById('syncInfo')?.textContent.includes('다음'),
                           null, { timeout: 20000 });
  const text = await p2.$eval('#syncInfo', el => el.textContent.trim());
  await ctx.close();
  return text;
}

// KST = UTC+9. 04:20 UTC = 오후 1:20, 06:20 UTC = 오후 3:20, 00:20 UTC = 오전 9:20
const at0400 = await syncInfoAt('2026-08-22T04:00:00Z');   // 04:20 이 아직 안 지났다
ok('아직 안 지난 짝수 시는 그대로', /다음 오후 1:20 무렵/.test(at0400), at0400);

const at0430 = await syncInfoAt('2026-08-22T04:30:00Z');   // 지났으니 06:20
ok('지나갔으면 두 시간 뒤', /다음 오후 3:20 무렵/.test(at0430), at0430);

const at0330 = await syncInfoAt('2026-08-22T03:30:00Z');   // 홀수 시 → 04:20
ok('홀수 시에는 다음 짝수 시', /다음 오후 1:20 무렵/.test(at0330), at0330);

const at2330 = await syncInfoAt('2026-08-22T23:30:00Z');   // 날을 넘긴다
ok('자정을 넘겨도 이어진다', /다음 오전 9:20 무렵/.test(at2330), at2330);

// cron 은 2시간이지만 GitHub 이 예약을 흘려 실측은 하루 네 번쯤이다. 화면이
// '2시간마다' 라고 단언하면 그 시각에 안 온 것을 고장으로 읽는다.
ok('두세 시간마다라고 알린다', /두세 시간마다/.test(at0400), at0400);
// '무렵' 인 이유: GitHub 의 예약 실행은 30~45분씩 밀린다. 딱 떨어지는 시각을
// 적으면 그 시각에 안 돌았을 때 고장으로 읽힌다.
ok("'무렵' 이라고 적는다 — 예약 실행은 밀린다", /무렵/.test(at0400), at0400);

await page.screenshot({ path: 'tests/.shots/dg-sync-btn.png' });

// --- 기수 마무리 · DB 백업 ---------------------------------------------------
//
// 탭마다 나눠 부른다. 끝(finish)까지 가야 시트에 백업 표시가 남고, 그래야 비우기가 열린다 —
// 중간에 실패했는데 '마쳤다' 고 하면 백업 없이 비우려 들게 된다.
{
  const ctx = await browser.newContext();
  const p = await ctx.newPage();
  const asked = [], TABS = ['출석부(DB)', '과제제출', '결석자(9강)'];
  let runsReply = { status: 200, body: [] }, onTab = () => null, startReply = null, runsAsked = 0;
  await p.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url()), table = url.pathname.split('/').pop();
    if (table === 'dg_archive') asked.push('줄 내용을 읽었다');
    if (table === 'dg_archive_runs') { runsAsked++; return route.fulfill({ status: runsReply.status, contentType: 'application/json', body: JSON.stringify(runsReply.body) }); }
    const body = table === 'dg_members' ? (url.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS) : table === 'dg_sessions' ? SESSIONS : [];
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p.route('**/script.google.com/**', route => {
    const req = route.request();
    const reply = (o) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ success: true, version: 39, ...o }) });
    if (req.method() !== 'POST') return reply({});
    const b = JSON.parse(req.postData());
    asked.push([b.action, b.step, b.tab].filter(Boolean).join(' '));
    if (b.token !== ADMIN_TOKEN) return reply({ success: false, code: 'admin-required' });
    if (b.step === 'start') return reply(startReply || { run: 'r1', cohort: COHORT, tabs: TABS, skipped: ['시트2'] });
    if (b.step === 'finish') return reply({ cohort: COHORT, finishedAt: '2027-01-04T03:00:00Z', tabs: 3, view: 1, rows: 33 });
    const special = onTab(b.tab);
    if (special === 'abort') return route.abort();
    return reply(special || { tab: b.tab, rows: 11, notes: 0 });
  });
  await asAdmin(p);
  await p.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelectorAll('.team-card').length > 0, null, { timeout: 20000 });
  const info = () => p.$eval('#backupInfo', el => ({ text: el.textContent.trim(), cls: el.className }));
  const chips = () => p.$$eval('#backupTabs li', els => els.map(e => e.textContent));
  const until = (re) => p.waitForFunction((s) => new RegExp(s).test(document.getElementById('backupInfo').textContent), re, { timeout: 8000 });
  const press = async () => { asked.length = 0; await p.click('#backupBtn'); await p.waitForFunction(() => !document.getElementById('backupBtn').disabled, null, { timeout: 8000 }); };

  ok('백업: 평소에는 접혀 있고 기록도 안 묻는다', !(await p.locator('#backupBtn').isVisible()) && runsAsked === 0);
  await p.click('#courseEnd summary');
  await until('백업한 적이');
  ok('백업: 한 적이 없으면 없다고 한다', (await chips()).length === 0);

  let dropped = 0;
  onTab = (t) => (t === '과제제출' && !dropped++ ? 'abort' : null);        // 응답이 한 번 끊겼다
  await press();
  const good = await info();
  ok('백업: 시작 → 탭마다 → 끝 차례로 부르고, 끊긴 탭은 한 번 더 부른다',
     asked.join(' / ') === ['archive start', 'archive tab 출석부(DB)', 'archive tab 과제제출', 'archive tab 과제제출', 'archive tab 결석자(9강)', 'archive finish'].join(' / '), asked.join(' / '));
  ok('백업: 끝나면 언제 · 몇 탭 · 몇 줄인지와 뺀 탭을 알린다',
     good.cls.includes('ok') && /DG-2026 백업을 마쳤습니다/.test(good.text) && /1\. 4\./.test(good.text) && /탭 3개\(보기용 1개 포함\) · 33줄/.test(good.text) && /담지 않은 탭 1개/.test(good.text), good.text);
  ok('백업: 탭마다 줄 수를 보여 준다', (await chips()).join() === '출석부(DB) 11줄,과제제출 11줄,결석자(9강) 11줄', (await chips()).join());
  await p.setViewportSize({ width: 375, height: 760 });
  ok('백업: 폰에서도 가로로 안 넘친다', await p.evaluate(() => document.getElementById('courseEnd').scrollWidth <= document.getElementById('courseEnd').clientWidth));
  await p.locator('#courseEnd').screenshot({ path: 'tests/.shots/dg-backup.png' });

  onTab = (t) => (t === '과제제출' ? { success: false, message: "'과제제출' 이 11줄 가운데 9줄만 들어갔습니다. 다시 누르세요." } : null);
  await press();
  const bad = await info();
  ok('백업: 한 탭이라도 안 맞으면 끝내지 않고 까닭을 말한다',
     bad.cls.includes('fail') && /끝나지 않았습니다.*9줄만/.test(bad.text) && !asked.some(a => /finish|9강/.test(a)), `${bad.text} | ${asked.join(' / ')}`);
  onTab = () => null;

  startReply = { success: false, version: 35, message: '저장할 출결이 없습니다.' };
  await press();
  ok('백업: 옛 스크립트면 무엇을 재배포할지 알린다', /v39 를 재배포/.test((await info()).text), (await info()).text);
  startReply = { version: 38, run: 'r1', cohort: COHORT, tabs: TABS, skipped: [] };
  await press();
  ok('백업: 보기용을 모르는 스크립트(v38)가 된다고 해도 담지 않는다', /v39 를 재배포/.test((await info()).text) && asked.join() === 'archive start', asked.join(' / '));
  startReply = { success: false, code: 'admin-required' };
  await press();
  ok('백업: 로그인이 만료됐으면 다시 로그인하라고 한다', /다시 로그인/.test((await info()).text));

  const reopen = async () => { await p.click('#courseEnd summary'); await p.click('#courseEnd summary'); };
  runsReply = { status: 200, body: [{ cohort_id: COHORT, finished_at: '2027-01-04T03:00:00Z', tabs: { '김밥': { rows: 250 } } }] };
  await reopen(); await until('마지막 백업');
  ok('백업: 다시 열면 마지막 백업을 보여 준다', /DG-2026/.test((await info()).text) && (await chips()).join() === '김밥 250줄');
  runsReply = { status: 404, body: { message: 'x' } };
  await reopen(); await until('dg_archive.sql');
  ok('백업: 표가 없으면 무엇을 실행할지 알린다', (await info()).cls.includes('fail'));
  ok('백업: 화면은 담긴 줄 내용을 읽지 않는다', !asked.includes('줄 내용을 읽었다'));
  await ctx.close();
}

// --- 자동 새로고침 ----------------------------------------------------------
//
// 이 절이 겨누는 버그: 폴링이 dg_members.updated_at 을 보고 있었다. 그런데
// 동기화는 dg_members 를 **맨 먼저** 쓴다. 출석·과제가 아직 안 들어온 시점에
// 새로고침이 돌았고, 깃발을 먼저 올려 버려 **두 번째 새로고침이 영영 안 왔다.**
//
// 그래서 화면은 동기화가 **다 끝나고** 남기는 dg_sync_log 한 줄만 봐야 한다.

/**
 * 폴링만 보는 창을 따로 연다. 시계를 가짜로 세워 두고 앞으로 감는다 —
 * 진짜로 2분을 기다리면 검증이 못 쓸 만큼 느려진다.
 */
async function pollCase({ syncLogStatus = 200, hidden = false, noSecondsColumn = false, beforeClick = null } = {}) {
  const ctx = await browser.newContext();
  if (hidden) {
    await ctx.addInitScript(() =>
      Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }));
  }
  const p2 = await ctx.newPage();
  await p2.clock.install({ time: new Date('2026-08-22T04:00:00Z') });

  const state = {
    members: [...MEMBERS],
    syncMark: '2026-08-22T04:20:00Z',
    attMark: '2026-08-22T04:20:00Z',
    seconds: 77,
    memberFetches: 0,
    syncLogHits: 0,
    attHits: 0,
  };

  await p2.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    if (table === 'dg_sync_log') {
      state.syncLogHits++;
      if (syncLogStatus !== 200) {
        return route.fulfill({ status: syncLogStatus, contentType: 'application/json',
                               body: JSON.stringify({ message: 'relation does not exist' }) });
      }
      // supabase/dg_sync_seconds.sql 을 아직 안 돌린 DB — 실제 PostgREST 의 답 그대로
      if (noSecondsColumn && /seconds/.test(url.searchParams.get('select'))) {
        return route.fulfill({ status: 400, contentType: 'application/json',
          body: JSON.stringify({ code: '42703', message: 'column dg_sync_log.seconds does not exist' }) });
      }
      return route.fulfill({ status: 200, contentType: 'application/json',
        body: JSON.stringify([{ finished_at: state.syncMark, members: 1, attendance: 1, lunch: 1, homework: 1,
                                ...(noSecondsColumn ? {} : { seconds: state.seconds }) }]) });
    }
    if (table === 'dg_attendance') {
      state.attHits++;
      return route.fulfill({ status: 200, contentType: 'application/json',
                             body: JSON.stringify([{ updated_at: state.attMark }]) });
    }
    let body = [];
    if (table === 'dg_members') {
      if (url.searchParams.get('select') === 'cohort_id') body = [{ cohort_id: COHORT }];
      else { state.memberFetches++; body = state.members; }
    } else if (table === 'dg_sessions') body = SESSIONS;
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p2.route('**/script.google.com/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json',
                    body: JSON.stringify({ success: true, version: 24, message: '요청했습니다.' }) }));

  await asAdmin(p2);
  await p2.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
  await p2.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
  // 가져오기를 눌러 촘촘한 폴링(5초)을 켠다.
  // 화면이 마지막 동기화를 다 읽은 뒤에 누른다. 안 기다리면 '들고 있던 옛 기록' 이 없는 채로 눌린다.
  await p2.waitForFunction(() => document.getElementById('syncLast').textContent.trim(), null, { timeout: 10000 });
  beforeClick?.(state);
  await p2.click('#syncBtn');
  await p2.waitForTimeout(300);

  state.tick = async (ms = 11000) => { await p2.clock.runFor(ms); await p2.waitForTimeout(400); };
  state.close = () => ctx.close();
  state.page = p2;
  state.info = () => p2.$eval('#syncInfo', el => el.textContent.trim());
  state.infoClass = () => p2.$eval('#syncInfo', el => el.className);
  state.last = () => p2.$eval('#syncLast', el => el.textContent.trim());
  // 가짜 시계는 가만두면 실제 시간만큼도 흐른다. 초를 하나씩 세는 검증은 세워 두고 감는다.
  state.freeze = async () => p2.clock.pauseAt(await p2.evaluate(() => Date.now()) + 50);
  state.setHidden = (v) => p2.evaluate(h => {
    Object.defineProperty(document, 'hidden', { get: () => h, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, v);
  state.locked = () => p2.$eval('#syncBtn', el => el.disabled);
  return state;
}

{
  const c = await pollCase();

  // (1) dg_members 만 바뀐 상태 — 동기화가 아직 안 끝났다. 읽으면 안 된다.
  const before = c.memberFetches;
  c.members = [...c.members, {
    id: 'u9', cohort_id: COHORT, name: '아직안끝남', phone: '1009', team: 'Y1', team_no: 9,
    role: '조원', location: '웨슬리홀', lunch: 'X', status: 'active', age: 33,
  }];
  await c.tick();
  ok('끝 표시가 그대로면 다시 읽지 않는다', c.memberFetches === before,
     `${c.memberFetches - before}회 더 읽음`);
  ok('끝 표시를 실제로 보고 있다', c.syncLogHits > 0, `${c.syncLogHits}회 조회`);

  // (2) 끝 표시가 바뀌었다 — 이제 읽는다.
  c.syncMark = '2026-08-22T04:31:00Z';
  await c.tick();
  ok('끝 표시가 바뀌면 다시 읽는다', c.memberFetches > before,
     `${c.memberFetches - before}회 더 읽음`);
  const names = await c.page.$$eval('.member-card-id', els => els.map(e => e.textContent.trim()));
  ok('새 인원이 화면에 나온다', names.some(n => n.includes('아직안끝남')), names.join(', '));

  // (3) 같은 표시로는 또 읽지 않는다 (헛 새로고침 없음)
  const after = c.memberFetches;
  await c.tick();
  ok('같은 끝 표시로는 또 읽지 않는다', c.memberFetches === after,
     `${c.memberFetches - after}회 더 읽음`);

  await c.close();
}

{
  // 표가 아직 없으면(마이그레이션 전) dg_attendance.updated_at 으로 물러난다.
  const c = await pollCase({ syncLogStatus: 404 });
  await c.tick();
  ok('끝 표시 표가 없으면 dg_attendance 로 물러난다', c.attHits > 0, `${c.attHits}회 조회`);

  const before = c.memberFetches;
  c.attMark = '2026-08-22T04:33:00Z';
  await c.tick();
  ok('물러난 뒤에도 바뀌면 다시 읽는다', c.memberFetches > before,
     `${c.memberFetches - before}회 더 읽음`);
  await c.close();
}

{
  // 배경 탭에서는 쉰다. 켜 둔 창이 여럿이면 그만큼 헛 요청이 나간다.
  const c = await pollCase({ hidden: true });
  const before = c.syncLogHits;
  await c.tick();
  await c.tick();
  ok('배경 탭이면 요청이 안 나간다', c.syncLogHits === before,
     `${c.syncLogHits - before}회 더 조회`);
  await c.close();
}

// --- 가져오는 동안의 표시 ------------------------------------------------------
//
// 버튼을 누르고 끝날 때까지 화면에 움직이는 것이 없었다. 돌고 있는지 멈췄는지 알 수 없어
// 또 누르게 된다. 5초마다 지난 시간을 고쳐 적고, 끝나면 시각과 걸린 시간을 적는다.
// 서로 상관없는 경우들이라 한꺼번에 돌린다 (창이 저마다 따로다).
await Promise.all([
async () => {
  const c = await pollCase();
  await c.freeze();
  const seen = [await c.info()];
  // 눌러서 답이 온 때부터 5초씩. 시계를 5초 감을 때마다 글이 한 번씩 바뀌어야 한다.
  for (let i = 0; i < 13; i++) { await c.tick(5000); seen.push(await c.info()); }
  const shown = seen.map(t => (t.match(/중입니다 · (.+?) 지남/) || [])[1]);
  const want = ['0초', '5초', '10초', '15초', '20초', '25초', '30초', '35초', '40초', '45초', '50초', '55초', '1분', '1분 5초'];
  ok('5초마다 지난 시간을 고쳐 적는다', JSON.stringify(shown) === JSON.stringify(want), shown.join(' · '));
  ok('1분이 지나도 끝나지 않았으면 버튼은 잠겨 있다', await c.locked());

  // 도는 동안 [화면 새로 고침] 을 눌러도 끝난 것으로 읽지 않는다.
  await c.page.click('#syncReloadBtn');
  await c.page.waitForTimeout(400);
  await c.tick(5000);
  ok('도는 중에 화면을 새로 고쳐도 계속 센다', /가져오는 중입니다 · 1분 10초/.test(await c.info()), await c.info());

  c.syncMark = '2026-08-22T04:01:17Z';
  await c.tick(5000);
  await c.page.waitForTimeout(300);
  const doneText = await c.info();
  ok('끝나면 걸린 시간을 적는다', /동기화가 끝나/.test(doneText) && /1분 17초 걸림/.test(doneText), doneText);
  const lastText = await c.last();
  ok('마지막 동기화 줄도 새 시각 · 걸린 시간으로 바뀐다',
     /오후 1:01/.test(lastText) && /방금/.test(lastText) && /1분 17초 걸림/.test(lastText), lastText);
  ok('끝나면 버튼이 풀린다', !(await c.locked()));

  // 끝난 뒤에는 다시 쉰다. 5초마다 묻기를 계속하면 켜 둔 화면마다 헛 요청이 나간다.
  const hits = c.syncLogHits;
  await c.tick(60000);
  ok('끝난 뒤에는 5초마다 묻지 않는다', c.syncLogHits - hits <= 1, `1분에 ${c.syncLogHits - hits}회`);
  ok('끝난 뒤에는 글도 그대로다', (await c.info()) === doneText, await c.info());
  await c.tick(120000);
  ok("'N분 전' 은 저절로 고쳐진다", /\([23]분 전\)/.test(await c.last()), await c.last());
  await c.close();
},
async () => {
  // 화면을 열자마자 누르고 시트 창에 갔다가, 다 끝난 뒤에 돌아온다. 그동안 화면은 쉬고 있었다.
  const c = await pollCase();
  await c.freeze();
  await c.setHidden(true);
  await c.tick(22 * 60000);
  ok('다른 창을 보는 동안에는 실패라고 단정하지 않는다', !/끝나지 않았습니다/.test(await c.info()), await c.info());
  c.syncMark = '2026-08-22T04:01:17Z';
  await c.setHidden(false);
  await c.tick(5000);
  await c.page.waitForTimeout(400);
  ok('돌아오면 끝난 것을 알아챈다', /동기화가 끝나/.test(await c.info()), await c.info());
  await c.close();
},
async () => {
  // 누르기 조금 전에 끝난 다른 동기화를 방금 누른 것으로 읽지 않는다.
  const c = await pollCase({ beforeClick: (s) => { s.syncMark = '2026-08-22T03:59:58Z'; } });
  await c.tick(10000);
  ok('누르기 전에 끝난 것을 이번 것으로 치지 않는다', /가져오는 중입니다 · 10초/.test(await c.info()), await c.info());
  await c.close();
},
async () => {
  // 워크플로가 실패하면 끝 표시가 영영 안 온다. 끝없이 세지 말고 사실대로 말한다.
  const c = await pollCase();
  await c.tick(4.5 * 60000);
  ok('4분대까지는 보통이라고 한다', /보통 1~4분 걸립니다/.test(await c.info()), await c.info());
  await c.tick(60000);
  ok('5분이 넘으면 다시 해 보는 중이라고 말한다',
     /가져오는 중입니다 · 5분/.test(await c.info()) && /오래 걸리고 있습니다/.test(await c.info()), await c.info());
  await c.tick(15.4 * 60000);
  ok('20분 넘게는 기다려 준다 (워크플로가 20분까지 돈다)', /가져오는 중입니다 · 20분/.test(await c.info()), await c.info());
  await c.tick(10000);
  await c.page.waitForTimeout(400);
  const text = await c.info();
  ok('끝내 안 끝나면 실패한 것 같다고 말한다',
     /21분이 지나도 끝나지 않았습니다/.test(text) && (await c.infoClass()).includes('fail'), text);
  ok('그때는 다시 누를 수 있다', !(await c.locked()));
  await c.close();
},
async () => {
  // SQL 을 아직 안 돌린 DB. 앱이 먼저 나가도 멀쩡한 기록을 '없다' 고 하면 안 된다.
  const c = await pollCase({ noSecondsColumn: true });
  const text = await c.last();
  ok('걸린 시간 열이 없어도 마지막 시각은 나온다', /마지막 동기화/.test(text) && !/걸림|기록이 없습니다/.test(text), text);
  c.syncMark = '2026-08-22T04:00:40Z';
  await c.tick(11000);
  await c.page.waitForTimeout(300);
  ok('그때도 끝난 것은 알아챈다', /동기화가 끝나/.test(await c.info()), await c.info());
  await c.close();
},
].map(run => run()));

// 화면이 기다리는 시간은 워크플로의 한도보다 길어야 한다. 짧으면 아직 도는 것을 실패라 한다.
{
  const limit = Number((yml.match(/timeout-minutes:\s*(\d+)/) || [])[1]);
  const wait = Number((readFileSync(`${ROOT}/admin.js`, 'utf8').match(/SYNC_WAIT_MS = (\d+) \* 60 \* 1000/) || [])[1]);
  ok('화면이 워크플로 한도보다 오래 기다린다', limit > 0 && wait > limit, `화면 ${wait}분 · 워크플로 ${limit}분`);
  ok('워크플로가 실행을 요청한 때를 읽을 수 있다', /actions: read/.test(yml) && /contents: read/.test(yml) && /run_started_at/.test(yml));
}

await browser.close();
server.close();

done();
