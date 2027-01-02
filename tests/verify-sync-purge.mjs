// 시트에서 지운 출석이 DB 에서도 지워지는가.
//
// 이게 없던 동안 `dg_attendance` 는 **한 방향 톱니바퀴**였다 — 한 번 들어간 X 가
// 시트를 비워도 영영 남았고, 명단에 갓 올라온 사람이 지난 회차 결석으로 떴다.
//
// 지우는 일이라 반대쪽 위험이 더 크다. GAS 가 부분 응답을 주면 전 회차가 빈칸으로
// 보여 **출석이 통째로 사라진다.** 그래서 '지워지는가' 만큼 '함부로 안 지우는가' 를
// 같은 무게로 본다.
//
// 실제 GAS·Supabase 로 나가지 않는다. 둘 다 가짜 서버를 세우고 스크립트를 그대로 돌린다.

import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { ROOT, makeReporter } from './lib/harness.mjs';

const GAS_PORT = 8103;
const DB_PORT = 8104;
const COHORT = 'DG-2026';
const { ok, done } = makeReporter('출석 정리 (시트에서 지운 것)');

// 회차 셋. 사람 둘.
const DATES = ['2026-08-02', '2026-08-09', '2026-08-16'];
const PEOPLE = [
  { name: '김조장', phone: '1001', uuid: 'u1' },
  { name: '이조원', phone: '2002', uuid: 'u2' },
];

// ---- 가짜 GAS ------------------------------------------------------------
// sheetAtt 를 바꿔 가며 '시트가 무엇을 말하는가' 를 흉내 낸다.
let sheetAtt = {};
// 과제 응답. 아이디만 있고 내용이 없는 줄이 섞여 들어오는 것을 흉내 낸다 —
// 시트를 읽는 GAS 가 거르는 것은 아이디뿐이다.
let sheetHw = [];
// 김밥 탭을 GAS 가 못 읽은 상황을 흉내 낸다 (2026-10 실제로 난 일 — id 머리글이
// 6행으로 밀렸다). null 이면 예전처럼 김밥 필드를 아예 안 준다.
let lunchUnreadReason = null;
let sheetOnsite;              // GAS v38 의 '현장참석' 탭. undefined 면 옛 GAS (필드가 없다)
// 회차를 어떤 꼴로 주는지 — GAS 판마다 다르다. 정리가 셋 다 견뎌야 한다.
//   'sessions'     v19+ (연도까지 확정)
//   'sessionDates' v18 이하 (MM/DD 만)
//   'none'         아무것도 안 줌
let sessionShape = 'sessions';
let rosterEmpty = false;      // 새 기수를 준비하며 시트를 비웠다
let dbWrites = 0;             // DB 에 쓴 요청 수 (어느 표든)
const gas = createServer((req, res) => {
  const data = (rosterEmpty ? [] : PEOPLE).map(p => ({
    id: `${p.name}${p.phone}`, name: p.name, phone: p.phone,
    team: 'Y1', team_no: 1, role: '조원', location: '웨슬리홀', lunch: 'X',
    attendanceByDate: sheetAtt[`${p.name}${p.phone}`] || {},
  }));
  const body = {
    success: true, version: 29, data,
    cohortHint: COHORT, locationMap: {}, teamLinkMap: {},
    homework: sheetHw,
    ...(sheetOnsite ? { onsite: sheetOnsite } : {}),
    ...(lunchUnreadReason ? { lunchDates: [], lunchReason: lunchUnreadReason } : {}),
  };
  if (sessionShape === 'sessions') {
    body.sessions = DATES.map((d, i) => ({
      date: d, key: d.slice(5).replace('-', '/'), label: `${i + 18}강`,
    }));
  } else if (sessionShape === 'sessionDates') {
    // 옛 꼴: MM/DD 만. 연도는 스크립트가 START_YEAR 로 붙인다.
    body.sessionDates = DATES.map(d => d.slice(5).replace('-', '/'));
  }
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
});
await new Promise(r => gas.listen(GAS_PORT, r));

