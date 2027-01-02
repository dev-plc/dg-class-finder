// DB 검증 — supabase/*.sql 을 **실제 Postgres 에** 돌려 본다.
//
// 화면 검증은 전부 가짜 응답이다. 그래서 SQL 이 맞는지 — 누가 무엇을 읽을 수 있는지 — 는
// Supabase 에 붙여 넣어 봐야 알 수 있었다. 여기서는 버리는 DB 를 띄워 저장소의 SQL 을 차례로
// 실행하고, anon(로그인 없음) · authenticated(로그인) · 관리자 · service_role(동기화)로 직접 묻는다.
//
// 보는 것
//   · 조회 함수 dg_lookup — 정확한 이름+번호만 · 본인 것만 · 조장은 자기 조만 · 틀린 시도 제한
//   · 잠근 뒤 — anon 이 명단 표를 못 읽는다 · 조회 함수는 된다 · 관리자는 읽는다
//   · 관리자 표시 SQL · 나이/교역자 잠금 (2단계 것도 여기서 처음으로 진짜 돌려 본다)
//   · 실제 규모에서 조회가 얼마나 걸리는가
//   · 현장참석 — 이름으로 찾기(누가 · 무엇이 나가는가 · 시도 제한) · 조장이 받는 것 · 저장
//   · 김밥 신청 — 열리고 닫히는 날 · 조장과 관리자가 받는 것 · 저장 (화면 검증의 가짜 서버와 같은 답인가)
//
// Postgres 가 없는 곳에서는 건너뛴다 — 그때는 **건너뛰었다고 크게 말한다.**

import { join } from 'node:path';
import { ROOT, makeReporter, printMemoRpc } from './lib/harness.mjs';
import { startTempPostgres } from './lib/pg.mjs';
import { LunchError, lunchForTeam, lunchRpc, lunchWindow } from './lib/lunch-fake.mjs';
import { onsiteFind, onsiteForTeam } from './lib/onsite-fake.mjs';

const { ok, done } = makeReporter('DB (실제 Postgres)');

let db = null;
try {
  db = startTempPostgres();
} catch (err) {
  console.log('❌ 임시 Postgres 를 띄우지 못했습니다: ' + err.message);
  process.exit(1);
}
if (!db) {
  console.log('');
  console.log('⚠️ ⚠️ ⚠️  Postgres 가 없어 DB 검증을 **건너뜁니다.**');
  console.log('          supabase/*.sql 은 이 실행에서 확인되지 않았습니다.');
  console.log('          (initdb · pg_ctl · psql 이 있는 폴더를 DG_PG_BIN 으로 알려 주면 돕니다)');
  console.log('');
  process.exit(0);
}

const S = (f) => join(ROOT, 'supabase', f);
const one = (r) => r.rows[0];
const json = (r) => JSON.parse(r.out);
const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;

