// 관리자 화면 검증 — 검색(동명이인 포함) · 조별 보기 · 개인별 보기 · 필터.
// Supabase 는 가짜 응답으로 대신한다.

import { serveRepo, launch, makeReporter, SHOT, asAdmin, publicMemberRows, routeLunchAdmin, ADMIN_SESSION_KEY, ADMIN_TOKEN } from './lib/harness.mjs';
import { lunchSave } from './lib/lunch-fake.mjs';

const PORT = 8092;
const server = await serveRepo(PORT);

const COHORT = 'DG-2026';
// 청년부는 YF · YM 으로 갈렸다. 조 차례를 실제로 검증하려면 부서가 섞여
// 있어야 한다 — YF · YM 만 있으면 어떤 규칙으로 정렬해도 답이 같다.
// DB 가 돌려주는 차례는 조 이름 순이 아니다(team,team_no). 일부러 섞어 둔다.
const M = [
  { id: 'u4', cohort_id: COHORT, name: '박집사', phone: '4444', team: '남1', team_no: 1,
    location: '칼빈', role: '조장', age: 52, lunch: 'O', status: 'active' },
  { id: 'u1', cohort_id: COHORT, name: '김철수', phone: '1111', team: 'YF1', team_no: 1,
    location: '칼빈', role: '조장', age: 28, lunch: 'O', status: 'active', pastor: '이목사' },
  { id: 'u5', cohort_id: COHORT, name: '최권사', phone: '5555', team: '여1', team_no: 1,
    location: '칼빈', role: '조장', age: 60, lunch: 'X', status: 'active' },
  { id: 'u2', cohort_id: COHORT, name: '김철수', phone: '2222', team: 'YM1', team_no: 1,
    location: '웨슬리홀', role: '', age: 35, lunch: 'X', status: 'active' },
  // YM5 → YM1, YM6 → YM2 로 번호를 다시 매긴 상태. 옛 이름은 시트에 없다.
  { id: 'u8', cohort_id: COHORT, name: '조형제', phone: '8888', team: 'YM2', team_no: 1,
    location: '웨슬리홀', role: '조장', age: 26, lunch: 'O', status: 'active' },
  { id: 'u6', cohort_id: COHORT, name: '정부부', phone: '6666', team: 'C1', team_no: 1,
    location: '온라인', role: '조장', age: 40, lunch: 'O', status: 'active' },
  // 조장과 다른 교역자가 적힌 조원. 카드에는 **조장 것**이 나와야 한다.
  { id: 'u3', cohort_id: COHORT, name: '이영희', phone: '3333', team: 'YF1', team_no: 2,
    location: '칼빈', role: '', age: 31, lunch: 'O', status: 'active', pastor: '김목사' },
  { id: 'u7', cohort_id: COHORT, name: '한지난', phone: '7777', team: 'Y9', team_no: 1,
    location: '칼빈', role: '', age: 29, lunch: 'X', status: 'active' },
];

// 출석 관리 탭은 회차가 있어야 조 선택칸을 그린다.
const SESSIONS = [
  // 08/02 는 일부러 출결 기록을 안 둔다 — '기록 없음' 칸이 어두운 바탕에서
  // 사라지지 않는지 보려는 것.
  { session_date: '2026-08-02', label: '08/02', name: '자유교제' },
  { session_date: '2026-08-09', label: '08/09', name: '18강' },
  { session_date: '2026-08-16', label: '08/16', name: '19강' },
];

// 김밥. 상세 모달이 **다가오는 신청**까지 보여주는지 본다 — 지난 것만 보면
// 이번에 명단에 올라온 사람이 늘 '신청 내역 없음' 이 된다 (docs/RULES.md).
// 이 파일은 시계를 고정하지 않으므로 오늘 기준으로 잡는다.
const FUTURE = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
const LUNCH = [
  { member_id: 'u1', session_date: '2026-08-09', applied: true },
  { member_id: 'u1', session_date: FUTURE, applied: true },
];

// 개인별 카드를 눌렀을 때 뜨는 상세 모달용
const ATT = [
  { member_id: 'u1', session_date: '2026-08-09', status: 'O' },
  { member_id: 'u1', session_date: '2026-08-16', status: '-' },   // 수업 없음 — 흐린 칸
  // 조 전체 출석표가 **여러 열**에 값을 채우는지 보려고 한 사람에 세 회차를 둔다.
  { member_id: 'u3', session_date: '2026-08-02', status: 'O' },
  { member_id: 'u3', session_date: '2026-08-09', status: 'X' },
  { member_id: 'u3', session_date: '2026-08-16', status: 'O' },
];
// 강 번호가 뒤죽박죽이고 제출 시각이 빈 것도 섞여 있다
// 18강 칸은 파일을 셋 올린 사람 — 폼이 한 칸에 쉼표로 이어 붙였다
const THREE = [
  'https://drive.google.com/open?id=16sCcGz5h61oiKgMwekQNk146oRt7NxzW',
  'https://drive.google.com/open?id=1DXa8JkuyKFa0Y7IvO-QswyCKlFKmWhBR',
  'https://drive.google.com/open?id=1tx75D3reEq0OkAKNvyf83ai7w9rV3YTb',
];
const HW = [
  { member_id: 'u1', lecture: '9강',  kind: '과제', content: 'https://ex.com/a', submitted_at: '2026-08-01T09:00:00' },
  { member_id: 'u1', lecture: '18강', kind: '과제', content: THREE.join(', '), submitted_at: null },
  { member_id: 'u1', lecture: '15강', kind: '과제', content: '', submitted_at: '2026-07-01T09:00:00' },
];

const { ok, done } = makeReporter('관리자 화면');