// ---- 가짜 Supabase (PostgREST 흉내) --------------------------------------
// 표에 담긴 행과, 삭제 요청이 무엇을 지웠는지를 그대로 들고 있는다.
let attendance = [];          // { member_id, session_date, status }
let homework = [];            // { member_id, lecture, kind, content }
let hwUpserted = [];          // 이번 실행에서 실제로 밀어넣은 것 (검증용)
let hwDeleted = 0;            // 정리가 지운 건수
let lunchWrites = [];         // dg_lunch 로 밀어넣은 것
let lunchDeletes = 0;         // dg_lunch 정리가 지운 요청 수
let syncLogRows = [];         // dg_sync_log 에 남긴 줄
let noSecondsColumn = false;  // 걸린 시간 열이 아직 없는 DB
let deleted = [];             // 지운 것 (검증용)
let purgeReads = 0;
const onsite = { dg_onsite_members: [], dg_onsite: [] };   // 온라인 성도의 현장참석 두 표
let sessionsDb = [];          // dg_sessions { cohort_id, session_date }
let onsiteTables = true;      // false 면 아직 dg_onsite.sql 을 안 돌린 DB

const body = (req) => new Promise(r => {
  let s = ''; req.on('data', d => { s += d; }); req.on('end', () => r(s));
});

const db = createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${DB_PORT}`);
  const table = url.pathname.split('/').pop();
  if (req.method !== 'GET' && req.method !== 'HEAD') dbWrites++;
  const send = (obj, code = 200) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(obj));
  };

  if (table === 'dg_members') {
    if (req.method === 'POST') {
      const rows = JSON.parse(await body(req));
      return send(rows.map(r => ({
        ...r, id: PEOPLE.find(p => p.name === r.name)?.uuid || `x-${r.name}`,
      })));
    }
    if (req.method === 'PATCH') return send([]);
    // 기존 인원 조회 · 열 확인
    return send(PEOPLE.map(p => ({ id: p.uuid, name: p.name, phone: p.phone, status: 'active' })));
  }

  if (table === 'dg_attendance') {
    if (req.method === 'POST') {
      const rows = JSON.parse(await body(req));
      for (const r of rows) {
        const i = attendance.findIndex(a =>
          a.member_id === r.member_id && a.session_date === r.session_date);
        if (i === -1) attendance.push({ ...r }); else attendance[i] = { ...r };
      }
      return send(rows);
    }
    if (req.method === 'DELETE') {
      // session_date=eq.YYYY-MM-DD & member_id=in.(a,b)
      const date = (url.searchParams.get('session_date') || '').replace('eq.', '');
      const ids = (url.searchParams.get('member_id') || '')
        .replace(/^in\.\(|\)$/g, '').split(',').map(x => x.replace(/^"|"$/g, '')).filter(Boolean);
      const before = attendance.length;
      attendance = attendance.filter(a =>
        !(a.session_date === date && ids.includes(a.member_id)));
      deleted.push({ date, ids, n: before - attendance.length });
      return send([]);
    }
    const only = url.searchParams.get('session_date') || '';
    if (only.startsWith('eq.')) return send(attendance.filter(a => a.session_date === only.slice(3)));   // 날짜 하나만 묻는다 (회차 정리)
    purgeReads++;
    return send(attendance.map(a => ({ member_id: a.member_id, session_date: a.session_date })));
  }

  if (table === 'dg_sessions') {
    const cohort = (url.searchParams.get('cohort_id') || '').slice(3), date = url.searchParams.get('session_date') || '';
    if (req.method === 'POST') {
      for (const r of JSON.parse(await body(req))) if (!sessionsDb.some(s => s.cohort_id === r.cohort_id && s.session_date === r.session_date)) sessionsDb.push(r);
      return send([]);
    }
    // 조건이 빠진 삭제는 표를 통째로 비운다 — 그대로 흉내 낸다
    const hit = (s) => (!cohort || s.cohort_id === cohort) && (!date || (date.startsWith('gt.') ? s.session_date > date.slice(3) : s.session_date === date.slice(3)));
    if (req.method === 'DELETE') { sessionsDb = sessionsDb.filter(s => !hit(s)); return send([]); }
    return send(sessionsDb.filter(hit));
  }

  if (table === 'dg_homework') {
    if (req.method === 'POST') {
      const rows = JSON.parse(await body(req));
      hwUpserted.push(...rows);
      for (const r of rows) {
        const i = homework.findIndex(h =>
          h.member_id === r.member_id && h.lecture === r.lecture && h.kind === r.kind);
        if (i === -1) homework.push({ ...r }); else homework[i] = { ...r };
      }
      return send(rows);
    }
    // 정리는 lecture='' · kind='' · content is null 로만 지운다.
    const isBlank = (h) => h.lecture === '' && h.kind === '' && h.content == null;
    if (req.method === 'DELETE') {
      const before = homework.length;
      homework = homework.filter(h => !isBlank(h));
      hwDeleted += before - homework.length;
      return send([]);
    }
    return send(homework.filter(isBlank).map(h => ({ member_id: h.member_id })));
  }

  if (table === 'dg_lunch') {
    if (req.method === 'POST') { lunchWrites.push(JSON.parse(await body(req))); return send([]); }
    if (req.method === 'DELETE') { lunchDeletes++; return send([]); }
    return send([{ member_id: 'u1' }]);          // 지울 거리가 있는 척한다
  }
  if (table in onsite) {
    if (!onsiteTables) return send({ code: 'PGRST205', message: `Could not find the table 'public.${table}'` }, 404);
    const eq = (k) => (url.searchParams.get(k) || '').replace('eq.', '');
    const same = (a, b) => a.member_id === b.member_id && (a.session_date || '') === (b.session_date || '');
    if (req.method === 'POST') {
      for (const r of JSON.parse(await body(req))) onsite[table] = [...onsite[table].filter(x => !same(x, r)), r];
      return send([]);
    }
    if (req.method === 'DELETE') {
      onsite[table] = onsite[table].filter(x => !same(x, { member_id: eq('member_id'), session_date: eq('session_date') }));
      return send([]);
    }
    return send(onsite[table]);
  }
  if (table === 'dg_sync_log' && req.method === 'POST') {
    const row = JSON.parse(await body(req));
    // dg_sync_seconds.sql 을 아직 안 돌린 DB — 실제 PostgREST 의 답 그대로
    if (noSecondsColumn && 'seconds' in row) {
      return send({ code: 'PGRST204', details: null, hint: null,
                    message: "Could not find the 'seconds' column of 'dg_sync_log' in the schema cache" }, 400);
    }
    syncLogRows.push(row);
    return send([]);
  }

  if (req.method === 'POST' || req.method === 'PATCH') { await body(req); return send([]); }
  send([]);
});
await new Promise(r => db.listen(DB_PORT, r));

function run(flags = [], env = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(ROOT, 'scripts/sync-sheet-to-db.mjs'), ...flags], {
      env: {
        ...process.env,
        SUPABASE_URL: `http://localhost:${DB_PORT}`,
        SUPABASE_SERVICE_ROLE_KEY: 'test-key-not-real',
        GAS_API_URL: `http://localhost:${GAS_PORT}/exec`,
        COHORT_ID: COHORT,
        START_YEAR: DATES[0].slice(0, 4),   // 옛 꼴(MM/DD)은 연도를 모른다. 안 주면 올해로 읽어 해가 바뀐 뒤 검증이 깨진다
        ...env,
      },
    });
    let out = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { out += d; });
    child.on('close', (status) => resolve({ status, out }));
  });
}

