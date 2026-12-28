// 조별 출석부 출력 검증 — 사양서 검증 1~8번.

import { serveRepo, launch, makeReporter, SHOT, asAdmin, memoServer } from './lib/harness.mjs';

const PORT = 8096;
const server = await serveRepo(PORT);

// --------------------------------------------------------------------------
// 조 인원을 12 / 5 / 25 로 둔다 (줄 높이 계산을 보려는 것)
// 장소는 두 곳 — 하나뿐이면 장소별 묶음이 숨어야 하므로 별도로 확인한다
// --------------------------------------------------------------------------
const COHORT = 'DG-2026';
const TODAY = '2026-08-12';

// Y1(5) < Y2(12) 로 둔다 — 오름차순과 '인원 많은 순' 이 서로 다른 답을 내야
// 정렬 규칙을 실제로 검증할 수 있다.
const SPEC = [
  { team: 'Y1', location: '웨슬리홀', n: 5 },
  { team: 'Y2', location: '웨슬리홀', n: 12 },
  { team: '여1', location: '웨슬리홀', n: 4 },
  { team: 'C1', location: '웨슬리홀', n: 3 },
  { team: '남1', location: '웨슬리홀', n: 2 },
  { team: 'O1', location: '온라인',   n: 25 },
];
let uid = 0;
const MEMBERS = SPEC.flatMap(s => Array.from({ length: s.n }, (_, i) => {
  uid++;
  return {
    id: `u${uid}`, cohort_id: COHORT,
    name: `${s.team}원${String(i + 1).padStart(2, '0')}`, phone: String(1000 + uid),
    team: s.team, location: s.location,
    // 시트 줄 번호. 명단 차례는 **이것**을 따라야 한다 (시트와 같은 순서).
    sheet_row: uid + 5,
    // 'No.' 열은 일부러 어긋나게 둔다 — 예전에는 이 값으로 정렬해서,
    // Y1 은 거꾸로 나오고 여1 의 빈칸인 사람은 명단 끝으로 밀렸다.
    team_no: s.team === 'Y1' ? s.n - i : (s.team === '여1' && i === 1 ? null : i + 1),
    role: i === 0 ? '조장' : '조원', lunch: 'O', status: 'active', age: 30,
  };
}));

// 08/09 는 8월 마지막 수업이 아니고, 08/30 은 8월 마지막 수업이다
const SESSIONS = [
  { session_date: '2026-08-09', label: '08/09', name: '18강' },
  { session_date: '2026-08-16', label: '08/16', name: '19강' },
  { session_date: '2026-08-30', label: '08/30', name: '20강' },
  { session_date: '2026-09-06', label: '09/06', name: '21강' },
];

// 08/16 김밥 신청자 3명 · 19강 과제 제출자 2명 (폼 표기는 '제19강')
const LUNCH = { '2026-08-16': ['u1', 'u2', 'u13'] };
const HOMEWORK = [
  // 종이는 **종류를 안 가리고** ✓ 를 찍는다 — 나온 주는 예습과제로 끝이다
  // (docs/RULES.md). 예전에는 '과제+소감문' 만 찍어서, 예습과제만 낸 사람이
  // 다른 화면에서는 📝 로 보이는데 출석부에서만 빈칸이었다.
  { member_id: 'u1', lecture: '제19강', kind: '과제+소감문' },
  { member_id: 'u3', lecture: '19 강', kind: '과제+소감문' },
  { member_id: 'u5', lecture: '18강', kind: '과제+소감문' },
  // 예습과제만 낸 사람 — 이 사람도 ✓ 여야 한다.
  { member_id: 'u4', lecture: '제19강', kind: '과제' },
];

const { ok, done } = makeReporter('출석부 출력');

const browser = await launch();
// DG_SHOT_SCALE=2 로 돌리면 사람에게 보일 스크린샷을 2배로 찍는다 (재는 값은 CSS px 라 그대로다).
const context = await browser.newContext({ viewport: { width: 1100, height: 900 },
                                           deviceScaleFactor: Number(process.env.DG_SHOT_SCALE) || 1 });
const page = await context.newPage();

// 브라우저 시계를 고정한다. 관리자 화면은 GAS 를 부르지 않아서 '오늘' 을
// 브라우저에서 읽는다 — 안 고정하면 실제 날짜에 따라 기본 주차가 달라진다.
await page.clock.setFixedTime(new Date('2026-08-12T09:00:00Z'));
const dialogs = [];
page.on('dialog', d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
page.on('pageerror', e => console.log('   [pageerror] ' + e.message));

await page.route('**/rest/v1/**', route => {
  const url = new URL(route.request().url());
  const table = url.pathname.split('/').pop();
  let body = [];
  if (table === 'dg_members') {
    body = url.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS;
  } else if (table === 'dg_sessions') {
    body = SESSIONS;
  } else if (table === 'dg_lunch') {
    const d = (url.searchParams.get('session_date') || '').replace('eq.', '');
    body = (LUNCH[d] || []).map(id => ({ member_id: id }));
  } else if (table === 'dg_homework') {
    body = HOMEWORK;
  }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});
await page.route('**/script.google.com/**', route =>
  route.fulfill({ status: 200, contentType: 'application/json',
                  body: JSON.stringify({ success: true, today: TODAY }) }));

await asAdmin(page, { members: MEMBERS });
await page.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });

await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });

// --- 범위 선택 -------------------------------------------------------------
const sheets = await page.$$eval('.pr-sheet', els => els.length);
ok('조마다 한 장', sheets === 6, `${sheets}장`);

const prOpts = await page.$$eval('#prSessionPicker option', els => els.map(e => e.value));
ok('주차 목록이 오름차순',
   prOpts.join(',') === '2026-08-09,2026-08-16,2026-08-30,2026-09-06', prOpts.join(','));
// 오늘 08/12 기준 08/09(3일 전) · 08/16(4일 뒤) → 08/09
ok('기본 주차 = 오늘과 가장 가까운 회차',
   (await page.$eval('#prSessionPicker', el => el.value)) === '2026-08-09',
   await page.$eval('#prSessionPicker', el => el.value));

const groups = await page.$$eval('#prScopePicker optgroup', els => els.map(e => e.label));
ok('장소가 둘이면 장소별 묶음이 나온다', groups.includes('장소별'), groups.join(','));

// --- 검증 7: 인원별 줄 높이 -----------------------------------------------
const heights = await page.$$eval('.pr-sheet', els => els.map(e => ({
  team: e.dataset.team,
  row: e.querySelector('.pr-page').style.getPropertyValue('--pr-row'),
  note: e.querySelector('.pr-page').style.getPropertyValue('--pr-note'),
  rows: e.querySelectorAll('tbody tr').length,
})));
const hOf = (t) => heights.find(h => h.team === t);
ok('7. 12명 → 18.1mm', hOf('Y2').row === '18.1mm', hOf('Y2').row);
ok('7. 25명 → 8.7mm', hOf('O1').row === '8.7mm', hOf('O1').row);
ok('7. 5명은 상한 22mm 로 묶인다 (빈 상자 방지)', hOf('Y1').row === '22mm', hOf('Y1').row);

// 특이사항 칸까지 더해 A4 를 채우는지 본다 (넘치면 빈 종이가 한 장 더 나온다)
const fill = heights.map(h => {
  // 표 + 사이 여백 3mm + 특이사항 상자
  const used = parseFloat(h.row) * h.rows + 3 + parseFloat(h.note);
  return { team: h.team, used: Math.round(used * 10) / 10, pct: Math.round((used / 233) * 100) };
});
ok('   12명·25명은 A4 를 꽉 채운다',
   fill.find(f => f.team === 'Y2').pct === 100 && fill.find(f => f.team === 'O1').pct === 100,
   fill.map(f => `${f.team} ${f.used}mm ${f.pct}%`).join(' · '));
ok('   어느 조도 A4 를 넘지 않는다', fill.every(f => f.used <= 233),
   fill.map(f => `${f.team} ${f.used}mm`).join(' · '));

// --- 맨 아래 특이사항 칸 ---------------------------------------------------
const noteBox = await page.$eval('.pr-sheet[data-team="Y2"] .pr-note', el => {
  const page = el.closest('.pr-page');
  const table = page.querySelector('.pr-table-wrap');
  const r = el.getBoundingClientRect(), t = table.getBoundingClientRect();
  return {
    label: el.querySelector('.pr-note-label')?.textContent.trim() || '',
    // 라벨 말고는 비어 있어야 한다 (손으로 적는 자리)
    onlyLabel: el.children.length === 1,
    insideTable: !!el.closest('table'),
    belowTable: Math.round(r.top - t.bottom),
    sameWidth: Math.abs(r.width - t.width) <= 1,
  };
});
ok('특이사항 상자가 있다', noteBox.label === '특이사항', noteBox.label);
ok('특이사항은 표 밖 상자다 (사람마다 적는 칸으로 안 읽히게)', !noteBox.insideTable);
ok('특이사항이 표 아래에 붙는다', noteBox.belowTable >= 8 && noteBox.belowTable <= 16,
   `${noteBox.belowTable}px`);
ok('특이사항 상자 폭 = 표 폭', noteBox.sameWidth);
ok('특이사항 안은 비어 있다', noteBox.onlyLabel);

ok('12명 조의 특이사항 상자 = 12.8mm', hOf('Y2').note === '12.8mm', hOf('Y2').note);
ok('5명 조는 특이사항 상자가 넉넉하다 (상한 40mm)', hOf('Y1').note === '40mm', hOf('Y1').note);

// --- 검증 1: 칸을 껐다 켜도 다른 칸 폭이 그대로인가 ------------------------
const widthsOf = () => page.$eval('.pr-sheet[data-team="Y1"] .pr-table',
  t => [...t.querySelectorAll('thead th')].map(th => ({
    cls: th.className, w: Math.round(th.getBoundingClientRect().width),
  })));

const w0 = await widthsOf();
await page.uncheck('#prColMemo');
await page.waitForTimeout(200);
const w1 = await widthsOf();

const same = (a, b, cls) => {
  const x = a.find(v => v.cls === cls), y = b.find(v => v.cls === cls);
  return x && y && Math.abs(x.w - y.w) <= 1;
};
ok('1. 메모를 꺼도 이름 칸 폭이 그대로', same(w0, w1, 'pr-name'),
   `${w0.find(v => v.cls === 'pr-name')?.w} → ${w1.find(v => v.cls === 'pr-name')?.w}`);
ok('1. 메모를 꺼도 체크 칸 폭이 그대로', same(w0, w1, 'pr-c-mark'),
   `${w0.find(v => v.cls === 'pr-c-mark')?.w} → ${w1.find(v => v.cls === 'pr-c-mark')?.w}`);
ok('1. 대신 테두리 없는 채움 칸이 들어간다',
   w1.some(v => v.cls === 'pr-c-fill'), w1.map(v => v.cls).join(','));

const noteWidthOk = await page.$eval('.pr-sheet[data-team="Y1"] .pr-note', el => {
  const t = el.closest('.pr-page').querySelector('.pr-table-wrap');
  return Math.abs(el.getBoundingClientRect().width - t.getBoundingClientRect().width) <= 1;
});
ok('1. 칸을 꺼도 특이사항 상자 폭이 표와 같다', noteWidthOk);
await page.check('#prColMemo');
await page.waitForTimeout(200);

// --- 데이터가 실린 칸 ------------------------------------------------------
await page.selectOption('#prSessionPicker', '2026-08-16');
await page.waitForTimeout(600);

const y1 = await page.$eval('.pr-sheet[data-team="Y1"]', el => ({
  sub: el.querySelector('.pr-sub').textContent.trim(),
  heads: [...el.querySelectorAll('thead th')].map(th => th.textContent.trim()),
  rows: [...el.querySelectorAll('tbody tr')].map(tr =>
    [...tr.querySelectorAll('td')].map(td => td.textContent.trim())),
}));
// 칸은 **머리글 이름으로** 찾는다. 자리 번호로 찾으면 칸 차례를 바꿀 때마다
// 검증이 엉뚱한 칸을 보고도 통과하거나 깨진다.
const col = (name) => y1.heads.indexOf(name);
const C_ATT = col('출석'), C_HW = col('과제'), C_LUNCH = col('김밥');

// 이름 다음 차례 — 출석 · 과제 · 김밥 (김밥신청은 기본 꺼짐).
ok('이름 다음 차례는 출석 · 과제 · 김밥',
   y1.heads.slice(1, 5).join(',') === '이름,출석,과제,김밥', y1.heads.join(','));

ok('김밥 신청자에게 O',
   y1.rows[0][C_LUNCH] === 'O' && y1.rows[1][C_LUNCH] === 'O' && y1.rows[2][C_LUNCH] === '',
   y1.rows.slice(0, 3).map(r => r[C_LUNCH] || '·').join(','));
ok('머리말에 김밥 인원이 나온다', /김밥 2명/.test(y1.sub), y1.sub);
ok("폼 표기 '제19강' 도 과제 ✓ 로", y1.rows[0][C_HW] === '✓', JSON.stringify(y1.rows[0]));
ok("'19 강' 도 같은 회차로 인식", y1.rows[2][C_HW] === '✓', JSON.stringify(y1.rows[2]));
// 예습과제('과제')만 낸 사람도 ✓ 다. 나온 주는 그것으로 끝이기 때문이다
// (homeworkRule · docs/RULES.md). 예전에는 '과제+소감문' 만 찍어서 이 칸이
// 빈칸이었고, 개별 조회·조별 매트릭스에서는 📝 로 보이는데 출석부에서만
// 안 나온다는 제보가 그래서 나왔다.
ok('예습과제만 낸 사람도 과제 ✓', y1.rows[3][C_HW] === '✓', JSON.stringify(y1.rows[3]));
ok('다른 강의 과제는 안 붙는다', y1.rows[4][C_HW] === '', JSON.stringify(y1.rows[4]));

// 위쪽 줄이 종이와 같은 수를 말한다 — 종이는 종류를 안 가리므로 여기도 안 가린다.
const info19 = await page.$eval('#prDataInfo', el => el.textContent.trim());
ok('위쪽 줄이 종이와 같은 수를 센다 (Y1 세 명)', /📝 과제 3명/.test(info19), info19);
// 제출이 있으므로 '낸 과제가 없습니다' 가 뜨면 안 된다. 예전에는 종류로 재서,
// 그 주 전원이 예습과제만 내면 멀쩡한 제출을 두고 틀린 경고가 떴다.
ok('제출이 있으면 경고가 없다',
   !(await page.$$eval('.pr-data-warn', els => els.map(e => e.textContent.trim()))).length,
   JSON.stringify(await page.$$eval('.pr-data-warn', els => els.map(e => e.textContent.trim()))));
ok('출석 칸은 비어 있다 (현장에서 손으로)', y1.rows[0][C_ATT] === '', JSON.stringify(y1.rows[0]));

// --- 이름 칸: 직책 표시 · 가운데정렬 --------------------------------------
const nameCells = await page.$$eval('.pr-sheet[data-team="Y1"] tbody .pr-name', els =>
  els.map(e => ({
    nm: e.querySelector('.pr-nm')?.textContent.trim() || '',
    role: e.querySelector('.pr-role')?.textContent.trim() || '',
    align: getComputedStyle(e).textAlign,
    roleBlock: e.querySelector('.pr-role')
      ? getComputedStyle(e.querySelector('.pr-role')).display : '',
  })));

ok('조장은 이름 아래 직책이 붙는다', nameCells[0].role === '조장',
   `${nameCells[0].nm} / ${nameCells[0].role || '(없음)'}`);
ok('조장 표시가 이름 아래 줄로', nameCells[0].roleBlock === 'block', nameCells[0].roleBlock);
// --- 명단 차례가 시트와 같은가 --------------------------------------------
//
// 종이 출석부와 시트를 나란히 놓고 짚어 가며 대조하는 것이 주 용도다.
// 순서가 다르면 한 사람을 찾을 때마다 명단을 훑게 되고, 그러다 옆줄에 체크한다.
// 이 조들은 'No.' 열이 거꾸로거나 비어 있다 — 그래도 시트 줄 차례로 나와야 한다.
const orderOf = (team) => page.$$eval(`.pr-sheet[data-team="${team}"] tbody .pr-nm`,
  els => els.map(e => e.textContent.trim().replace(/\d{4}$/, '')));

const y1Order = await orderOf('Y1');
ok('No. 가 거꾸로여도 시트 줄 차례로 나온다',
   y1Order.join(',') === 'Y1원01,Y1원02,Y1원03,Y1원04,Y1원05', y1Order.join(' → '));

const yeoOrder = await orderOf('여1');
ok('No. 가 빈 사람도 제자리 (끝으로 밀리지 않는다)',
   yeoOrder.join(',') === '여1원01,여1원02,여1원03,여1원04', yeoOrder.join(' → '));

const noCol = await page.$$eval('.pr-sheet[data-team="Y1"] tbody .pr-c-no',
  els => els.map(e => e.textContent.trim()));
ok('번호 칸은 종이에서 1부터 다시 매긴다', noCol.join(',') === '1,2,3,4,5', noCol.join(','));

ok('조원은 직책을 적지 않는다', nameCells.slice(1).every(c => c.role === ''),
   nameCells.slice(1).map(c => c.role || '·').join(','));