const browser = await launch();
const ctx = await browser.newContext();
// 관리자 화면은 로그인 표시가 있어야 들어간다.
// 기억해 둔 조가 **이름이 바뀌어 없어진** 상태로 시작한다 (YM5 → YM1).
// 없는 조를 붙들고 있으면 빈 명단이 뜨고, 그 상태로 일괄 버튼을 누르면 사고가 난다.
await ctx.addInitScript(() => {
  // v134 까지의 앱이 남긴 명단 저장분 — v135 는 열자마자 지워야 한다.
  if (!sessionStorage.getItem('__legacySeeded')) {
    sessionStorage.setItem('__legacySeeded', '1');
    localStorage.setItem('dg_members_v1', JSON.stringify([{ name: '김철수', phone: '1111' }]));
  }
  localStorage.setItem('dg_admin_att_v1', JSON.stringify({ session: '', team: 'YM5' }));
  localStorage.setItem('dg_admin_print_skip_v1', JSON.stringify(['YM5', 'YM6']));
});
const page = await ctx.newPage();
page.on('dialog', d => { console.log('   [dialog] ' + d.message()); d.dismiss().catch(() => {}); });
page.on('console', m => { if (m.type() === 'error') console.log('   [console.error] ' + m.text()); });

// 게시된 CSV 로 나가면 안 된다 — 나가면 잡아낸다
let csvHits = 0;
await page.route('**/docs.google.com/**', route => { csvHits++; route.abort(); });

const memberSelects = [];
const tableAuths = [];
await page.route('**/rest/v1/**', route => {
  const u = new URL(route.request().url());
  if (!u.pathname.includes('/rpc/')) tableAuths.push(route.request().headers().authorization || '');
  const t = u.pathname.split('/').pop();
  let body = [];
  if (t === 'dg_members') {
    // 진짜 DB 처럼 나이 · 담당교역자는 표에서 안 준다 (anon 에게 그 열이 안 열려 있다).
    // 화면에 나이 · 교역자가 뜬다면 관리자 함수(dg_admin_member_extras)로 받은 것이다.
    memberSelects.push(u.searchParams.get('select') || '');
    body = u.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : publicMemberRows(M);
  } else if (t === 'dg_sessions') {
    body = SESSIONS;
  } else if (t === 'dg_attendance') {
    // dg_members!inner 조인은 getAttendanceHistory() 것 — 관리자 전체 출석표가 쓴다.
    // 사람별 조회(member_id=eq.)는 **그 사람 것만** 돌려줘야 한다. 다 돌려주면
    // 상세 모달의 '기록 없음' 칸이 사라져 검증이 헛돈다.
    const who = (u.search.match(/member_id=eq\.([^&]+)/) || [])[1];
    body = who ? ATT.filter(r => r.member_id === who) : ATT;
  } else if (t === 'dg_lunch') {
    // getUpcomingLunches 는 '오늘 이후' 만 묻는다. 가짜도 그 조건을 지켜야
    // 지난 신청이 '다가오는 신청' 으로 새어 들어오지 않는다.
    const gt = (u.search.match(/session_date=gt\.([0-9-]+)/) || [])[1];
    const who = (u.search.match(/member_id=eq\.([^&]+)/) || [])[1];
    body = LUNCH.filter(r => (!who || r.member_id === who) && (!gt || r.session_date > gt));
  } else if (t === 'dg_homework') {
    body = HW;
  }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});
await page.route('**/script.google.com/**', route =>
  route.fulfill({ status: 200, contentType: 'application/json',
                  body: JSON.stringify({ success: true, data: [], sessions: [] }) }));

const adminCalls = [];
await asAdmin(page, { members: M, calls: adminCalls });
await page.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
await page.waitForTimeout(2500);

ok('게시된 CSV 로 나가지 않음', csvHits === 0, `요청 ${csvHits}건`);

// --- 조별 보기 ------------------------------------------------------------
await page.click('.tab-btn[data-tab="teams"]');
await page.waitForTimeout(400);
const teamCards = await page.$$eval('#teamsGrid > *', els => els.length);
ok('조별 보기 — 조 카드', teamCards === 7, `${teamCards}개`);

// 조 차례 — 청년부(YF·YM)가 예전 Y 자리를 그대로 쓴다.
// 'YF' 를 아는 접두어로 두지 않으면 모르는 이름 취급이라 C·남·여 뒤로 밀린다.
const order = await page.$$eval('#teamsGrid .team-card-name', els => els.map(e => e.textContent.trim()));
ok('조 차례 — YF · YM 이 C · 남 · 여 앞',
   order.join(',') === 'YF1,YM1,YM2,Y9,C1,남1,여1', order.join(' → '));
ok('YF 가 YM 보다 앞', order.indexOf('YF1') < order.indexOf('YM1'), order.join(' → '));
ok('YM 안에서는 번호순', order.indexOf('YM1') < order.indexOf('YM2'), order.join(' → '));
ok('지난 기수 Y 도 청년부 자리에 남는다',
   order.indexOf('Y9') < order.indexOf('C1'), order.join(' → '));

// 이름이 바뀐 조를 기억하고 있으면 붙들지 않고 '전체' 로 돌아간다
await page.click('.tab-btn[data-tab="attendance"]');
await page.waitForTimeout(600);
const attTeamVal = await page.$eval('#attTeamPicker', el => el.value);
const attTeamOpts = await page.$$eval('#attTeamPicker option', els => els.map(e => e.value));
ok('없어진 조를 기억하고 있어도 전체로 돌아간다', attTeamVal === '', `‘${attTeamVal}’`);
ok('조 목록은 지금 이름만', attTeamOpts.includes('YM1') && attTeamOpts.includes('YM2')
   && !attTeamOpts.includes('YM5'), attTeamOpts.join(','));
const attRows = await page.$$eval('#attList .att-row', els => els.length);
ok('전체로 돌아갔으니 명단이 다 나온다', attRows === M.length, `${attRows}줄 / ${M.length}명`);

// 옛 이름으로 '뺀 조' 를 기억하고 있어도, 이름이 바뀐 조가 인쇄에서 빠지면 안 된다
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
const prCountText = await page.$eval('#prCount', el => el.textContent.trim());
ok('옛 이름으로 뺀 기억이 남아 있어도 다 출력한다',
   /^\d+장 출력$/.test(prCountText), prCountText);