const reset = () => { deleted = []; purgeReads = 0; };

// ==========================================================================
// 1. 시트에서 지운 칸이 DB 에서도 지워진다
// ==========================================================================
attendance = [
  { member_id: 'u1', session_date: DATES[0], status: 'O' },
  { member_id: 'u1', session_date: DATES[1], status: 'X' },   // ← 시트에서 지울 것
  { member_id: 'u2', session_date: DATES[0], status: 'O' },
];
// 시트에는 u1 의 08/09 가 없다 (사람이 지웠다).
sheetAtt = {
  '김조장1001': { [DATES[0]]: 'O' },
  '이조원2002': { [DATES[0]]: 'O' },
};
const mmdd = (iso) => iso.slice(5).replace('-', '/');
reset();
const r1 = await run();
ok('스크립트가 끝까지 돈다', r1.status === 0, `종료코드 ${r1.status}`);
ok('시트에서 지워진 칸을 DB 에서도 지운다',
   !attendance.some(a => a.member_id === 'u1' && a.session_date === DATES[1]),
   JSON.stringify(attendance));
ok('지운 건수를 알린다', /시트에서 지워진 출석 1건 삭제/.test(r1.out),
   (r1.out.match(/🧹.*/) || ['(없음)'])[0]);
ok('로그에 이름을 찍지 않는다', !/김조장|이조원/.test((r1.out.match(/🧹.*/) || [''])[0]),
   (r1.out.match(/🧹.*/) || ['(없음)'])[0]);
ok('시트에 있는 칸은 그대로 둔다',
   attendance.filter(a => a.session_date === DATES[0]).length === 2,
   JSON.stringify(attendance));