ok('이름 칸이 가운데정렬', nameCells.every(c => c.align === 'center'),
   [...new Set(nameCells.map(c => c.align))].join(','));

const headAlign = await page.$eval('.pr-sheet[data-team="Y1"] thead .pr-name',
  el => getComputedStyle(el).textAlign);
ok('이름 머리글도 가운데정렬', headAlign === 'center', headAlign);

// --- 디자인: 파란 계열 · 줄무늬 · 둥근 모서리 -----------------------------
const design = await page.evaluate(() => {
  const sheet = document.querySelector('.pr-sheet[data-team="Y2"]');
  const cs = (el) => getComputedStyle(el);
  const rows = [...sheet.querySelectorAll('tbody tr')];
  return {
    title: cs(sheet.querySelector('.pr-title')).color,
    th: cs(sheet.querySelector('thead th')).backgroundColor,
    thColor: cs(sheet.querySelector('thead th')).color,
    name: cs(sheet.querySelector('.pr-nm')).color,
    border: cs(sheet.querySelector('tbody td')).borderTopColor,
    odd: cs(rows[0].querySelector('td')).backgroundColor,
    even: cs(rows[1].querySelector('td')).backgroundColor,
    radius: cs(sheet.querySelector('.pr-table-wrap')).borderRadius,
    noteRadius: cs(sheet.querySelector('.pr-note')).borderRadius,
  };
});
const INK = 'rgb(27, 59, 111)';
ok('제목·이름·머리글이 파란 계열',
   design.title === INK && design.name === INK && design.thColor === INK,
   `title=${design.title} name=${design.name} th=${design.thColor}`);
ok('표 머리글 배경이 옅은 파랑', design.th === 'rgb(237, 242, 250)', design.th);
ok('테두리가 옅은 파랑', design.border === 'rgb(195, 208, 230)', design.border);
ok('한 줄 걸러 옅은 줄무늬', design.odd !== design.even,
   `홀 ${design.odd} / 짝 ${design.even}`);
ok('표·특이사항 모서리가 둥글다',
   parseFloat(design.radius) > 0 && parseFloat(design.noteRadius) > 0,
   `${design.radius} / ${design.noteRadius}`);

// --- 검증 2·3: 월 마지막 수업이면 김밥신청 자동 켬 -------------------------
let lr = await page.$eval('#prColLunchReq', el => el.checked);
ok('2. 월 마지막 수업이 아니면 김밥신청 꺼짐 (08/16)', lr === false, String(lr));

await page.selectOption('#prSessionPicker', '2026-08-30');
await page.waitForTimeout(600);
lr = await page.$eval('#prColLunchReq', el => el.checked);
ok('2. 월 마지막 수업이면 자동으로 켜진다 (08/30)', lr === true, String(lr));

// --- 김밥신청 칸은 흑백으로 뽑아도 눈에 띈다 (v137) -------------------------
// 출석부의 다른 색(옅은 파랑)은 흑백에서 거의 흰색이 된다. 이 칸만 손으로 받는다는
// 것이 보여야 하므로 색이 아니라 명암(회색 바탕 · 진한 머리글)과 굵은 테두리로 가른다.
// Y2 는 12명이라 홀수 · 짝수 줄을 둘 다 본다 — 줄무늬 규칙에 지면 짝수 줄만 옅어진다.
const lunchReqLook = () => page.$eval('.pr-sheet[data-team="Y2"]', el => {
  const heads = [...el.querySelectorAll('thead th')].map(th => th.textContent.trim());
  const ci = heads.indexOf('김밥신청'), ai = heads.indexOf('출석');
  const th = el.querySelectorAll('thead th')[ci];
  const rows = [...el.querySelectorAll('tbody tr')];
  const td = (tr, i) => tr.querySelectorAll('td')[i];
  // 밝기 0(검정)~1(흰색). 투명은 종이 색(흰색)으로 본다.
  const lum = (c) => {
    const m = (c.match(/[\d.]+/g) || []).map(Number);
    if (m.length === 4 && m[3] === 0) return 1;
    return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
  };
  const cs = (e) => getComputedStyle(e);
  const cells = rows.map(tr => td(tr, ci));
  return {
    heads, rows: rows.length,
    thTagged: el.querySelectorAll('thead th.pr-lunchreq').length,
    tdTagged: el.querySelectorAll('tbody td.pr-lunchreq').length,
    inColumn: cells.every(c => c && c.classList.contains('pr-lunchreq')),
    thBg: lum(cs(th).backgroundColor), thInk: lum(cs(th).color),
    odd: lum(cs(cells[0]).backgroundColor), even: lum(cs(cells[1]).backgroundColor),
    attOdd: lum(cs(td(rows[0], ai)).backgroundColor), attEven: lum(cs(td(rows[1], ai)).backgroundColor),
    left: cs(cells[0]).borderLeftWidth, right: cs(cells[0]).borderRightWidth,
    lastBottom: cs(cells[cells.length - 1]).borderBottomWidth,
    // 줄 구분선 — 바탕보다 진해야 회색 칸 안에서도 줄이 보인다
    rowLine: lum(cs(cells[1]).borderTopColor),
    adjust: cs(cells[0]).printColorAdjust || cs(cells[0]).webkitPrintColorAdjust || '',
    // 컬러에서 어울리는가 — 표와 같은 남색 계열이어야 한다 (v138)
    thBgColor: cs(th).backgroundColor,
    titleInk: cs(el.querySelector('.pr-title')).color,
    bodyRgb: (cs(cells[0]).backgroundColor.match(/\d+/g) || []).slice(0, 3).map(Number),
    borderColors: [cs(th).borderTopColor, cs(cells[0]).borderLeftColor, cs(cells[0]).borderRightColor,
                   cs(cells[cells.length - 1]).borderBottomColor],
  };
});
const lrLook = await lunchReqLook();
ok('김밥신청은 김밥 다음 칸이다',
   lrLook.heads.slice(1, 6).join(',') === '이름,출석,과제,김밥,김밥신청', lrLook.heads.join(','));
ok('김밥신청 머리글 하나 · 본문 칸은 인원 수만큼 표시가 붙는다',
   lrLook.thTagged === 1 && lrLook.tdTagged === lrLook.rows && lrLook.rows === 12 && lrLook.inColumn,
   `머리글 ${lrLook.thTagged} · 칸 ${lrLook.tdTagged}/${lrLook.rows}`);
ok('김밥신청 칸은 음영 바탕 — 홀수 · 짝수 줄이 같다',
   lrLook.odd === lrLook.even && lrLook.odd <= 0.88 && lrLook.odd >= 0.75,
   `홀 ${lrLook.odd.toFixed(3)} / 짝 ${lrLook.even.toFixed(3)}`);
ok('다른 칸은 그보다 확실히 밝다 (흑백에서 구별된다)',
   lrLook.attOdd >= 0.95 && lrLook.attEven >= 0.95 && lrLook.attEven - lrLook.even >= 0.08,
   `출석 칸 ${lrLook.attOdd.toFixed(3)} / ${lrLook.attEven.toFixed(3)}`);
ok('김밥신청 머리글은 진한 바탕에 흰 글씨',
   lrLook.thBg <= 0.3 && lrLook.thInk >= 0.95,
   `바탕 ${lrLook.thBg.toFixed(3)} · 글씨 ${lrLook.thInk.toFixed(3)}`);
ok('음영 칸 안에서도 줄 구분선이 보인다 (바탕보다 진하다)',
   lrLook.rowLine <= lrLook.odd - 0.2, `선 ${lrLook.rowLine.toFixed(3)} / 바탕 ${lrLook.odd.toFixed(3)}`);
// 컬러로 뽑아도 위화감이 없게 — 회색 · 검정이 아니라 표와 같은 남색 계열 (v138).
// 밝기는 위 단언들이 v137 과 같은 범위로 지킨다 (흑백 모양은 그대로).
ok('컬러: 머리글은 그 장 제목과 같은 남색', lrLook.thBgColor === lrLook.titleInk,
   `머리글 ${lrLook.thBgColor} / 제목 ${lrLook.titleInk}`);
ok('컬러: 바탕은 파랑 기가 있는 옅은 남색 (회색이 아니다)',
   lrLook.bodyRgb[2] - lrLook.bodyRgb[0] >= 20, JSON.stringify(lrLook.bodyRgb));
ok('컬러: 둘레 선에 순검정이 없다',
   lrLook.borderColors.every(c => c !== 'rgb(0, 0, 0)'), lrLook.borderColors.join(' · '));
ok('김밥신청 칸은 굵은 테두리로 둘러싼다',
   lrLook.left === '2px' && lrLook.right === '2px' && lrLook.lastBottom === '2px',
   `${lrLook.left} / ${lrLook.right} / 아래 ${lrLook.lastBottom}`);

await page.emulateMedia({ media: 'print' });
await page.waitForTimeout(200);
const lrPrint = await lunchReqLook();
ok('인쇄에서도 김밥신청 바탕이 남는다',
   lrPrint.adjust === 'exact' && lrPrint.odd === lrLook.odd && lrPrint.thBg === lrLook.thBg,
   `${lrPrint.adjust} · ${lrPrint.odd.toFixed(3)}`);
// 사람이 눈으로 볼 사진 — 컬러 한 장, 흑백 프린터 흉내 한 장
await page.locator('.pr-sheet[data-team="Y2"] .pr-page')
  .screenshot({ path: `${SHOT}/dg-print-lunchreq-color.png` });
await page.addStyleTag({ content: 'html.dg-bw { filter: grayscale(1); }' });
await page.evaluate(() => document.documentElement.classList.add('dg-bw'));
await page.locator('.pr-sheet[data-team="Y2"] .pr-page')
  .screenshot({ path: `${SHOT}/dg-print-lunchreq-bw.png` });
await page.evaluate(() => document.documentElement.classList.remove('dg-bw'));
await page.emulateMedia({ media: 'screen' });

// 사람이 끄면 그 뜻을 존중한다 — 주차를 바꿔도 되돌리지 않는다
await page.uncheck('#prColLunchReq');
await page.waitForTimeout(200);
await page.selectOption('#prSessionPicker', '2026-09-06');
await page.waitForTimeout(600);
lr = await page.$eval('#prColLunchReq', el => el.checked);
ok('3. 사람이 끄면 주차를 바꿔도 꺼진 채로', lr === false, String(lr));
ok('김밥신청을 끄면 강조된 칸도 없다',
   await page.$$eval('.pr-lunchreq', els => els.length) === 0);

// --- 검증 5: 장을 빼고 인쇄 -----------------------------------------------
await page.uncheck('.pr-sheet[data-team="Y2"] .pr-pick input');
await page.waitForTimeout(200);

const skipped = await page.$eval('.pr-sheet[data-team="Y2"]', el => el.classList.contains('pr-skip'));
ok('5. 뺀 장이 표시된다', skipped);
const cnt = await page.$eval('#prCount', el => el.textContent.trim());
ok('5. 몇 장이 나가는지 보여준다', cnt === '6장 중 5장 출력', cnt);

// 체크를 눌러도 다시 그리지 않는다 (다른 장의 체크가 초기화되면 안 된다)
const stillChecked = await page.$$eval('.pr-pick input', els => els.filter(e => e.checked).length);
ok('   다른 장의 체크는 그대로', stillChecked === 5, `${stillChecked}개`);

await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
await page.click('#prPrintBtn');
await page.waitForTimeout(300);
ok('5. 인쇄가 호출된다', await page.evaluate(() => window.__printed) === 1);

// 장 나누기는 CSS 가 한다 — 버튼을 거쳐야만 맞는 규칙은 규칙이 아니다.
// (Ctrl+P 로 인쇄하면 그 표시가 없어서 빈 종이가 딸려 나왔다)
ok('5. 인쇄 버튼이 장에 표시를 달지 않는다',
   await page.$$eval('.pr-last', els => els.length) === 0);

// --- 조작부 — 한 줄에 담고, 버튼은 지금 할 일을 말한다 --------------------
//
// 조작부가 화면 위에 붙어 있어서 줄이 하나 늘 때마다 아래 출석부가 그만큼 가려진다.
const bar = await page.evaluate(() => {
  const rows = [...document.querySelectorAll('.pr-controls .pr-row')];
  const tops = rows.map(r => Math.round(r.getBoundingClientRect().top));
  return {
    rows: rows.length,
    lines: new Set(tops).size,
    height: Math.round(document.querySelector('.pr-controls').getBoundingClientRect().height),
    // 접힌 메모 패널 안의 이름표는 빼고, 지금 보이는 것만
    labels: [...document.querySelectorAll('.pr-group-label')].filter(e => e.offsetParent !== null).map(e => e.textContent.trim()),
    memoSameLine: (() => {
      const a = document.querySelector('#prPickToggleBtn').getBoundingClientRect();
      const b = document.querySelector('#prMemoToggleBtn').getBoundingClientRect();
      return Math.abs(a.top - b.top) <= 1 && b.left > a.right;
    })(),
    cols: [...document.querySelectorAll('.pr-chk')].map(e => e.textContent.trim()),
  };
});
// 메모 버튼은 '부분 선택' 옆이다 (v146). 셋째 줄에는 '김밥 N명 · 과제 N명' 만 남는다.
ok('조작부는 세 줄 (주차 · 항목/출력 · 자료)', bar.rows === 3, `${bar.rows}줄`);
ok('넓은 화면에서 출력·항목이 한 줄에', bar.lines === 3, `${bar.lines}단`);
ok("메모 버튼은 '부분 선택' 바로 옆", bar.memoSameLine);
ok('조작부가 화면을 덜 먹는다 (200px 이내)', bar.height <= 200, `${bar.height}px`);
ok('항목부터 인쇄까지 한 줄', await page.$eval('.pr-row-2', el => el.getBoundingClientRect().height) <= 42);
// 손이 가는 차례 — 칸을 고르고(항목) 낼 장을 고르고(출력) 인쇄.
// 인쇄가 윗줄에 있으면 장을 고른 자리에서 눈과 손이 한 번 되돌아간다.
ok('묶음 이름은 항목 · 출력', bar.labels.join(',') === '항목,출력', bar.labels.join(','));
const flow = await page.evaluate(() => {
  const x = (sel) => Math.round(document.querySelector(sel).getBoundingClientRect().left);
  return {
    cols: x('.pr-cols'), out: x('.pr-out'), print: x('#prPrintBtn'),
    pick: x('#prPickToggleBtn'),
    sameRow: Math.abs(document.querySelector('#prPickToggleBtn').getBoundingClientRect().top
                    - document.querySelector('#prPrintBtn').getBoundingClientRect().top) < 12,
  };
});
ok('항목이 왼쪽, 출력이 오른쪽', flow.cols < flow.out, `${flow.cols} < ${flow.out}`);
ok('인쇄는 출력 묶음 안, 맨 오른쪽', flow.print > flow.pick, `${flow.pick} → ${flow.print}`);
ok('장을 고른 그 줄에서 바로 누른다', flow.sameRow);
ok('집계표 이름이 짧아졌다', bar.cols.includes('집계표') && !bar.cols.some(c => c.includes('조별 집계표')),
   bar.cols.join(' | '));

// 전체 선택·해제가 한 버튼이다 — 지금 상태의 반대쪽 일을 한다
const toggleText = () => page.$eval('#prAllToggleBtn', el => el.textContent.trim());
// 앞 검증에서 한 장을 빼 둔 상태다. 먼저 전부 켜고 시작한다.
if (await toggleText() === '전체 선택') {
  await page.click('#prAllToggleBtn');
  await page.waitForTimeout(200);
}
ok('전부 켜져 있으면 전체 해제', await toggleText() === '전체 해제', await toggleText());
await page.uncheck('.pr-sheet[data-team="Y2"] .pr-pick input');
await page.waitForTimeout(200);
ok('하나라도 빠지면 전체 선택', await toggleText() === '전체 선택', await toggleText());
await page.click('#prAllToggleBtn');
await page.waitForTimeout(200);
ok('누르면 전부 켜진다',
   await page.$$eval('.pr-sheet', els => els.every(e => !e.classList.contains('pr-skip'))));
ok('그러면 다시 전체 해제로', await toggleText() === '전체 해제', await toggleText());

// --- 검증 6: 전부 끄고 인쇄 -> 막히는가 ------------------------------------
dialogs.length = 0;
await page.click('#prAllToggleBtn');   // 전부 켜져 있으니 → 전체 해제
await page.waitForTimeout(200);
await page.click('#prPrintBtn');
await page.waitForTimeout(300);
ok('6. 전부 끄면 인쇄가 막힌다', dialogs.some(d => /출력할 장이 없습니다/.test(d)),
   dialogs.join(' | '));
ok('6. 막힐 때는 인쇄를 부르지 않는다', await page.evaluate(() => window.__printed) === 1);

await page.click('#prAllToggleBtn');   // 전부 꺼져 있으니 → 전체 선택
await page.waitForTimeout(200);

// --- 검증 4: 인쇄 미리보기(음영 유지) --------------------------------------
await page.emulateMedia({ media: 'print' });
await page.waitForTimeout(300);