// --- 개인별 보기 + 나이 ---------------------------------------------------
await page.click('.tab-btn[data-tab="members"]');
await page.waitForTimeout(400);
const memberCards = await page.$$eval('#membersGrid > *', els => els.length);
ok('개인별 보기 — 인원 카드', memberCards === 8, `${memberCards}명`);

const hasAge = await page.evaluate(() => document.getElementById('membersGrid').textContent.includes('28'));
ok('나이가 표시됨', hasAge);

// --- 나이 · 담당교역자는 관리자 길로만 온다 (v134) ----------------------------
//
// 이 둘은 로그인한 관리자에게만 DB 가 준다. 위 가짜 DB 는 진짜처럼 표에서는 안 준다 —
// 그런데도 화면에 떴다는 것은 관리자 함수로 받았다는 뜻이다.
ok('나이 · 교역자를 관리자 토큰으로 따로 받는다',
   adminCalls.some(c => c.kind === 'extras' && /^Bearer /.test(c.auth)),
   JSON.stringify(adminCalls.filter(c => c.kind === 'extras')));
// `select=*` 는 잠근 뒤 통째로 거절된다(42501) — 조회 화면이 죽는다. 열 이름을 적어 요청해야 한다.
const fullSelects = memberSelects.filter(sel => sel !== 'cohort_id');
ok("명단을 'select=*' 로 읽지 않는다",
   fullSelects.length > 0 && fullSelects.every(sel => sel !== '*' && !/\bage\b|\bpastor\b/.test(sel)),
   [...new Set(fullSelects)].join(' | '));
// 명단을 브라우저에 저장하지 않는다 (v135) — 그 브라우저를 쓰는 다음 사람이 로그인 없이 읽는다.
// 관리자 화면도 마찬가지다. 옛 저장분(v134 까지)은 지운다 (아래 ctx.addInitScript 가 심어 둔 것).
const stored = await page.evaluate(() => ({ ...localStorage }));
ok('명단을 브라우저에 저장하지 않는다 (옛 저장분도 지운다)',
   !('dg_members_v1' in stored) && !/이영희|김철수/.test(JSON.stringify(stored)),
   Object.keys(stored).join(','));
// 표는 관리자만 읽게 잠겨 있다 — 관리자 화면의 표 요청에는 로그인 토큰이 실려야 한다.
ok('표 요청에 관리자 토큰이 실린다', tableAuths.length > 0 && tableAuths.every(a => a === 'Bearer test-admin-token'),
   [...new Set(tableAuths)].join(' | '));
ok('서버에 물어 관리자인지 확인한다', adminCalls.some(c => c.kind === 'user'),
   adminCalls.map(c => c.kind).join(','));

// --- 필터 ------------------------------------------------------------------
await page.fill('#memberFilter', '이영희');
await page.waitForTimeout(400);
const filtered = await page.$$eval('#membersGrid > *', els => els.length);
ok('개인별 필터', filtered === 1, `${filtered}명`);
// 초성 검색 — 'ㅇㅇㅎ' 로 이영희. 예전에는 글자 그대로만 견줘서 0명이었다.
const memberNames = () => page.$$eval('#membersGrid .member-card-id', els => els.map(e => e.textContent.trim()));
await page.fill('#memberFilter', 'ㅇㅇㅎ');
await page.waitForTimeout(300);
const byInitials = await memberNames();
ok('개인별 — 초성으로 찾는다 (ㅇㅇㅎ → 이영희)',
   byInitials.length === 1 && byInitials[0].startsWith('이영희'), byInitials.join(','));
// 자판이 ㄱ+ㅅ 을 'ㄳ' 한 글자로 합쳐 넣어도 'ㄱㅅ' 로 본다 (최권사 = ㅊㄱㅅ).
await page.fill('#memberFilter', 'ㄳ');
await page.waitForTimeout(300);
const compound = await memberNames();
ok("개인별 — 자판이 합친 겹자음('ㄳ')도 초성으로",
   compound.length === 1 && compound[0].startsWith('최권사'), compound.join(',') || '(없음)');
// 치는 도중의 글자 — 완성 글자 뒤 자음('김ㅊ'), 받침 전('이여'), 받침이 겹친 상태('김첤').
for (const [q, want] of [['김ㅊ', 2], ['이여', 1], ['김첤', 2]]) {
  await page.fill('#memberFilter', q);
  await page.waitForTimeout(250);
  const got = await memberNames();
  ok(`개인별 — 치는 도중 '${q}' 도 찾는다`, got.length === want, got.join(',') || '(없음)');
}

// 규칙 표 — 브라우저가 실제로 받은 hangul.js 로 견준다.
const HANGUL_CASES = [
  ['김철수', 'ㄱㅊㅅ', true], ['김철수', '김ㅊ', true], ['김철수', '김처', true],
  ['김철수', '김첤', true], ['이영희', '이영흐', true], ['최권사', '최궈', true],
  ['이여옥', '이영', true], ['남1', 'ㄴ', true], ['YF1', 'yf', true],
  ['김철수', '김영', false], ['이영희', 'ㅇㅇㅊ', false], ['남1', '여', false],
  ['YF1', 'ym', false], ['', 'ㄱ', false],
];
const hangulBad = await page.evaluate(async (cases) => {
  const v = document.querySelector('script[src*="admin.js"]').src.match(/v=(\d+)/)[1];
  const { matches } = await import(`./scripts/hangul.js?v=${v}`);
  return cases.filter(([t, q, want]) => matches(t, q) !== want).map(c => c.join(' / '));
}, HANGUL_CASES);
ok(`초성·치는 도중 규칙 ${HANGUL_CASES.length}건`, hangulBad.length === 0, hangulBad.join(' | '));

await page.fill('#memberFilter', 'ㄱㅊㅅ');
await page.waitForTimeout(300);
const twinsByInitials = await memberNames();
ok('개인별 — 초성이 같은 동명이인은 둘 다', twinsByInitials.length === 2, twinsByInitials.join(','));
await page.fill('#memberFilter', '');
await page.waitForTimeout(300);