// 회차마다 왕복하면 39회차에 39번이다. 범위로 한 번에 받아야 한다.
ok('출석을 회차마다 다시 읽지 않는다', purgeReads <= 2, `${purgeReads}회 조회`);

// ==========================================================================
// 2. 시트가 모르는 회차는 안 건드린다
//
// 시트에 열이 없는 날짜는 '없다' 고 말한 적이 없다. 판단할 근거가 없으므로 둔다.
// ==========================================================================
attendance = [
  { member_id: 'u1', session_date: '2026-05-03', status: 'X' },   // 시트에 없는 회차
  { member_id: 'u1', session_date: DATES[0], status: 'O' },
];
sheetAtt = { '김조장1001': { [DATES[0]]: 'O' }, '이조원2002': {} };
reset();
await run();
ok('시트가 모르는 회차의 기록은 남는다',
   attendance.some(a => a.session_date === '2026-05-03'), JSON.stringify(attendance));

// ==========================================================================
// 3. 안전장치 — 한꺼번에 많이 지우려 하면 멈춘다
//
// GAS 가 부분 응답을 주면 전 회차가 빈칸으로 보인다. 그때 시키는 대로 지우면
// 출석이 통째로 사라지고, 되돌릴 길은 시트뿐이다.
// ==========================================================================
attendance = DATES.flatMap(d => PEOPLE.map(p => ({
  member_id: p.uuid, session_date: d, status: 'O',
})));
const before3 = attendance.length;
sheetAtt = { '김조장1001': {}, '이조원2002': {} };   // 시트가 통째로 비어 보인다
reset();
const r3 = await run();
ok('너무 많이 지우려 하면 멈춘다', r3.status !== 0, `종료코드 ${r3.status}`);
ok('아무것도 안 지운다', attendance.length === before3,
   `${before3} → ${attendance.length}건`);
ok('왜 멈췄는지 알린다', /너무 많아 멈춥니다/.test(r3.out),
   (r3.out.match(/⛔.*/) || ['(없음)'])[0]);
ok('넘기는 방법을 알려준다', /--allow-purge/.test(r3.out),
   (r3.out.match(/--allow-purge.*/) || ['(없음)'])[0]);

// 정말 지운 것이 맞다면 플래그로 넘긴다.
reset();
const r4 = await run(['--allow-purge']);
ok('--allow-purge 면 지운다', r4.status === 0 && attendance.length === 0,
   `종료코드 ${r4.status} · ${attendance.length}건 남음`);

// ==========================================================================
// 4. GAS 가 옛 꼴로 회차를 줘도 정리가 돈다
//
// 정리는 '시트가 아는 회차' 를 알아야 하는데, 그 목록을 sessions 갈래에서만
// 채우면 옛 GAS 에서 목록이 비어 **오류도 로그도 없이** 통째로 건너뛴다.
// 비어 있는 것은 '지울 게 없다' 와 구별되지 않아 아무도 눈치채지 못한다.
// ==========================================================================
sessionShape = 'sessionDates';
attendance = [
  { member_id: 'u1', session_date: DATES[0], status: 'O' },
  { member_id: 'u1', session_date: DATES[1], status: 'X' },   // ← 시트에서 지울 것
];
sheetAtt = {
  '김조장1001': { [mmdd(DATES[0])]: 'O' },   // 옛 꼴은 키가 MM/DD 다
  '이조원2002': { [mmdd(DATES[0])]: 'O' },
};
reset();
const r5 = await run();
ok('옛 꼴(sessionDates)로 줘도 끝까지 돈다', r5.status === 0, `종료코드 ${r5.status}`);
ok('옛 꼴에서도 시트에서 지워진 칸을 지운다',
   !attendance.some(a => a.member_id === 'u1' && a.session_date === DATES[1]),
   JSON.stringify(attendance));

// ==========================================================================
// 5. 회차를 아예 못 받아 오면 아무것도 안 지운다
//
// 시트가 무엇을 말하는지 모르는 상태다. 모르면 안 건드리는 게 맞다.
// ==========================================================================
sessionShape = 'none';
attendance = [
  { member_id: 'u1', session_date: DATES[0], status: 'O' },
  { member_id: 'u1', session_date: DATES[1], status: 'X' },
];
const before5 = attendance.length;
sheetAtt = {};
reset();
const r6 = await run();
ok('회차를 모르면 끝까지 돌되', r6.status === 0, `종료코드 ${r6.status}`);
ok('아무것도 안 지운다', attendance.length === before5,
   `${before5} → ${attendance.length}건`);