const printState = await page.evaluate(() => {
  const th = document.querySelector('.pr-table thead th');
  const st = getComputedStyle(document.querySelector('.pr-page'));
  return {
    thBg: getComputedStyle(th).backgroundColor,
    colorAdjust: st.printColorAdjust || st.webkitPrintColorAdjust || '',
    controlsHidden: getComputedStyle(document.querySelector('.pr-controls')).display === 'none',
    pickHidden: getComputedStyle(document.querySelector('.pr-pick')).display === 'none',
    navHidden: getComputedStyle(document.querySelector('.tab-nav')).display === 'none',
  };
});
ok('4. 인쇄에서도 표 머리글 음영이 남는다', printState.colorAdjust === 'exact', printState.colorAdjust);
ok('4. 머리글 배경이 투명이 아니다', !/rgba\(0, 0, 0, 0\)/.test(printState.thBg), printState.thBg);
ok('4. 조작부·체크·탭은 인쇄되지 않는다',
   printState.controlsHidden && printState.pickHidden && printState.navHidden,
   JSON.stringify(printState));
await page.emulateMedia({ media: 'screen' });

// --- 검증 8: 좁은 화면에서 출력 체크가 잘리지 않는가 -----------------------
await page.setViewportSize({ width: 390, height: 800 });
await page.waitForTimeout(400);
const clipped = await page.evaluate(() => {
  const pick = document.querySelector('.pr-pick');
  const prev = document.querySelector('.pr-preview');
  const p = pick.getBoundingClientRect(), c = prev.getBoundingClientRect();
  return { left: Math.round(p.left - c.left), top: Math.round(p.top - c.top), w: Math.round(p.width) };
});
ok('8. 좁은 화면에서도 출력 체크가 상자 안에 있다',
   clipped.left >= 0 && clipped.w > 40, JSON.stringify(clipped));
await page.setViewportSize({ width: 1100, height: 900 });

// --- 조별 집계표 -----------------------------------------------------------
await page.check('#prColSummary');
await page.waitForTimeout(300);
const summaries = await page.$$eval('.pr-sheet[data-team^="__summary__"]', els => els.map(el => ({
  team: el.dataset.team,
  title: el.querySelector('.pr-title').textContent.trim(),
  sub: el.querySelector('.pr-sub').textContent.trim(),
  heads: [...el.querySelectorAll('thead th')].map(th => th.textContent.trim()),
  rows: [...el.querySelectorAll('tbody tr')].map(tr =>
    [...tr.querySelectorAll('td')].map(td => td.textContent.trim())),
  cells: [...el.querySelectorAll('.pr-total td')].map(td => td.textContent.trim()),
  index: [...el.parentElement.children].indexOf(el),
})));

ok('집계표는 전체 + 장소별', summaries.length === 3,
   summaries.map(s => s.title).join(' | '));
ok('전체가 맨 앞, 그 뒤로 장소별',
   summaries[0].title === '조별 집계표 · 전체'
   && summaries.every((s, i) => s.index === i),
   summaries.map(s => `${s.index}:${s.title}`).join(' | '));

const firstTeamSheet = await page.$eval('.pr-preview',
  el => [...el.children].findIndex(c => !c.dataset.team.startsWith('__summary__')));
ok('조별 출석부는 집계표 다음', firstTeamSheet === 3, `${firstTeamSheet}번째`);

// 표 안의 조는 이름 순 — Y · C · 남 · 여 · O
ok('집계표 안은 조 이름 순 (Y·C·남·여)',
   summaries[0].rows.map(r => r[1]).join(',') === 'Y1,Y2,C1,남1,여1,O1',
   summaries[0].rows.map(r => r[1]).join(','));

const wesRows = summaries.find(s => /웨슬리홀/.test(s.title)).rows.map(r => r[1]);
ok('장소별 집계표도 조 이름 순 (인원과 무관)',
   wesRows.join(',') === 'Y1,Y2,C1,남1,여1', wesRows.join(','));

// 장 순서는 인원 많은 장소부터 — 온라인(25) > 웨슬리홀(26)? 아니, 웨슬리홀 26 > 온라인 25
ok('장 순서가 인원 많은 장소부터',
   /웨슬리홀/.test(summaries[1].title) && /온라인/.test(summaries[2].title),
   `${summaries[1].title}(${summaries[1].sub}) → ${summaries[2].title}(${summaries[2].sub})`);

// 집계표에서 과제를 뺐다고 조별 출석부의 과제 칸까지 사라지면 안 된다
const rosterHeads = await page.$$eval('.pr-sheet[data-team="Y1"] thead th',
  els => els.map(e => e.textContent.trim()));
ok('조별 출석부의 과제 칸은 그대로', rosterHeads.includes('과제'), rosterHeads.join(','));

// 조별 출석부는 조 번호 순 그대로다 (기준이 다른 건 의도한 것)
const sheetOrder = await page.$$eval('.pr-sheet:not([data-team^="__summary__"])',
  els => els.map(e => e.dataset.team));
ok('조별 출석부도 같은 조 이름 순',
   sheetOrder.join(',') === 'Y1,Y2,C1,남1,여1,O1', sheetOrder.join(','));

// 집계표는 조 · (장소) · 인원 · 김밥 만 남긴다
ok('집계표에 출석·과제 칸이 없다',
   ['출석', '과제'].every(h => !summaries[0].heads.filter(Boolean).includes(h)),
   summaries[0].heads.join(','));
ok('집계표 열은 No.·조·장소·인원·김밥·메모',
   summaries[0].heads.filter(Boolean).join(',') === 'No.,조,장소,인원,김밥,메모',
   summaries[0].heads.join(','));
ok('장소별 집계표 열은 No.·조·인원·김밥·메모',
   summaries[1].heads.filter(Boolean).join(',') === 'No.,조,인원,김밥,메모',
   summaries[1].heads.join(','));

// 번호는 1부터 차례대로
const nos = await page.$$eval('.pr-sheet[data-team="__summary__:__all__"] tbody .pr-c-no',
  els => els.map(e => e.textContent.trim()));
ok('조 앞에 1부터 번호가 붙는다',
   nos.join(',') === nos.map((_, i) => String(i + 1)).join(','), nos.join(','));
const totalNo = await page.$eval('.pr-sheet[data-team="__summary__:__all__"] .pr-total .pr-c-no',
  el => el.textContent.trim());
ok('합계 줄에는 번호를 붙이지 않는다', totalNo === '', `"${totalNo}"`);

// 메모 칸은 손으로 적는 자리라 비어 있어야 한다
ok('집계표 메모 칸은 비어 있다',
   await page.$$eval('.pr-sheet[data-team="__summary__:__all__"] tbody .pr-c-memo',
     els => els.length > 0 && els.every(e => e.textContent.trim() === '')));

// 집계표는 머리글·본문·합계 어디든 모든 칸이 가운데정렬
const aligns = await page.evaluate(() => {
  const sheet = document.querySelector('.pr-sheet[data-team="__summary__:__all__"]');
  const out = {};
  for (const cell of sheet.querySelectorAll('th, td')) {
    const key = [...cell.classList].join('.') || '(무클래스)';
    const a = getComputedStyle(cell).textAlign;
    (out[key] ||= new Set()).add(a);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].join('/')]));
});
ok('집계표 모든 칸이 가운데정렬',
   Object.values(aligns).every(a => a === 'center'),
   Object.entries(aligns).map(([k, v]) => `${k}=${v}`).join(' · '));

ok('전체 장에는 장소 열이 있다', summaries[0].heads.includes('장소'),
   summaries[0].heads.join(','));
ok('장소별 장에는 장소 열이 없다', !summaries[1].heads.includes('장소'),
   summaries[1].heads.join(','));

// 숫자 칸이 벌어지지 않게 조 이름 칸이 남는 폭을 먹는다
const sumW = await page.$$eval('.pr-sheet[data-team="__summary__:__all__"] thead th',
  els => els.map(e => ({ cls: e.className, w: Math.round(e.getBoundingClientRect().width) })));
// 집계표는 A4 폭을 채워야 한다 (칸이 넷뿐이라 px 로 두면 왼쪽에만 몰린다)
const sumFill = await page.evaluate(() => {
  const check = (sel) => {
    const t = document.querySelector(`${sel} .pr-table`);
    const wrap = document.querySelector(`${sel} .pr-table-wrap`);
    return Math.round(t.getBoundingClientRect().width)
         - Math.round(wrap.getBoundingClientRect().width);
  };
  return {
    all: check('.pr-sheet[data-team="__summary__:__all__"]'),
    loc: check('.pr-sheet[data-team="__summary__:온라인"]'),
    roster: check('.pr-sheet[data-team="Y1"]'),
  };
});
ok('전체 집계표가 A4 폭을 채운다', Math.abs(sumFill.all) <= 1, `${sumFill.all}px 차이`);
ok('장소별 집계표도 A4 폭을 채운다', Math.abs(sumFill.loc) <= 1, `${sumFill.loc}px 차이`);
ok('조별 출석부 폭은 그대로', Math.abs(sumFill.roster) <= 1, `${sumFill.roster}px 차이`);

const totalPct = sumW.reduce((n, c) => n + c.w, 0);
const wrapW = await page.$eval('.pr-sheet[data-team="__summary__:__all__"] .pr-table-wrap',
  el => Math.round(el.getBoundingClientRect().width));
ok('집계표 칸들이 폭을 나눠 갖는다', Math.abs(totalPct - wrapW) <= 2,
   sumW.map(c => `${c.cls} ${c.w}`).join(' · '));
// 조별 출석부용 px 폭(34px)이 집계표까지 먹으면 안 된다 — CSS 순서 문제였다
ok('집계표 숫자 칸도 비율 폭을 쓴다',
   sumW.filter(c => c.cls === 'pr-c-mark').every(c => c.w > 50),
   sumW.filter(c => c.cls === 'pr-c-mark').map(c => c.w).join(','));
ok('채움 칸은 더 이상 없다', !sumW.some(c => c.cls === 'pr-c-fill'),
   sumW.map(c => c.cls).join(','));



ok('전체 합계 = 51명', summaries[0].cells[3] === '51', summaries[0].cells.join(' | '));
ok('합계 줄도 같은 칸 수', summaries[0].cells.length === 6,
   `${summaries[0].cells.length}칸: ${summaries[0].cells.join(' | ')}`);

const totalH = await page.$eval('.pr-sheet[data-team="__summary__:__all__"]', el => {
  const body = el.querySelector('tbody td').getBoundingClientRect().height;
  const total = el.querySelector('.pr-total td').getBoundingClientRect().height;
  return { body: Math.round(body), total: Math.round(total) };
});
ok('합계 줄 높이 = 본문 줄 높이', Math.abs(totalH.total - totalH.body) <= 1,
   `본문 ${totalH.body}px / 합계 ${totalH.total}px`);
const wes = summaries.find(s => /웨슬리홀/.test(s.title));
const onl = summaries.find(s => /온라인/.test(s.title));
ok('웨슬리홀 합계 = 5+12+4+3+2 = 26명', wes.cells[2] === '26', wes.cells.join(' | '));
ok('온라인 합계 = 25명', onl.cells[2] === '25', onl.cells.join(' | '));
ok('장소별 조 수가 머리말에 나온다', /5개 조/.test(wes.sub) && /1개 조/.test(onl.sub),
   `${wes.sub} | ${onl.sub}`);

await page.emulateMedia({ media: 'print' });
await page.waitForTimeout(300);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: `${SHOT}/dg-print-summary.png` });
await page.emulateMedia({ media: 'screen' });

// 조·장소를 고르면 거르지 않고 그 장으로 옮겨 간다.
//
// 예전에는 그 조만 남겨서, 한 조짜리 집계표(볼 이유가 없다)만 남고 앞뒤 장을
// 견줄 수가 없었다.
const sheetsBefore = await page.$$eval('.pr-sheet', els => els.length);
await page.selectOption('#prScopePicker', 'loc:온라인');
await page.waitForTimeout(900);
const afterLoc = await page.evaluate(() => ({
  sheets: document.querySelectorAll('.pr-sheet').length,
  jumped: document.querySelector('.pr-sheet.pr-jumped')?.dataset.team || '',
  scrolled: window.scrollY,
}));
ok('장소를 골라도 장이 줄지 않는다', afterLoc.sheets === sheetsBefore,
   `${sheetsBefore} → ${afterLoc.sheets}장`);
ok('그 장소의 집계표로 옮겨 간다', afterLoc.jumped === '__summary__:온라인', afterLoc.jumped);
ok('실제로 스크롤이 내려간다', afterLoc.scrolled > 0, `${afterLoc.scrolled}px`);

await page.selectOption('#prScopePicker', 'team:O1');
await page.waitForTimeout(1500);
const afterTeam = await page.evaluate(() => ({
  sheets: document.querySelectorAll('.pr-sheet').length,
  jumped: document.querySelector('.pr-sheet.pr-jumped')?.dataset.team || '',
  top: Math.round(document.querySelector('.pr-sheet[data-team="O1"]').getBoundingClientRect().top),
}));
ok('조를 골라도 장이 줄지 않는다', afterTeam.sheets === sheetsBefore, `${afterTeam.sheets}장`);
ok('그 조의 장으로 옮겨 간다', afterTeam.jumped === 'O1', afterTeam.jumped);
// 조작부가 화면 위에 붙어 있다. 그 아래로 내려와야 머리말이 보인다.
ok('조작부에 가리지 않는 자리에 선다', afterTeam.top > 0 && afterTeam.top < 400,
   `${afterTeam.top}px`);

await page.selectOption('#prScopePicker', 'all');
await page.waitForFunction(() => window.scrollY === 0, null, { timeout: 3000 }).catch(() => {});
ok('전체를 고르면 맨 위로', await page.evaluate(() => window.scrollY) === 0,
   `${await page.evaluate(() => window.scrollY)}px`);

const pad = await page.$eval('.pr-page', el => getComputedStyle(el).padding);
ok('종이에 안쪽 여백이 있다', /^(?!0px)/.test(pad) && parseFloat(pad) > 5, pad);
const tableInset = await page.evaluate(() => {
  const page = document.querySelector('.pr-page');
  const t = page.querySelector('.pr-table');
  return Math.round(t.getBoundingClientRect().left - page.getBoundingClientRect().left);
});
ok('표가 종이 끝에 붙지 않는다', tableInset >= 10, `${tableInset}px`);