// --- 개인 상세 모달 — 다크 모드에서 글씨가 보이는가 --------------------------
//
// 다크 모드에서 --white 는 '카드 바탕색'(진한 남색)이다. 그걸 글자색으로 쓰면
// 제목이 배경과 같은 색이 되어 통째로 사라진다.
await page.click('.tab-btn[data-tab="members"]');
await page.waitForTimeout(400);
await page.click('#membersGrid > *');
await page.waitForSelector('.md-section', { timeout: 10000 });
await page.waitForTimeout(500);

const md = await page.evaluate(() => {
  const rgb = (v) => (v.match(/\d+/g) || []).slice(0, 3).map(Number);
  const dist = (a, b) => Math.abs(a[0]-b[0]) + Math.abs(a[1]-b[1]) + Math.abs(a[2]-b[2]);
  const h3 = document.querySelector('.md-section-head h3');
  const body = document.querySelector('.member-detail-body');
  const chips = [...document.querySelectorAll('.member-detail-body .att-chip')];
  const dim = chips.find(c => c.classList.contains('none') || c.classList.contains('empty'));
  return {
    titleGap: dist(rgb(getComputedStyle(h3).color), rgb(getComputedStyle(body).backgroundColor)),
    titleText: h3.textContent.trim(),
    dimOpacity: dim ? Number(getComputedStyle(dim).opacity) : null,
    // 회차 이름이 배경에 묻히지 않는가 (가장 안 보이는 칸 기준)
    nameGap: Math.min(...chips.map(c => {
      const n = c.querySelector('.att-name');
      return n ? dist(rgb(getComputedStyle(n).color), rgb(getComputedStyle(c).backgroundColor)) : 999;
    })),
    hw: [...document.querySelectorAll('.md-hw-lecture')].map(e => e.textContent.trim()),
    // 파일을 여러 개 낸 칸이 낱개 버튼으로 갈라졌는가
    hwLinks: [...document.querySelectorAll('.md-hw-row')].map(r => ({
      lecture: r.querySelector('.md-hw-lecture').textContent.trim(),
      hrefs: [...r.querySelectorAll('.md-hw-link')].map(a => a.getAttribute('href')),
      labels: [...r.querySelectorAll('.md-hw-link')].map(a => a.textContent.trim()),
    })),
  };
});
ok('구역 제목이 배경에 묻히지 않는다', md.titleGap > 150, `색 차이 ${md.titleGap} (${md.titleText})`);
ok('기록 없는 칸도 읽힌다 (흐리게 지우지 않는다)', md.dimOpacity === 1, `opacity ${md.dimOpacity}`);
ok('칸 안의 회차 이름이 배경에 묻히지 않는다', md.nameGap > 100, `색 차이 ${md.nameGap}`);
ok('과제는 강 번호 내림차순 — 조원 화면과 같은 차례',
   md.hw.join(',') === '18강,15강,9강', md.hw.join(','));

// 김밥 — 지난 이력과 **다가오는 신청**을 함께 말해야 한다.
const mdLunch = await page.evaluate(() => {
  const head = [...document.querySelectorAll('.member-detail-body .md-section-head')]
    .find(h => /김밥/.test(h.querySelector('h3')?.textContent || ''));
  return {
    summary: head?.querySelector('.md-summary')?.textContent.trim() || '',
    next: document.querySelectorAll('.member-detail-body .md-lunch-chip.next').length,
    all: document.querySelectorAll('.member-detail-body .md-lunch-chip').length,
  };
});
ok('개인별 보기가 다가오는 김밥 신청을 말한다',
   /다가오는/.test(mdLunch.summary) && !/신청 내역 없음/.test(mdLunch.summary),
   mdLunch.summary);
ok('지난 이력도 함께 센다 (겹쳐 세지 않는다)', /총 1회 신청/.test(mdLunch.summary),
   mdLunch.summary);
ok('다가오는 회차는 칩으로 따로', mdLunch.next === 1 && mdLunch.all === 2,
   JSON.stringify(mdLunch));

// 한 칸에 쉼표로 이어 붙은 주소를 통째로 href 에 넣으면 아무것도 열리지 않는다
const mdFour = md.hwLinks.find(r => r.lecture === '18강');
const mdOne = md.hwLinks.find(r => r.lecture === '9강');
ok('파일 셋을 낸 칸은 버튼도 셋', mdFour.hrefs.length === 3, `${mdFour.hrefs.length}개`);
ok('주소가 낱개로 갈라진다 (모달)', mdFour.hrefs.join('|') === THREE.join('|'),
   mdFour.hrefs.map(h => h.slice(-6)).join(' · '));
ok('여러 개일 때는 번호를 붙인다 (모달)', mdFour.labels.join(',') === '🔗1,🔗2,🔗3',
   mdFour.labels.join(','));
ok('한 개짜리는 번호 없이 그대로 (모달)',
   mdOne.hrefs.length === 1 && mdOne.labels[0] === '🔗', mdOne.labels.join(','));
ok('빈 칸에는 버튼이 없다 (모달)',
   md.hwLinks.find(r => r.lecture === '15강').hrefs.length === 0);

await page.screenshot({ path: `${SHOT}/dg-member-detail.png` });
await page.click('#memberDetailClose');
await page.waitForTimeout(300);

// --- 조 카드 → 전체 출석표 ---------------------------------------------------
//
// ⚠️ 이 검증이 잡으려는 것: 렌더러는 칸 값을 기본적으로 `m.attendanceByDate` 에서
// 읽는데, **관리자 화면은 그 객체를 전 회차로 채우지 않는다** (refreshAttendance 를
// 안 부른다). getStatus 를 안 넘기면 한 열만 값이 차고 나머지는 전부 `·` 가 되는데
// **오류가 안 난다.** 그래서 '여러 열에 값이 있는가' 를 직접 센다.
await page.click('.tab-btn[data-tab="teams"]');
await page.waitForTimeout(400);
await page.click('#teamsGrid .team-card');
await page.waitForSelector('#matrixModal.active .matrix-table', { timeout: 10000 });
await page.waitForTimeout(400);