// --- 7. 내용이 빈 과제 응답 ------------------------------------------------
//
// 시트를 읽는 GAS(DG_readHomework)가 거르는 것은 아이디뿐이라, 폼에서 문항을
// 안 고르고 낸 응답이 그대로 넘어온다. 기본키가 (…, lecture, kind) 라
// ('','') 짜리 행이 사람마다 하나씩 자리 잡고, 화면에 '(미기재)' 로 남아
// 제출 건수를 부풀렸다. dg_homework 는 정리 단계가 없어 저절로 안 사라진다.
sessionShape = 'sessions';
sheetAtt = {};
attendance = [];

// 이미 DB 에 들어가 있던 빈 행 하나 + 지우면 안 되는 것 둘.
homework = [
  { cohort_id: COHORT, member_id: 'u1', lecture: '', kind: '', content: null },
  { cohort_id: COHORT, member_id: 'u1', lecture: '18강', kind: '과제', content: null },
  // 몇 강만 안 적었을 뿐 **진짜로 낸 것** — 지워선 안 된다.
  { cohort_id: COHORT, member_id: 'u2', lecture: '', kind: '', content: 'https://ex.com/z' },
];
hwUpserted = [];
hwDeleted = 0;

sheetHw = [
  { id: '김조장1001', lecture: '19강', kind: '과제', content: 'https://ex.com/a', submittedAt: '' },
  // 아이디만 있고 내용이 하나도 없다 — 제출이 아니다.
  { id: '김조장1001', lecture: '', kind: '', content: '', submittedAt: '2026-08-20T10:00:00' },
  // 시각조차 없는 빈 줄도 마찬가지.
  { id: '이조원2002', lecture: '', kind: '', content: '', submittedAt: '' },
];

const r7 = await run();
ok('7. 빈 과제가 섞여도 끝까지 돈다', r7.status === 0, `종료코드 ${r7.status}`);
ok('7. 내용이 빈 응답은 밀어넣지 않는다',
   hwUpserted.length === 1 && hwUpserted[0].lecture === '19강',
   JSON.stringify(hwUpserted.map(h => `${h.lecture}/${h.kind}`)));
ok('7. 몇 건을 건너뛰었는지 알린다', /빈 응답 2건/.test(r7.out),
   (r7.out.match(/.*빈 응답.*/) || [''])[0].trim());
ok('7. 로그에 실명을 안 적는다', !/김조장|이조원/.test(r7.out));
ok('7. 이미 들어가 있던 빈 행을 지운다', hwDeleted === 1, `${hwDeleted}건 삭제`);
ok('7. 지웠다고 알린다', /🧹 내용이 빈 과제 1건 삭제/.test(r7.out),
   (r7.out.match(/.*빈 과제.*/) || [''])[0].trim());
ok('7. 몇 강만 안 적은 진짜 제출은 안 지운다',
   homework.some(h => h.member_id === 'u2' && h.content === 'https://ex.com/z'),
   JSON.stringify(homework.map(h => `${h.member_id}:${h.lecture || '(빈)'}`)));

// --- 8. 김밥 탭을 못 읽었을 때 --------------------------------------------
//
// 2026-10 실제로 난 일: 김밥 탭 위에 줄이 하나 더 붙어 id 머리글이 6행으로
// 밀렸다. GAS 는 빈 김밥을 줬고, 동기화는 엉뚱한 안내 한 줄만 찍고
// '✅ 동기화 완료' 로 끝났다. 열흘 동안 새 신청이 안 들어오고 취소가 안 빠졌다.
sheetHw = [];
homework = [];
lunchWrites = [];
lunchDeletes = 0;
syncLogRows = [];
lunchUnreadReason = 'no-header';

const r8 = await run();
ok('8. 김밥을 못 읽어도 다른 표는 끝까지 돈다', r8.status === 0, `종료코드 ${r8.status}`);
ok('8. 못 읽었으면 아무것도 밀어넣지 않는다', lunchWrites.length === 0,
   `${lunchWrites.length}번`);
ok('8. 못 읽었으면 아무것도 지우지 않는다 — 그게 안전장치다', lunchDeletes === 0,
   `${lunchDeletes}번`);