await page.uncheck('#prColSummary');
await page.selectOption('#prSessionPicker', '2026-08-16');
await page.waitForTimeout(600);
await page.evaluate(() => {
  // Y1(12명) 장이 머리말부터 보이게
  document.querySelector('.pr-sheet[data-team="Y1"]').scrollIntoView();
  window.scrollBy(0, -150);
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${SHOT}/dg-print.png` });

// --- 표시할 칸 기억 --------------------------------------------------------
// 과제를 끄고 메모도 끈 뒤 화면을 새로 연다.
await page.uncheck('#prColHw');
await page.uncheck('#prColMemo');
await page.check('#prColSummary');
// 김밥신청은 그 달 마지막 수업이 아닌 주차에서 일부러 켜 둔다.
await page.selectOption('#prSessionPicker', '2026-08-16');
await page.waitForTimeout(400);
await page.check('#prColLunchReq');
await page.waitForTimeout(300);

const before = await page.evaluate(() => ({
  hw: document.getElementById('prColHw').checked,
  memo: document.getElementById('prColMemo').checked,
  summary: document.getElementById('prColSummary').checked,
  lunchReq: document.getElementById('prColLunchReq').checked,
}));
ok('끄고 켠 상태가 화면에 반영된다',
   !before.hw && !before.memo && before.summary && before.lunchReq, JSON.stringify(before));

await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });

const after = await page.evaluate(() => ({
  lunch: document.getElementById('prColLunch').checked,
  hw: document.getElementById('prColHw').checked,
  memo: document.getElementById('prColMemo').checked,
  summary: document.getElementById('prColSummary').checked,
  lunchReq: document.getElementById('prColLunchReq').checked,
  session: document.getElementById('prSessionPicker').value,
}));
ok('새로 열어도 과제·메모·집계표 체크를 기억한다',
   !after.hw && !after.memo && after.summary, JSON.stringify(after));
ok('김밥 현황은 켠 채로 기억한다', after.lunch, String(after.lunch));
// 기본 주차(08/09)는 8월 마지막 수업이 아니므로 자동 판단은 '꺼짐'.
// 아까 손으로 켠 것을 영구히 기억했다면 여기서 켜져 있을 것이다.
ok('김밥신청은 기억하지 않고 자동 판단으로 돌아간다',
   after.session === '2026-08-09' && after.lunchReq === false,
   `주차 ${after.session} / 김밥신청 ${after.lunchReq}`);

// 자동 판단이 여전히 살아 있는가
await page.selectOption('#prSessionPicker', '2026-08-30');
await page.waitForTimeout(500);
ok('기억을 되살린 뒤에도 월 마지막 수업이면 김밥신청이 켜진다',
   await page.$eval('#prColLunchReq', el => el.checked));

// 기억한 값이 표에도 실제로 반영되는가
const heads2 = await page.$$eval('.pr-sheet[data-team="Y2"] thead th',
  els => els.map(e => e.textContent.trim()));
ok('기억한 대로 과제·메모 칸이 빠져 있다',
   !heads2.includes('과제') && !heads2.includes('메모'), heads2.join(','));

// --- 출력 대상(뺀 조) 기억 -------------------------------------------------
await page.uncheck('.pr-sheet[data-team="Y1"] .pr-pick input');
await page.waitForTimeout(200);
const cnt1 = await page.$eval('#prCount', el => el.textContent.trim());

// 주차를 바꿔도 뺀 조가 풀리면 안 된다
await page.selectOption('#prSessionPicker', '2026-09-06');
await page.waitForTimeout(600);
const keptOnSession = await page.$eval('.pr-sheet[data-team="Y1"] .pr-pick input', el => el.checked);
ok('주차를 바꿔도 뺀 조가 그대로', keptOnSession === false, `checked=${keptOnSession}`);

// 옮겨 다녀도 마찬가지 (Y1 은 웨슬리홀)
await page.selectOption('#prScopePicker', 'loc:웨슬리홀');
await page.waitForTimeout(700);
const keptOnScope = await page.$eval('.pr-sheet[data-team="Y1"] .pr-pick input', el => el.checked);
ok('옮겨 다녀도 뺀 조가 그대로', keptOnScope === false, `checked=${keptOnScope}`);
await page.selectOption('#prScopePicker', 'all');
await page.waitForTimeout(700);

// 화면을 새로 열어도 기억한다
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });

const skipAfter = await page.evaluate(() => ({
  y1: document.querySelector('.pr-sheet[data-team="Y1"] .pr-pick input').checked,
  y2: document.querySelector('.pr-sheet[data-team="Y2"] .pr-pick input').checked,
  o1: document.querySelector('.pr-sheet[data-team="O1"] .pr-pick input').checked,
  count: document.getElementById('prCount').textContent.trim(),
}));
ok('새로 열어도 뺀 조를 기억한다', skipAfter.y1 === false, JSON.stringify(skipAfter));
ok('빼지 않은 조는 그대로 켜져 있다', skipAfter.y2 && skipAfter.o1, JSON.stringify(skipAfter));
ok('출력 장수도 맞게 센다', /중 \d+장/.test(skipAfter.count),
   `${cnt1} → ${skipAfter.count}`);

// 다시 켜면 그것도 기억한다
await page.check('.pr-sheet[data-team="Y1"] .pr-pick input');
await page.waitForTimeout(200);
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
ok('다시 켠 것도 기억한다',
   await page.$eval('.pr-sheet[data-team="Y1"] .pr-pick input', el => el.checked));

// --- 집계표 장도 뺀 채로 남는가 -----------------------------------------------
//
// 제보: 체크를 풀어도 출력되고, 체크가 풀린 채로 '42장 중 42장 출력' 이라고 나온다.
// 집계표 장은 체크만 기억대로 그리고 **빠졌다는 표시(pr-skip)는 안 달아서**, 새로
// 그릴 때마다 체크는 풀려 보이는데 세는 수와 인쇄에는 다시 들어갔다.
// 조 장은 멀쩡해서 위 검증이 못 잡았다 — 체크 모양만 보고 실제로 빠졌는지는 안 봤다.
const reopenPrint = async () => {
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                             null, { timeout: 20000 });
  await page.click('.tab-btn[data-tab="print"]');
  await page.waitForSelector('.pr-sheet', { timeout: 15000 });
  await page.waitForTimeout(300);
};
const sumSkipState = () => page.evaluate(() => {
  const sheet = document.querySelector('.pr-sheet[data-team="__summary__:__all__"]');
  const chip = document.querySelector('.pr-pick-chip input[data-team="__summary__:__all__"]');
  const all = document.querySelectorAll('.pr-sheet').length;
  const live = document.querySelectorAll('.pr-sheet:not(.pr-skip)').length;
  return {
    checked: sheet?.querySelector('.pr-pick input').checked,
    skipped: sheet?.classList.contains('pr-skip'),
    chipOn: chip ? chip.checked : null,
    count: document.getElementById('prCount').textContent.trim(),
    all, live,
  };
});
await page.check('#prColSummary');
await page.waitForTimeout(300);
const sumBefore = await sumSkipState();
await page.uncheck('.pr-sheet[data-team="__summary__:__all__"] .pr-pick input');
await page.waitForTimeout(200);
const sumOff = await sumSkipState();
ok('집계표 체크를 풀면 빠진다', sumOff.checked === false && sumOff.skipped
   && sumOff.count === `${sumBefore.all}장 중 ${sumBefore.live - 1}장 출력`,
   `${sumBefore.count} → ${JSON.stringify(sumOff)}`);

await reopenPrint();
const sumReload = await sumSkipState();
ok('새로 열어도 집계표는 빠진 채 (체크 · 표시 · 수가 같다)',
   sumReload.checked === false && sumReload.skipped && sumReload.count === sumOff.count,
   JSON.stringify(sumReload));
ok('장 목록의 칩도 꺼진 채', sumReload.chipOn === false, JSON.stringify(sumReload));

// 칸을 바꾸면 장을 통째로 다시 그린다 — 그때도 빠진 채여야 한다.
await page.click('#prColMemo');
await page.waitForTimeout(300);
const sumRedraw = await sumSkipState();
ok('다시 그려도 집계표는 빠진 채', sumRedraw.checked === false && sumRedraw.skipped
   && sumRedraw.live === sumOff.live, JSON.stringify(sumRedraw));
await page.click('#prColMemo');
await page.waitForTimeout(300);

// 실제로 종이에 안 나가는가 — 인쇄 화면에서 그 장이 안 보인다.
await page.emulateMedia({ media: 'print' });
const sumPrinted = await page.$eval('.pr-sheet[data-team="__summary__:__all__"]',
  el => getComputedStyle(el).display);
await page.emulateMedia({ media: 'screen' });
ok('인쇄에는 안 나간다', sumPrinted === 'none', `display=${sumPrinted}`);

await page.check('.pr-sheet[data-team="__summary__:__all__"] .pr-pick input');
await page.waitForTimeout(200);

// 원상복구 (다음 실행에 영향 주지 않게)
await page.evaluate(() => {
  localStorage.removeItem('dg_admin_print_cols_v1');
  localStorage.removeItem('dg_admin_print_skip_v1');
});
// 인쇄에 실제로 나가는 모습
await page.emulateMedia({ media: 'print' });
await page.waitForTimeout(300);
await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: `${SHOT}/dg-print-paper.png` });
// 5명 조는 한 화면에 다 들어와서 맨 아래 특이사항 칸까지 보인다
await page.locator('.pr-sheet[data-team="Y1"] .pr-page')
  .screenshot({ path: `${SHOT}/dg-print-note.png` });
await page.emulateMedia({ media: 'screen' });

// --- 상단 장 목록 ----------------------------------------------------------
//
// 조가 33개면 목록을 늘 펼쳐 두는 것만으로 화면을 먹는다. 접어 두고
// '부분 선택' 으로 연다.
const pickShut = await page.evaluate(() => {
  const list = document.getElementById('prPickList');
  const btn = document.getElementById('prPickToggleBtn');
  return {
    hidden: list.hidden,
    display: getComputedStyle(list).display,
    label: btn.textContent.trim(),
    expanded: btn.getAttribute('aria-expanded'),
    controls: btn.getAttribute('aria-controls'),
    chips: document.querySelectorAll('.pr-pick-chip').length,
  };
});
ok('처음에는 장 목록이 접혀 있다',
   pickShut.hidden === true && pickShut.display === 'none', JSON.stringify(pickShut));
ok('접혀 있어도 목록은 미리 만들어 둔다', pickShut.chips > 0, `${pickShut.chips}개`);
ok('여는 버튼이 무엇을 여는지 알린다',
   pickShut.expanded === 'false' && pickShut.controls === 'prPickList'
   && /부분 선택/.test(pickShut.label), JSON.stringify(pickShut));

await page.click('#prPickToggleBtn');
await page.waitForTimeout(250);
const pickOpen = await page.evaluate(() => {
  const list = document.getElementById('prPickList');
  const btn = document.getElementById('prPickToggleBtn');
  return {
    hidden: list.hidden,
    h: Math.round(list.getBoundingClientRect().height),
    label: btn.textContent.trim(),
    expanded: btn.getAttribute('aria-expanded'),
    on: btn.classList.contains('on'),
  };
});
ok('부분 선택을 누르면 목록이 나온다',
   pickOpen.hidden === false && pickOpen.h > 20, JSON.stringify(pickOpen));
ok('열려 있는 동안은 버튼이 눌린 티가 난다',
   pickOpen.on && pickOpen.expanded === 'true' && /닫기/.test(pickOpen.label),
   JSON.stringify(pickOpen));

// 한 번 더 누르면 도로 접힌다
await page.click('#prPickToggleBtn');
await page.waitForTimeout(250);
ok('다시 누르면 접힌다', await page.$eval('#prPickList', el => el.hidden) === true);
await page.click('#prPickToggleBtn');
await page.waitForTimeout(250);

const pick = await page.evaluate(() => ({
  chips: [...document.querySelectorAll('.pr-pick-chip')].map(c => ({
    label: c.textContent.trim(),
    on: c.querySelector('input').checked,
    team: c.querySelector('input').dataset.team,
  })),
  sheets: [...document.querySelectorAll('.pr-sheet')].map(s => s.dataset.team),
}));
ok('장마다 목록 항목이 하나씩', pick.chips.length === pick.sheets.length,
   `목록 ${pick.chips.length} / 장 ${pick.sheets.length}`);
ok('목록 차례가 장 차례와 같다',
   pick.chips.map(c => c.team).join(',') === pick.sheets.join(','),
   pick.chips.map(c => c.team).join(','));
ok('집계표는 이름으로 알아볼 수 있다',
   pick.chips.some(c => c.label.startsWith('집계표 ·')),
   pick.chips.map(c => c.label).join(' | '));

// 목록에서 끄면 그 장이 빠지고, 장 위 체크도 같이 풀린다
const liveBefore = await page.$$eval('.pr-pick-chip input', els => els.filter(e => e.checked).length);
await page.uncheck('.pr-pick-chip input[data-team="Y2"]');
await page.waitForTimeout(200);
const afterChip = await page.evaluate(() => ({
  sheetSkipped: document.querySelector('.pr-sheet[data-team="Y2"]').classList.contains('pr-skip'),
  sheetBox: document.querySelector('.pr-sheet[data-team="Y2"] .pr-pick input').checked,
  chipOff: document.querySelector('.pr-pick-chip input[data-team="Y2"]')
             .closest('.pr-pick-chip').classList.contains('off'),
  count: document.getElementById('prCount').textContent.trim(),
  others: [...document.querySelectorAll('.pr-pick-chip input')].filter(i => i.checked).length,
}));
ok('목록에서 끄면 그 장이 빠진다', afterChip.sheetSkipped);
ok('장 위 체크도 같이 풀린다', afterChip.sheetBox === false);
ok('뺀 항목은 목록에서 흐려진다', afterChip.chipOff);
ok('장수도 같이 준다', afterChip.count.includes(`중 ${liveBefore - 1}장`),
   `${afterChip.count} (끄기 전 ${liveBefore}장)`);
ok('한 장만 빠진다', afterChip.others === liveBefore - 1,
   `${afterChip.others}개 켜짐 (끄기 전 ${liveBefore}개)`);

// 접어 두면 무엇이 빠졌는지 목록으로는 못 본다 — 버튼이 대신 말해 준다
await page.click('#prPickToggleBtn');
await page.waitForTimeout(250);
const shutLabel = await page.$eval('#prPickToggleBtn', el => el.textContent.trim());
ok('접힌 채로도 몇 장을 뺐는지 알 수 있다', /1장 뺌/.test(shutLabel), shutLabel);
await page.click('#prPickToggleBtn');
await page.waitForTimeout(250);

// 반대 방향 — 장 위에서 켜면 목록도 켜진다
await page.check('.pr-sheet[data-team="Y2"] .pr-pick input');
await page.waitForTimeout(200);
ok('장 위에서 켜면 목록도 켜진다',
   await page.$eval('.pr-pick-chip input[data-team="Y2"]', el => el.checked));

// 전체 해제·선택이 목록에도 반영된다
await page.click('#prAllToggleBtn');   // 전부 켜져 있으니 → 전체 해제
await page.waitForTimeout(200);
ok('전체 해제가 목록에도 반영된다',
   (await page.$$eval('.pr-pick-chip input', els => els.every(e => !e.checked))));
await page.click('#prAllToggleBtn');   // 전부 꺼져 있으니 → 전체 선택
await page.waitForTimeout(200);
ok('전체 선택이 목록에도 반영된다',
   (await page.$$eval('.pr-pick-chip input', els => els.every(e => e.checked))));

// 목록에서 끈 것도 기억한다
await page.uncheck('.pr-pick-chip input[data-team="C1"]');
await page.waitForTimeout(200);
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
ok('목록에서 끈 것도 기억한다',
   (await page.$eval('.pr-pick-chip input[data-team="C1"]', el => el.checked)) === false);
// 연 상태까지 기억하지는 않는다 — 늘 떠 있는 게 거슬려서 접은 것이므로
ok('화면을 새로 열면 목록은 다시 접혀 있다',
   await page.$eval('#prPickList', el => el.hidden) === true);
await page.click('#prPickToggleBtn');
await page.waitForTimeout(250);
await page.check('.pr-pick-chip input[data-team="C1"]');
await page.waitForTimeout(200);

// --- 실제 조 규모(33개)에서 장이 A4 를 넘지 않는가 -------------------------
//
// 계산만으로는 놓친다 — 화면에서는 .pr-page 가 늘어나 한 장처럼 보이지만
// 인쇄하면 두 장으로 갈린다. 인쇄 매체에서 실제 높이를 재서 본다.
await page.evaluate(() => {
  localStorage.removeItem('dg_admin_print_cols_v1');
  localStorage.removeItem('dg_admin_print_skip_v1');
});
await page.route('**/rest/v1/**', route => {
  const url = new URL(route.request().url());
  const table = url.pathname.split('/').pop();
  let body = [];
  if (table === 'dg_members') {
    body = url.searchParams.get('select') === 'cohort_id'
      ? [{ cohort_id: COHORT }]
      // 33개 조 — 실제 규모. 웨슬리홀 20 · 칼빈채플 9 · 온라인 4
      : Array.from({ length: 33 }, (_, t) =>
          Array.from({ length: 6 }, (_, i) => ({
            id: `m${t}_${i}`, cohort_id: COHORT,
            name: `조원${t}${i}`, phone: String(2000 + t * 10 + i),
            team: `Y${t + 1}`, team_no: i + 1,
            location: t < 20 ? '웨슬리홀' : t < 29 ? '칼빈채플' : '온라인',
            role: i === 0 ? '조장' : '조원', lunch: 'O', status: 'active', age: 30,
          }))).flat();
  } else if (table === 'dg_sessions') body = SESSIONS;
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});

await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
await page.check('#prColSummary');
await page.waitForTimeout(500);

const bigSummaries = await page.$$eval('.pr-sheet[data-team^="__summary__"] .pr-sub',
  els => els.map(e => e.textContent.trim()));
ok('33개 조 · 장소 세 곳이 잡힌다', bigSummaries.length === 4,
   bigSummaries.join(' | '));

await page.emulateMedia({ media: 'print' });
await page.waitForTimeout(400);

// A4 세로 297 - @page 여백 24 = 273mm. 그 안에 들어와야 한 장이다.
const tall = await page.evaluate(() => {
  const MM = 273 * (96 / 25.4);
  return [...document.querySelectorAll('.pr-sheet')].map(sheet => ({
    team: sheet.dataset.team,
    h: Math.round(sheet.getBoundingClientRect().height),
    limit: Math.round(MM),
  }));
});
const over = tall.filter(t => t.h > t.limit);
ok('33개 조에서도 모든 장이 A4 한 장에 들어간다', over.length === 0,
   over.length ? over.map(t => `${t.team} ${t.h}px > ${t.limit}px`).join(' · ')
               : `가장 높은 장 ${Math.max(...tall.map(t => t.h))}px / 한 장 ${tall[0].limit}px`);

const sumTall = tall.filter(t => t.team.startsWith('__summary__'));
ok('전체 집계표(33줄)도 한 장', sumTall.every(t => t.h <= t.limit),
   sumTall.map(t => `${t.team.replace('__summary__:', '')} ${t.h}px`).join(' · '));

await page.evaluate(() => window.scrollTo(0, 0));
await page.screenshot({ path: `${SHOT}/dg-print-33.png` });
await page.emulateMedia({ media: 'screen' });

// 33개 조에서 조작부가 접혀 있을 때와 목록을 열었을 때
await page.evaluate(() => window.scrollTo(0, 0));
await page.waitForTimeout(300);
await page.screenshot({ path: `${SHOT}/dg-pick-shut.png` });

await page.click('#prPickToggleBtn');
await page.waitForTimeout(300);
// 33개나 되는 목록이 조작부를 얼마나 먹는지 — 여기가 접어 둔 이유다
const pickBox = await page.evaluate(() => {
  const ctrl = document.querySelector('.pr-controls');
  const list = document.getElementById('prPickList');
  return {
    ctrl: Math.round(ctrl.getBoundingClientRect().height),
    list: Math.round(list.getBoundingClientRect().height),
    vh: window.innerHeight,
  };
});
ok('33장이어도 목록이 화면을 다 먹지 않는다',
   pickBox.list <= 150 && pickBox.ctrl < pickBox.vh * 0.5, JSON.stringify(pickBox));
await page.screenshot({ path: `${SHOT}/dg-picklist.png` });

// --- 동기화한 과제가 실제로 붙는가 ----------------------------------------
//
// 과제는 회차마다 다시 받을 이유가 없어 한 번 받아 캐시한다. 그 캐시를 시트
// 동기화 뒤에 버리지 않으면 새로 낸 과제가 영영 안 붙는데, 화면에는 그냥
// 빈 칸이라 아무도 못 알아챈다.
let hwRows = [{ member_id: 'u1', lecture: '19강', kind: '과제+소감문' },
              { member_id: 'u3', lecture: '20과', kind: '과제+소감문' }];
let hwFail = false;

// 지금 명단에 없는 사람의 신청. 하차한 사람 것이 DB 에 남아 있으면 이렇게 된다.
// 장에는 안 나오는 사람이므로 위쪽 집계에서도 빠져야 한다 (합계와 어긋난다).
LUNCH['2026-08-16'].push('zz-없는사람');

// 이름 없는 회차 하나를 끼운다 — 그런 주차는 과제를 붙일 방법이 없다
const SESSIONS_X = [...SESSIONS, { session_date: '2026-09-13', label: '09/13', name: '' }];

await page.route('**/rest/v1/**', route => {
  const url = new URL(route.request().url());
  const table = url.pathname.split('/').pop();
  if (table === 'dg_homework') {
    return hwFail
      ? route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' })
      : route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(hwRows) });
  }
  let body = [];
  if (table === 'dg_members') {
    body = url.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS;
  } else if (table === 'dg_sessions') {
    // 실제 조회에는 order=session_date 가 붙는다. 중간에 회차를 끼워 넣어도
    // 날짜순으로 오게 해야 진짜와 같다.
    body = [...SESSIONS_X].sort((a, b) => a.session_date.localeCompare(b.session_date));
  } else if (table === 'dg_lunch') {
    const d = (url.searchParams.get('session_date') || '').replace('eq.', '');
    body = (LUNCH[d] || []).map(id => ({ member_id: id }));
  }
  route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
});

await page.evaluate(() => {
  localStorage.removeItem('dg_admin_print_cols_v1');
  localStorage.removeItem('dg_admin_print_skip_v1');
});
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
await page.selectOption('#prSessionPicker', '2026-08-16');   // 19강
await page.waitForTimeout(600);

// Y1 은 u1~u5. 과제 칸은 이름 다음의 마크 칸들 중 마지막
const hwTicks = () => page.$$eval('.pr-sheet[data-team="Y1"] tbody tr',
  rows => rows.filter(r => {
    const heads = [...r.closest('table').querySelectorAll('thead th')].map(t => t.textContent.trim());
    const i = heads.indexOf('과제');
    return i >= 0 && r.children[i].textContent.trim() === '✓';
  }).length);
const dataInfo = () => page.$eval('#prDataInfo', el => el.textContent.trim());

ok('과제가 붙는다', await hwTicks() === 1, `${await hwTicks()}명`);
ok('몇 명에게 붙었는지 알려 준다', /📝 과제 1명/.test(await dataInfo()), await dataInfo());
ok('어느 강의명으로 붙였는지 알려 준다', /19강/.test(await dataInfo()), await dataInfo());

// 위쪽 집계와 집계표 합계가 같은 사람을 세는가
ok('명단에 없는 신청은 위쪽 집계에서도 뺀다', /🍙 김밥 3명/.test(await dataInfo()),
   await dataInfo());
ok('뺐다는 것을 알려 준다', /명단에 없는 1명 제외/.test(await dataInfo()), await dataInfo());
await page.check('#prColSummary');
await page.waitForTimeout(500);
const sumRow = await page.$$eval('.pr-sheet[data-team="__summary__:__all__"] tr', rows => {
  const r = rows.find(x => x.textContent.includes('합계'));
  return r ? [...r.children].map(c => c.textContent.trim()) : [];
});
// No. · 조 · 장소 · 인원 · 김밥 · 메모
ok('집계표 합계와 위쪽 집계가 같은 수', sumRow[4] === '3', sumRow.join(' | '));
await page.uncheck('#prColSummary');
await page.waitForTimeout(400);

// 시트에서 새로 가져왔다 → 화면 새로 고침
hwRows.push({ member_id: 'u2', lecture: '제19강', kind: '과제+소감문' });
await page.click('#syncReloadBtn');
await page.waitForTimeout(1500);
ok('동기화한 과제가 새로 고침으로 붙는다', await hwTicks() === 2, `${await hwTicks()}명`);
ok('집계도 같이 늘어난다', /📝 과제 2명/.test(await dataInfo()), await dataInfo());

// --- 붙지 않을 때 이유를 말하는가 -----------------------------------------
await page.selectOption('#prSessionPicker', '2026-08-30');   // 20강 — 폼에는 '20과'
await page.waitForTimeout(600);
const warnMismatch = await dataInfo();
ok('강의명이 어긋나면 그렇다고 말한다', /‘20강’ 으로 낸 과제가 없습니다/.test(warnMismatch),
   warnMismatch);
ok('폼에 뭐라고 적혀 있는지까지 알려 준다', /‘20과’ 1건/.test(warnMismatch), warnMismatch);

await page.selectOption('#prSessionPicker', '2026-09-13');   // 회차 이름 없음
await page.waitForTimeout(600);
const warnNoName = await dataInfo();
ok('회차 이름이 없으면 그렇다고 말한다', /회차 이름이 없어 과제를 붙일 수 없습니다/.test(warnNoName),
   warnNoName);

// --- 실패를 캐시하지 않는가 -----------------------------------------------
//
// 못 받은 것을 빈 배열로 캐시해 버리면 그 뒤로는 조회조차 하지 않는다.
// 과제 칸이 영영 비는데 오류도 안 나서 알아챌 방법이 없다.
hwFail = true;
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
await page.selectOption('#prSessionPicker', '2026-08-16');
await page.waitForTimeout(600);
ok('못 불러오면 못 불러왔다고 말한다', /불러오지 못했습니다/.test(await dataInfo()), await dataInfo());

hwFail = false;
await page.selectOption('#prSessionPicker', '2026-08-30');
await page.waitForTimeout(400);
await page.selectOption('#prSessionPicker', '2026-08-16');
await page.waitForTimeout(600);
ok('한 번 실패해도 다음에 다시 받는다', await hwTicks() === 2, `${await hwTicks()}명`);

// --- 회차가 새로 생기면 가장 가까운 주차를 따라가는가 ---------------------
//
// 주차는 탭을 처음 열 때 한 번 고르고 끝이었다. 시트에 이번 주 회차를 넣고
// 가져와도 목록에 없고 지난 주차가 골라진 채라, 지난주 출석부가 나왔다.
await page.reload({ waitUntil: 'load' });          // 사람이 고른 표시도 초기화
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });

const prWeek = () => page.$eval('#prSessionPicker', el => el.value);
const prWeeks = () => page.$$eval('#prSessionPicker option', els => els.map(e => e.value));
// 오늘 08/12 — 08/09 는 3일 전, 08/16 은 4일 뒤
ok('처음에는 가장 가까운 주차', await prWeek() === '2026-08-09', await prWeek());

// 시트에 이번 주 회차가 새로 생겼다 (08/13 — 오늘에서 하루)
SESSIONS_X.push({ session_date: '2026-08-13', label: '08/13', name: '19-1강' });
await page.click('#syncReloadBtn');
await page.waitForTimeout(1500);
ok('새로 생긴 회차가 목록에 들어온다', (await prWeeks()).includes('2026-08-13'),
   (await prWeeks()).join(','));
ok('새로 고치면 가장 가까운 주차로 따라간다', await prWeek() === '2026-08-13', await prWeek());
ok('주차 목록은 그대로 오름차순',
   (await prWeeks()).join(',') === [...await prWeeks()].sort().join(','),
   (await prWeeks()).join(','));

// 사람이 고른 주차는 새로 고쳐도 덮지 않는다
await page.selectOption('#prSessionPicker', '2026-08-30');
await page.waitForTimeout(600);
SESSIONS_X.push({ session_date: '2026-08-11', label: '08/11', name: '18-1강' });
await page.click('#syncReloadBtn');
await page.waitForTimeout(1500);
ok('사람이 고른 주차는 새로 고쳐도 그대로', await prWeek() === '2026-08-30', await prWeek());
ok('그래도 새 회차는 목록에 들어온다', (await prWeeks()).includes('2026-08-11'),
   (await prWeeks()).join(','));

// 탭을 다시 열 때도 맞춘다 (화면을 켜 둔 채 회차가 늘어난 경우)
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
ok('다시 열어도 가장 가까운 주차', await prWeek() === '2026-08-11', await prWeek());
SESSIONS_X.push({ session_date: '2026-08-12', label: '08/12', name: '18-2강' });
await page.click('.tab-btn[data-tab="teams"]');
await page.waitForTimeout(200);
await page.click('#syncReloadBtn');
await page.waitForTimeout(1200);
await page.click('.tab-btn[data-tab="print"]');
await page.waitForTimeout(800);
ok('다른 탭에 있는 동안 늘어난 회차도 따라간다', await prWeek() === '2026-08-12', await prWeek());

// --- 종이 수 — 고른 만큼만 나오는가 ------------------------------------------
//
// 화면의 '몇 장 출력' 은 맞는데 종이가 한 장 더 나오는 일이 있었다. 미리보기로는
// 안 보인다 — 진짜로 PDF 를 뽑아서 쪽수를 세는 수밖에 없다.
//
// 원인 둘. (1) .admin-container 의 min-height: 100vh — 인쇄에서 1vh 는 종이
// 한 장이라, 한 장만 골라도 컨테이너가 종이 높이를 차지하고 body 여백이 거기
// 얹혀 빈 종이가 생겼다. (2) 장을 '뒤에서 끊기' 로 나눠서, 뒤에 뺀 장이 남아
// 있으면 마지막 장 뒤의 끊김이 지워지지 않았다.
const pdfPages = async () => {
  // ⚠️ page.pdf() 는 **지금 흉내 내고 있는 매체**를 따른다. 이 파일은 앞에서
  // screen 으로 되돌려 놓기 때문에, 그냥 부르면 인쇄 규칙이 하나도 안 걸린
  // 화면 그대로가 PDF 로 나온다 (탭 전부 · 뺀 장까지). 여기서 다시 print 로.
  await page.emulateMedia({ media: 'print' });
  const buf = await page.pdf({ format: 'A4', printBackground: true,
                               margin: { top: '12mm', bottom: '12mm', left: '12mm', right: '12mm' } });
  await page.emulateMedia({ media: 'screen' });
  return (buf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
};
const liveCount = () => page.$$eval('.pr-sheet:not(.pr-skip)', els => els.length);

// 전부 켠 상태로 되돌린다
await page.evaluate(() => {
  localStorage.removeItem('dg_admin_print_skip_v1');
});
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0,
                           null, { timeout: 20000 });
await page.click('.tab-btn[data-tab="print"]');
await page.waitForSelector('.pr-sheet', { timeout: 15000 });
await page.waitForTimeout(400);

const allLive = await liveCount();
ok('종이 수 = 고른 장 수 (전부 켰을 때)', await pdfPages() === allLive,
   `${await pdfPages()}쪽 / ${allLive}장`);

// 한 조만 남긴다 — 여기서 빈 종이가 딸려 나왔다
await page.click('#prPickToggleBtn');
await page.waitForTimeout(200);
await page.click('#prAllToggleBtn');          // 전체 해제
await page.waitForTimeout(200);
const oneTeam = await page.$eval('.pr-pick-chip input', el => el.dataset.team);
await page.click(`.pr-pick-chip input[data-team="${oneTeam}"]`);
await page.waitForTimeout(400);
ok('한 장만 남았다', await liveCount() === 1, `${await liveCount()}장`);
ok('한 장을 고르면 종이도 한 장 (빈 종이가 안 딸려 온다)', await pdfPages() === 1,
   `${await pdfPages()}쪽`);

// 한 장짜리일 때 표가 종이 한가운데로 내려앉지 않는가.
//
// body 는 화면에서 가운데 정렬 flex 상자다. 인쇄에서 그대로 두면 한 장짜리는
// 세로 가운데로 가고, 두 장 이상은 내용이 종이보다 커서 넘치니 위쪽 정렬처럼
// 보인다 — 한 장을 뽑아 보기 전에는 안 드러난다.
await page.emulateMedia({ media: 'print' });
await page.setViewportSize({ width: 794, height: 1123 });   // A4
await page.waitForTimeout(400);
const topGap = await page.evaluate(() => {
  const sheet = document.querySelector('.pr-sheet:not(.pr-skip)');
  return {
    top: Math.round(sheet.getBoundingClientRect().top + window.scrollY),
    h: Math.round(sheet.getBoundingClientRect().height),
    bodyDisplay: getComputedStyle(document.body).display,
  };
});
await page.emulateMedia({ media: 'screen' });
await page.setViewportSize({ width: 1100, height: 900 });
await page.waitForTimeout(300);
ok('한 장만 뽑아도 표가 종이 위에 붙는다', topGap.top <= 4,
   `위에서 ${topGap.top}px (표 높이 ${topGap.h}px)`);
ok('인쇄에서 body 는 가운데 정렬 상자가 아니다', topGap.bodyDisplay === 'block',
   topGap.bodyDisplay);

// 가운데를 뺀 경우 — 끊김이 뺀 장 자리에 남으면 안 된다
await page.click('#prAllToggleBtn');           // 전체 선택
await page.waitForTimeout(300);
const midTeam = await page.$$eval('.pr-pick-chip input', els => els[1].dataset.team);
await page.click(`.pr-pick-chip input[data-team="${midTeam}"]`);
await page.waitForTimeout(400);
ok('가운데를 빼도 종이 수가 맞는다', await pdfPages() === await liveCount(),
   `${await pdfPages()}쪽 / ${await liveCount()}장`);

// --- 출석부 메모 (v139 · v140) ---------------------------------------------
//
// 주차마다 메모 목록. 메모 하나 = 글 · 넣을 곳 · 넣을 조. 목록에서 고치면 든 조가 한꺼번에 바뀌고,
// 지우면 한꺼번에 빠진다. 한 조에 메모가 여럿. 조장 줄은 조장 → 부조장 → 특이사항.
// 줄바꿈 · 글머리표 · 굵게. 칸을 넘치면 글자를 줄여 맞추고, 그래도 넘치면 경고.
//
// 삭제는 confirm 을 띄운다. 맨 위의 dialog 처리는 늘 '취소' 라, 여기서만 바꿔 끼운다.
page.removeAllListeners('dialog');
let acceptDialog = false;
page.on('dialog', d => { dialogs.push(d.message()); (acceptDialog ? d.accept() : d.dismiss()).catch(() => {}); });

const prOpen = async () => {
  await page.waitForFunction(() => document.querySelectorAll('.team-card').length > 0, null, { timeout: 20000 });
  await page.click('.tab-btn[data-tab="print"]');
  await page.waitForSelector('.pr-sheet', { timeout: 15000 });
  await page.waitForTimeout(400);
};
await page.evaluate(() => {
  localStorage.removeItem('dg_admin_print_memo_v1');
  localStorage.removeItem('dg_admin_print_memo_v2');
  localStorage.removeItem('dg_admin_print_skip_v1');
});
// 메모는 DB 에 있다 (v148). 위에서 표 가짜를 다시 걸어서 함수 가짜도 다시 건다
const memoDb = memoServer();
await asAdmin(page, { members: MEMBERS, memos: memoDb });
await page.reload({ waitUntil: 'load' });
await prOpen();
const memoWeek = await page.$eval('#prSessionPicker', el => el.value);

const memoState = () => page.evaluate(() => {
  const panel = document.getElementById('prMemoPanel');
  return {
    open: !panel.hidden,
    btn: document.getElementById('prMemoToggleBtn').textContent.trim(),
    count: document.getElementById('prMemoCount').textContent.trim(),
    items: [...document.querySelectorAll('#prMemoList .pr-memo-item')].map(li => ({
      id: li.dataset.memoId, text: li.querySelector('.pr-memo-item-text').innerText.trim(),
      meta: li.querySelector('.pr-memo-item-meta').textContent.trim(), editing: li.classList.contains('editing') })),
    empty: document.getElementById('prMemoList').hidden,
    chips: [...document.querySelectorAll('#prMemoChips input')].map(i => ({ team: i.dataset.memoTeam, on: i.checked,
      badge: i.closest('label').querySelector('.pr-memo-badge')?.textContent.trim() || '' })),
    editing: document.getElementById('prMemoEditor').classList.contains('editing'),
    pick: document.getElementById('prMemoPickBtn').textContent.trim(),
    picksOpen: !document.getElementById('prMemoPicks').hidden,
    apply: document.getElementById('prMemoApplyBtn').textContent.trim(),
    cancelShown: !document.getElementById('prMemoCancelBtn').hidden,
    status: document.getElementById('prMemoStatus').textContent.trim(),
    importShown: !document.getElementById('prMemoImportBtn').hidden,
    importText: document.getElementById('prMemoImportBtn').textContent.trim(),
    warn: document.getElementById('prMemoWarn').hidden ? '' : document.getElementById('prMemoWarn').textContent.trim(),
  };
});
// 장 위의 메모 — 특이사항 글(여럿) · 조장(또는 부조장) 줄 메모(여럿) · 그 줄의 역할
const sheetMemo = (team) => page.$eval(`.pr-sheet[data-team="${team}"]`, el => {
  const rows = [...el.querySelectorAll('tbody tr')];
  const memoRow = rows.find(tr => tr.querySelector('.pr-memo-text'));
  return {
    notes: [...el.querySelectorAll('.pr-note .pr-note-text')].map(n => n.innerText.trim()),
    noteHtml: el.querySelector('.pr-note')?.innerHTML || '',
    leader: memoRow ? [...memoRow.querySelectorAll('.pr-memo-text')].map(n => n.innerText.trim()) : [],
    leaderRole: memoRow ? (memoRow.querySelector('.pr-role')?.textContent || '').trim() : '',
    leaderRowNo: memoRow ? rows.indexOf(memoRow) : -1,
    leaderCell: memoRow?.querySelector('.pr-memo-text')?.closest('td')?.className || '',
    memoRows: rows.filter(tr => tr.querySelector('.pr-memo-text')).length,
  };
});
// 넣을 조는 접혀 있다 — 눌러서 펼친다
const openPicks = async () => { if (!(await memoState()).picksOpen) await page.click('#prMemoPickBtn'); };
const pickOnly = async (teams) => {
  await openPicks();
  if ((await page.$eval('#prMemoAllBtn', el => el.textContent.trim())) === '전체 선택') await page.click('#prMemoAllBtn');
  await page.click('#prMemoAllBtn');                         // 전체 해제
  for (const t of teams) await page.check(`#prMemoChips input[data-memo-team="${t}"]`);
};
const pickAll = async () => {
  await openPicks();
  if ((await page.$eval('#prMemoAllBtn', el => el.textContent.trim())) === '전체 선택') await page.click('#prMemoAllBtn');
};
const addMemo = async (text, place, teams) => {
  await page.fill('#prMemoText', text);
  await page.check(`input[name="prMemoPlace"][value="${place}"]`);
  if (teams === 'all') await pickAll(); else await pickOnly(teams);
  await page.click('#prMemoApplyBtn');
  await page.waitForTimeout(300);
};
const itemBtn = (n, act) => page.click(`#prMemoList .pr-memo-item:nth-child(${n}) [data-memo-act="${act}"]`);

// 1) 브라우저에 있던 v139 저장분(조마다 한 줄)을 DB 로 옮긴다 — 같은 글 · 같은 곳끼리 하나로
await page.evaluate((w) => {
  localStorage.setItem('dg_admin_print_memo_v1', JSON.stringify({ [w]: {
    Y1: { text: '옛 메모', place: 'note' }, Y2: { text: '옛 메모', place: 'note' },
    C1: { text: '옛 조장 메모', place: 'leader' } } }));
}, memoWeek);
await page.reload({ waitUntil: 'load' });
await prOpen();
const migList = memoDb.rows;
ok('v139 저장분을 DB 로 옮긴다 (같은 글끼리 하나 · 2개)',
   migList.length === 2 && migList.find(m => m.text === '옛 메모')?.teams.join(',') === 'Y1,Y2'
   && migList.every(m => m.cohort === COHORT && m.date === memoWeek), JSON.stringify(migList));
const kept = await page.evaluate(() => ({ v1: localStorage.getItem('dg_admin_print_memo_v1'), moved: localStorage.getItem('dg_admin_print_memo_moved') }));
ok('옮긴 뒤 표시를 남기고 원본은 한동안 둔다', !!kept.v1 && !Number.isNaN(Date.parse(kept.moved)), JSON.stringify(kept.moved));
ok('옮긴 메모가 장에 그대로 나온다',
   (await sheetMemo('Y2')).notes.join() === '옛 메모' && (await sheetMemo('C1')).leader.join() === '옛 조장 메모');

// 2) 패널 · 목록
const m0 = await memoState();
ok('메모 패널은 접힌 채로 시작한다', !m0.open && m0.btn === '📝 메모 넣기 ▾', m0.btn);
ok('조작부에 메모 수 · 조 수 · 옮겼다는 말', m0.count === '메모 2개 · 3개 조이 브라우저에 있던 메모 2개를 옮겼습니다', m0.count);
await page.click('#prMemoToggleBtn');
await page.waitForTimeout(200);
const m1 = await memoState();
const teamSheets = await page.$$eval('.pr-sheet', els => els.map(e => e.dataset.team).filter(t => !t.startsWith('__')));
ok('펼치면 이번 주차 메모 목록이 나온다', m1.items.length === 2 && m1.items[0].text === '옛 메모',
   JSON.stringify(m1.items));
ok('다른 관리자도 같은 메모를 본다고 알린다', m1.status === '관리자 화면 어디서나 같은 메모입니다', m1.status);
ok('목록을 열면 옮겼다는 말은 사라진다', m1.count === '메모 2개 · 3개 조', m1.count);
// 닫는 곳이 바로 보이게 색을 뒤집는다 — 바탕과 글자가 넣기 때와 서로 바뀌고, 인쇄 버튼과도 다른 색
const tone = (sel) => page.$eval(sel, el => { const c = getComputedStyle(el); return { bg: c.backgroundColor, fg: c.color, img: c.backgroundImage }; });
const lum = (rgb) => { const v = rgb.match(/[\d.]+/g).slice(0, 3).map(n => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
for (const dark of [false, true]) {
  await page.evaluate(d => document.body.classList.toggle('dark-mode', d), dark);
  await page.waitForTimeout(700);                          // 다른 버튼은 0.6초에 걸쳐 바뀐다
  const on = await tone('#prMemoToggleBtn'), off = await tone('#prPickToggleBtn');
  ok(`열리면 '📝 메모 닫기 ✕' (아이콘은 그대로) · 색이 뒤집힌다 (${dark ? '어두운' : '밝은'} 화면)`, m1.btn === '📝 메모 닫기 ✕'
     && (lum(on.bg) < 0.2) !== (lum(off.bg) < 0.2) && ratio(on.bg, off.bg) > 7 && ratio(on.bg, on.fg) > 7,
     `닫기 ${on.bg}/${on.fg} · 옆 버튼 ${off.bg}`);
}
await page.evaluate(() => document.body.classList.remove('dark-mode'));
ok('색은 누르자마자 바뀐다 (천천히 바뀌면 글자가 안 읽힌다)',
   await page.$eval('#prMemoToggleBtn', el => getComputedStyle(el).transitionProperty) === 'none'
   || await page.$eval('#prMemoToggleBtn', el => /^0s(, 0s)*$/.test(getComputedStyle(el).transitionDuration)));
ok('넣을 조는 접혀 있고, 버튼이 어느 조인지 말한다', !m1.picksOpen && m1.pick === `전체 ${teamSheets.length}개 조 ▾`, m1.pick);
ok('메모를 쓰는 동안 김밥 · 과제 줄은 접는다', await page.$eval('.pr-row-3', el => el.offsetParent === null));
ok("목록에 넣을 곳 · 조가 보인다", m1.items[0].meta === '특이사항 · Y1, Y2' && m1.items[1].meta === '조장 줄 · C1',
   m1.items.map(i => i.meta).join(' | '));
ok('쓰는 칸은 새 메모 · 처음엔 전체 선택', !m1.editing && m1.apply === '메모 추가'
   && m1.chips.length === teamSheets.length && m1.chips.every(c => c.on), m1.apply);

// 3) 삭제 — 묻고, 취소하면 그대로, 확인하면 든 조 전체에서 빠진다
dialogs.length = 0;
acceptDialog = false;
await itemBtn(1, 'delete');
await page.waitForTimeout(200);
ok('삭제는 몇 개 조에서 지우는지 묻는다', /2개 조에서 한꺼번에 지웁니다/.test(dialogs[0] || ''), dialogs[0]);
ok('취소하면 그대로', (await memoState()).items.length === 2 && (await sheetMemo('Y1')).notes.length === 1);
acceptDialog = true;
await itemBtn(1, 'delete');
await page.waitForTimeout(300);
await itemBtn(1, 'delete');
await page.waitForTimeout(300);
acceptDialog = false;
const m2 = await memoState();
ok('확인하면 든 조 전체에서 빠진다', m2.empty && !(await sheetMemo('Y1')).notes.length && !(await sheetMemo('Y2')).notes.length
   && !(await sheetMemo('C1')).leader.length, JSON.stringify(m2.items));
ok('메모가 없으면 조작부 수도 비운다', m2.count === '', m2.count);

// 4) 줄바꿈 · 글머리표 · 굵게 — 전체 조 특이사항에
const h0Y2 = await page.$eval('.pr-sheet[data-team="Y2"] .pr-page', el => Math.round(el.getBoundingClientRect().height));
const MULTI = '김밥 신청 받아 주세요\n- 12/27 까지\n- **조장님**께 전달';
await addMemo(MULTI, 'note', 'all');
const allNotes = await page.$$eval('.pr-sheet', els => els.filter(e => !e.dataset.team.startsWith('__'))
  .map(e => e.querySelectorAll('.pr-note .pr-note-text').length));
ok('전체 선택이면 모든 조 특이사항에', allNotes.every(n => n === 1), allNotes.join(','));
const fmt = await page.$eval('.pr-sheet[data-team="Y1"] .pr-note-text', el => ({
  lines: el.innerText.split('\n').map(s => s.trim()),
  br: el.querySelectorAll('br').length,
  li: el.querySelectorAll('.pr-ml-li').length,
  bold: el.querySelector('b')?.textContent || '',
  h: el.getBoundingClientRect().height,
  lh: parseFloat(getComputedStyle(el).lineHeight),
}));
ok('줄바꿈이 그대로 — 세 줄', fmt.lines.length === 3 && fmt.br === 2 && fmt.h > fmt.lh * 2.5, JSON.stringify(fmt));
ok("줄 앞 '- ' 는 글머리표 (•)", fmt.li === 2 && fmt.lines[1] === '• 12/27 까지', fmt.lines.join(' / '));
ok('**글자** 는 굵게', fmt.bold === '조장님', fmt.bold);
// CSS 의 white-space 가 안 걸려도 줄이 나뉘어야 한다 (v139 는 그것 하나에 기대다 한 줄로 붙었다)
const noCss = await page.$eval('.pr-sheet[data-team="Y1"] .pr-note-text', el => {
  el.style.whiteSpace = 'normal';
  const n = el.innerText.split('\n').length;
  el.style.whiteSpace = '';
  return n;
});
ok('white-space 규칙이 없어도 줄이 나뉜다 (<br>)', noCss === 3, `${noCss}줄`);
// 특이사항 상자는 줄 높이를 먼저 정하고 남는 자리(최소 12mm)였다. 12명 조는 12mm 라 두 줄 남짓에서
// 잘렸다 — 메모가 있으면 상자를 키우고 줄을 낮춘다. 장 높이는 그대로.
const box = await page.$eval('.pr-sheet[data-team="Y2"]', el => {
  const n = el.querySelector('.pr-note');
  return { noteH: n.getBoundingClientRect().height, scroll: n.scrollHeight, client: n.clientHeight,
           over: n.classList.contains('pr-memo-overflow'),
           font: parseFloat(getComputedStyle(n.querySelector('.pr-note-text')).fontSize),
           pageH: Math.round(el.querySelector('.pr-page').getBoundingClientRect().height),
           rowH: el.querySelector('tbody tr').getBoundingClientRect().height };
});
ok('여러 줄 특이사항은 상자를 키워 잘리지 않는다 (12명 조)', !box.over && box.scroll <= box.client + 1 && box.font === 12,
   JSON.stringify(box));
ok('메모 때문에 장이 길어지지 않는다', box.pageH === h0Y2, `${h0Y2} → ${box.pageH}`);
// 목록은 메모 하나에 한 줄 — 줄이 바뀌는 자리가 어디인지는 • 와 / 로 보인다
const it4 = (await memoState()).items[0].text;
ok('목록은 한 줄로 · 줄 바뀌는 자리는 •', it4 === '김밥 신청 받아 주세요 • 12/27 까지 • 조장님께 전달', JSON.stringify(it4));
const rowH4 = await page.$eval('#prMemoList .pr-memo-item', el => el.getBoundingClientRect().height);
ok('목록 한 줄이 40px 을 안 넘는다', rowH4 <= 40, `${rowH4}px`);
ok('넣었다고 알린다', (await memoState()).status === `넣었습니다 (전체 ${teamSheets.length}개 조)`, (await memoState()).status);

// 5) 조장 줄 메모 — 다른 조 몇 개에만. 한 조에 메모가 여럿 쌓인다
const [tA, tB, tC] = teamSheets;
await addMemo('결석자 연락 부탁', 'leader', [tA, tC]);
const a5 = await sheetMemo(tA), b5 = await sheetMemo(tB);
ok('조장 줄 메모칸에 들어간다', a5.leader.join() === '결석자 연락 부탁' && a5.leaderRole === '조장'
   && a5.leaderCell.includes('pr-c-memo'), JSON.stringify(a5));
ok('한 조에 메모 둘 (특이사항 + 조장 줄)', a5.notes.length === 1 && a5.leader.length === 1);
ok('고르지 않은 조에는 조장 줄 메모가 없다', !b5.leader.length && b5.notes.length === 1, JSON.stringify(b5));
const m5 = await memoState();
ok('목록에 2개 · 칩에 메모 수', m5.items.length === 2 && m5.chips.find(c => c.team === tA).badge === '📝2'
   && m5.chips.find(c => c.team === tB).badge === '📝', JSON.stringify(m5.chips.slice(0, 3)));

// 조 목록이 접혀 있으니, 앞 메모에서 고른 조가 남아 있으면 다음 메모가 거기에만 들어간 줄 모른다
ok('추가하면 넣을 조가 전체로 돌아가고 접힌다', !m5.picksOpen && m5.chips.every(c => c.on) && /^전체 /.test(m5.pick), m5.pick);
await pickOnly([tA, tC]);
ok('일부만 고르면 버튼에 조 이름이 나온다', (await memoState()).pick === `${tA}, ${tC} ▴`
   && await page.$eval('#prMemoPickBtn', el => el.classList.contains('part')), (await memoState()).pick);
await page.click('#prMemoAllBtn'); await page.click('#prMemoAllBtn');
dialogs.length = 0;
await page.fill('#prMemoText', '아무 조도 안 고름');
await page.click('#prMemoPickBtn');
await page.click('#prMemoApplyBtn');
await page.waitForTimeout(150);
ok('조를 안 고르고 추가하면 묻고, 고를 곳을 펼친다', /하나 이상 골라/.test(dialogs[0] || '') && (await memoState()).picksOpen
   && (await memoState()).items.length === 2, `${dialogs[0]} · ${(await memoState()).pick}`);
// 추가를 안 누르고 닫으면 접힌 채로도 알린다 — 넣은 줄 알고 인쇄하면 안 된다
await page.click('#prMemoToggleBtn');
ok("쓰던 글을 두고 닫으면 '추가 안 한 글 있음'", /추가 안 한 글 있음/.test((await memoState()).count), (await memoState()).count);
await page.click('#prMemoToggleBtn');
ok('다시 열면 쓰던 글이 그대로', (await page.$eval('#prMemoText', el => el.value)) === '아무 조도 안 고름'
   && !/안 한 글/.test((await memoState()).count));
await page.fill('#prMemoText', '');

// 같은 글 · 같은 곳을 또 추가하면 목록에 새 줄 대신 그 메모에 조를 더한다
await addMemo('결석자 연락 부탁', 'leader', [tB]);
const m5b = await memoState();
ok('같은 메모를 또 추가하면 조만 더한다 (목록은 그대로 2개)', m5b.items.length === 2
   && m5b.items[1].meta === `조장 줄 · ${tA}, ${tB}, ${tC}`, m5b.items.map(i => i.meta).join(' | '));
ok('그렇게 했다고 알린다', /같은 메모가 있어 1개 조를 더했습니다/.test(m5b.status), m5b.status);

// 6) 수정 — 고르면 쓰는 칸에 불러오고, 저장하면 든 조가 한꺼번에 바뀐다
await itemBtn(2, 'edit');
await page.waitForTimeout(200);
const e6 = await memoState();
ok('수정을 누르면 그 메모를 불러온다', (await page.$eval('#prMemoText', el => el.value)) === '결석자 연락 부탁'
   && (await page.$eval('input[name="prMemoPlace"][value="leader"]', el => el.checked)));
ok('그 메모가 든 조가 골라진다', e6.chips.filter(c => c.on).map(c => c.team).join(',') === [tA, tB, tC].join(','),
   e6.chips.filter(c => c.on).map(c => c.team).join(','));
ok("쓰는 칸이 '고치기' 로 바뀐다", e6.editing && /고치는 중/.test(e6.status) && e6.apply === '고친 내용 저장' && e6.cancelShown
   && e6.items[1].editing, `${e6.status} · ${e6.apply}`);
ok('접힌 채로도 어느 조를 고치는지 보인다', e6.pick === `${[tA, tB, tC].join(', ')} ▾`, e6.pick);
const oneLine = await page.$eval('#prMemoText', el => el.getBoundingClientRect().height);
await page.fill('#prMemoText', '한\n두\n세\n네\n다섯');
ok('글이 길어지면 글 칸이 커진다', await page.$eval('#prMemoText', el => el.getBoundingClientRect().height) > oneLine + 40);
await page.fill('#prMemoText', '결석자 전화 부탁\n- 이번 주 안에');
ok('줄이면 다시 작아진다', await page.$eval('#prMemoText', el => el.getBoundingClientRect().height) <= oneLine + 1);
await openPicks();
await page.uncheck(`#prMemoChips input[data-memo-team="${tC}"]`);
await page.click('#prMemoApplyBtn');
await page.waitForTimeout(300);
const a6 = await sheetMemo(tA), b6 = await sheetMemo(tB), c6 = await sheetMemo(tC);
ok('고치면 든 조 전체가 한꺼번에 바뀐다', a6.leader.join() === '결석자 전화 부탁\n• 이번 주 안에'
   && b6.leader.join() === a6.leader.join(), JSON.stringify([a6.leader, b6.leader]));
ok('고칠 때 뺀 조에서는 빠진다', !c6.leader.length, JSON.stringify(c6));
ok('특이사항 메모는 그대로', a6.notes.length === 1 && c6.notes.length === 1);
const m6 = await memoState();
ok('저장하면 새 메모 쓰기로 돌아간다', !m6.editing && m6.apply === '메모 추가' && !m6.cancelShown && m6.chips.every(c => c.on)
   && (await page.$eval('#prMemoText', el => el.value)) === '', `${m6.status} · ${m6.apply} · ${m6.pick}`);
ok('고쳤다고 알린다', m6.status === `고쳤습니다 (${tA}, ${tB})`, m6.status);
ok('목록도 고친 대로', m6.items[1].meta === `조장 줄 · ${tA}, ${tB}`, m6.items[1].meta);

await itemBtn(1, 'edit');
await page.waitForTimeout(150);
await page.click('#prMemoCancelBtn');
await page.waitForTimeout(150);
const m6b = await memoState();
ok('고치기 취소', !m6b.editing && !m6b.items.some(i => i.editing)
   && (await page.$eval('#prMemoText', el => el.value)) === '');

// 7) 특이사항 메모를 한꺼번에 지운다 — 전체 조에서 빠지고 조장 줄 메모는 남는다
acceptDialog = true;
await itemBtn(1, 'delete');
await page.waitForTimeout(300);
acceptDialog = false;
const left7 = await page.$$eval('.pr-sheet .pr-note .pr-note-text', els => els.length);
ok('한꺼번에 삭제 — 모든 조의 특이사항 메모가 빠진다', left7 === 0, `${left7}개 남음`);
ok('다른 메모(조장 줄)는 남는다', (await sheetMemo(tA)).leader.length === 1 && (await memoState()).items.length === 1);
ok('메모 칸을 꺼도 조장 줄 메모는 보인다', await (async () => {
  await page.uncheck('#prColMemo'); await page.waitForTimeout(300);
  const r = (await sheetMemo(tA)).leaderCell.includes('pr-c-fill') && (await sheetMemo(tA)).leader.length === 1;
  await page.check('#prColMemo'); await page.waitForTimeout(300);
  return r;
})());
ok('HTML 은 글자 그대로 (태그로 안 읽는다)', await (async () => {
  await addMemo('<b>굵게?</b> **진짜 굵게**', 'note', [tB]);
  return page.$eval(`.pr-sheet[data-team="${tB}"] .pr-note-text`, el =>
    el.innerHTML.includes('&lt;b&gt;') && el.querySelectorAll('b').length === 1 && el.querySelector('b').textContent === '진짜 굵게');
})());

// 8) 서식 버튼
await page.fill('#prMemoText', '첫 줄\n둘째 줄');
await page.$eval('#prMemoText', el => el.setSelectionRange(0, el.value.length));
await page.click('[data-memo-fmt="bullet"]');
ok('글머리표 버튼 — 고른 줄마다 앞에 - ', (await page.$eval('#prMemoText', el => el.value)) === '- 첫 줄\n- 둘째 줄',
   JSON.stringify(await page.$eval('#prMemoText', el => el.value)));
await page.$eval('#prMemoText', el => el.setSelectionRange(0, el.value.length));
await page.click('[data-memo-fmt="bullet"]');
ok('다시 누르면 글머리표를 뗀다', (await page.$eval('#prMemoText', el => el.value)) === '첫 줄\n둘째 줄');
await page.$eval('#prMemoText', el => el.setSelectionRange(4, 6));     // '둘째'
await page.click('[data-memo-fmt="bold"]');
ok('굵게 버튼 — 고른 글자를 **…** 로', (await page.$eval('#prMemoText', el => el.value)) === '첫 줄\n**둘째** 줄',
   JSON.stringify(await page.$eval('#prMemoText', el => el.value)));
await page.fill('#prMemoText', '');

// 9) 칸에 맞추기 — 여러 줄 메모가 넘쳐도 장이 길어지지 않는다
const bigTeam = 'O1';                                       // 25명 — 줄이 가장 낮다
const pageH = () => page.$eval(`.pr-sheet[data-team="${bigTeam}"] .pr-page`, el => Math.round(el.getBoundingClientRect().height));
const h0 = await pageH();
await addMemo('조장님께\n- 결석자 연락\n- 김밥 확인', 'leader', [bigTeam]);
const fit = await page.$eval(`.pr-sheet[data-team="${bigTeam}"] .pr-memo-box`, el => ({
  font: parseFloat(getComputedStyle(el.querySelector('.pr-memo-text')).fontSize),
  over: el.scrollHeight > el.clientHeight + 1,
  rowH: Math.round(el.closest('tr').getBoundingClientRect().height),
  otherH: Math.round(el.closest('tr').nextElementSibling.getBoundingClientRect().height),
}));
ok('조장 줄 메모가 길어도 줄 높이는 그대로', Math.abs(fit.rowH - fit.otherH) <= 1, `${fit.rowH} vs ${fit.otherH}`);
ok('넘치면 글자를 줄여 맞춘다 (세 줄이 낮은 줄에 들어간다)', fit.font < 10 && !fit.over, `${fit.font}px · 넘침 ${fit.over} · 줄 ${fit.rowH}px`);
const LONG = Array.from({ length: 14 }, (_, i) => `- ${i + 1}번째 안내 사항입니다`).join('\n');
await addMemo(LONG, 'note', [bigTeam]);
ok('특이사항이 넘쳐도 장 높이는 그대로', await pageH() === h0, `${h0} → ${await pageH()}`);
const w9 = await memoState();
ok('가장 작게 해도 넘치면 어느 조인지 경고', w9.warn.includes(bigTeam) && /잘립니다/.test(w9.warn), w9.warn);
ok('경고 난 칸에 표시', await page.$eval(`.pr-sheet[data-team="${bigTeam}"] .pr-note`, el => el.classList.contains('pr-memo-overflow')));
const longItem = (await memoState()).items.findIndex(i => i.text.startsWith('• 1번째'));
acceptDialog = true;
await itemBtn(longItem + 1, 'delete');
await page.waitForTimeout(300);
acceptDialog = false;
ok('줄이면(지우면) 경고가 사라진다', (await memoState()).warn === '', (await memoState()).warn);

// 10) 부조장 — 조장이 없으면 부조장 줄, 부조장이 위에 있어도 조장이 있으면 조장 줄, 둘 다 없으면 특이사항
const yeo = MEMBERS.filter(m => m.team === '여1');
const leadCase = async (roles) => {
  roles.forEach((r, i) => { yeo[i].role = r; });
  await page.reload({ waitUntil: 'load' });
  await prOpen();
  return sheetMemo('여1');
};
await addMemo('조장 확인', 'leader', ['여1']);
let y = await leadCase(['부조장', '조장', '조원', '조원']);
ok('부조장이 위에 있어도 조장이 있으면 조장 줄', y.leaderRole === '조장' && y.leaderRowNo === 1 && y.memoRows === 1,
   JSON.stringify(y));
y = await leadCase(['조원', '부조장', '조원', '조원']);
ok('조장이 없으면 부조장 줄에', y.leaderRole === '부조장' && y.leaderRowNo === 1 && y.leader.join() === '조장 확인'
   && !y.notes.length, JSON.stringify(y));
y = await leadCase(['조원', '조원', '조원', '조원']);
ok('조장 · 부조장이 다 없으면 특이사항으로', y.notes.join() === '조장 확인' && !y.memoRows, JSON.stringify(y));
await leadCase(['조장', '조원', '조원', '조원']);

// 11) 주차별 기억 · 새로고침 · 지난 주차에서 가져오기
ok('새로고침해도 이 주차의 메모가 남는다', (await sheetMemo(tA)).leader.length === 1 && (await memoState()).count.startsWith('메모 '),
   (await memoState()).count);
const memosHere = memoDb.rows.filter(r => r.date === memoWeek).length;
const otherWeek = await page.$$eval('#prSessionPicker option', (els, cur) => els.map(e => e.value).find(v => v > cur) || els.map(e => e.value).find(v => v !== cur), memoWeek);
await page.selectOption('#prSessionPicker', otherWeek);
await page.waitForTimeout(700);
if (!(await memoState()).open) await page.click('#prMemoToggleBtn');
const w11 = await memoState();
ok('다른 주차에는 메모가 없다', w11.empty && !w11.count && !(await sheetMemo(tA)).leader.length, `${otherWeek} · ${w11.count}`);
ok('지난 주차 메모 가져오기 버튼 (날짜 · 수)', w11.importShown
   && w11.importText.includes(memoWeek.slice(5).replace('-', '/')) && w11.importText.includes(`${memosHere}개`), w11.importText);
await page.click('#prMemoImportBtn');
await page.waitForTimeout(300);
const w11b = await memoState();
ok('가져오면 이번 주차에 같은 목록이 생긴다', w11b.items.length === memosHere && (await sheetMemo(tA)).leader.length === 1,
   `${w11b.items.length} / ${memosHere}`);
ok('다 가져왔으면 가져오기 버튼이 사라진다', !w11b.importShown);
await page.$eval('#prMemoImportBtn', el => el.click());        // 숨어 있어도 두 번 눌린 것처럼
await page.waitForTimeout(300);
ok('한 번 더 가져와도 겹치지 않는다', (await memoState()).items.length === memosHere, String((await memoState()).items.length));
// 가져온 것을 고쳐도 원래 주차는 그대로
await itemBtn(1, 'edit');
await page.fill('#prMemoText', '다른 주차에서 고침');
await page.click('#prMemoApplyBtn');
await page.waitForTimeout(300);
await page.selectOption('#prSessionPicker', memoWeek);
await page.waitForTimeout(700);
ok('가져온 메모를 고쳐도 원래 주차 메모는 그대로', !(await memoState()).items.some(i => i.text === '다른 주차에서 고침')
   && (await memoState()).items.length === memosHere);

// 12) 인쇄 — 패널은 안 나오고 종이 위 메모(줄바꿈 포함)는 나온다
await pickAll();
await addMemo(MULTI, 'note', [tB]);
await page.evaluate(() => { window.scrollTo(0, 0); document.querySelector('.pr-controls').scrollTop = 0; });
await page.waitForTimeout(200);
await page.locator('.pr-controls').screenshot({ path: `${SHOT}/dg-print-memo-panel.png` });
// 부분 선택과 메모는 하나만 펼친다 — 둘 다 열면 출석부가 안 보인다
await page.click('#prPickToggleBtn');
ok('부분 선택을 열면 메모가 닫힌다', !(await memoState()).open && await page.$eval('#prPickList', el => !el.hidden)
   && await page.$eval('#prPickToggleBtn', el => el.classList.contains('on') && el.textContent.trim() === '✕ 목록 닫기'));
await page.click('#prMemoToggleBtn');
ok('메모를 열면 부분 선택이 닫힌다', (await memoState()).open && await page.$eval('#prPickList', el => el.hidden));
// 열고 닫아도 화면이 안 움직인다 (v154) — 메뉴가 출석부를 밀면 닫을 때 그만큼 도로 올라와 출렁인다.
// 크롬은 밀린 만큼 스크롤을 스스로 옮겨 가려 준다(사파리는 안 한다). 그 기능을 끄고도 재어 본다.
await page.click('#prMemoToggleBtn');
const shake = (btns, during) => page.evaluate(async ({ btns, during }) => {
  const ctl = document.querySelector('.pr-controls');
  const sheets = [...document.querySelectorAll('.pr-sheet')];
  const at = () => [Math.round(scrollY), Math.round(ctl.getBoundingClientRect().top),
                    ...sheets.map(s => Math.round(s.getBoundingClientRect().top))];
  const from = at(); let worst = 0, grew = 0;
  const h0 = ctl.offsetHeight;
  // 그려진 화면만 본다 — 누른 직후의 값은 아직 아무도 못 본 것이다
  const look = async () => { for (let i = 0; i < 4; i++) {
    await new Promise(r => requestAnimationFrame(r));
    at().forEach((v, k) => { worst = Math.max(worst, Math.abs(v - from[k])); });
    grew = Math.max(grew, ctl.offsetHeight - h0); } };
  for (const b of btns) {
    document.getElementById(b).click(); await look();
    if (during && b === btns[0]) { document.querySelector(during).click(); await look(); }
  }
  return { worst, grew, back: ctl.offsetHeight - h0 };
}, { btns, during });
const MEMO = 'prMemoToggleBtn', PICK = 'prPickToggleBtn';
for (const [vname, vp] of [['PC', { width: 1100, height: 900 }], ['태블릿', { width: 1180, height: 740 }], ['휴대폰', { width: 390, height: 844 }]]) {
  await page.setViewportSize(vp);
  await page.waitForTimeout(450);                          // 크기를 바꾸면 버튼이 0.3초에 걸쳐 줄어든다
  for (const anchor of [true, false]) {
    await page.evaluate(a => { document.documentElement.style.overflowAnchor = a ? '' : 'none'; document.body.style.overflowAnchor = a ? '' : 'none'; }, anchor);
    const got = [];
    for (const y of [0, 330, 1200, 99999]) {               // 맨 위 · 막 붙은 자리 · 중간 · 맨 아래
      await page.evaluate(v => window.scrollTo(0, v), y);
      await page.waitForTimeout(50);
      got.push(await shake([MEMO, MEMO]), await shake([MEMO, MEMO], '#prMemoPickBtn'),
               await shake([PICK, PICK]), await shake([PICK, MEMO, PICK, PICK]));
    }
    ok(`메뉴를 열고 닫아도 출석부 · 스크롤 · 조작부가 안 움직인다 (${vname}${anchor ? '' : ' · 사파리처럼'})`,
       got.every(g => g.worst <= 1 && g.grew > 30 && g.back === 0), JSON.stringify(got.map((g, i) => ({ i, ...g })).filter(g => g.worst > 1 || g.grew <= 30 || g.back)));
  }
}
await page.evaluate(() => { document.documentElement.style.overflowAnchor = ''; document.body.style.overflowAnchor = ''; window.scrollTo(0, 0); });
await page.setViewportSize({ width: 1100, height: 900 });
if (await page.$eval('#prMemoPicks', el => !el.hidden)) { await page.click('#prMemoToggleBtn'); await page.click('#prMemoPickBtn'); }
else await page.click('#prMemoToggleBtn');
ok('메모가 다시 열려 있다', (await memoState()).open);
// 조작부가 화면을 얼마나 가리나 — 태블릿 가로에서 목록 길이와 상관없이 60% 안
await page.setViewportSize({ width: 1180, height: 740 });
await page.waitForTimeout(150);
const cover = await page.$eval('.pr-controls', el => el.getBoundingClientRect().height / innerHeight);
ok('메모를 열어도 태블릿 화면의 60% 를 안 넘게 가린다', cover <= 0.6, `${Math.round(cover * 100)}%`);
await page.setViewportSize({ width: 1100, height: 900 });
await page.emulateMedia({ media: 'print' });
await page.waitForTimeout(200);
const memoPrint = await page.evaluate((team) => {
  const n = [...document.querySelectorAll(`.pr-sheet[data-team="${team}"] .pr-note-text`)]
    .find(el => el.innerText.startsWith('김밥'));
  return { panel: getComputedStyle(document.getElementById('prMemoPanel').closest('.pr-controls')).display,
           localNote: document.getElementById('prMemoStatus').offsetParent !== null,
           note: getComputedStyle(n).display, lines: n.innerText.split('\n').length };
}, tB);
await page.locator(`.pr-sheet[data-team="${tA}"] .pr-page`).screenshot({ path: `${SHOT}/dg-print-memo-leader.png` });
await page.locator(`.pr-sheet[data-team="${tB}"] .pr-page`).screenshot({ path: `${SHOT}/dg-print-memo-note.png` });
await page.emulateMedia({ media: 'screen' });
ok('인쇄에는 메모 패널이 안 나온다', memoPrint.panel === 'none', memoPrint.panel);
ok('인쇄에는 저장 안내 문구가 안 나온다', memoPrint.localNote === false, String(memoPrint.localNote));
ok('인쇄에도 메모 줄바꿈이 그대로', memoPrint.note !== 'none' && memoPrint.lines === 3, JSON.stringify(memoPrint));
ok('특이사항 메모 둘이 다 들어간다 (잘림 경고 없음)', (await memoState()).warn === '', (await memoState()).warn);
ok('메모가 있어도 종이 수 = 고른 장 수', await pdfPages() === await liveCount(), `${await pdfPages()}쪽 / ${await liveCount()}장`);

page.removeAllListeners('dialog');
page.on('dialog', d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });

// 13) DB 의 메모 (v148) — 두 기기 · 저장 실패 · 못 불러옴 · 브라우저 메모 옮기기
//
// 기기 하나 = 브라우저 저장소가 따로인 화면. 같은 memos 를 주면 같은 서버를 쓰는 셈이다.
const WEEK = '2026-08-09';
const device = async (memos, { seed = {} } = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 900 } });
  const p = await ctx.newPage();
  await p.clock.setFixedTime(new Date('2026-08-12T09:00:00Z'));
  const asked = [];
  let answer = false;
  p.on('dialog', d => { asked.push(d.message()); (answer ? d.accept() : d.dismiss()).catch(() => {}); });
  p.on('pageerror', e => ok('메모 DB: 화면 오류가 없다', false, e.message));
  await p.addInitScript((kv) => {
    if (!sessionStorage.getItem('__seeded')) {
      for (const [k, v] of Object.entries(kv)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
      sessionStorage.setItem('__seeded', '1');
    }
    window.__printed = 0;
    window.print = () => { window.__printed++; };
    // 답을 기다리는 10초를 짧게
    const real = window.setTimeout;
    window.setTimeout = (fn, ms, ...a) => real(fn, ms === 10000 ? 2000 : ms, ...a);
  }, seed);
  await p.route('**/rest/v1/**', route => {
    const url = new URL(route.request().url());
    const table = url.pathname.split('/').pop();
    const body = table === 'dg_members' ? (url.searchParams.get('select') === 'cohort_id' ? [{ cohort_id: COHORT }] : MEMBERS)
      : table === 'dg_sessions' ? SESSIONS : [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await p.route('**/script.google.com/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
  await asAdmin(p, { members: MEMBERS, memos });
  const open = async () => {
    await p.waitForFunction(() => document.querySelectorAll('.team-card').length > 0, null, { timeout: 20000 });
    await p.click('.tab-btn[data-tab="print"]');
    await p.waitForSelector('.pr-sheet', { timeout: 15000 });
    await p.waitForTimeout(150);
  };
  await p.goto(`http://localhost:${PORT}/admin.html`, { waitUntil: 'load' });
  await open();
  return {
    p, asked, close: () => ctx.close(),
    yes: (v) => { answer = v; },
    reload: async () => { await p.reload({ waitUntil: 'load' }); await open(); },
    toggle: async () => { await p.click('#prMemoToggleBtn'); await p.waitForTimeout(200); },
    add: async (text) => { await p.fill('#prMemoText', text); await p.click('#prMemoApplyBtn'); await p.waitForTimeout(250); },
    see: () => p.evaluate(() => ({
      count: document.getElementById('prMemoCount').innerText.replace(/\s+/g, ' ').trim(),
      fail: document.querySelector('.pr-memo-fail')?.innerText.replace(/\s+/g, ' ').trim() || '',
      why: document.querySelector('.pr-memo-fail')?.title || '',
      items: [...document.querySelectorAll('#prMemoList .pr-memo-item-text')].map(e => e.innerText.trim()),
      paper: [...document.querySelectorAll('.pr-sheet[data-team="Y1"] .pr-note-text')].map(e => e.innerText.trim()),
      sheets: document.querySelectorAll('.pr-sheet').length,
      text: document.getElementById('prMemoText').value, locked: document.getElementById('prMemoText').readOnly,
      btn: document.getElementById('prMemoApplyBtn').textContent.trim(), btnOff: document.getElementById('prMemoApplyBtn').disabled,
      status: document.getElementById('prMemoStatus').textContent.trim(),
      bad: document.getElementById('prMemoStatus').classList.contains('bad'),
      printed: window.__printed,
      store: { ...localStorage } })),
  };
};
const back = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));   // 다른 창에 갔다 돌아온 것처럼
const fits = (p) => p.evaluate(() => {
  const box = document.querySelector('.pr-controls').getBoundingClientRect();
  return document.documentElement.scrollWidth <= innerWidth && document.getElementById('prPrintBtn').getBoundingClientRect().height < 45
    && ['#prMemoCount', '#prPrintBtn'].every(q => document.querySelector(q).getBoundingClientRect().right <= box.right)
    && [...document.querySelectorAll('#prMemoCount b')].every(b => b.getBoundingClientRect().right <= box.right);
});
const oops = { status: 500, body: { message: 'boom' } };

const twoDevices = async () => {
  const memos = memoServer();
  const [a, b] = await Promise.all([device(memos), device(memos)]);
  await a.toggle();
  await a.add('PC 에서 적음');
  ok('메모 DB: 저장하면 서버에 들어가고 브라우저에는 안 남는다', memos.rows.length === 1 && memos.rows[0].date === WEEK
     && !Object.keys((await a.see()).store).some(k => k.includes('memo')), JSON.stringify(memos.rows));
  await b.toggle();
  let s = await b.see();
  ok('메모 DB: 다른 기기에서 메모 창을 열면 같은 메모가 목록과 종이에 있다', s.items.join() === 'PC 에서 적음' && s.paper.join() === 'PC 에서 적음', JSON.stringify(s));
  await b.p.fill('#prMemoText', '태블릿에서 쓰던 글');
  await a.add('하나 더');
  await back(b.p); await b.p.waitForTimeout(300);
  s = await b.see();
  ok('메모 DB: 돌아오면 다른 기기에서 넣은 것이 보이고 쓰던 글은 그대로', s.items.length === 2 && s.paper.length === 2 && s.text === '태블릿에서 쓰던 글', JSON.stringify(s.items));

  // b 가 고치는 동안 a 가 지운다
  await b.p.fill('#prMemoText', '');
  await b.p.click('#prMemoList .pr-memo-item:nth-child(1) [data-memo-act="edit"]');
  await b.p.fill('#prMemoText', '고치던 글');
  a.yes(true);
  await a.p.click('#prMemoList .pr-memo-item:nth-child(1) [data-memo-act="delete"]');
  await a.p.waitForTimeout(250);
  ok('메모 DB: 지우면 서버에서도 빠진다', memos.rows.map(r => r.text).join() === '하나 더');
  await b.p.click('#prMemoApplyBtn'); await b.p.waitForTimeout(400);
  s = await b.see();
  ok('메모 DB: 다른 기기에서 지운 메모를 저장하면 되살아나지 않고 쓰던 글은 새 메모로 남는다', memos.rows.length === 1
     && s.text === '고치던 글' && s.btn === '메모 추가' && !s.btnOff && s.bad && /다른 기기에서 지웠습니다/.test(s.status), JSON.stringify(s));
  await b.p.click('#prMemoApplyBtn'); await b.p.waitForTimeout(250);
  ok('메모 DB: 그대로 추가하면 새 메모로 들어간다', memos.rows.map(r => r.text).join() === '하나 더,고치던 글' && (await b.see()).text === '');

  // 저장보다 먼저 물은 답이 늦게 와도 옛 목록으로 되돌아가지 않는다
  let free; const held = new Promise(r => { free = r; });
  memos.fail = async (name) => { if (name === 'dg_print_memos') await held; return null; };
  const stale = memos.rows.map(r => ({ ...r }));
  await a.p.unroute('**/rest/v1/rpc/dg_print_memo*');
  await a.p.route('**/rest/v1/rpc/dg_print_memo*', async (route) => {
    if (route.request().url().endsWith('/dg_print_memos')) {
      await held;
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(stale.map(({ id, date, text, place, teams }) => ({ id, date, text, place, teams }))) });
    }
    const it = JSON.parse(route.request().postData()).p_items[0];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([...stale, it].map(({ id, date, text, place, teams }) => ({ id, date, text, place, teams }))) });
  });
  await back(a.p);                                  // 묻고 (답은 붙들어 둔다)
  await a.add('방금 넣은 글');
  free(); await a.p.waitForTimeout(250);
  ok('메모 DB: 늦게 온 옛 목록이 방금 넣은 것을 지우지 않는다', (await a.see()).items.includes('방금 넣은 글'), JSON.stringify((await a.see()).items));
  await Promise.all([a.close(), b.close()]);
};