const mx = await page.evaluate(() => {
  const cells = [...document.querySelectorAll('#matrixModal .matrix-table tbody td.mx-cell')];
  const filled = cells.filter(c => (c.querySelector('.mx-status')?.textContent || '').trim() !== '·');
  return {
    rows: document.querySelectorAll('#matrixModal .matrix-table tbody tr').length,
    filled: filled.length,
    // 값이 찬 칸이 몇 개의 서로 다른 열에 걸쳐 있는가
    cols: new Set(filled.map(c => [...c.parentElement.children].indexOf(c))).size,
    title: document.getElementById('matrixTitle')?.textContent.trim() || '',
  };
});
ok('조 카드를 누르면 전체 출석표가 뜬다', mx.rows > 0, `${mx.rows}줄`);
ok('한 열만 차지 않는다 — 전 회차에 값이 온다', mx.cols >= 2,
   `값이 찬 칸 ${mx.filled}개 / 열 ${mx.cols}개`);
ok('제목에 조 이름과 인원', /YF1/.test(mx.title) && /명/.test(mx.title), mx.title);

await page.click('#matrixCloseBtn');
await page.waitForTimeout(300);
ok('닫으면 사라진다',
   !(await page.$eval('#matrixModal', el => el.classList.contains('active'))));

// --- 조 카드 담당교역자 ------------------------------------------------------
const cards = await page.$$eval('#teamsGrid .team-card', els => els.map(e => ({
  name: e.querySelector('.team-card-name')?.textContent.trim() || '',
  pastor: e.querySelector('.team-card-pastor')?.textContent.trim() || '',
})));
const yf1 = cards.find(c => c.name === 'YF1');
ok('조 카드에 담당교역자가 보인다', /이목사/.test(yf1.pastor), yf1.pastor);
ok('조장 것을 쓴다 (조원이 다른 교역자여도)', !/김목사/.test(yf1.pastor), yf1.pastor);

await page.fill('#teamFilter', '이목사');
await page.waitForTimeout(400);
const found = await page.$$eval('#teamsGrid .team-card-name', els => els.map(e => e.textContent.trim()));
ok('교역자 이름으로 검색된다', found.includes('YF1') && found.length < 7, found.join(','));

// 초성 검색 — 제보: '조별 검색에서 자음검색 안 돼'. 예전에는 글자 그대로만 견줬다.
const teamNames = () => page.$$eval('#teamsGrid .team-card-name', els => els.map(e => e.textContent.trim()));
await page.fill('#teamFilter', 'ㅇㅁㅅ');
await page.waitForTimeout(300);
const pastorInitials = await teamNames();
ok('조별 — 교역자를 초성으로 (ㅇㅁㅅ → YF1)',
   pastorInitials.join(',') === 'YF1', pastorInitials.join(',') || '(없음)');
await page.fill('#teamFilter', 'ㄴ');
await page.waitForTimeout(300);
const deptInitial = await teamNames();
ok('조별 — 조 이름을 초성으로 (ㄴ → 남1)', deptInitial.join(',') === '남1', deptInitial.join(',') || '(없음)');
await page.fill('#teamFilter', 'ㅇㅅㄹㅎ');
await page.waitForTimeout(300);
const locInitials = await teamNames();
ok('조별 — 위치를 초성으로 (ㅇㅅㄹㅎ → 웨슬리홀 조)',
   locInitials.length === 2 && locInitials.every(n => n.startsWith('YM')), locInitials.join(',') || '(없음)');
// 치는 도중 — '남' 을 치면 자판이 'ㄴ' → '나' → '남' 을 차례로 넣는다. 그 사이에도 남아야 한다.
await page.fill('#teamFilter', '나');
await page.waitForTimeout(300);
ok("조별 — 치는 도중의 '나' 도 남1", (await teamNames()).join(',') === '남1', (await teamNames()).join(',') || '(없음)');
// 영문 조 이름은 대소문자를 안 가린다 (예전과 같다).
await page.fill('#teamFilter', 'yf');
await page.waitForTimeout(300);
ok("조별 — 'yf' 로 YF1", (await teamNames()).join(',') === 'YF1', (await teamNames()).join(','));
await page.fill('#teamFilter', '');
await page.waitForTimeout(300);

// --- 검색 모드는 없앴다 -----------------------------------------------------
//
// 개인별 보기의 필터 + 카드 클릭 상세가 그 일을 대신한다. 탭이 남아 있으면
// 같은 일을 두 곳에서 하게 되고, 둘이 조금씩 달라진다.
const tabs = await page.$$eval('.tab-btn', els => els.map(e => e.dataset.tab));
ok('검색 모드 탭이 없다', !tabs.includes('search'), tabs.join(','));
ok('첫 탭은 개인별 보기', tabs[0] === 'members', tabs.join(','));
ok('탭 차례 — 개인별·조별·출석·결석·김밥·출력',
   tabs.join(',') === 'members,teams,attendance,absence,lunch,print', tabs.join(','));
ok('검색 모드 자리도 사라졌다',
   await page.evaluate(() => !document.getElementById('searchTab')));
// 여기까지 오며 탭을 옮겨 다녔으므로 새로 열어서 본다
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1500);
ok('첫 화면이 개인별 보기로 열린다',
   await page.evaluate(() => !!document.querySelector('#membersTab.active')));