ok('8. 왜 못 읽었는지 그대로 말한다',
   /김밥 탭을 못 읽었습니다 — 위 10줄 안에 'id' 머리글이 없습니다/.test(r8.out),
   (r8.out.match(/.*김밥 탭을 못 읽었습니다.*/) || [''])[0].trim());
ok("8. 엉뚱한 'v21 로 재배포' 안내는 안 나온다", !/v21/.test(r8.out));
// 로그 끝만 보는 사람이 많다 — '✅ 동기화 완료' 바로 위에 한 번 더.
const tail8 = r8.out.split('✅ 동기화 완료')[0].split('\n').slice(-6).join('\n');
ok("8. '✅ 동기화 완료' 바로 위에 한 번 더 말한다", /김밥 탭을 못 읽었습니다/.test(tail8),
   tail8.replace(/\n/g, ' / '));
ok("8. 동기화 기록에 김밥을 '0' 이 아니라 '못 읽음(null)' 으로 남긴다",
   syncLogRows.length === 1 && syncLogRows[0].lunch === null,
   JSON.stringify(syncLogRows[0]));
ok('8. 로그에 실명을 안 적는다', !/김조장|이조원/.test(r8.out));

// --- 9. 걸린 시간 ----------------------------------------------------------
//
// 화면에 '1분 29초 걸림' 으로 나오는 값이다. 버튼을 누른 때(워크플로가 넘겨 준다)부터 잰다.
lunchUnreadReason = null;
syncLogRows = [];
await run([], { SYNC_REQUESTED_AT: new Date(Date.now() - 90000).toISOString() });
const took = syncLogRows[0]?.seconds;
ok('9. 누른 때부터 걸린 시간을 남긴다', syncLogRows.length === 1 && took >= 90 && took <= 110, `${took}초`);

// 못 읽어 빈 값이 오면(워크플로의 gh api 실패) 스크립트가 시작한 때부터 잰다.
syncLogRows = [];
await run([], { SYNC_REQUESTED_AT: '' });
ok('9. 누른 때를 모르면 스크립트 시작부터 잰다', Number.isInteger(syncLogRows[0]?.seconds)
   && syncLogRows[0].seconds >= 1 && syncLogRows[0].seconds < 60, `${syncLogRows[0]?.seconds}초`);

// 끝 표시가 없으면 화면은 끝난 줄을 모른다. 걸린 시간 때문에 그것까지 잃으면 안 된다.
syncLogRows = [];
noSecondsColumn = true;
const r9 = await run();
ok('9. 열이 아직 없어도 끝 표시는 남긴다',
   r9.status === 0 && syncLogRows.length === 1 && !('seconds' in syncLogRows[0]) && 'members' in syncLogRows[0],
   JSON.stringify(syncLogRows));
ok('9. 무엇을 실행해야 하는지 말한다', /dg_sync_seconds\.sql/.test(r9.out));
noSecondsColumn = false;

// 이유를 안 주는 옛 GAS 라도, 읽은 회차가 없고 신청도 없으면 못 읽은 것이다.
lunchUnreadReason = null;
const oldGas = await run();   // 김밥 필드를 아예 안 준다 → 아주 옛 GAS 갈래
ok('8. 김밥 필드가 아예 없는 옛 GAS 는 따로 안내한다',
   /옛 판입니다/.test(oldGas.out) && !/김밥 탭을 못 읽었습니다/.test(oldGas.out),
   (oldGas.out.match(/.*김밥 건너뜀.*/) || [''])[0].trim());