const saveFails = async () => {
  const memos = memoServer();
  const d = await device(memos);
  await d.toggle();
  let go; const wait = new Promise(r => { go = r; });
  memos.fail = async (name) => { if (name !== 'dg_print_memo_add') return null; await wait; return oops; };
  await d.p.fill('#prMemoText', '꼭 남아야 하는 글');
  await d.p.click('#prMemoApplyBtn'); await d.p.waitForTimeout(100);
  let s = await d.see();
  ok('메모 DB: 저장하는 동안 버튼과 글 칸이 잠긴다', s.btn === '저장 중…' && s.btnOff && s.locked && s.status === '저장 중…', JSON.stringify([s.btn, s.locked, s.status]));
  go(); await d.p.waitForTimeout(300);
  s = await d.see();
  ok('메모 DB: 저장에 실패하면 쓴 글이 남고 까닭이 빨갛게 보인다', s.text === '꼭 남아야 하는 글' && !s.locked && !s.btnOff && s.bad
     && /저장하지 못했습니다/.test(s.status) && !s.items.length && !s.paper.length, JSON.stringify(s.status));
  memos.fail = (name) => name === 'dg_print_memo_add' ? { status: 401, body: { code: 'PGRST301', message: 'JWT expired' } } : null;
  await d.p.click('#prMemoApplyBtn'); await d.p.waitForTimeout(250);
  ok('메모 DB: 로그인이 끊겼으면 다시 로그인하라고 한다', /다시 로그인/.test((await d.see()).status), (await d.see()).status);
  memos.fail = () => null;
  await d.p.click('#prMemoApplyBtn'); await d.p.waitForTimeout(250);
  s = await d.see();
  ok('메모 DB: 다시 누르면 하나만 들어간다', memos.rows.length === 1 && s.items.length === 1 && s.text === '' && !s.bad, JSON.stringify(memos.rows));
  memos.fail = () => oops;
  d.yes(true);
  await d.p.click('#prMemoList [data-memo-act="delete"]'); await d.p.waitForTimeout(250);
  s = await d.see();
  ok('메모 DB: 지우기에 실패하면 목록과 종이에 그대로 있다', s.items.length === 1 && s.paper.length === 1 && s.bad && /^지우지 못했습니다/.test(s.status), s.status);
  await d.close();
};