// ==========================================================================
// 김밥 신청 탭 (v143) — 받는 때와 기간 · 안내 메모 · 들어온 신청
//
// 가짜 서버(lunch-fake.mjs)가 진짜 SQL 과 같은 답을 하는지는 verify-db 가 견준다.
// ==========================================================================
{
  const LS = Array.from({ length: 13 }, (_, i) => new Date(Date.UTC(2027, 1, 7 + i * 7)).toISOString().slice(0, 10))
    .map((d, i) => ({ session_date: d, label: `${d.slice(5, 7)}/${d.slice(8)}`, name: `${i + 1}강` }));
  const MAR = LS.map(x => x.session_date).filter(d => d.startsWith('2027-03'));
  const mk = (id, name, team, location, role) => ({ id, cohort_id: COHORT, name, phone: id.replace(/\D/g, '').padStart(4, '1'), team, team_no: 1, location, role, lunch: 'X', status: 'active' });
  const LM = [mk('p1', '김하나', 'YF1', '칼빈', '조장'), mk('p2', '이두리', 'YF1', '칼빈', '부조장'), mk('p3', '박세나', 'YF1', '칼빈', ''),
    mk('p4', '최네오', 'YM1', '서재필홀', '조장'), mk('p5', '정다솔', 'YM1', '서재필홀', ''), mk('p6', '한여름', '남1', '칼빈', ''),
    mk('p7', '오로라', 'O1', '온라인', '조장')];
  const rq = (id, dates, by_admin = false) => ({ member_id: id, month: '2027-03', dates, saved_at: '2027-02-28T05:20:00Z', by_admin });
  const lfx = { members: LM, sessions: LS, lunch: [], lunchReq: { mode: 'closed', openMonth: null, periods: {}, notes: [{ id: 1, body: '첫 메모\n둘째 줄 <i>기울임</i>' }],
    requests: [rq('p1', MAR), rq('p2', MAR.slice(1, 2)), rq('p3', [])] } };
  for (const r of lfx.lunchReq.requests) for (const d of r.dates) lfx.lunch.push({ member_id: r.member_id, session_date: d, applied: true });
  lfx.lunch.push(...MAR.map(d => ({ member_id: 'p7', session_date: d, applied: true })));        // 온라인 사람이 폼으로 냈다
  let today = '2027-02-28', reply = null, rpcFail = () => null;
  const sent = [], pr = [];
  const c2 = await browser.newContext({ viewport: { width: 1100, height: 900 }, deviceScaleFactor: 2 });
  await c2.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: `http://localhost:${PORT}` });
  const p = await c2.newPage();
  await p.clock.setFixedTime(new Date('2027-02-28T05:30:00Z'));
  let yes = true;
  p.on('dialog', d => { pr.push(d.message()); (yes ? d.accept() : d.dismiss()).catch(() => {}); });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.route('**/rest/v1/**', (route) => {
    const u = new URL(route.request().url()), t = u.pathname.split('/').pop();
    let body = [];
    if (t === 'dg_members') body = u.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : publicMemberRows(LM);
    if (t === 'dg_sessions') body = LS;
    if (t === 'dg_lunch') { const days = (u.searchParams.get('session_date') || '').slice(4, -1).split(','); body = lfx.lunch.filter(l => days.includes(l.session_date)); }
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p.route('**/script.google.com/**', (route) => {
    const body = JSON.parse(route.request().postData() || '{}'); sent.push(body);
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(reply ? reply(body) : lunchSave(lfx, body, today, { admin: body.token === ADMIN_TOKEN })) });
  });
  await asAdmin(p, { members: LM });
  const calls = await routeLunchAdmin(p, lfx, { today: () => today, fail: (n) => rpcFail(n) });
  await p.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelectorAll('.team-card').length > 0);
  ok('김밥 탭: 열기 전에는 아무것도 안 읽는다', calls.length === 0);
  const T = (sel) => p.$eval(sel, e => e.innerText.replace(/\s+/g, ' ').trim()).catch(() => '');
  const hit = async (k) => { await p.click(`[data-k="${k}"]`); await p.waitForTimeout(150); };
  const row = (team) => p.$$eval('.lq-teams > tbody > tr', (rs, n) => rs.map(r => r.innerText.replace(/\s+/g, ' ').trim()).find(x => x.startsWith(n + ' ')) || '', team);
  const top = () => p.$eval('.lq-top', (e) => {      // 달 고르개는 고른 달만 읽는다
    const c = e.cloneNode(true); c.querySelector('select').replaceWith(e.querySelector('select').selectedOptions[0].text + ' ');
    return c.textContent.replace(/\s+/g, ' ').trim();
  });
  const open = async () => { if (await p.$('[data-k="setup"][aria-expanded="false"]')) await hit('setup'); };
  const kept = lfx.lunchReq.requests.splice(0);        // 받기 전에는 아직 아무도 안 넣었다
  await p.click('.tab-btn[data-tab="lunch"]'); await p.waitForSelector('.lq-card');

  ok('김밥 탭: 처음은 닫혀 있고 조장 화면에 안 보인다고 말한다', /3월 김밥 신청안 받음조장 화면에 김밥 칸이 안 보입니다. '자동' 을 누르면/.test(await top()), await top());
  ok('김밥 탭: 받기 전에는 재촉하지 않는다 (빨간 조 · 보낼 문구가 없다)', !(await p.$('.lq-miss')) && !(await p.$('[data-k="msg"]')) && /받기 전/.test(await row('YM1')) && /아직 받기 전입니다/.test(await T('.lq-card')), await row('YM1'));
  lfx.lunchReq.requests.push(...kept); await hit('reload');
  await hit('mode-auto');
  ok('김밥 탭: 자동을 누르면 언제 닫히는지 말한다', lfx.lunchReq.mode === 'auto' && /받는 중3\/6\(토\) 낮 12시에 닫힙니다/.test(await top()) && await p.getAttribute('[data-k="mode-auto"]', 'aria-pressed') === 'true', await top());
  ok('김밥 탭: 받는 중에는 기간 · 메모를 한 줄로 접는다', /기간 3월 한 달 전체 \(4주\).*안내 메모 1개/.test(await T('.lq-set')) && !(await p.$('.lq-memo')), await T('.lq-set'));
  await open();
  ok('김밥 탭: 메모는 글자 그대로 · 줄바꿈까지 보인다', (await p.$eval('.lq-memo p', e => e.innerText)) === '첫 메모\n둘째 줄 <i>기울임</i>');

  // --- 현황 ---
  ok('김밥 탭: 입력한 조 · 신청 인원 (온라인은 재촉하지 않는다)', /입력한 조 1 \/ 3/.test(await T('.lq-nums')) && /신청한 사람 3명/.test(await T('.lq-nums')), await T('.lq-nums'));
  ok('김밥 탭: 주마다 · 장소마다 수량', await T('.lq-weeks tbody') === '온라인 1 1 1 1 칼빈 1 2 1 1 합계 2 3 2 2' || await T('.lq-weeks tbody') === '칼빈 1 2 1 1 온라인 1 1 1 1 합계 2 3 2 2', await T('.lq-weeks tbody'));
  ok('김밥 탭: 아직 입력 안 한 조에 온라인은 없다', await T('.lq-miss') === 'YM1 남1', await T('.lq-miss'));
  ok('김밥 탭: 조마다 신청 · 상태 · 시각 (한국 시각)', /YF1 칼빈 김하나 2 \/ 3 입력함 · 2\/28 14:20 고치기/.test(await row('YF1')) && /남1 칼빈 \(조장 없음\) – \/ 1 아직 대신 입력/.test(await row('남1')) && /O1 온라인 오로라 1 \/ 1 필요할 때만/.test(await row('O1')), [await row('YF1'), await row('남1'), await row('O1')].join(' | '));
  ok('김밥 탭: 폼으로 낸 사람이 섞여 있으면 알린다', /신청 폼이나 시트로 낸 1명/.test(await T('.lq-card')));
  ok('김밥 탭: 시트와 같을 때는 경고가 없다', !/시트의 김밥 탭과 다른/.test(await T('.lq-card')));
  await hit('msg');
  ok('김밥 탭: 조장에게 보낼 문구를 복사한다', await p.evaluate(() => navigator.clipboard.readText()) === '3월 김밥 신청을 3/6(토) 낮 12시까지 받습니다.\n아직 입력 안 한 조: YM1, 남1');
  await p.locator('#lunchTab').screenshot({ path: `${SHOT}/admin-lunch.png` });

  // --- 기간 ---
  await hit(`wk-${MAR[2]}`); await hit(`wk-${MAR[3]}`);
  ok('김밥 탭: 주를 끄면 저장 전까지 아무것도 안 나간다', /3\/7, 3\/14 \(2주만\)/.test(await T('.lq-end')) && !Object.keys(lfx.lunchReq.periods).length && await p.getAttribute('[data-k="quick-2"]', 'aria-pressed') === 'true', await T('.lq-end'));
  await hit(`wk-${MAR[0]}`); await hit(`wk-${MAR[1]}`);
  ok('김밥 탭: 마지막 한 주는 못 끈다', /한 주 이상은 골라야 합니다/.test(await T('.lq-end')) && await p.getAttribute(`[data-k="wk-${MAR[1]}"]`, 'aria-pressed') === 'true');
  await hit('quick-2');
  yes = false; await p.selectOption('#lqMonth', '2027-04'); await p.waitForTimeout(100);
  ok('김밥 탭: 저장 안 한 기간이 있으면 달을 바꾸기 전에 묻는다', pr.length === 1 && await p.inputValue('#lqMonth') === '2027-03'); yes = true;
  await p.fill('#lqClose', '2027-03-04'); await p.dispatchEvent('#lqClose', 'change'); await p.waitForTimeout(100);
  await hit('period');
  ok('김밥 탭: 기간과 마감일이 저장된다', JSON.stringify(lfx.lunchReq.periods['2027-03']) === JSON.stringify({ dates: MAR.slice(0, 2), close: '2027-03-04' }) && /3\/4\(목\) 낮 12시에 닫힙니다/.test(await T('.lq-top')), JSON.stringify(lfx.lunchReq.periods));
  ok('김밥 탭: 이미 신청한 사람을 맞출지 묻는다 (기간 안에 든 사람은 빼고)', /이미 신청한 1명/.test(await T('.lq-ask')) && !sent.length, await T('.lq-ask'));
  await hit('refit');
  ok('김밥 탭: 맞추면 달 전체로 신청한 사람만 새 기간으로 간다', sent.length === 1 && sent[0].action === 'lunch' && sent[0].token === ADMIN_TOKEN && !sent[0].by && JSON.stringify(sent[0].people) === JSON.stringify([{ name: '김하나', phone: '1111', dates: MAR.slice(0, 2) }]), JSON.stringify(sent));
  await hit('msg');
  ok('김밥 탭: 몇 주만 받을 때는 보낼 문구에 그 날짜를 적는다', (await p.evaluate(() => navigator.clipboard.readText())).split('\n')[1] === '기간: 3/7, 3/14', await p.evaluate(() => navigator.clipboard.readText()));
  await hit('close-auto'); await hit('period');
  ok('김밥 탭: 마감일을 저절로로 되돌린다', lfx.lunchReq.periods['2027-03'].close === null && /3\/6\(토\)/.test(await top()));

  // --- 메모 ---
  await hit('note-new'); await p.fill('.lq-edit textarea', '○○은행 000-0000\n받는 곳: 방송실  \n'); await p.click('.lq-edit .lq-go'); await p.waitForTimeout(150);
  await hit('note-edit-1'); await p.fill('.lq-edit textarea', '쓰던 글'); yes = false; pr.length = 0; await hit(`note-del-${lfx.lunchReq.notes[1].id}`); await hit('setup');
  ok('김밥 탭: 쓰던 메모를 버리기 전에 묻고, 아니라면 그대로 둔다', pr.length === 2 && await p.inputValue('.lq-edit textarea') === '쓰던 글', pr.join()); yes = true;
  await p.fill('.lq-edit textarea', '고친 메모'); await p.click('.lq-edit .lq-go'); await p.waitForTimeout(150);
  ok('김밥 탭: 메모를 더하고 고친다', JSON.stringify(lfx.lunchReq.notes.map(n => n.body)) === JSON.stringify(['고친 메모', '○○은행 000-0000\n받는 곳: 방송실']), JSON.stringify(lfx.lunchReq.notes));
  await hit('note-del-1');
  ok('김밥 탭: 지우기 전에 한 번 묻는다', /지울까요/.test(await T('.lq-memo')) && lfx.lunchReq.notes.length === 2);
  await hit('note-yes-1');
  ok('김밥 탭: 메모를 지운다', lfx.lunchReq.notes.length === 1 && (await p.$$('.lq-memo')).length === 1);

  // --- 고치기 · 대신 입력 ---
  sent.length = 0; await hit('fix-남1'); await hit('all-p6'); await hit(`one-p6-${MAR[3]}`); await hit('fix-save');
  ok('김밥 탭: 조장이 없는 조를 대신 입력한다 (정해 둔 주 + 다른 주 하나)', sent.length === 1 && sent[0].people[0].dates.join() === [...MAR.slice(0, 2), MAR[3]].join() && /1 \/ 1 관리자 입력/.test(await row('남1')), JSON.stringify(sent) + await row('남1'));
  ok('김밥 탭: 따로 신청한 주도 수량에 나온다', /3\/28/.test(await T('.lq-weeks thead')) && /합계 3 4 1 2$/.test(await T('.lq-weeks tbody')), await T('.lq-weeks tbody'));
  await hit('miss-YM1'); await hit('all-p4');
  yes = false; pr.length = 0; await hit('fix-남1');
  ok('김밥 탭: 빨간 조를 누르면 대신 입력이 열리고, 고르던 것을 버리기 전에 묻는다', pr.length === 1 && await p.getAttribute('[data-k="all-p4"]', 'aria-pressed') === 'true', pr.join()); yes = true;
  reply = () => ({ success: false, version: 37, code: 'lunch-db', message: '시트에는 적혔는데 앱 기록에 넣지 못했습니다. 저장을 한 번 더 눌러 주세요.' });
  await hit('fix-save');
  ok('김밥 탭: 저장이 안 되면 까닭을 말하고 고르던 것이 남는다', /한 번 더 눌러 주세요/.test(await T('.lq-say.bad')) && await p.getAttribute('[data-k="all-p4"]', 'aria-pressed') === 'true', await T('.lq-say'));
  reply = null; await hit('fix-save');
  ok('김밥 탭: 다시 누르면 저장된다', /YM1 조를 저장했습니다/.test(await T('.lq-card')) && /1 \/ 2 관리자 입력/.test(await row('YM1')) && !(await T('.lq-miss')), await row('YM1'));
  lfx.lunch = lfx.lunch.filter(l => l.member_id !== 'p4'); await hit('reload');
  ok('김밥 탭: 시트의 김밥 탭과 어긋난 사람이 있으면 알린다', /김밥 탭과 다른 사람이 1명 있습니다 \(YM1 최네오\)/.test(await T('.lq-say.bad')), await T('.lq-say.bad'));

  // --- 다른 달 · 지금 열기 · 받지 않음 · 실패 ---
  await p.selectOption('#lqMonth', '2027-04'); await p.waitForTimeout(200);
  ok('김밥 탭: 다른 달을 미리 볼 수 있다', /4월 김밥 신청열릴 예정3\/28\(일\)에 저절로 열리고, 4\/3\(토\) 낮 12시에 닫힙니다/.test(await top()), await top());
  await hit('mode-open');
  ok('김밥 탭: 지금 열기는 보고 있는 달을 연다', lfx.lunchReq.mode === 'open' && lfx.lunchReq.openMonth === '2027-04' && /받는 중/.test(await top()));
  today = '2027-04-03T11:59'; await hit('reload');
  ok('김밥 탭: 마감 날 오전에는 아직 받는 중이다', /받는 중4\/3\(토\) 낮 12시에 닫힙니다/.test(await top()), await top());
  today = '2027-04-03T12:00'; await hit('reload');
  ok('김밥 탭: 마감이 지난 달은 닫힌 것으로 보인다', /마감4\/3\(토\) 낮 12시에 마감했습니다/.test(await top()) && await p.getAttribute('[data-k="mode-closed"]', 'aria-pressed') === 'true', await T('.lq-top'));
  await hit('mode-open');
  ok('김밥 탭: 마감이 지난 달을 열려 하면 무엇을 할지 알린다', /마감일을 먼저 늦춘 뒤/.test(await T('.lq-top .lq-say')), await T('.lq-top'));
  rpcFail = () => ({ status: 401, body: { code: '42501', message: 'permission denied' } }); await hit('mode-closed');
  ok('김밥 탭: 로그인이 만료됐으면 그렇게 말한다', /로그인이 만료/.test(await T('.lq-top .lq-say')), await T('.lq-top .lq-say'));
  rpcFail = () => ({ status: 404, body: { code: 'PGRST202', message: 'no function' } }); await p.reload({ waitUntil: 'load' });
  await p.waitForFunction(() => document.querySelectorAll('.team-card').length > 0); await p.click('.tab-btn[data-tab="lunch"]'); await p.waitForTimeout(300);
  ok('김밥 탭: SQL 을 아직 안 돌렸으면 무엇을 실행할지 말한다', /dg_lunch_request\.sql/.test(await T('#lunchTab')), await T('#lunchTab'));
  rpcFail = () => null; await p.click('#lunchTab .lq-plain'); await p.waitForTimeout(300);
  ok("김밥 탭: '다시 시도' 로 열린다", /김밥 신청/.test(await top()));
  await p.emulateMedia({ media: 'print' });
  ok('김밥 탭: 인쇄에 섞이지 않는다', !(await p.isVisible('#lunchTab')));
  await p.emulateMedia({ media: 'screen' });
  ok('김밥 탭: 관리자 토큰으로만 부른다 · 화면 오류가 없다', !errs.length && calls.length > 10, errs.join());
  await c2.close();
}

await browser.close();
server.close();

done();