// ==========================================================================
// 9. '현장참석' 탭 — 손으로 고친 것이 앱에 들어온다. 못 읽으면 지우지 않는다
// ==========================================================================
{
  const seed = () => {
    onsite.dg_onsite_members = [{ member_id: 'u1', onsite_team: 'C3' }, { member_id: 'u2', onsite_team: 'C5' }, { member_id: 'gone', onsite_team: 'C5' }];
    onsite.dg_onsite = [{ member_id: 'u1', session_date: DATES[0], onsite_team: 'C3', state: 'came' }, { member_id: 'u1', session_date: DATES[1], onsite_team: 'C3', state: 'came' },
      { member_id: 'u1', session_date: '2026-05-03', onsite_team: 'C3', state: 'came' }, { member_id: 'gone', session_date: DATES[0], onsite_team: 'C5', state: 'came' }];
  };
  const shot = () => JSON.stringify([onsite.dg_onsite_members, onsite.dg_onsite].map(t => t.map(r => [r.member_id, r.session_date, r.onsite_team, r.state].join()).sort()));
  const came = (team, state = 'came') => ({ team, state });
  const tab = { dates: DATES, unknown: 0, byId: {
    '김조장1001': { team: 'C3', records: { [DATES[0]]: came('C3'), [DATES[2]]: came('1-2', 'planned') } },     // 두 번째 주를 손으로 지웠다
    '이조원2002': { team: '', records: {} },                                                               // 현장조를 지웠다
    '모르는이0000': { team: 'C3', records: { [DATES[0]]: came('C3') } } } };
  seed(); sheetOnsite = tab;
  let r = await run();
  ok('9. 현장참석: 탭에서 고친 것 · 지운 것이 그대로 들어온다', r.status === 0 && shot() === JSON.stringify([
    ['gone,,C5,', 'u1,,C3,'], [`gone,${DATES[0]},C5,came`, 'u1,2026-05-03,C3,came', `u1,${DATES[0]},C3,came`, `u1,${DATES[2]},1-2,planned`]]), shot());
  ok('9. 현장참석: 내려간 사람 · 탭에 없는 날짜의 기록은 남긴다', onsite.dg_onsite.some(x => x.member_id === 'gone') && onsite.dg_onsite.some(x => x.session_date === '2026-05-03'));
  ok('9. 현장참석: 로그에 실명을 안 적는다', /현장조 1명 · 기록 2건/.test(r.out) && !/김조장|이조원|모르는이/.test(r.out), r.out.match(/dg_onsite[\s\S]{0,160}/)?.[0]);
  for (const [what, value, want] of [['옛 GAS 가 안 준다', undefined, null], ['탭이 아직 없다', { reason: 'no-sheet' }, null], ['머리글을 못 읽었다', { reason: 'no-header' }, /'현장참석' 탭을 못 읽었습니다/], ['날짜를 못 읽었다', { reason: 'no-dates' }, /날짜 머리글을 하나도/],
    ['조 이름을 잘못 적었다', { dates: DATES, unknown: 2, byId: {} }, /명단에 없는 조 이름이 2칸/]]) {
    seed(); const was = shot(); sheetOnsite = value;
    r = await run();
    ok(`9. 현장참석: ${what} — 아무것도 안 지운다`, r.status === 0 && shot() === was && (want ? want.test(r.out.split('✅ 동기화 완료')[0].split('\n').slice(-6).join('\n')) : !/현장참석/.test(r.out)), (r.out.match(/.*현장참석.*/) || [''])[0]);
  }
  sheetOnsite = tab; onsiteTables = false;
  r = await run();
  ok('9. 현장참석: 표가 없으면 무엇을 실행할지 알리고 나머지는 끝낸다', r.status === 0 && /dg_onsite\.sql/.test(r.out) && /✅ 동기화 완료/.test(r.out));
  onsiteTables = true; sheetOnsite = undefined;
}

// ==========================================================================
// 11. 시트에서 없어진 앞으로의 날짜
//
// 쉬는 주를 빼면(dgArchive v13) 마지막 날짜가 없어진다. 넣기만 하면 앱에 빈 회차가 남는다.
// ==========================================================================
{
  const key = (s) => s.cohort_id + ' ' + s.session_date, S = (c, d) => ({ cohort_id: c, session_date: d });
  const extra = [S(COHORT, '2026-05-03'), S(COHORT, '2099-01-04'), S(COHORT, '2099-01-11'), S('DG-2025', '2099-01-04')];
  const only = [{ member_id: 'gone', session_date: '2099-01-11', status: 'O' }];
  sessionsDb = extra.slice(); attendance = only.slice(); sheetAtt = {};
  let r = await run();
  ok('11. 앞으로의 날짜가 시트에서 없어졌으면 DB 에서도 지운다', r.status === 0 && !sessionsDb.some(s => key(s) === COHORT + ' 2099-01-04') && /앞으로의 날짜 1개 삭제/.test(r.out), sessionsDb.map(key).join());
  ok('11. 지난 날짜 · 출석이 있는 날짜 · 다른 기수는 남긴다', [extra[0], extra[2], extra[3], ...DATES.map(d => S(COHORT, d))].every(s => sessionsDb.some(x => key(x) === key(s))), sessionsDb.map(key).join());
  sessionsDb = extra.slice(); sessionShape = 'none';
  r = await run(); sessionShape = 'sessions';
  ok('11. 회차를 못 받아 왔으면 안 지운다', sessionsDb.length === extra.length, sessionsDb.map(key).join());
}