const loadFails = async () => {
  const memos = memoServer();
  memos.rows.push({ cohort: COHORT, id: 'k1', seq: 1, date: WEEK, text: '서버에 있는 메모', place: 'note', teams: ['Y1'] });
  memos.fail = () => oops;
  const d = await device(memos);
  let s = await d.see();
  ok('메모 DB: 메모를 못 불러와도 출석부는 나오고, 못 불러왔다고 크게 알린다', s.sheets === 6 && s.fail === '메모를 못 불러왔습니다 다시', JSON.stringify(s.fail));
  await d.p.click('#prPrintBtn'); await d.p.waitForTimeout(100);
  s = await d.see();
  ok('메모 DB: 그때 인쇄를 누르면 묻고, 아니라고 하면 안 나온다', s.printed === 0 && /메모 없이 인쇄할까요/.test(d.asked.at(-1) || ''), d.asked.at(-1));
  await d.p.setViewportSize({ width: 390, height: 844 }); await d.p.waitForTimeout(100);
  ok('메모 DB: 폰에서도 알림이 화면 밖으로 안 나가고 인쇄 버튼이 안 눌린다', await fits(d.p));
  await d.p.setViewportSize({ width: 1100, height: 900 });
  d.yes(true);
  await d.p.click('#prPrintBtn'); await d.p.waitForTimeout(100);
  ok('메모 DB: 그래도 인쇄하겠다면 나온다', (await d.see()).printed === 1);
  memos.fail = () => null;
  await d.p.click('[data-memo-retry]'); await d.p.waitForTimeout(300);
  s = await d.see();
  ok("메모 DB: '다시' 를 누르면 받아 와서 종이에 들어간다", !s.fail && s.paper.join() === '서버에 있는 메모', JSON.stringify(s));
  const n = d.asked.length;
  await d.p.click('#prPrintBtn'); await d.p.waitForTimeout(100);
  ok('메모 DB: 받아 왔으면 묻지 않고 인쇄한다', d.asked.length === n && (await d.see()).printed === 2);
  memos.fail = () => 'abort';
  await back(d.p); await d.p.waitForTimeout(300);
  s = await d.see();
  ok('메모 DB: 나중에 끊기면 있던 메모는 두고 알린다', /새로 확인하지 못했습니다/.test(s.fail) && s.paper.length === 1, s.fail);
  await d.p.click('#prPrintBtn'); await d.p.waitForTimeout(100);
  ok('메모 DB: 그때는 보이는 메모로 인쇄할지 묻는다', /지금 화면에 보이는 메모로/.test(d.asked.at(-1)), d.asked.at(-1));
  await d.close();
};