try {
  // ==========================================================================
  // 0. 저장소의 SQL 을 실제 순서대로 — 표 → 2단계(관리자) → 3단계(조회)
  // ==========================================================================
  for (const f of ['dg_schema.sql', 'dg_sessions.sql', 'dg_lunch.sql', 'dg_homework.sql',
                   'dg_age.sql', 'dg_pastor.sql', 'dg_sheet_row.sql', 'dg_sync_log.sql',
                   'dg_sync_seconds.sql', 'dg_sync_seconds.sql']) {      // 두 번 돌려도 된다
    db.sqlFile(S(f));
  }
  ok('표를 만드는 SQL 이 전부 돈다', true);

  // --- 실제 규모의 자료 -------------------------------------------------------
  // 261명 · 39회차 · 과제 5천여 건. Y1 은 30명짜리 조 (조장 조회가 가장 무거운 경우).
  db.sql(`
    insert into dg_members (cohort_id, name, phone, team, team_no, sheet_row, location, role, lunch, status, age, pastor)
    values
      ('DG-2026', '김조장', '1111', 'Y1', 1, 6, '웨슬리홀', '조장',     'O', 'active', 41, '이목사'),
      ('DG-2026', '이조원', '2222', 'Y1', 2, 7, '웨슬리홀', '조원',     'X', 'active', 33, '이목사'),
      ('DG-2026', '박다른', '3333', 'Y2', 1, 40, '칼빈',    '조장',     'O', 'active', 52, '김목사'),
      ('DG-2026', '최조원', '4444', 'Y2', 2, 41, '칼빈',    '',         'X', 'active', 29, '김목사'),
      ('DG-2026', '정서브', '5551', 'Y2', 3, 42, '칼빈',    '서브튜터', 'X', 'active', 30, '김목사'),
      ('DG-2026', '오관리', '5552', 'Y2', 4, 43, '칼빈',    '관리자',   'X', 'active', 30, '김목사'),
      ('DG-2026', '공 백',  '6666', 'Y2', 5, 44, '칼빈',    '조원',     'X', 'active', 30, '김목사'),
      ('DG-2026', '나간이', '7777', 'Y1', 3, 8, '웨슬리홀', '조원',     'X', 'inactive', 30, '이목사'),
      ('DG-2026', '조없는장', '8888', '', 9, 99, '칼빈',    '조장',     'X', 'active', 30, '김목사');
    -- 채우기: Y1 을 30명으로, 나머지는 T1~T32 에 나눠 총 261명(활성)
    insert into dg_members (cohort_id, name, phone, team, team_no, sheet_row, location, role, lunch, status, age, pastor)
    select 'DG-2026', '사람' || g, lpad((g + 2000)::text, 4, '0'),
           case when g <= 28 then 'Y1' else 'T' || ((g % 32) + 1) end,
           g + 10, g + 100, '웨슬리홀', '조원', 'O', 'active', 20 + (g % 50), '최목사'
    from generate_series(1, 253) g;
    -- 지난 기수 — 같은 이름+번호가 있어도 지금 기수가 아니면 안 나와야 한다
    insert into dg_members (cohort_id, name, phone, team, role, status, updated_at)
    values ('DG-2025', '옛기수', '9999', 'Y1', '조장', 'active', now() - interval '300 days');

    insert into dg_sessions (cohort_id, session_date, label, name)
    select 'DG-2026', d::date, to_char(d, 'MM/DD'), (row_number() over (order by d)) || '강'
    from generate_series('2026-03-29'::date, '2026-12-20'::date, interval '7 days') d;

    insert into dg_attendance (member_id, session_date, status)
    select m.id, s.session_date, case when (m.team_no + extract(doy from s.session_date)::int) % 4 = 0 then 'X' else 'O' end
    from dg_members m
    join dg_sessions s on s.cohort_id = m.cohort_id and s.session_date <= '2026-11-08'
    where m.cohort_id = 'DG-2026';

    insert into dg_lunch (cohort_id, member_id, session_date, applied)
    select 'DG-2026', m.id, s.session_date, (m.team_no % 3 <> 0)
    from dg_members m
    join dg_sessions s on s.cohort_id = m.cohort_id and extract(day from s.session_date)::int % 4 = 1
    where m.cohort_id = 'DG-2026';

    insert into dg_homework (cohort_id, member_id, lecture, kind, content, submitted_at)
    select 'DG-2026', m.id, n || '강', case when (m.team_no + n) % 3 = 0 then '과제+소감문' else '과제' end,
           'https://drive.google.com/open?id=secret-' || m.phone || '-' || n, now()
    from dg_members m cross join generate_series(1, 20) n
    where m.cohort_id = 'DG-2026';

    insert into dg_team_links (cohort_id, team, chat_url) values
      ('DG-2026', 'y 1',     'https://t.me/y1-room'),      -- 명단은 'Y1' — 손으로 적어 어긋난 꼴
      ('DG-2026', 'Y2',      'https://t.me/y2-room'),
      ('DG-2026', '청년부',   'https://t.me/group-youth'),
      ('DG-2026', '온라인DG', 'https://t.me/group-online'),
      ('DG-2026', '온라인',   'https://t.me/group-online-old'),   -- 같은 이름의 조가 명단에 있다
      ('DG-2026', 'T5',      'https://t.me/t5-room');            -- 남의 조 방
    insert into dg_members (cohort_id, name, phone, team, team_no, location, role, status)
    values ('DG-2026', '온라인조장', '4321', '온라인', 1, '칼빈', '조장', 'active');
    insert into dg_locations (location, image_url, detail_url) values
      ('웨슬리홀', 'https://example.org/wesley.jpg', 'https://example.org/wesley'),
      ('칼빈',     'https://example.org/calvin.jpg', null);
    insert into dg_sync_log (cohort_id, members, attendance, lunch, homework) values ('DG-2026', 261, 1, 1, 1);
    analyze;
  `);
  const counts = one(db.sql(`select (select count(*) from dg_members where cohort_id='DG-2026' and status='active')
      || ' · ' || (select count(*) from dg_sessions) || ' · ' || (select count(*) from dg_attendance)
      || ' · ' || (select count(*) from dg_homework)`));
  ok('실제 규모의 자료 (활성 인원 · 회차 · 출석 · 과제)', /^262 · 39 · \d{4,} · 5\d{3}$/.test(counts), counts);

  // ==========================================================================
  // 1. 2단계 SQL — 관리자 표시와 나이 · 담당교역자 잠금 (실제로는 처음 돌려 본다)
  // ==========================================================================
  db.sql(`insert into auth.users (email, email_confirmed_at) values
            ('tester@plch.or.kr', now()), ('guest@plch.or.kr', now());`);

  // 자리표시를 안 고치고 실행하면 오류로 멈춰야 한다 (조용히 0줄로 끝나지 않는다).
  const placeholder = db.sqlFile(S('dg_admin.sql'), { allowError: true });
  ok('dg_admin.sql — 메일을 안 고치면 오류로 멈춘다',
     !placeholder.ok && /계정을 찾지 못했습니다/.test(placeholder.err), placeholder.err.split('\n')[0]);

  const withMail = db.sqlFile(S('dg_admin.sql'),
    { transform: (t) => t.replace('여기에_관리자_메일', 'Tester@PLCH.or.kr') });   // 대소문자가 달라도
  ok('dg_admin.sql — 메일을 고치면 관리자 표시가 붙는다 (확인 줄에 나온다)',
     /tester@plch\.or\.kr\|true\|t/.test(withMail.out), withMail.out);
  ok('다른 계정에는 표시가 안 붙는다',
     one(db.sql(`select coalesce(raw_app_meta_data ->> 'dg_admin', 'none') from auth.users where email = 'guest@plch.or.kr'`)) === 'none');

  const ADMIN = { role: 'authenticated', claims: { app_metadata: { dg_admin: true } } };
  const GUEST = { role: 'authenticated', claims: { app_metadata: {} } };
  // user_metadata 는 사용자가 스스로 바꿀 수 있는 칸이다 — 거기 적힌 것은 믿으면 안 된다.
  const SELF_MADE = { role: 'authenticated', claims: { user_metadata: { dg_admin: true }, app_metadata: {} } };
  const ANON = { role: 'anon' };

  ok('dg_is_admin — 관리자 표시가 든 토큰만 참',
     one(db.sql('select public.dg_is_admin()', ADMIN)) === 't'
     && one(db.sql('select public.dg_is_admin()', GUEST)) === 'f'
     && one(db.sql('select public.dg_is_admin()', SELF_MADE)) === 'f'
     && one(db.sql('select public.dg_is_admin()', ANON)) === 'f');

  const extras = (as) => db.sql(`select count(*) from public.dg_admin_member_extras('DG-2026')`, { ...as, allowError: true });
  ok('나이 · 교역자 함수 — 관리자에게만 준다',
     Number(one(extras(ADMIN))) === 263 && Number(one(extras(GUEST))) === 0 && Number(one(extras(SELF_MADE))) === 0,
     `관리자 ${one(extras(ADMIN))} · 표시 없음 ${one(extras(GUEST))}`);
  ok('나이 · 교역자 함수 — 로그인 없이는 부르지도 못한다', !extras(ANON).ok, extras(ANON).err.split('\n')[0]);

  db.sqlFile(S('dg_admin_lock.sql'));
  const ageAnon = db.sql('select age from dg_members limit 1', { ...ANON, allowError: true });
  const ageAuth = db.sql('select pastor from dg_members limit 1', { ...ADMIN, allowError: true });
  ok('dg_admin_lock.sql — anon 은 나이를 못 읽는다', !ageAnon.ok && /permission denied/.test(ageAnon.err), ageAnon.err);
  ok('로그인해도 표에서 직접은 못 읽는다 (함수로만)', !ageAuth.ok && /permission denied/.test(ageAuth.err), ageAuth.err);
  ok("'select *' 는 통째로 거절된다 (그래서 앱이 열 이름을 적는다)",
     !db.sql('select * from dg_members limit 1', { ...ANON, allowError: true }).ok);
  ok('나머지 열은 아직 읽힌다 (3단계 잠금 전)',
     Number(one(db.sql(`select count(*) from (select id, name, phone, team, sheet_row from dg_members) x`, ANON))) > 261);

  // ==========================================================================
  // 2. 조회 함수 — 잠그기 전 (앱 v135 가 먼저 나가 있는 상태)
  // ==========================================================================
  db.sqlFile(S('dg_lookup.sql'));
  let ipSeq = 0;
  const freshIp = () => `10.0.${Math.floor(++ipSeq / 250)}.${ipSeq % 250}`;
  const lookup = (name, phone, ip = freshIp()) =>
    json(db.sql(`select public.dg_lookup(${lit(name)}, ${lit(phone)})`,
                { ...ANON, headers: { 'x-forwarded-for': `${ip}, 172.16.0.1` } }));

  const me = lookup('이조원', '2222');
  ok('정확한 이름+번호 → 찾는다', me.found === true && me.member?.name === '이조원' && me.member?.team === 'Y1',
     JSON.stringify(me.member));
  ok('기수 · 회차 39개가 함께 온다', me.cohort === 'DG-2026' && me.sessions.length === 39, `${me.cohort} · ${me.sessions?.length}`);
  ok('본인 출결 · 김밥 · 과제가 온다',
     me.attendance.length >= 30 && me.lunch.length > 0 && me.homework.length === 20,
     `${me.attendance.length} · ${me.lunch.length} · ${me.homework.length}`);
  ok('본인 과제에는 제출 내용이 들어 있다 (자기 제출물 링크를 연다)',
     me.homework.every(h => /secret-2222-/.test(h.content)), me.homework[0]?.content);
  ok('조원에게는 조 명단을 안 준다', me.team === null, JSON.stringify(me.team)?.slice(0, 80));
  ok('배치도 주소가 온다', me.location?.image_url === 'https://example.org/wesley.jpg', JSON.stringify(me.location));
  const linkTeams = me.links.map(l => l.team).sort().join(',');
  ok("안내방 — 자기 조('y 1' 로 적혀 있어도) + 부서 방. 다른 조 방은 없다",
     linkTeams === ['y 1', '온라인', '온라인DG', '청년부'].sort().join(','), linkTeams);
  ok('남의 조 방은 안 준다 (T5 · Y2)', !me.links.some(l => ['T5', 'Y2'].includes(l.team)), linkTeams);
  ok('나이 · 담당교역자는 어디에도 없다', !/"age"|"pastor"|이목사/.test(JSON.stringify(me)));

  // --- 이름은 정확히 ---------------------------------------------------------
  // 일부 일치 · 초성을 받으면 뒤 4자리를 차례로 넣어 보는 것만으로 명단을 긁어 갈 수 있다.
  for (const [label, name, phone] of [['이름 일부', '이조', '2222'], ['초성', 'ㅇㅈㅇ', '2222'],
                                      ['이름이 더 길다', '이조원님', '2222'], ['번호가 다르다', '이조원', '2223'],
                                      ['빈 이름', '', '2222'], ['번호 3자리', '이조원', '222'],
                                      ['SQL 을 넣어 본다', "' or 1=1 --", '2222'], ['와일드카드', '%', '2222']]) {
    const r = lookup(name, phone);
    ok(`못 찾는다 — ${label}`, r.found === false && !r.member, JSON.stringify(r).slice(0, 80));
  }
  ok('공백 · 전각 숫자는 다듬어 찾는다', lookup(' 이 조원 ', '２２２２').member?.name === '이조원');
  ok("명단에 '공 백' 으로 적힌 사람을 '공백' 으로 찾는다", lookup('공백', '6666').member?.phone === '6666');
  ok('내려간(inactive) 사람은 못 찾는다', lookup('나간이', '7777').found === false);
  ok('지난 기수 사람은 못 찾는다', lookup('옛기수', '9999').found === false);

  // --- 조장 · 서브튜터 · 관리자 — 자기 조만 -----------------------------------
  const tutor = lookup('김조장', '1111');
  const y1Ids = db.sql(`select id from dg_members where cohort_id='DG-2026' and status='active' and team='Y1'`).rows;
  ok('조장에게는 조 명단이 온다 (30명)', tutor.team?.members.length === 30, String(tutor.team?.members.length));
  ok('전부 자기 조 사람이다', tutor.team.members.every(m => m.team === 'Y1'),
     [...new Set(tutor.team.members.map(m => m.team))].join(','));
  ok('내려간 사람은 명단에 없다', !tutor.team.members.some(m => m.name === '나간이'));
  ok('조원 출결 · 김밥 · 과제가 전부 자기 조 사람 것이다',
     [tutor.team.attendance, tutor.team.lunch, tutor.team.homework]
       .every(list => list.length > 0 && list.every(r => y1Ids.includes(r.member_id))),
     `${tutor.team.attendance.length} · ${tutor.team.lunch.length} · ${tutor.team.homework.length}`);
  ok('조원의 과제 **내용**은 조장에게도 안 준다 (몇 강 · 종류만)',
     tutor.team.homework.every(h => !('content' in h)) && !/secret-2222/.test(JSON.stringify(tutor.team)));
  ok('조원의 나이 · 교역자도 없다', !/"age"|"pastor"/.test(JSON.stringify(tutor)));
  ok('서브튜터 · 관리자 역할에도 조 명단이 온다',
     lookup('정서브', '5551').team?.members.length === 5 && lookup('오관리', '5552').team?.members.length === 5);
  ok('역할이 빈 사람에게는 안 온다', lookup('최조원', '4444').team === null);
  ok('조가 없는 조장에게는 안 온다 (기수 전원이 딸려 나오면 안 된다)', lookup('조없는장', '8888').team === null);

  // --- 실제 규모에서 얼마나 걸리는가 -------------------------------------------
  const timeOf = (name, phone) => {
    const runs = [];
    for (let i = 0; i < 5; i++) {
      const plan = JSON.parse(db.sql(
        `explain (analyze, format json) select public.dg_lookup(${lit(name)}, ${lit(phone)})`, ANON).out);
      runs.push(plan[0]['Execution Time']);
    }
    return runs.sort((a, b) => a - b)[2];   // 가운데 값
  };
  const tMember = timeOf('이조원', '2222');
  const tTutor = timeOf('김조장', '1111');
  ok(`조회 시간 — 조원 ${tMember.toFixed(1)}ms`, tMember < 50, `${tMember.toFixed(2)}ms (기준 50ms)`);
  ok(`조회 시간 — 30명 조의 조장 ${tTutor.toFixed(1)}ms`, tTutor < 50, `${tTutor.toFixed(2)}ms (기준 50ms)`);

  // --- 틀린 시도 제한 ----------------------------------------------------------
  db.sql('delete from dg_lookup_log');
  lookup('이조원', '2222', '9.9.9.1');
  ok('맞은 조회는 기록하지 않는다', one(db.sql('select count(*) from dg_lookup_log')) === '0');
  lookup('이조원', '222', '9.9.9.1');
  ok('꼴이 안 맞는 입력은 기록하지 않는다 (추측이 아니다)', one(db.sql('select count(*) from dg_lookup_log')) === '0');

  // 같은 곳에서: 이름을 바꿔 가며 20번 틀리면 그곳은 맞는 번호도 못 쓴다.
  for (let i = 0; i < 20; i++) lookup(`없는사람${i}`, '0000', '9.9.9.9');
  const blocked = lookup('이조원', '2222', '9.9.9.9');
  ok('같은 곳에서 20번 틀리면 맞는 번호도 거절한다', blocked.found === false && blocked.limited === true, JSON.stringify(blocked));
  ok('다른 곳에서는 그대로 된다', lookup('이조원', '2222', '9.9.9.8').found === true);
  db.sql(`update dg_lookup_log set at = at - interval '11 minutes' where ip = '9.9.9.9'`);
  ok('10분이 지나면 풀린다', lookup('이조원', '2222', '9.9.9.9').found === true);

  // 같은 이름에: 곳을 바꿔 가며 번호를 넣어 봐도 30번이면 그 이름이 잠긴다.
  db.sql('delete from dg_lookup_log');
  for (let i = 0; i < 30; i++) lookup('박다른', String(1000 + i), `8.8.${i}.1`);
  const nameLocked = lookup('박다른', '3333', '7.7.7.7');
  ok('같은 이름에 30번 틀리면 그 이름은 잠긴다 (곳을 바꿔도)', nameLocked.limited === true, JSON.stringify(nameLocked));
  ok('다른 이름은 그대로 된다', lookup('이조원', '2222', '7.7.7.7').found === true);
  db.sql(`update dg_lookup_log set at = at - interval '61 minutes'`);
  ok('1시간이 지나면 풀린다', lookup('박다른', '3333', '7.7.7.7').found === true);

  lookup('박다른', '0001', '6.6.6.6');
  const logRow = db.sql(`select ip || '|' || name_hash from dg_lookup_log order by id desc limit 1`).out;
  ok('기록에 이름을 글자로 남기지 않는다 (해시만)', /^6\.6\.6\.6\|[0-9a-f]{32}$/.test(logRow) && !/박다른/.test(logRow), logRow);
  db.sql(`update dg_lookup_log set at = now() - interval '3 days'`);
  lookup('없는사람', '0000', '6.6.6.5');
  ok('이틀 지난 기록은 지운다', one(db.sql('select count(*) from dg_lookup_log')) === '1');
  ok('기록 표는 anon 도 로그인한 사람도 못 읽는다',
     !db.sql('select count(*) from dg_lookup_log', { ...ANON, allowError: true }).ok
     && !db.sql('select count(*) from dg_lookup_log', { ...ADMIN, allowError: true }).ok);
  // 요청 머리글을 못 읽어도 조회는 된다 (주소 제한만 건너뛴다).
  ok('요청 주소를 몰라도 조회는 된다',
     json(db.sql(`select public.dg_lookup('이조원', '2222')`, ANON)).found === true);
  db.sql('delete from dg_lookup_log');

  // ==========================================================================
  // 3. 잠근 뒤 — dg_lookup_lock.sql
  // ==========================================================================
  const lock = db.sqlFile(S('dg_lookup_lock.sql'));
  ok('dg_lookup_lock.sql 이 돈다 — 확인 줄: 다섯 표는 anon 이 못 읽고 세 표는 읽는다',
     (lock.out.match(/\|f\|admin read /g) || []).length === 5 && (lock.out.match(/\|t\|/g) || []).length === 3,
     lock.out.replace(/\n/g, ' / '));

  const LOCKED = ['dg_members', 'dg_attendance', 'dg_lunch', 'dg_homework', 'dg_team_links'];
  const col = (t) => (t === 'dg_members' ? 'id' : t === 'dg_team_links' ? 'team' : 'member_id');
  const read = (t, as) => db.sql(`select count(${col(t)}) from ${t}`, { ...as, allowError: true });

  const anonRead = LOCKED.map(t => read(t, ANON));
  ok('anon 은 다섯 표를 하나도 못 읽는다',
     anonRead.every(r => !r.ok && /permission denied/.test(r.err)), anonRead.map(r => r.ok ? '읽힘!' : '막힘').join(','));
  const guestRead = LOCKED.map(t => read(t, GUEST));
  ok('관리자 표시 없는 로그인은 한 줄도 못 본다',
     guestRead.every(r => r.ok && one(r) === '0'), guestRead.map(r => r.ok ? one(r) : '오류').join(','));
  ok('스스로 붙인 표시(user_metadata)로도 못 본다', LOCKED.every(t => one(read(t, SELF_MADE)) === '0'));
  const adminRead = LOCKED.map(t => read(t, ADMIN));
  ok('관리자는 다섯 표를 읽는다', adminRead.every(r => r.ok && Number(one(r)) > 0), adminRead.map(r => one(r)).join(','));
  ok('관리자도 나이 · 교역자는 표에서 직접 못 읽는다 (함수로만 — 2단계 그대로)',
     !db.sql('select age from dg_members limit 1', { ...ADMIN, allowError: true }).ok
     && Number(one(extras(ADMIN))) === 263);
  // 앱이 관리자 화면에서 실제로 보내는 꼴 — 조인까지.
  ok('관리자 화면의 조인 조회가 된다 (출결 + 명단)',
     Number(one(db.sql(`select count(*) from dg_attendance a join dg_members m on m.id = a.member_id
                        where m.cohort_id = 'DG-2026'`, ADMIN))) > 5000);

  ok('공개로 둔 표 셋은 anon 이 읽는다 (회차 · 장소 · 동기화 시각)',
     ['dg_sessions', 'dg_locations', 'dg_sync_log'].every(t =>
       Number(one(db.sql(`select count(*) from ${t}`, ANON))) > 0));

  const after = lookup('이조원', '2222');
  ok('잠근 뒤에도 조회 함수는 된다 (anon)', after.found === true && after.attendance.length >= 30 && after.homework.length === 20);
  ok('잠근 뒤에도 조장은 자기 조를 받는다', lookup('김조장', '1111').team?.members.length === 30);
  ok('잠근 뒤에도 일부 이름으로는 못 찾는다', lookup('이조', '2222').found === false);

  // 동기화 · GAS 는 service_role 로 쓴다 — 그대로 돼야 한다.
  const svc = { role: 'service_role' };
  // 걸린 시간 (dg_sync_seconds.sql) — 새 열도 표의 권한을 따르는지. 화면은 anon 으로도 이 표를 읽는다.
  ok('동기화가 걸린 시간을 남기고 화면이 읽는다',
     db.sql(`insert into dg_sync_log (cohort_id, members, seconds, finished_at)
             values ('DG-TEST', 1, 89, '2026-12-28T13:38:05Z')`, { ...svc, allowError: true }).ok
     && one(db.sql(`select seconds from dg_sync_log where cohort_id = 'DG-TEST'`, ANON)) === '89');
  // 거절될 수도 있고(권한 없음), 0줄만 고치고 끝날 수도 있다(행 보안). 값이 그대로인지를 본다.
  db.sql(`update dg_sync_log set seconds = 1`, { ...ANON, allowError: true });
  db.sql(`delete from dg_sync_log`, { ...ANON, allowError: true });
  ok('화면(anon)은 동기화 기록을 못 고치고 못 지운다',
     one(db.sql(`select seconds from dg_sync_log where cohort_id = 'DG-TEST'`)) === '89');
  ok('동기화(service_role)는 읽고 쓴다',
     Number(one(db.sql('select count(*) from dg_members', svc))) > 261
     && db.sql(`update dg_members set lunch = 'O' where name = '이조원';
                insert into dg_attendance (member_id, session_date, status)
                select id, '2026-12-20', 'O' from dg_members where name = '이조원'
                on conflict (member_id, session_date) do update set status = excluded.status;`,
               { ...svc, allowError: true }).ok);
  // 막는 것은 행 정책(RLS)이다. 그때 update · delete 는 **오류 없이 0줄**로 끝나므로, 거절됐는지가 아니라
  // 자료가 그대로인지를 본다. (예전에는 '오류가 났는가' 로 봐서, Supabase 의 기본 권한이 있으면 헛돌았다)
  const WRITABLE = db.sql(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'dg\\_%'`).rows;
  const shape = () => WRITABLE.map(t => one(db.sql(`select count(*) || ':' || coalesce(md5(string_agg(x::text, '|' order by x::text)), '') from ${t} x`))).join();
  const before = shape();
  for (const as of [ANON, { role: 'authenticated', claims: { app_metadata: {} } }]) {
    for (const t of WRITABLE) db.sql(`delete from ${t}`, { ...as, allowError: true });
    db.sql(`update dg_members set lunch = 'Z'`, { ...as, allowError: true });
    db.sql(`update dg_attendance set status = 'Z'`, { ...as, allowError: true });
  }
  ok('anon · 그냥 로그인한 사람은 아무 표도 못 고치고 못 지운다', WRITABLE.length >= 9 && shape() === before, WRITABLE.join());
  ok('anon 은 아무 표에도 못 넣는다',
     !db.sql(`insert into dg_members (cohort_id, name, phone) values ('DG-2026', '끼어든이', '0000')`, { ...ANON, allowError: true }).ok
     && !db.sql(`insert into dg_lunch (member_id, session_date, applied) values (gen_random_uuid(), '2026-12-27', true)`, { ...ANON, allowError: true }).ok
     && shape() === before);

  // 다시 실행해도 된다 (여러 번 붙여 넣어도 같은 결과).
  ok('세 파일 다 다시 실행해도 된다',
     db.sqlFile(S('dg_lookup.sql'), { allowError: true }).ok
     && db.sqlFile(S('dg_lookup_lock.sql'), { allowError: true }).ok
     && db.sqlFile(S('dg_admin_lock.sql'), { allowError: true }).ok);
  ok('다시 실행한 뒤에도 anon 은 못 읽는다 (잠금이 풀리지 않는다)',
     LOCKED.every(t => !read(t, ANON).ok));
  ok('다시 실행한 뒤에도 조회는 된다', lookup('이조원', '2222').found === true);

  // ==========================================================================
  // 김밥 신청 (dg_lunch_request.sql) — 열리고 닫히는 날 · 누가 무엇을 받는가 · 저장
  // ==========================================================================
  ok('김밥: SQL 을 돌리기 전에도 조장 조회는 된다 (신청 칸만 없다)',
     lookup('김조장', '1111').team?.lunch_request === null);
  db.sqlFile(S('dg_lunch_request.sql'));
  ok('김밥: 지금은 한국 시각이다 (서버의 시간대와 상관없이)',
     ['UTC', 'Asia/Seoul', 'America/New_York'].every(z => one(db.sql(
       `set timezone = '${z}'; select public.dg_lunch_now() = now() at time zone 'UTC' + interval '9 hours'`)).endsWith('t')));
  // 화면 검증이 쓰는 가짜 서버(lunch-fake.mjs)와 **날마다 · 마감 앞뒤로** 같은 답인지 견준다.
  const canon = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
  const setNow = (t) => db.sql(`create or replace function public.dg_lunch_now() returns timestamp language sql stable as $f$ select '${t}'::timestamp $f$`);
  const lfx = { sessions: json(db.sql(`select json_agg(json_build_object('session_date', session_date, 'name', name) order by session_date)
                                       from dg_sessions where cohort_id = 'DG-2026'`)), members: [], lunch: [] };
  const rpcSql = (name, args) => {
    const arg = Object.entries({ p_cohort: 'DG-2026', ...args }).map(([k, v]) => `${k} => ${v == null ? 'null'
      : Array.isArray(v) ? `array[${v.map(lit).join(',')}]::date[]` : typeof v === 'number' ? v : lit(v)}`).join(', ');
    return `select public.${name}(${arg})`;
  };
  const call = (name, args, as = ADMIN) => db.sql(rpcSql(name, args), { ...as, allowError: true });
  // 같은 요청을 진짜와 가짜에 같이 보낸다. 답도, 거절하는 말도 같아야 한다.
  const diffs = [];
  let today = '2026-06-28';
  const both = (name, args) => {
    const real = call(name, args);
    let fake;
    try { fake = canon(lunchRpc(lfx, name, args, today)); } catch (e) { if (!(e instanceof LunchError)) throw e; fake = '거절: ' + e.message; }
    const got = real.ok ? canon(json(real)) : '거절: ' + (/ERROR:\s+(.*)/.exec(real.err) || [])[1];
    if (got !== fake) diffs.push(`${name} ${JSON.stringify(args)}\n   진짜 ${got.slice(0, 300)}\n   가짜 ${fake.slice(0, 300)}`);
    return real.ok ? json(real) : null;
  };
  const sweep = (label) => {
    const rows = json(db.sql(`select json_object_agg(to_char(d + t, 'YYYY-MM-DD"T"HH24:MI'), public.dg_lunch_window_at('DG-2026', d + t))
                              from generate_series('2026-03-20'::timestamp, '2026-12-31', interval '1 day') d,
                                   unnest(array['00:00', '11:59', '12:00', '23:59']::interval[]) t`));
    const bad = Object.keys(rows).filter(d => canon(rows[d]) !== canon(lunchWindow(lfx, d)));
    if (bad.length) diffs.push(`${label}: ${bad.length}번 다름 — ${bad[0]} 진짜 ${canon(rows[bad[0]])} 가짜 ${canon(lunchWindow(lfx, bad[0]))}`);
    return rows;
  };
  setNow(today);
  const first = sweep('처음');
  ok('김밥: 처음은 닫힘이다 (관리자가 켜기 전에는 어느 때에도 안 열린다)', Object.values(first).every(w => w.open === false && w.mode === 'closed'));

  both('dg_lunch_set_mode', { p_mode: 'auto', p_month: '2026-07' });
  const auto = sweep('자동');
  ok('김밥: 자동 — 달 마지막 수업일에 열리고 첫 수업 전날 낮 12시에 닫힌다',
     !auto['2026-06-27T23:59'].open && auto['2026-06-28T00:00'].open && auto['2026-06-28T00:00'].month === '2026-07'
     && auto['2026-07-04T11:59'].open && !auto['2026-07-04T12:00'].open && auto['2026-07-04T12:00'].month === '2026-08' && auto['2026-07-26T00:00'].open,
     canon(auto['2026-07-04T12:00']));
  ok('김밥: 자동이어도 기수의 첫 달은 저절로 안 열리고, 마지막 달 뒤에는 받을 달이 없다',
     !auto['2026-03-28T00:00'].open && auto['2026-03-28T00:00'].month === '2026-03' && auto['2026-12-31T00:00'].month === null);

  both('dg_lunch_set_period', { p_month: '2026-07', p_dates: ['2026-07-12', '2026-07-05'], p_close: null });
  both('dg_lunch_set_period', { p_month: '2026-08', p_dates: ['2026-08-16', '2026-08-23'], p_close: '2026-08-12' });
  const cut = sweep('기간 줄임');
  ok('김밥: 두 주만 받기 · 마감일 바꾸기가 그대로 나온다',
     canon(cut['2026-06-28T00:00'].dates) === '["2026-07-05","2026-07-12"]' && cut['2026-06-28T00:00'].class_dates.length === 4);
  ok('김밥: 따로 정한 마감일도 그날 낮 12시에 닫힌다',
     cut['2026-08-12T11:59'].open && cut['2026-08-12T11:59'].month === '2026-08' && !cut['2026-08-12T12:00'].open);
  both('dg_lunch_set_mode', { p_mode: 'open', p_month: '2026-09' });
  const opened = sweep('지금 열기');
  ok('김밥: 지금 열기 — 고른 달만 바로 열리고 마감이 지나면 닫힘으로 돌아간다',
     opened['2026-06-28T00:00'].open && opened['2026-06-28T00:00'].month === '2026-09' && opened['2026-09-05T11:59'].open
     && !opened['2026-09-05T12:00'].open && opened['2026-09-05T12:00'].mode === 'closed' && !opened['2026-09-27T00:00'].open);
  for (const [name, args] of [
    ['dg_lunch_set_mode', { p_mode: 'maybe', p_month: null }],
    ['dg_lunch_set_mode', { p_mode: 'open', p_month: '2027-01' }],
    ['dg_lunch_set_mode', { p_mode: 'open', p_month: '2026-05' }],
    ['dg_lunch_set_period', { p_month: '2027-01', p_dates: ['2027-01-03'], p_close: null }],
    ['dg_lunch_set_period', { p_month: '2026-07', p_dates: [], p_close: null }],
    ['dg_lunch_set_period', { p_month: '2026-07', p_dates: ['2026-07-06'], p_close: null }],
    ['dg_lunch_set_period', { p_month: '2026-07', p_dates: ['2026-07-05'], p_close: '2026-07-06' }],
    ['dg_lunch_set_note', { p_id: null, p_body: '  \n ' }],
    ['dg_lunch_set_note', { p_id: null, p_body: '가'.repeat(1001) }],
    ['dg_lunch_set_note', { p_id: 999, p_body: '없는 메모' }],
  ]) if (both(name, args) !== null) diffs.push(`${name} ${JSON.stringify(args).slice(0, 80)} 을 받아들였다`);
  both('dg_lunch_set_note', { p_id: null, p_body: '계좌 안내\n둘째 줄  \n' });
  both('dg_lunch_set_note', { p_id: null, p_body: "작은따옴표 ' 와 <b>" });
  const notes = both('dg_lunch_set_note', { p_id: null, p_body: '지울 것' });
  // 번호는 DB 가 매긴다 (거절된 시도가 번호를 먹을 수 있다) — 같은 번호였는지는 diffs 가 본다.
  both('dg_lunch_set_note', { p_id: notes[2].id, p_body: null });
  both('dg_lunch_set_note', { p_id: notes[1].id, p_body: '고친 것' });
  both('dg_lunch_set_period', { p_month: '2026-07', p_dates: ['2026-07-05', '2026-07-12', '2026-07-19', '2026-07-26'], p_close: null });
  ok('김밥: 한 달 전체로 되돌리면 정해 둔 기간이 지워진다',
     Number(one(db.sql(`select count(*) from dg_lunch_periods where month = '2026-07'`))) === 0);
  both('dg_lunch_set_period', { p_month: '2026-07', p_dates: ['2026-07-05', '2026-07-12'], p_close: null });
  both('dg_lunch_set_mode', { p_mode: 'auto', p_month: null });
  for (const m of [null, '2026-09', '2026-04', '엉뚱']) both('dg_lunch_admin', { p_month: m });
  // 마감 날 낮 12시 앞뒤 — 관리자 화면의 '마감' 표시와 '지금 열기' 도 같은 시각에 바뀐다
  const atNoon = ['2026-07-04T11:59', '2026-07-04T12:00'].map((t) => {
    setNow(today = t);
    const a = both('dg_lunch_admin', { p_month: '2026-07' }), may = both('dg_lunch_set_mode', { p_mode: 'open', p_month: '2026-07' }) !== null;
    both('dg_lunch_set_mode', { p_mode: 'auto', p_month: null });
    return `${a.window.open} ${a.months.find(x => x.month === '2026-07').over} ${may}`;
  });
  setNow(today = '2026-06-28');
  ok('김밥: 관리자 화면도 낮 12시에 마감으로 바뀌고, 그 뒤에는 그 달을 못 연다', atNoon.join(' | ') === 'true false true | false true false', atNoon.join(' | '));

  // --- 저장 (GAS 가 부르는 것) ---
  const idOf = (n) => one(db.sql(`select id from dg_members where name = '${n}' and cohort_id = 'DG-2026'`));
  const [chief, mate, other] = ['김조장', '이조원', '박다른'].map(idOf);
  const lunchOf = (id) => json(db.sql(`select coalesce(json_agg(session_date order by session_date), '[]') from dg_lunch
      where member_id = '${id}' and session_date between '2026-07-01' and '2026-08-31' and applied`)).join();
  const apply = (people, admin = false, as = svc) => db.sql(
    `select public.dg_lunch_apply('DG-2026', '2026-07', ${lit(JSON.stringify(people))}::jsonb, ${admin})`, { ...as, allowError: true });
  db.sql(`delete from dg_lunch where member_id in ('${chief}', '${mate}');
          insert into dg_lunch (cohort_id, member_id, session_date, applied) values
            ('DG-2026', '${mate}', '2026-07-19', true), ('DG-2026', '${mate}', '2026-08-02', true)`);
  const people = [{ name: '김조장', phone: '1111', dates: ['2026-07-12', '2026-07-05'] },
                  { name: '이 조원', phone: '2222', dates: [] },
                  { name: '없는이', phone: '0000', dates: ['2026-07-05'] },
                  { name: '나간이', phone: '7777', dates: ['2026-07-05'] }];
  const applied = json(apply(people));
  ok('김밥: 저장하면 신청 줄과 김밥 표가 같이 바뀐다 · 명단에 없는 사람은 알려 준다',
     applied.saved === 2 && applied.missing.join() === '없는이0000,나간이7777' && lunchOf(chief) === '2026-07-05,2026-07-12',
     JSON.stringify(applied));
  ok('김밥: 신청을 빼면 그 달만 빠지고 다른 달은 남는다', lunchOf(mate) === '2026-08-02', lunchOf(mate));
  json(apply(people));
  ok('김밥: 두 번 저장해도 줄이 늘지 않는다',
     Number(one(db.sql('select count(*) from dg_lunch_requests'))) === 2 && lunchOf(chief) === '2026-07-05,2026-07-12');
  const bad = apply([{ name: '이조원', phone: '2222', dates: ['2026-07-05'] }, { name: '김조장', phone: '1111', dates: ['2026-08-02'] }]);
  ok('김밥: 그 달 수업일이 아닌 날짜가 섞이면 한 줄도 안 바뀐다', !bad.ok && lunchOf(mate) === '2026-08-02' && lunchOf(chief) === '2026-07-05,2026-07-12');
  json(apply([{ name: '박다른', phone: '3333', dates: ['2026-07-05'] }], true));

  // --- 누가 무엇을 받는가 ---
  const lead = lookup('김조장', '1111').team?.lunch_request;
  lfx.lunchReq.requests = [{ member_id: chief, month: '2026-07', dates: ['2026-07-05', '2026-07-12'] }, { member_id: mate, month: '2026-07', dates: [] }];
  const sorted = (r) => canon({ ...r, saved: [...r.saved].sort((a, b) => (a.member_id < b.member_id ? -1 : 1)) });
  ok('김밥: 조장은 기간 · 메모 · **자기 조** 신청을 받는다 (가짜 서버와 같은 꼴)',
     !!lead && sorted(lead) === sorted(lunchForTeam(lfx, new Set([chief, mate]), today)) && !JSON.stringify(lead).includes(other),
     JSON.stringify(lead));
  const plain = lookup('이조원', '2222');
  ok('김밥: 조장이 아닌 사람에게는 기간도 메모도 안 나간다', plain.team === null && !JSON.stringify(plain).includes('계좌'));
  setNow('2026-07-04T11:59');
  const last = lookup('김조장', '1111').team.lunch_request;
  setNow('2026-07-04T12:00');
  ok('김밥: 마감이 지나면 조장에게도 안 나간다 (11시 59분까지는 나간다)', last?.close_on === '2026-07-04' && lookup('김조장', '1111').team.lunch_request === null
     && !JSON.stringify(lookup('김조장', '1111')).includes('계좌'));
  setNow(today);
  const adm = json(call('dg_lunch_admin', { p_month: '2026-07' }));
  ok('김밥: 관리자는 모든 조의 신청을 받고, 관리자가 넣은 것이 표시된다',
     adm.requests.length === 3 && adm.requests.find(r => r.member_id === other).by_admin === true
     && adm.requests.find(r => r.member_id === chief).by_admin === false && !Number.isNaN(Date.parse(adm.requests[0].saved_at)));
  ok('김밥: 가짜 서버와 진짜 SQL 의 답이 마감 앞뒤로 · 요청마다 같다', diffs.length === 0, diffs.slice(0, 3).join('\n'));

  // --- 권한 ---
  const LUNCH_TABLES = ['dg_lunch_settings', 'dg_lunch_periods', 'dg_lunch_notes', 'dg_lunch_requests'];
  ok('김밥: 표 넷은 anon 도 로그인한 사람도 관리자도 직접 못 읽는다',
     [ANON, GUEST, ADMIN].every(as => LUNCH_TABLES.every(t => /permission denied/.test(db.sql(`select count(*) from ${t}`, { ...as, allowError: true }).err))));
  const TRY = [['dg_lunch_admin', {}], ['dg_lunch_set_mode', { p_mode: 'closed' }],
    ['dg_lunch_set_period', { p_month: '2026-07', p_dates: ['2026-07-05'] }], ['dg_lunch_set_note', { p_body: '몰래' }]];
  ok('김밥: 관리자 함수 넷은 anon · 표시 없는 로그인 · 스스로 적은 표시로는 안 된다',
     [ANON, GUEST, SELF_MADE].every(as => TRY.every(([n, a]) => !call(n, a, as).ok))
     && json(call('dg_lunch_admin', {})).mode === 'auto');
  ok('김밥: 저장 · 창 · 조별 함수는 화면에서 못 부른다 (GAS 만)',
     [ANON, GUEST, ADMIN].every(as => !apply(people, true, as).ok && !call('dg_lunch_window', {}, as).ok
       && !db.sql(`select public.dg_lunch_for_team('DG-2026', 'Y1')`, { ...as, allowError: true }).ok)
     && call('dg_lunch_window', {}, svc).ok);
  // ==========================================================================
  // 온라인 성도의 현장참석 (dg_onsite.sql) — 찾기 · 조장이 받는 것 · 저장
  // ==========================================================================
  {
  db.sql(`insert into dg_members (cohort_id, name, phone, team, team_no, location, role, status) values
    ('DG-2026', '문하늘', '8245', 'O1', 1, '온라인', '조장', 'active'),   ('DG-2026', '홍가람', '5512', 'O1', 2, '온라인', '', 'active'),
    ('DG-2026', '문하늘', '3308', 'O2', 1, '온라인', '', 'active'),       ('DG-2026', '김민수', '1470', 'O2', 2, '온라인', '', 'active'),
    ('DG-2026', '김민수', '9023', 'O2', 3, '온라인', '', 'active'),       ('DG-2026', '김민수', '7001', 'Y2', 8, '칼빈', '', 'active'),
    ('DG-2026', '김민서', '1200', 'O1', 4, ' 온라인 ', '', 'active'),     ('DG-2026', '문하랑', '4545', 'O1', 5, '온라인', '', 'inactive'),
    ('DG-2026', '문하나', '4546', 'Y2', 9, '오프라인', '', 'active')`);
  db.sql(`insert into dg_members (cohort_id, name, phone, team, team_no, location, role, status)
          select 'DG-2026', '은하수' || chr(ascii('가') + g * 28), (3000 + g)::text, 'O' || (g % 3 + 1), 10 + g, '온라인', '', 'active' from generate_series(1, 7) g;
          insert into dg_members (cohort_id, name, phone, team, location, role, status, updated_at)
          values ('DG-2025', '문하준', '4547', 'O1', '온라인', '', 'active', now() - interval '300 days')`);
  const bare = lookup('김조장', '1111');
  ok('현장: SQL 을 돌리기 전에도 조장 조회는 된다 (현장 칸만 없다)', bare.found && bare.team.onsite === null);
  db.sqlFile(S('dg_onsite.sql'));

  const ofx = { members: json(db.sql(`select json_agg(m) from (select id, cohort_id, name, phone, team, team_no, location, role, status from dg_members) m`)),
                onsite: { teams: {}, records: [] } };
  const pid = (n, ph) => ofx.members.find(m => m.name === n && m.phone === ph).id;
  const [sky1, sky2, garam, minsu, seo] = [pid('문하늘', '8245'), pid('문하늘', '3308'), pid('홍가람', '5512'), pid('김민수', '1470'), pid('김민서', '1200')];
  const rec = (member_id, session_date, onsite_team, st) => ({ member_id, session_date, onsite_team, state: st });
  ofx.onsite.teams = { [garam]: 'Y1', [sky2]: 'Y2', [minsu]: 'T5' };
  ofx.onsite.records = [rec(garam, '2026-06-28', 'Y1', 'came'), rec(garam, '2026-07-05', 'Y2', 'came'), rec(garam, '2026-07-12', 'Y1', 'planned'),
                        rec(sky2, '2026-07-05', 'Y1', 'came'), rec(minsu, '2026-07-05', 'T5', 'came')];
  const setOnsite = (list, session = '2026-07-05', as = svc) => db.sql(
    `select public.dg_onsite_apply('DG-2026', '${session}', ${lit(JSON.stringify(list))}::jsonb)`, { ...as, allowError: true });
  const row = (id, status = null) => ({ id, onsite_team: ofx.onsite.teams[id] || '', status,
    records: ofx.onsite.records.filter(r => r.member_id === id).map(({ session_date, onsite_team, state }) => ({ session_date, onsite_team, state })) });
  ok('현장: 저장한다', one(setOnsite([row(garam, 'O'), row(sky2, 'O'), row(minsu)])) === '3');

  const find = (q, who = ['김조장', '1111'], as = ANON, session = '2026-07-05') => {
    const r = db.sql(`select public.dg_onsite_find(${lit(who[0])}, ${lit(who[1])}, ${lit(q)}, '${session}')`, { ...as, allowError: true });
    return r.ok ? json(r) : { error: r.err };
  };
  const clearLog = () => db.sql('delete from dg_lookup_log');
  const wrong = [];
  for (const q of ['문하', '문하늘', '하늘', '김민', '김민수', '김 민 수', '김민수1', '김민수14', '김민수1470', '김민수 9023', '김민수7001', '김민수0000', '은하',
                   '홍가람5512', '홍가람55123', '문하늘3308', '문', '', 'ㅁㅎ', '문ㅎ', '문하ㄴ', '%%', '__', '1470', '5512', '이조원', '문하랑', '문하나', '문하준']) {
    clearLog();
    const real = canon(find(q)), fake = canon(onsiteFind(ofx, { p_name: '김조장', p_phone: '1111', p_query: q, p_session: '2026-07-05' }));
    if (real !== fake) wrong.push(`${q}: ${real} ≠ ${fake}`);
  }
  ok('현장: 이름으로 찾기의 답이 가짜 서버와 같다 (29가지)', wrong.length === 0, wrong.slice(0, 3).join('\n'));
  clearLog();
  const two = find('문하').people;
  ok('현장: 온라인 조가 다른 동명이인은 둘 다 나오고, **뒤 4자리는 안 나간다**',
     two.length === 2 && two.map(p => p.team).join() === 'O1,O2' && two[1].onsite_team === 'Y2' && two[1].week.onsite_team === 'Y1'
     && !/8245|3308|phone/.test(JSON.stringify(two)), JSON.stringify(two));
  const same = find('김민수').people;
  ok('현장: 같은 온라인 조의 동명이인은 한 줄이고 고를 번호가 없다', same.length === 1 && same[0].same === 2 && !same[0].id, JSON.stringify(same));
  ok('현장: 뒤 4자리까지 넣으면 그 한 분', find('김민수1470').people.map(p => p.id).join() === minsu);
  ok('현장: 한 번에 5명까지', find('은하').people.length === 5);
  ok('현장: 온라인 조가 아닌 사람 · 내려간 사람 · 지난 기수는 안 나온다',
     ['이조원', '이조원2222', '김민수7001', '문하랑', '문하나', '문하준'].every(q => find(q).people.length === 0));
  clearLog();
  ok('현장: 조장이 아니면 아무것도 안 준다 (조원 · 틀린 번호 · 조 없는 조장 · 온라인 조의 조장)',
     [['이조원', '2222'], ['김조장', '9999'], ['조없는장', '8888'], ['문하늘', '8245'], ['', '']].every(who => find('문하', who).people?.length === 0));
  clearLog();
  for (let i = 0; i < 29; i++) find('김민수' + (5000 + i));
  const last = find('김민수5029'), blocked = find('김민수1470');
  ok('현장: 번호를 차례로 넣어 보면 조회와 같은 제한에 걸린다 (맞는 번호도 안 받는다)',
     last.people?.length === 0 && blocked.limited === true && !blocked.people, JSON.stringify([last, blocked]));
  ok('현장: 다른 이름은 계속 찾을 수 있다', find('문하').people?.length === 2);
  clearLog();
  for (let i = 0; i < 20; i++) find('문하', ['김조장', '0000'], { ...ANON, headers: { 'x-forwarded-for': '9.9.9.9' } });
  ok('현장: 조장 번호를 차례로 넣어 보는 것도 같은 제한에 걸린다', find('문하', ['김조장', '1111'], { ...ANON, headers: { 'x-forwarded-for': '9.9.9.9' } }).limited === true);
  clearLog();

  // --- 조장이 받는 것 ---
  db.sqlFile(S('dg_lookup.sql'));
  const teamOf = (n, ph) => lookup(n, ph).team?.onsite;
  const fakeTeam = (n, ph) => { const me = ofx.members.find(m => m.id === pid(n, ph)); return onsiteForTeam(ofx, me, ofx.members.filter(m => m.status === 'active' && m.cohort_id === me.cohort_id && m.team === me.team)); };
  const LEADS = [['김조장', '1111'], ['박다른', '3333'], ['정서브', '5551'], ['문하늘', '8245']];
  const off = LEADS.filter(([n, ph]) => canon(teamOf(n, ph)) !== canon(fakeTeam(n, ph)));
  ok('현장: 조장이 받는 것이 가짜 서버와 같다 (현장조 조장 셋 · 온라인 조 조장)', off.length === 0, off.map(([n, ph]) => canon(teamOf(n, ph))).join('\n'));
  ok('현장: 우리 조로 오는 분과 온 적이 있는 분만 간다 · 남의 조로 간 분은 안 간다',
     teamOf('김조장', '1111').guests.map(g => g.id).sort().join() === [garam, sky2].sort().join() && !JSON.stringify(teamOf('김조장', '1111')).includes(minsu));
  ok('현장: 온라인 조의 조장은 더할 수 없고, 자기 조원이 어디로 갔는지 본다',
     teamOf('문하늘', '8245').can_add === false && teamOf('문하늘', '8245').guests.length === 0 && teamOf('문하늘', '8245').own.length === 3);
  ok('현장: 조원에게는 안 나간다', lookup('홍가람', '5512').team === null && !JSON.stringify(lookup('홍가람', '5512')).includes('onsite'));

  // --- 저장 ---
  const att = (id, d = '2026-07-05') => one(db.sql(`select coalesce((select status from dg_attendance where member_id = '${id}' and session_date = '${d}'), '없음')`));
  ok('현장: 출석 칸은 준 것만 바뀐다', att(garam) === 'O' && att(sky2) === 'O' && att(minsu) === '없음', [att(garam), att(sky2), att(minsu)].join());
  const all = () => one(db.sql(`select (select count(*) from dg_onsite_members) || '·' || (select count(*) from dg_onsite)`));
  setOnsite([row(garam, 'O'), row(sky2, 'O'), row(minsu)]);
  ok('현장: 두 번 저장해도 같다', all() === '3·5', all());
  setOnsite([{ id: garam, onsite_team: '', status: '', records: [row(garam).records[0]] }]);
  ok('현장: 그 사람의 기록을 시트에 적힌 그대로 맞춘다 (빠진 것은 지우고, 다른 사람은 그대로)',
     all() === '2·3' && att(garam) === '없음' && att(sky2) === 'O', `${all()} ${att(garam)}`);
  const half = setOnsite([{ ...row(sky2), onsite_team: 'Y9' }, { id: '00000000-0000-0000-0000-000000000000', onsite_team: 'Y1', records: [] }]);
  ok('현장: 하나라도 명단에 없으면 한 줄도 안 바뀐다', !half.ok && one(db.sql(`select onsite_team from dg_onsite_members where member_id = '${sky2}'`)) === 'Y2');
  ok('현장: 모르는 상태는 안 들어간다', !setOnsite([{ id: seo, onsite_team: 'Y1', records: [{ session_date: '2026-07-05', onsite_team: 'Y1', state: 'maybe' }] }]).ok);

  // --- 권한 ---
  const OT = ['dg_onsite_members', 'dg_onsite'];
  ok('현장: 표 둘은 관리자만 읽는다 (anon 거절 · 로그인만 한 사람은 0줄)',
     OT.every(t => /permission denied/.test(db.sql(`select count(*) from ${t}`, { ...ANON, allowError: true }).err)
       && [GUEST, SELF_MADE].every(as => one(db.sql(`select count(*) from ${t}`, as)) === '0') && Number(one(db.sql(`select count(*) from ${t}`, ADMIN))) > 0));
  ok('현장: 관리자도 화면에서 표를 고치지 못하고, 저장 함수는 GAS 만 부른다',
     OT.every(t => !db.sql(`delete from ${t}`, { ...ADMIN, allowError: true }).ok)
     && [ANON, GUEST, ADMIN].every(as => !setOnsite([row(seo)], '2026-07-05', as).ok
       && !db.sql(`select public.dg_onsite_for_team('DG-2026', 'Y1', '')`, { ...as, allowError: true }).ok));
  ok('현장: 다시 실행해도 기록이 남는다', db.sqlFile(S('dg_onsite.sql'), { allowError: true }).ok && all() === '2·3');
  }

  // 함수 안에서도 다시 막지만, 부를 수 있는 것 자체가 이것뿐이어야 한다. 새 함수를 만들고 권한 걷기를 빠뜨리면 여기서 걸린다.
  const callable = (role) => db.sql(`select p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'dg\\_%'
    and p.prorettype <> 'trigger'::regtype and has_function_privilege('${role}', p.oid, 'execute') order by 1`).rows.join();
  ok('로그인하지 않은 사람이 부를 수 있는 함수는 조회 · 온라인 성도 찾기와 판정 둘뿐이다',
     callable('anon') === 'dg_is_admin,dg_is_tutor_role,dg_lookup,dg_onsite_find', callable('anon'));
  ok('로그인한 사람이 더 부를 수 있는 것은 관리자 함수뿐이다 (안에서 관리자인지 다시 본다)',
     callable('authenticated') === 'dg_admin_member_extras,dg_is_admin,dg_is_tutor_role,dg_lookup,dg_lunch_admin,dg_lunch_set_mode,dg_lunch_set_note,dg_lunch_set_period,dg_onsite_find', callable('authenticated'));
  ok('김밥: 다시 실행해도 설정 · 메모 · 신청이 남는다',
     db.sqlFile(S('dg_lunch_request.sql'), { allowError: true }).ok && db.sqlFile(S('dg_lookup.sql'), { allowError: true }).ok
     && one(db.sql(`select (select mode from dg_lunch_settings) || (select count(*) from dg_lunch_notes) || (select count(*) from dg_lunch_requests)`)) === 'auto23');

  // ==========================================================================
  // 기수 마무리 백업 (dg_archive.sql) — 연락처 · 생년월일이 든다. 관리자만 읽는다.
  // ==========================================================================
  db.sqlFile(S('dg_archive.sql'));
  const run = one(db.sql(`insert into dg_archive_runs (cohort_id) values ('DG-2026') returning id`, svc)).split('\n')[0].trim();
  db.sql(`insert into dg_archive (run_id, tab, row_no, cells, notes) values
            ('${run}', 'DG신청', 1, '["타임스탬프","ID"]', null),
            ('${run}', 'DG신청', 7, '["2026-03-01","이조원2222",1,true]', '[[2,"노트"]]')`, svc);
  const ARCH = ['dg_archive_runs', 'dg_archive'];
  ok('백업: 동기화 열쇠(service_role)로 담고 다시 읽는다',
     json({ out: one(db.sql(`select json_agg(cells order by row_no) from dg_archive where run_id = '${run}'`, svc)) })[1].length === 4);
  ok('백업: anon 은 두 표 다 못 읽는다', ARCH.every(t => !read(t, ANON).ok));
  ok('백업: 로그인만 한 사람에게는 한 줄도 안 보인다',
     ARCH.every(t => Number(one(db.sql(`select count(*) from ${t}`, { role: 'authenticated', claims: { app_metadata: {} } }))) === 0));
  ok('백업: 관리자는 읽는다',
     Number(one(db.sql('select count(*) from dg_archive', ADMIN))) === 2 && Number(one(db.sql('select count(*) from dg_archive_runs', ADMIN))) === 1);
  ok('백업: 관리자도 화면에서 고치거나 지우지 못한다',
     !db.sql('delete from dg_archive', { ...ADMIN, allowError: true }).ok
     && !db.sql(`update dg_archive_runs set cohort_id = 'x'`, { ...ADMIN, allowError: true }).ok);
  db.sql(`delete from dg_members where cohort_id = 'DG-2026'`);
  ok('백업: 명단이 통째로 지워져도 남고, SQL 을 다시 실행해도 남는다',
     db.sqlFile(S('dg_archive.sql'), { allowError: true }).ok
     && Number(one(db.sql('select count(*) from dg_archive', svc))) === 2);

  // ==========================================================================
  // 출석부 메모 (dg_print_memo.sql) — 관리자만, 함수로만
  // ==========================================================================
  {
  const memoSql = db.sqlFile(S('dg_print_memo.sql'));
  ok('메모: SQL 이 돌고 확인 줄에 anon · 관리자 모두 false', /dg_print_memos\|f\|f\|0/.test(memoSql.out), memoSql.out.trim().split('\n').pop());

  ok('메모: 로그인하지 않은 사람이 부를 수 있는 함수는 늘지 않고, 로그인한 사람은 메모 함수 셋만 는다',
     callable('anon') === 'dg_is_admin,dg_is_tutor_role,dg_lookup,dg_onsite_find'
     && callable('authenticated').split(',').filter(f => f.includes('print')).join() === 'dg_print_memo_add,dg_print_memo_edit,dg_print_memos', callable('authenticated'));

  // 화면이 부르는 것과 같은 모양(JSON 인자)으로 부른다. 가짜 서버에도 똑같이 보내 답을 견준다.
  const fakeRows = [], memoDiffs = [];
  const J = (v) => `${lit(JSON.stringify(v))}::jsonb`;
  const memo = (name, a, as = ADMIN) => {
    const sql = name === 'dg_print_memos' ? `select public.dg_print_memos(${lit(a.p_cohort)})`
      : name === 'dg_print_memo_add' ? `select public.dg_print_memo_add(${lit(a.p_cohort)}, ${J(a.p_items)})`
      : `select public.dg_print_memo_edit(p_cohort => ${lit(a.p_cohort)}, p_id => ${lit(a.p_id)}`
        + (a.p_text == null ? '' : `, p_text => ${lit(a.p_text)}, p_place => ${lit(a.p_place)}, p_teams => array[${a.p_teams.map(lit).join(',')}]::text[]`) + ')';
    const r = db.sql(sql, { ...as, allowError: true });
    if (as !== ADMIN) return r;
    let fake, real = r.ok ? json(r) : (r.err.match(/ERROR:\s*(.*)/) || [])[1];
    try { fake = printMemoRpc(fakeRows, name, a); } catch (err) { fake = err.message; }
    // jsonb 는 열쇠 차례를 바꾼다 — 차례를 맞춰 견준다
    const norm = (v) => typeof v === 'string' ? v : JSON.stringify(v.map(m => [m.id, m.date, m.text, m.place, m.teams]));
    if (norm(real) !== norm(fake)) memoDiffs.push(`${name} ${JSON.stringify(a)}\n  진짜 ${norm(real)}\n  가짜 ${norm(fake)}`);
    return r.ok ? real : { error: real };
  };
  const C = { p_cohort: 'DG-2026' };
  const W1 = '2026-12-27', W2 = '2027-01-03';
  const item = (id, date, text, teams, place = 'note') => ({ id, date, text, place, teams });
  const addMemos = (...items) => memo('dg_print_memo_add', { ...C, p_items: items });
  const editMemo = (id, text, place, teams) => memo('dg_print_memo_edit', { ...C, p_id: id, p_text: text, p_place: place, p_teams: teams });

  ok('메모: 처음에는 빈 목록', JSON.stringify(memo('dg_print_memos', C)) === '[]');
  const a1 = addMemos(item('m1', W1, '김밥 신청 받아 주세요\n- 다음 주까지', ['Y1', 'Y2']), item('m2', W1, "조장님 '전달' 사항", ['Y2'], 'leader'));
  ok('메모: 여러 개를 한 번에 · 줄바꿈과 따옴표 그대로 · 넣은 차례', a1.length === 2 && a1[0].text === '김밥 신청 받아 주세요\n- 다음 주까지'
     && a1[1].text === "조장님 '전달' 사항" && a1[1].place === 'leader' && a1[0].date === W1, JSON.stringify(a1));
  const a2 = addMemos(item('m3', W1, '  김밥 신청 받아 주세요\n- 다음 주까지\n', ['Y2', 'T3']));
  ok('메모: 같은 주차 · 같은 글 · 같은 곳이면 조만 더한다', a2.length === 2 && a2[0].teams.join() === 'Y1,Y2,T3', JSON.stringify(a2[0]));
  ok('메모: 같은 글이라도 넣을 곳이나 주차가 다르면 따로', addMemos(item('m4', W1, "조장님 '전달' 사항", ['Y2']), item('m5', W2, "조장님 '전달' 사항", ['Y2'], 'leader')).length === 4);
  ok('메모: 답을 못 받아 다시 보내도 두 개가 되지 않는다 (id 가 같다)',
     addMemos(item('m5', W2, '그사이 고친 글', ['Y9'])).find(m => m.id === 'm5').text === "조장님 '전달' 사항");
  const e1 = editMemo('m1', '고친 글', 'leader', ['T3', 'Y1', 'Y1', ' ']);
  ok('메모: 고치면 글 · 곳 · 조가 바뀌고 차례는 그대로', e1[0].id === 'm1' && e1[0].text === '고친 글' && e1[0].place === 'leader' && e1[0].teams.join() === 'T3,Y1', JSON.stringify(e1[0]));
  const gone = memo('dg_print_memo_edit', { ...C, p_id: 'm2', p_text: null });
  ok('메모: 지우기 · 이미 지운 것을 또 지워도 괜찮다', !gone.some(m => m.id === 'm2') && gone.length === 3 && memo('dg_print_memo_edit', { ...C, p_id: 'm2', p_text: null }).length === 3);
  ok('메모: 다른 기기에서 지운 메모는 고쳐도 되살아나지 않고 까닭을 알린다',
     /이미 지운 메모/.test(editMemo('m2', '되살리기', 'note', ['Y1']).error) && !memo('dg_print_memos', C).some(m => m.id === 'm2'));
  ok('메모: 빈 글 · 조 없음 · 300자 넘음 · 주차 없음은 거절', /빈 메모/.test(addMemos(item('x', W1, ' \n ', ['Y1'])).error)
     && /조가 없습니다/.test(addMemos(item('x', W1, '글', [' '])).error) && /300자/.test(addMemos(item('x', W1, '가'.repeat(301), ['Y1'])).error)
     && /주차가 없는/.test(addMemos(item('x', null, '글', ['Y1'])).error) && /300자/.test(editMemo('m1', '가'.repeat(301), 'note', ['Y1']).error)
     && /조가 없습니다/.test(editMemo('m1', '글', 'note', []).error) && Array.isArray(addMemos(item('full', W2, '가'.repeat(300), ['Y1']))));
  ok('메모: 여럿 가운데 하나가 틀리면 아무것도 안 들어간다',
     !!addMemos(item('ok1', W2, '맞는 글', ['Y1']), item('bad', W2, '', ['Y1'])).error && !memo('dg_print_memos', C).some(m => m.id === 'ok1'));

  const before = JSON.stringify(memo('dg_print_memos', C));
  const other27 = memo('dg_print_memo_add', { p_cohort: 'DG-2027', p_items: [item('m1', '2027-02-07', '새 기수 글', ['Y1'])] });
  ok('메모: 기수끼리 섞이지 않는다 (같은 id 라도)', other27.length === 1 && other27[0].text === '새 기수 글' && JSON.stringify(memo('dg_print_memos', C)) === before
     && memo('dg_print_memo_edit', { p_cohort: 'DG-2027', p_id: 'm5', p_text: null }).length === 1 && JSON.stringify(memo('dg_print_memos', C)) === before);

  ok('메모: 표는 anon 도 로그인한 사람도 관리자도 직접 못 읽고 못 쓴다', [ANON, GUEST, ADMIN].every(as =>
     /permission denied/.test(db.sql('select count(*) from dg_print_memos', { ...as, allowError: true }).err)
     && /permission denied/.test(db.sql(`delete from dg_print_memos`, { ...as, allowError: true }).err)));
  ok('메모: 함수 셋은 anon · 표시 없는 로그인 · 스스로 적은 표시로는 안 된다', [ANON, GUEST, SELF_MADE].every(as =>
     !memo('dg_print_memos', C, as).ok && !memo('dg_print_memo_add', { ...C, p_items: [item('h', W1, '몰래', ['Y1'])] }, as).ok
     && !memo('dg_print_memo_edit', { ...C, p_id: 'm1', p_text: null }, as).ok) && JSON.stringify(memo('dg_print_memos', C)) === before);
  ok('메모: 안에서만 쓰는 함수는 관리자도 바로 못 부른다', [ANON, GUEST, ADMIN].every(as =>
     /permission denied/.test(db.sql(`select public.dg_print_memo_list('DG-2026')`, { ...as, allowError: true }).err)));
  ok('메모: SQL 을 다시 실행해도 적어 둔 메모와 잠금이 남는다', db.sqlFile(S('dg_print_memo.sql'), { allowError: true }).ok
     && JSON.stringify(memo('dg_print_memos', C)) === before && !memo('dg_print_memos', C, ANON).ok
     && /permission denied/.test(db.sql('select count(*) from dg_print_memos', { ...ANON, allowError: true }).err));
  ok('메모: 가짜 서버와 진짜 SQL 의 답이 요청마다 같다', memoDiffs.length === 0, memoDiffs.slice(0, 3).join('\n'));
  }
} finally {
  db.stop();
}

done();