// ==========================================================================
// 12. 과제는 낸 날짜로 기수를 가린다 (docs/RULES.md)
//
// 시트 탭에는 기수 표시가 없다. 이름과 강의만 보면 같은 사람이 지난 기수에 낸 과제가 이번 기수 것이 된다.
// 회차: 18강 8/2 · 19강 8/9 · 20강 8/16
// ==========================================================================
{
  const send = (id, lecture, submittedAt, content = 'https://ex.com/' + submittedAt) => ({ id, lecture, kind: '과제+소감문', content, submittedAt });
  attendance = []; sheetAtt = {}; homework = []; hwUpserted = []; hwDeleted = 0;
  sheetHw = [
    send('김조장1001', '19강', '2026-08-08T20:00:00', 'https://ex.com/now'),
    send('김조장1001', '19강', '2025-08-10T20:00:00', 'https://ex.com/old'),     // 지난 기수에 낸 같은 강의. 뒤에 있어도 앞의 것을 덮으면 안 된다
    send('이조원2002', '제 20강', '2025-08-17T20:00:00'),                         // 이번 기수에는 안 냈다
    send('김조장1001', '제 20강', '2026-07-20T20:00:00'),                         // 첫 수업으로 견주면 놓친다 — '제 20강' 도 20강이다
    send('모르는이0000', '18강', '2025-08-03T20:00:00'),                          // 지난 기수 사람
    send('이조원2002', '18강', '2026-07-12T00:00:00'),                            // 꼭 3주 전
    send('김조장1001', '18강', '2026-07-11T23:59:59'),                            // 하루 모자란다
    send('이조원2002', '', '2026-07-11T10:00:00'), send('김조장1001', '', '2026-07-13T10:00:00'),   // 몇 강인지 안 적었으면 첫 수업으로 견준다
    send('김조장1001', '20강', '2614-02-17T00:00:00', 'https://ex.com/typo'),     // 날짜 칸에 260823 이라고 적었다
    send('이조원2002', '19강', '', 'https://ex.com/hand'),
  ];
  const r = await run(), got = hwUpserted.map(h => [h.member_id, h.lecture, h.content.split('/').pop(), h.submitted_at].join()).sort();
  ok('12. 이번 기수에 낸 것만 들어간다', r.status === 0 && JSON.stringify(got) === JSON.stringify([
    'u1,,2026-07-13T10:00:00,2026-07-13T10:00:00', 'u1,19강,now,2026-08-08T20:00:00', 'u1,20강,typo,', 'u2,18강,2026-07-12T00:00:00,2026-07-12T00:00:00', 'u2,19강,hand,'].sort()), got.join(' | '));
  ok('12. 몇 건을 뺐는지 알린다 — 지난 기수 사람을 명단에 없다고 하지 않는다', /지난 기수 때 낸 과제 6건은 넣지 않았습니다/.test(r.out) && !/명단에 없어 무시/.test(r.out), (r.out.match(/.*(지난 기수|명단에 없어).*/g) || []).join(' / '));
  ok('12. 로그에 실명을 안 적는다', !/김조장|이조원|모르는이/.test(r.out));
  sessionShape = 'none'; hwUpserted = [];
  const all = await run(); sessionShape = 'sessions';
  ok('12. 회차를 못 받아 왔으면 가리지 않고 넣는다', all.status === 0 && hwUpserted.length > 5 && !/지난 기수 때/.test(all.out), `${hwUpserted.length}건`);
  sheetHw = []; homework = [];
}

// ==========================================================================
// 10. 명단이 비어 있으면 아무것도 쓰지 않는다
//
// 표식(A1)을 둔 채 시트를 비우면 '명단 0명' 이 온다. 그대로 가면 이번 기수가 모두 내려가고
// 김밥이 지워진다.
// ==========================================================================
rosterEmpty = true;
dbWrites = 0;
const r10 = await run(['--allow-purge']);
ok('10. 명단이 비었으면 멈춘다 (--allow-purge 여도)', r10.status === 1, `종료코드 ${r10.status}`);
ok('10. DB 에 아무것도 쓰지 않는다', dbWrites === 0, `${dbWrites}번`);
ok('10. 왜 멈췄고 무엇을 할지 말한다', /명단이 비어 있습니다/.test(r10.out) && /기수 바꾸기/.test(r10.out));

gas.close();
db.close();

done();