const noAnswer = async () => {
  const memos = memoServer();
  memos.fail = () => new Promise(() => {});          // 답이 영영 안 온다
  const d = await device(memos);
  const s = await d.see();
  ok('메모 DB: 답이 안 와도 기다리다 말고 출석부를 보인다', s.sheets === 6 && /답하지 않습니다/.test(s.why), s.why);
  await d.close();
  const m2 = memoServer();
  m2.fail = () => ({ status: 404, body: { code: 'PGRST202', message: 'Could not find the function' } });
  const e = await device(m2);
  ok('메모 DB: SQL 을 안 넣었으면 어느 파일인지 알린다', /dg_print_memo\.sql/.test((await e.see()).why), (await e.see()).why);
  await e.close();
};

const moving = async () => {
  const memos = memoServer();
  const item = (id, text, teams, place = 'note') => ({ id, text, place, teams });
  const V2 = 'dg_admin_print_memo_v2', MOVED = 'dg_admin_print_memo_moved';
  const pc = { [V2]: { [WEEK]: [item('a1', '같은 글', ['Y1']), item('a2', 'PC 만의 글', ['Y1', 'Y2'], 'leader')], '2026-08-16': [item('a3', '다음 주 글', ['C1'])], 이상한열쇠: [item('a4', '버릴 것', ['Y1'])] } };
  // 처음에는 못 옮긴다 — 브라우저에 그대로 두고 알린다
  memos.fail = (name) => name === 'dg_print_memo_add' ? oops : null;
  const a = await device(memos, { seed: pc });
  let s = await a.see();
  ok('메모 옮기기: 못 옮겼으면 알리고 표시를 안 한다', s.count === '이 브라우저에 있던 메모 3개를 아직 못 옮겼습니다' && !s.store[MOVED] && !!s.store[V2], s.count);
  memos.fail = () => null;
  await a.reload();
  s = await a.see();
  ok('메모 옮기기: 다음에 열 때 다시 해서 모든 주차를 옮긴다', memos.rows.length === 3 && /메모 3개를 옮겼습니다/.test(s.count) && !!s.store[MOVED] && !!s.store[V2]
     && memos.rows.find(r => r.text === '다음 주 글').date === '2026-08-16' && s.paper.join() === '같은 글', JSON.stringify([s.count, memos.rows]));
  await a.p.setViewportSize({ width: 390, height: 844 }); await a.p.waitForTimeout(100);
  ok('메모 옮기기: 폰에서 알림이 화면 밖으로 안 나간다', await fits(a.p));
  await a.p.setViewportSize({ width: 1100, height: 900 });
  const adds = () => memos.calls.filter(c => c.name === 'dg_print_memo_add').length;
  const n = adds();
  // 지운 뒤 다시 열어도 원본에서 되살아나지 않는다
  await a.toggle(); a.yes(true);
  await a.p.click('#prMemoList .pr-memo-item:nth-child(2) [data-memo-act="delete"]'); await a.p.waitForTimeout(250);
  await a.reload();
  ok('메모 옮기기: 한 번만 한다 — 옮긴 뒤 지운 메모가 되살아나지 않는다', adds() === n && memos.rows.length === 2 && !/옮겼/.test((await a.see()).count), JSON.stringify(memos.rows.map(r => r.text)));
  // 다른 브라우저의 같은 글은 겹치지 않고 조만 더해진다
  const b = await device(memos, { seed: { [V2]: { [WEEK]: [item('b1', '같은 글', ['Y2'])] } } });
  ok('메모 옮기기: 다른 브라우저에 있던 같은 글은 조만 합쳐진다', memos.rows.length === 2 && memos.rows.find(r => r.text === '같은 글').teams.join() === 'Y1,Y2', JSON.stringify(memos.rows));
  // 한 달이 지나면 원본을 치운다
  const c = await device(memos, { seed: { ...pc, [MOVED]: '2026-07-01T00:00:00.000Z' } });
  s = await c.see();
  ok('메모 옮기기: 한 달이 지나면 브라우저의 원본을 지운다 (다시 옮기지 않는다)', !s.store[V2] && !s.store[MOVED] && memos.rows.length === 2);
  await Promise.all([a.close(), b.close(), c.close()]);
};
await Promise.all([twoDevices(), saveFails(), loadFails(), noAnswer(), moving()]);

await browser.close();
server.close();

done();
