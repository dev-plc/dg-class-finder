// 시트(GAS) → Supabase 동기화. GitHub Actions 에서 돈다.
//
// 사용법
//   node scripts/sync-sheet-to-db.mjs --dry-run     쓰기 없이 확인만
//   node scripts/sync-sheet-to-db.mjs               실제 반영
//   node scripts/sync-sheet-to-db.mjs --cohort=DG-2026
//
// 환경변수: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GAS_API_URL
//           GAS_READ_KEY (선택) — GAS 의 읽기 열쇠. 스크립트 속성 DG_READ_KEY 와 같은 값
//
// 대체로 upsert 만 한다. 시트에서 지운 행은 DB 에 남는다.
// 인원은 지우지 않고 status='inactive' 로 내린다 — 이력을 잃지 않으려는 것.
//
// 김밥은 예외로 지운다. 신청을 취소했는데 계속 세면 그만큼 더 시키게 된다.
// 지금 명단에 있는 사람의 것만 지운다 (내려간 사람 이력은 그대로 둔다).

import { createClient } from '@supabase/supabase-js';

import { normId, peopleList, classifyUnknownIds } from './sync-report.mjs';

const args = process.argv.slice(2);
const getArg = (name) => {
  const hit = args.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : null;
};

const DRY_RUN = args.includes('--dry-run');
// 안전장치를 넘긴다. 시트에서 정말 여러 회차를 한꺼번에 비웠을 때만 쓴다.
const ALLOW_PURGE = args.includes('--allow-purge');
const COHORT_ARG = (getArg('cohort') || process.env.COHORT_ID || '').trim();

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const GAS_API_URL = process.env.GAS_API_URL;

for (const [k, v] of Object.entries({ SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY, GAS_API_URL })) {
  if (!v) {
    console.log(`❌ 환경변수 ${k} 가 없습니다.`);
    process.exit(1);
  }
}

// URL 은 로그에 그대로 남기지 않는다 (배포 ID 가 드러난다).
const maskGas = (url) => String(url).replace(/\/s\/[^/]+\//, '/s/***/');

// 읽기 열쇠 (GAS v33~). GAS 의 doGet 은 주소만 알면 명단을 통째로 주던 것이라,
// 스크립트 속성 DG_READ_KEY 가 있으면 ?key= 가 같을 때만 읽어 준다.
// 없으면 안 보낸다 — GAS 쪽 속성이 없는 동안은 그래도 읽힌다 (켜는 순서를 강제하지 않는다).
//
// ⚠️ **값을 로그에 찍지 않는다.** Actions 로그는 공개다. 보냈는지 여부만 말한다.
const GAS_READ_KEY = (process.env.GAS_READ_KEY || '').trim();
const gasReadUrl = () => `${GAS_API_URL}?t=${Date.now()}`
  + (GAS_READ_KEY ? `&key=${encodeURIComponent(GAS_READ_KEY)}` : '');
// 오류 문구에 주소가 섞여 나와도 열쇠는 가린다.
const scrubKey = (text) => {
  let out = String(text);
  if (!GAS_READ_KEY) return out;
  for (const k of [GAS_READ_KEY, encodeURIComponent(GAS_READ_KEY)]) out = out.split(k).join('***');
  return out;
};

const sb = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
});

const trim = (v) => (v == null ? '' : String(v).trim());

const toInt = (v) => {
  const n = parseInt(String(v ?? '').replace(/[^0-9-]/g, ''), 10);
  return Number.isFinite(n) ? n : null;
};

console.log(`🔧 mode: ${DRY_RUN ? 'DRY RUN (쓰기 없음)' : 'LIVE'}`);
console.log(`🔗 GAS:  ${maskGas(GAS_API_URL)}`);
console.log(`🔑 읽기 열쇠: ${GAS_READ_KEY ? '보냄' : '없음'}\n`);

// ---------------------------------------------------------------- 시트 읽기
//
// 한 번 실패하면 그날 동기화가 통째로 날아간다. 매일 도는 일이라 그 하루가
// 그대로 옛 데이터로 남는다.
//
// GAS 의 /exec 는 googleusercontent 로 한 번 넘긴 뒤 응답한다. 그 사이에
// 배포를 새 버전으로 올리는 중이거나 구글 쪽이 잠깐 밀리면 404 가 온다 —
// 같은 URL 로 1분 뒤 부르면 멀쩡하다. 그래서 몇 번 다시 해 본다.
//
// URL 이 정말 틀린 경우(‌/dev 로 끝난다든지)는 몇 번을 해도 404 다. 그때만
// 고칠 곳을 안내한다.
//
// **답이 늦는 것은 따로 센다.** 시트가 무거워(IMPORTRANGE 4만 개) 여는 데 7초 ~ 5분 넘게 걸린다
// (2026-12, 30번: 절반이 1분 안쪽, 열에 하나는 4분 가까이, 5분을 넘긴 것이 두 번).
// 예전에는 요청이 5분에 끊기고(Node fetch 의 기본값) 다시 부른 것도 5분째 기다리다, 워크플로의
// 10분 한도에 통째로 잘렸다 (2026-12-28). 그래서
//   · 한 번에 4분 50초까지 기다린다. 5분을 넘겨 기다리면 Node 가 먼저 끊고 까닭을 안 알려 준다
//   · 늦어서 끊은 것은 세 번까지. 끊어도 GAS 는 서버에서 끝까지 돌므로 다시 부르면 금방 오기도
//     한다 (2026-12-26 — 5분에 끊기고 다시 불러 46초). 그 틈을 주려고 30초 쉰다. 짧게 끊고
//     자꾸 부르면 느린 실행이 겹쳐 쌓일 뿐이다 (classfinder 가 90초로 해 보고 되돌렸다)
//   · 다 합쳐 15분 30초다. 워크플로의 timeout-minutes 는 이보다 넉넉해야 한다
//     (tests/verify-sync-retry.mjs 가 견준다)
const RETRY_WAITS_MS = [3000, 10000, 30000];
const SHEET_TRY_MS = 290000;
const SLOW_TRIES = 3;
const SLOW_WAIT_MS = 30000;
// 검증이 15분을 기다릴 수는 없다. 시험할 때만 env 로 줄인다.
const TIME_SCALE = Number(process.env.SYNC_TIME_SCALE) || 1;
const tryMs = SHEET_TRY_MS * TIME_SCALE;

/** 시트를 읽는다. 못 읽으면 { gas: null, slow: 늦어서 끊은 횟수, tries: 부른 횟수 } */
async function readSheet() {
  let slow = 0;
  for (let attempt = 0; ; attempt++) {
    const label = attempt ? ` (${attempt + 1}번째 시도)` : '';
    const from = Date.now();
    let late = false;
    try {
      // 끊는 시간은 본문을 다 받을 때까지다. 머리만 오고 매달리는 것도 막는다.
      const res = await fetch(gasReadUrl(), { redirect: 'follow', signal: AbortSignal.timeout(tryMs) });
      if (res.ok) {
        const gas = await res.json();
        if (attempt) console.log(`   다시 시도해서 받았습니다${label}.`);
        console.log(`   시트 응답 ${Math.round((Date.now() - from) / 1000)}초`);
        return { gas, slow, tries: attempt + 1 };
      }
      console.log(`   ⚠️ GAS 응답 ${res.status}${label}`);
    } catch (err) {
      late = err?.name === 'TimeoutError';
      console.log(late
        ? `   ⚠️ 시트가 ${SHEET_TRY_MS / 1000}초 안에 답하지 않아 끊었습니다${label}`
        : `   ⚠️ GAS 요청 실패${label}: ${scrubKey(err.message)}`);
    }

    if (late) slow++;
    const wait = late ? SLOW_WAIT_MS : RETRY_WAITS_MS[attempt];
    if (slow >= SLOW_TRIES || attempt >= RETRY_WAITS_MS.length) return { gas: null, slow, tries: attempt + 1 };
    console.log(`   ${wait / 1000}초 뒤 다시 시도합니다.`);
    await new Promise(r => setTimeout(r, wait * TIME_SCALE));
  }
}

console.log('▶ 시트 읽기');
const { gas, slow, tries } = await readSheet();
if (!gas) {
  console.log(`❌ GAS 를 ${tries}번 불렀지만 모두 실패했습니다.`);
  if (slow) {
    // 주소가 틀린 것이 아니다. 시트가 무거워 늦는 것이라 고칠 곳이 다르다.
    console.log(`   그중 ${slow}번은 시트가 너무 늦게 열려 끊은 것입니다. DB 는 건드리지 않았고, 앱에는 지난번 자료가 그대로 있습니다.`);
    console.log('   지난 주차 탭에 남은 IMPORTRANGE 수식이 많으면 늦어집니다.');
    console.log('   출석부(DB) 시트의 "점검 (읽기만)" 메뉴가 탭마다 몇 개인지 보여 줍니다.');
    process.exit(1);
  }
  console.log('   URL 이 /exec 로 끝나는지 확인하세요. /dev 는 본인만 접근할 수 있어 Actions 에서 404 입니다.');
  console.log('   배포를 새로 만들면 URL 이 바뀝니다. "배포 관리 → ✏️ → 새 버전" 으로 올리면 URL 이 유지됩니다.');
  console.log('   방금 재배포했다면 잠시 뒤 워크플로를 다시 돌려 보세요 (배포 중에는 404 가 납니다).');
  process.exit(1);
}
if (!gas.success) {
  console.log(`❌ GAS 오류: ${scrubKey(gas.message)}`);
  // 읽기 열쇠가 안 맞는다 (GAS v33~). 시트를 못 읽었으니 DB 는 건드리지 않고 멈춘다.
  if (gas.code === 'read-key') {
    console.log(`   GAS 가 읽기 열쇠를 요구하는데, 이 실행은 열쇠를 ${GAS_READ_KEY ? '보냈지만 값이 다릅니다' : '보내지 않았습니다'}.`);
    console.log('   GitHub Secret GAS_READ_KEY 와 GAS 스크립트 속성 DG_READ_KEY 가 같은 값인지 확인하세요.');
    console.log('   (GAS 쪽은 dev 계정 독립 프로젝트 → 프로젝트 설정 → 스크립트 속성. 재배포는 필요 없습니다)');
  }
  process.exit(1);
}

const rows = gas.data || [];
console.log(`   인원 ${rows.length}명`);
console.log(`   locationMap ${Object.keys(gas.locationMap || {}).length}건`);
console.log(`   teamLinkMap ${Object.keys(gas.teamLinkMap || {}).length}건`);

// ------------------------------------------------------------ 대상(기수) 결정
//
// 시트가 스스로 어느 대상인지 밝히게 하고, 지정값과 다르면 아무것도 쓰지 않는다.
// 엉뚱한 대상에 명단을 밀어넣으면 기존 인원이 통째로 inactive 가 된다.
const sheetCohort = trim(gas.cohortHint);

if (COHORT_ARG && sheetCohort && COHORT_ARG !== sheetCohort) {
  console.log(`❌ 시트는 '${sheetCohort}' 인데 '${COHORT_ARG}' 로 동기화하려 합니다. 중단합니다.`);
  console.log(`   그대로 진행하면 '${sheetCohort}' 명단이 '${COHORT_ARG}' 로 들어가고,`);
  console.log(`   '${COHORT_ARG}' 의 기존 인원은 전부 inactive 가 됩니다.`);
  console.log(`   시트대로 넣으려면 대상을 비우거나 '${sheetCohort}' 로 지정하세요.`);
  process.exit(1);
}

let COHORT_ID = COHORT_ARG || sheetCohort;
if (!COHORT_ID) {
  console.log('❌ 대상을 정할 수 없습니다.');
  console.log('   시트 상단(윗 6행 안)에 \'DG-2026\' 같은 표식을 적고 GAS 가 cohortHint 로 반환하게 하거나,');
  console.log('   워크플로 입력에서 대상을 직접 지정하세요.');
  console.log('   (표식 없이 진행하면 엉뚱한 대상을 덮어쓰는 사고를 막을 수 없습니다.)');
  process.exit(1);
}
console.log(`🏷️  대상: ${COHORT_ID}${sheetCohort ? ' (시트 표식)' : ' (직접 지정)'}\n`);

// ---------------------------------------------------------------- 인원 정리
const members = [];
const skipped = [];
const seen = new Set();

for (const r of rows) {
  const name = trim(r.name);
  const phone = trim(r.phone);

  if (!name) {
    skipped.push(`(이름없음, id='${trim(r.id)}')`);
    continue;
  }

  const key = `${name}|${phone}`;
  if (seen.has(key)) {
    skipped.push(`${name}${phone} (중복)`);
    continue;
  }
  seen.add(key);

  members.push({
    _id: `${name}${phone}`,
    cohort_id: COHORT_ID,
    name,
    // null 로 두면 unique (cohort_id, name, phone) 가 걸리지 않아
    // 동기화할 때마다 같은 사람의 새 행이 쌓인다.
    phone,
    team: trim(r.team),
    team_no: toInt(r['no.'] ?? r.team_no),
    // 시트에서 몇 번째 줄인가. 명단 차례를 시트와 똑같이 맞추는 데 쓴다.
    // GAS v26 부터 온다. 없으면 null 이고, 그때는 team_no 로 정렬한다.
    sheet_row: toInt(r.sheetRow),
    // 담당교역자 (GAS v27 부터). 결석 현황을 교역자별로 가르는 데 쓴다.
    pastor: trim(r.pastor),
    location: trim(r.location),
    role: trim(r.role),
    age: toInt(r.age),
    lunch: trim(r.lunch),
    status: 'active',
  });
}

console.log(`▶ 인원 ${members.length}명 정리`);
if (skipped.length) {
  console.log(`   ⚠️ 건너뜀 ${skipped.length}명 ${peopleList(skipped)}`);
}

// **명단이 비었으면 아무것도 쓰지 않는다.** 이대로 가면 기존 인원이 전부 inactive 가 되고
// 김밥이 지워진다. 표식(A1)을 둔 채 시트를 비웠거나, 명단 탭을 못 읽은 것이다.
if (!members.length) {
  console.log(`❌ 시트의 명단이 비어 있습니다. '${COHORT_ID}' 의 DB 를 건드리지 않고 멈춥니다.`);
  console.log('   기수를 바꾸다 멈춘 것이라면, 시트 메뉴 \'새 기수 준비 → 3. 기수 바꾸기\' 를 한 번 더 눌러 끝내세요.');
  process.exit(1);
}

// ID 열은 '이름 + 전화 뒷4자리' 여야 한다. 여기에 역할이나 메모가 섞이면
// 건너뛰지 않고 조용히 잘못 쪼개진다 ('이민재6550 서브튜터' → phone='터').
// 그대로 넣으면 아무도 조회되지 않으므로 반영 전에 잡는다.
const badPhone = members.filter(m => !/^\d{4}$/.test(m.phone));
if (badPhone.length) {
  console.log(`   ⚠️ 전화 4자리가 아닌 ${badPhone.length}명 ` +
              peopleList(badPhone.map(m => `${m.name}[${m.phone}]`)));
  console.log('      ID 열에 역할·메모가 섞이면 이름/전화가 어긋납니다. 시트를 고친 뒤 다시 돌리세요.');
}

const noTeam = members.filter(m => !m.team);
if (noTeam.length) {
  console.log(`   ⚠️ 조 없음 ${noTeam.length}명 ` +
              peopleList(noTeam.map(m => `${m.name}${m.phone}`)));
}

// ------------------------------------------------------------------ 위치·링크
const locations = Object.entries(gas.locationMap || {})
  .filter(([loc]) => trim(loc) && !loc.endsWith('링크'))
  .map(([loc, url]) => ({
    location: trim(loc),
    image_url: trim(url),
    detail_url: trim((gas.locationMap || {})[`${loc}링크`]) || null,
  }));

const teamLinks = Object.entries(gas.teamLinkMap || {})
  .filter(([team]) => trim(team))
  .map(([team, url]) => ({
    cohort_id: COHORT_ID,
    team: trim(team),
    chat_url: trim(url),
  }));

console.log(`▶ 위치 ${locations.length}건 · 안내방 ${teamLinks.length}건`);

// -------------------------------------------------------------------- 출석
//
// GAS 가 회차별 출석을 주면 전부, 오늘치만 주면 오늘 것만 반영한다.
// 어느 쪽도 없으면 출석은 건너뛴다 (조회 기능에는 지장 없다).
const MMDD = /^(\d{1,2})\/(\d{1,2})$/;

// 'MM/DD' → 'YYYY-MM-DD'. Date 로 파싱하기 전에 형태를 먼저 확인한다
// (형태를 안 보고 new Date(값).toISOString() 을 부르면 RangeError 로 죽는다).
function toISODate(mmdd, year) {
  const m = String(mmdd || '').trim().match(MMDD);
  if (!m) return null;
  const mm = String(m[1]).padStart(2, '0');
  const dd = String(m[2]).padStart(2, '0');
  const iso = `${year}-${mm}-${dd}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

// 회차마다 연도를 붙인다.
//
// 시트 헤더에는 MM/DD 뿐이라 연도가 없다. 전부 같은 해로 찍으면 11월에 시작해
// 1월에 끝나는 학기가 뒤집힌다 (01/25 가 11/02 보다 앞서고, 11·12월이 미래가 된다).
// 열 순서를 시간순으로 보고, 달이 작아지는 지점에서 해가 바뀐 것으로 본다.
function buildSessionDates(keys, startYear) {
  const out = new Map();
  let year = startYear;
  let prevMonth = null;
  for (const key of keys) {
    const m = String(key || '').trim().match(MMDD);
    if (!m) continue;
    const month = parseInt(m[1], 10);
    const day = parseInt(m[2], 10);
    if (prevMonth !== null && month < prevMonth) year++;   // 12 → 01
    prevMonth = month;
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    // 형태를 확인하고 쓴다. 안 보고 Date 로 넘기면 엉뚱한 값에서 죽는다.
    if (!Number.isNaN(Date.parse(iso))) out.set(key, iso);
  }
  return out;
}

const START_YEAR = toInt(getArg('start-year')) || toInt(process.env.START_YEAR)
  || new Date().getFullYear();
const attendanceBySheetId = [];
const sessionRows = [];   // dg_sessions 에 넣을 회차 목록

// 정리 단계가 '시트가 아는 회차' 로 쓰는 목록.
//
// ⚠️ sessionRows 로 대신하면 안 된다. 그건 gas.sessions 갈래에서만 채워져서,
//    옛 갈래(sessionDates·todayKey)로 물러나면 목록이 비고 정리가 **오류도
//    로그도 없이** 통째로 건너뛴다. 비어 있는 것은 '지울 게 없다' 와 구별되지
//    않으므로 아무도 눈치채지 못한다.
let sheetSessionDates = [];

if (Array.isArray(gas.sessions) && gas.sessions.length) {
  // GAS v19+ — 연도까지 확정된 회차를 준다. 여기서 추측하지 않는다.
  // 판단이 두 곳에 있으면 반드시 갈라지므로 GAS 한 곳으로 모았다.
  const isoList = gas.sessions.map(s => s.date);
  sheetSessionDates = isoList;
  console.log(`▶ 회차 ${isoList.length}개: ${isoList[0]} ~ ${isoList[isoList.length - 1]} (GAS 확정)`);

  for (const s of gas.sessions) {
    sessionRows.push({
      cohort_id: COHORT_ID,
      session_date: s.date,
      label: trim(s.key),
      // 시트 날짜 헤더 윗줄의 강의명. 없으면 빈 값이다.
      name: trim(s.label) || null,
    });
  }
  const named = sessionRows.filter(s => s.name).length;
  const fromSheet = gas.sessionNamesFromSheet;
  if (fromSheet) {
    console.log(`   회차 이름 ${named}/${sessionRows.length}개 — 시트 날짜 헤더 윗줄에서 읽음`);
  } else {
    // 이 시트에는 '자유교제' 처럼 강의가 아닌 주가 섞여 있다. 순번으로 매기면
    // 그 뒤 회차가 통째로 한 칸씩 밀리고, 과제가 엉뚱한 회차에 붙는다.
    console.log(`   ⚠️ 회차 이름을 순서대로 매겼습니다 ('1강'…${named}개).`);
    console.log('      강의가 아닌 주(자유교제 등)가 날짜 열에 섞여 있으면 번호가 밀려');
    console.log('      과제가 엉뚱한 회차에 붙습니다. 시트 날짜 헤더 윗줄에 강의명을 적으세요.');
  }

  for (const r of rows) {
    const id = normId(`${r.name}${r.phone}`);
    const map = r.attendanceByDate || {};
    for (const iso of isoList) {
      const status = trim(map[iso]);
      if (!status) continue;
      attendanceBySheetId.push({ _id: id, session_date: iso, status });
    }
  }
  console.log(`▶ 출석 ${attendanceBySheetId.length}건`);
} else if (Array.isArray(gas.sessionDates) && gas.sessionDates.length) {
  // GAS v18 이하 — MM/DD 만 준다. 연도를 여기서 붙인다.
  const dateOf = buildSessionDates(gas.sessionDates, START_YEAR);
  const isoList = [...dateOf.values()];
  sheetSessionDates = isoList;

  console.log(`▶ 회차 ${dateOf.size}개: ${isoList[0]} ~ ${isoList[isoList.length - 1]}`);
  console.log(`   (시작 연도 ${START_YEAR}. 틀리면 --start-year=YYYY 로 지정하세요)`);
  console.log('   GAS 를 v19 로 올리면 연도를 GAS 가 확정해 줍니다.');

  for (const r of rows) {
    const id = normId(`${r.name}${r.phone}`);
    const map = r.attendanceByDate || {};
    for (const key of gas.sessionDates) {
      const iso = dateOf.get(key);
      if (!iso) continue;
      const status = trim(map[key]);
      if (!status) continue;
      attendanceBySheetId.push({ _id: id, session_date: iso, status });
    }
  }
  console.log(`▶ 출석 ${attendanceBySheetId.length}건`);
} else if (trim(gas.todayKey)) {
  const iso = toISODate(gas.todayKey, START_YEAR);
  if (iso) {
    // 이 갈래는 오늘 하루만 안다. 정리도 그 하루만 건드린다.
    sheetSessionDates = [iso];
    for (const r of rows) {
      const status = trim(r.attendance);
      if (!status) continue;
      attendanceBySheetId.push({ _id: normId(`${r.name}${r.phone}`), session_date: iso, status });
    }
    console.log(`▶ 출석 ${attendanceBySheetId.length}건 (오늘 ${gas.todayKey} 만)`);
  }
} else {
  console.log('▶ 출석 건너뜀 — GAS 가 sessionDates·todayKey 중 아무것도 주지 않았습니다.');
}

console.log('');

// -------------------------------------------------------------------- 쓰기
async function upsert(table, data, onConflict) {
  if (!data.length) return [];

  // 같은 배치에 conflict 키가 중복되면 Postgres 가 거부한다.
  // 뒤에 오는 행을 최신으로 보고 앞의 것을 덮어쓴다.
  if (onConflict) {
    const cols = onConflict.split(',').map(c => c.trim());
    const byKey = new Map();
    for (const row of data) byKey.set(cols.map(c => row[c] ?? '').join('||'), row);
    if (byKey.size !== data.length) {
      console.log(`   ℹ️ ${table}: 배치 내 중복 ${data.length - byKey.size}건 제거`);
      data = [...byKey.values()];
    }
  }

  const out = [];
  for (let i = 0; i < data.length; i += 500) {
    const batch = data.slice(i, i + 500).map(({ _id, ...rest }) => rest);
    const { data: ret, error } = await sb.from(table).upsert(batch, { onConflict }).select();
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...(ret || []));
  }
  return out;
}

if (DRY_RUN) {
  console.log('🔍 DRY RUN — 아무것도 쓰지 않았습니다. 위 건수가 맞는지 확인하세요.');
  const sample = members[0];
  if (sample) {
    // 실명이 로그에 남지 않도록 필드 이름만 보여준다.
    console.log(`   인원 레코드 필드: ${Object.keys(sample).filter(k => k !== '_id').join(', ')}`);
  }
  process.exit(0);
}

// sheet_row 열이 아직 없을 수 있다 (supabase/dg_sheet_row.sql 을 안 돌렸을 때).
// 그대로 밀면 동기화 전체가 실패한다. 빼고 진행하고 크게 알린다 —
// 동기화가 멈추는 것보다 명단 차례가 어긋나는 편이 낫다.
for (const [col, sql, why] of [
  ['sheet_row', 'supabase/dg_sheet_row.sql', '명단 차례가 시트와 어긋날 수 있습니다'],
  ['pastor',    'supabase/dg_pastor.sql',    '결석 현황을 교역자별로 가를 수 없습니다'],
]) {
  const { error } = await sb.from('dg_members').select(col).limit(1);
  if (!error) continue;
  console.log(`⚠️ dg_members.${col} 열이 없습니다 — ${why}.`);
  console.log(`   ${sql} 을 Supabase SQL Editor 에서 한 번 실행하세요.`);
  for (const m of members) delete m[col];
}

// 마지막에 dg_sync_log 에 남길 건수. 블록 안에서 세고 맨 끝에 한 줄로 쓴다.
const counted = { lunch: 0, homework: 0, attendance: 0 };

// 맨 끝 '✅ 동기화 완료' 바로 위에 한 번 더 말할 경고. 로그 끝만 보는 사람이 많다 —
// 중간에 한 줄 찍고 끝나면, 김밥이 열흘 동안 얼어 있어도 아무도 못 본다(2026-10).
const lateWarnings = [];

console.log('▶ dg_members');
const saved = await upsert('dg_members', members, 'cohort_id,name,phone');
console.log(`   ${saved.length}명 반영`);

// 시트에서 사라진 인원은 지우지 않고 내린다.
const activeIds = new Set(members.map(m => `${m.name}|${m.phone}`));
const { data: existing, error: exErr } = await sb
  .from('dg_members').select('id,name,phone,status').eq('cohort_id', COHORT_ID);
if (exErr) throw new Error(`기존 인원 조회 실패: ${exErr.message}`);

const toDeactivate = (existing || [])
  .filter(m => m.status === 'active' && !activeIds.has(`${m.name}|${m.phone || ''}`));
if (toDeactivate.length) {
  const { error } = await sb.from('dg_members')
    .update({ status: 'inactive' })
    .in('id', toDeactivate.map(m => m.id));
  if (error) throw new Error(`inactive 처리 실패: ${error.message}`);
  console.log(`   ⚠️ 시트에 없어 inactive 처리 ${toDeactivate.length}명 ` +
              peopleList(toDeactivate.map(m => `${m.name}${m.phone || ''}`)));
}

console.log('▶ dg_locations');
await upsert('dg_locations', locations, 'location');
console.log(`   ${locations.length}건 반영`);

console.log('▶ dg_team_links');
await upsert('dg_team_links', teamLinks, 'cohort_id,team');
console.log(`   ${teamLinks.length}건 반영`);

// 회차 목록. 조원 화면이 본인 출석 그리드를 그릴 때 쓴다 —
// 출석 기록만으로는 '기록 없는 회차' 와 '수업 없던 날' 을 구분할 수 없다.
if (sessionRows.length) {
  console.log('▶ dg_sessions');
  await upsert('dg_sessions', sessionRows, 'cohort_id,session_date');
  console.log(`   ${sessionRows.length}건 반영`);

  // 쉬는 주를 빼면 마지막 날짜가 시트에서 없어진다. 넣기만 하면 그 날짜가 앱에 계속 남는다.
  // **앞으로의 날짜 가운데 출석이 하나도 없는 것만** 지운다 — 지난 날짜는 시트에 열이 없어도 기록의 근거다.
  const inSheet = new Set(sessionRows.map(s => s.session_date));
  const todayKst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const { data: ahead, error } = await sb.from('dg_sessions').select('session_date')
    .eq('cohort_id', COHORT_ID).gt('session_date', todayKst);
  if (error) throw new Error(`dg_sessions 조회 실패: ${error.message}`);
  let gone = 0;
  for (const date of (ahead || []).map(s => s.session_date).filter(d => !inSheet.has(d))) {
    const { data: used, error: attErr } = await sb.from('dg_attendance').select('member_id').eq('session_date', date).limit(1);
    if (attErr) throw new Error(`dg_attendance 조회 실패: ${attErr.message}`);
    if (used?.length) continue;
    const { error: delErr } = await sb.from('dg_sessions').delete().eq('cohort_id', COHORT_ID).eq('session_date', date);
    if (delErr) throw new Error(`dg_sessions 정리 실패(${date}): ${delErr.message}`);
    gone++;
  }
  if (gone) console.log(`   🧹 시트에서 없어진 앞으로의 날짜 ${gone}개 삭제`);
}

// -------------------------------------------------------------------- 김밥
{
  const uuidById = new Map(saved.map(m => [normId(`${m.name}${m.phone || ''}`), m.id]));
  const lunchRows = [];
  const appliedByDate = new Map();      // 'YYYY-MM-DD' → Set(uuid)
  for (const r of rows) {
    const uuid = uuidById.get(normId(`${r.name}${r.phone}`));
    if (!uuid) continue;
    for (const [date, val] of Object.entries(r.lunchByDate || {})) {
      if (!trim(val)) continue;
      lunchRows.push({
        cohort_id: COHORT_ID, member_id: uuid, session_date: date, applied: true,
      });
      if (!appliedByDate.has(date)) appliedByDate.set(date, new Set());
      appliedByDate.get(date).add(uuid);
    }
  }

  // 시트에서 읽은 회차 목록. GAS v25 부터 준다. 없으면 신청이 있는 회차만
  // 아는 셈이라, 전원이 취소한 회차는 비우지 못한다.
  const lunchDates = Array.isArray(gas.lunchDates) && gas.lunchDates.length
    ? gas.lunchDates
    : [...appliedByDate.keys()];

  // **김밥 탭을 못 읽었는가.** GAS v31 부터는 이유(lunchReason)를 같이 준다.
  // 그 전 GAS 라도 '읽은 회차가 하나도 없고 신청도 없다' 면 못 읽은 것이다 —
  // 김밥 탭이 있는데 날짜 열이 하나도 없을 수는 없다.
  //
  // 못 읽었으면 **넣지도 지우지도 않는다.** 그게 안전장치다 — 못 읽었다고
  // 다 지우면 전원의 김밥이 사라진다. 대신 **크게 말한다.** 예전에는 엉뚱한 안내
  // ('v21 로 재배포 필요') 한 줄만 찍고 '✅ 동기화 완료' 로 끝나서, 김밥 탭 머리글이
  // 6행으로 밀린 채 **열흘 동안** 새 신청이 안 들어오고 취소가 안 빠졌다(2026-10).
  const LUNCH_REASONS = {
    'no-sheet':  "'김밥' 이라는 탭이 없습니다 — 탭 이름을 확인하세요",
    'no-header': "위 10줄 안에 'id' 머리글이 없습니다 — 위에 줄을 더 넣었는지 확인하세요",
    'no-dates':  '날짜 머리글을 하나도 못 읽었습니다 — 10/18 꼴이어야 합니다',
  };
  const lunchUnread = !!gas.lunchReason
    || (Array.isArray(gas.lunchDates) && !gas.lunchDates.length && !lunchRows.length);

  if (lunchUnread) {
    const why = LUNCH_REASONS[gas.lunchReason]
      || '탭 이름이 김밥인지 · 위 10줄 안에 id 머리글이 있는지 · 날짜 머리글이 10/18 꼴인지 확인하세요';
    const msg = `⚠️ 김밥 탭을 못 읽었습니다 — ${why}.`;
    console.log('▶ dg_lunch');
    console.log(`   ${msg}`);
    console.log('      DB 의 김밥은 지난번 그대로 남습니다. 지우지 않습니다.');
    lateWarnings.push(msg, '   DB 의 김밥은 지난번 그대로입니다 — 앱의 김밥 표시를 믿지 마세요.');
    // '신청 0건' 과 '못 읽음' 을 가른다. 관리자 화면이 null 을 보고 빨갛게 알린다.
    counted.lunch = null;
  } else if (lunchRows.length) {
    console.log('▶ dg_lunch');
    await upsert('dg_lunch', lunchRows, 'cohort_id,member_id,session_date');
    console.log(`   ${lunchRows.length}건 반영`);
    counted.lunch = lunchRows.length;
  } else if (!Array.isArray(gas.lunchDates)) {
    // 아주 옛 GAS(v21 이전)는 회차별 김밥을 아예 주지 않는다.
    console.log('▶ 김밥 건너뜀 — GAS 가 회차별 김밥을 주지 않는 옛 판입니다 (재배포 필요)');
  } else {
    // 읽기는 했는데 신청이 하나도 없다 — 아래 정리가 옛 신청을 비운다.
    console.log('▶ dg_lunch');
    console.log('   신청 0건');
  }

  // 시트에서 지운 신청은 DB 에서도 지운다.
  //
  // upsert 만 하면 한 번 신청한 것은 영영 남는다. 취소했는데 계속 세어져
  // 김밥을 그만큼 더 시키게 된다. 원본은 시트이므로 시트에 없으면 없는 것이다.
  //
  // 다만 **지금 명단에 있는 사람만** 건드린다. 시트에서 내려간 사람(inactive)의
  // 옛 신청까지 지우면 이력이 사라진다 — 그건 시트가 '취소' 라고 말한 적이 없다.
  // (DRY RUN 은 위에서 이미 끝났다. 여기까지 왔으면 실제로 쓴다.)
  const rosterIds = new Set(saved.map(m => m.id));
  // ⚠️ 못 읽었으면 정리를 하지 않는다 — 위 lunchUnread 주석.
  if (!lunchUnread && lunchDates.length) {
    let removed = 0;
    for (const date of lunchDates) {
      const { data: have, error } = await sb.from('dg_lunch')
        .select('member_id').eq('cohort_id', COHORT_ID).eq('session_date', date);
      if (error) throw new Error(`dg_lunch 조회 실패(${date}): ${error.message}`);

      const keep = appliedByDate.get(date) || new Set();
      const stale = (have || []).map(r => r.member_id)
        .filter(id => rosterIds.has(id) && !keep.has(id));

      // 한 번에 다 싣지 않는다. uuid 250개면 주소가 9KB 를 넘는다.
      for (let i = 0; i < stale.length; i += 100) {
        const { error: delErr } = await sb.from('dg_lunch').delete()
          .eq('cohort_id', COHORT_ID).eq('session_date', date)
          .in('member_id', stale.slice(i, i + 100));
        if (delErr) throw new Error(`dg_lunch 정리 실패(${date}): ${delErr.message}`);
      }
      removed += stale.length;
    }
    if (removed) console.log(`   🧹 시트에서 지워진 신청 ${removed}건 삭제`);
  }

  if (!Array.isArray(gas.lunchDates)) {
    console.log('   ℹ️ GAS 가 lunchDates 를 주지 않습니다 (v25 로 재배포하면 ' +
                '전원이 취소한 회차도 비웁니다).');
  }
}

// ------------------------------------------------------------ 온라인 성도의 현장참석
//
// 앱이 저장할 때 GAS 가 바로 넣으므로(dg_onsite_apply) 평소에는 바뀔 것이 없다.
// 여기는 사람이 '현장참석' 탭을 **손으로 고친 것**을 앱에 들인다.
//
// 못 읽었으면 넣지도 지우지도 않는다 (김밥과 같다). 탭이 아직 없는 것(no-sheet)은 고장이 아니다 —
// 앱에서 처음 저장할 때 생긴다.
if (gas.onsite && gas.onsite.reason !== 'no-sheet') {
  console.log('▶ dg_onsite');
  if (gas.onsite.reason) {
    const msg = `⚠️ '현장참석' 탭을 못 읽었습니다 — ${gas.onsite.reason === 'no-dates'
      ? '날짜 머리글을 하나도 못 읽었습니다' : "위 10줄 안에 'ID' · '현장조' 머리글이 없습니다"}.`;
    console.log(`   ${msg}`);
    lateWarnings.push(msg, '   앱의 현장참석 기록은 지난번 그대로입니다. 지우지 않았습니다.');
  } else {
    const uuidById = new Map(saved.map(m => [normId(`${m.name}${m.phone || ''}`), m.id]));
    const homes = [], came = [];
    for (const [id, p] of Object.entries(gas.onsite.byId || {})) {
      const member_id = uuidById.get(normId(id));
      if (!member_id) continue;                                   // 명단에서 내려간 사람
      if (p.team) homes.push({ cohort_id: COHORT_ID, member_id, onsite_team: p.team });
      for (const [session_date, r] of Object.entries(p.records || {})) {
        came.push({ cohort_id: COHORT_ID, member_id, session_date, onsite_team: r.team, state: r.state });
      }
    }
    const key = (r) => `${r.member_id} ${r.session_date || ''}`;
    const have = {};
    let missing = null;
    for (const t of ['dg_onsite_members', 'dg_onsite']) {
      const { data, error } = await sb.from(t).select(t === 'dg_onsite' ? 'member_id,session_date' : 'member_id').eq('cohort_id', COHORT_ID);
      if (error) missing = error;
      have[t] = data || [];
    }
    if (missing) {
      console.log(`   ⚠️ 현장참석 표를 읽지 못했습니다 — ${missing.message}`);
      console.log('      supabase/dg_onsite.sql 을 Supabase SQL Editor 에서 한 번 실행하세요.');
    } else {
      if (homes.length) await upsert('dg_onsite_members', homes, 'cohort_id,member_id');
      if (came.length) await upsert('dg_onsite', came, 'cohort_id,member_id,session_date');
      console.log(`   현장조 ${homes.length}명 · 기록 ${came.length}건 반영`);

      // 탭에서 지운 것은 여기서도 지운다. 지금 명단에 있는 사람 · 탭에 있는 날짜만 본다.
      // 모르는 조 이름이 있으면 안 지운다 — 잘못 적은 것이지 지운 것이 아니다.
      const onRoster = new Set(saved.map(m => m.id)), dates = new Set(gas.onsite.dates || []);
      const keep = { dg_onsite_members: new Set(homes.map(key)), dg_onsite: new Set(came.map(key)) };
      let removed = 0;
      for (const [t, list] of Object.entries(gas.onsite.unknown ? {} : have)) {
        for (const r of list) {
          if (!onRoster.has(r.member_id) || keep[t].has(key(r)) || (r.session_date && !dates.has(r.session_date))) continue;
          let q = sb.from(t).delete().eq('cohort_id', COHORT_ID).eq('member_id', r.member_id);
          if (r.session_date) q = q.eq('session_date', r.session_date);
          const { error } = await q;
          if (error) throw new Error(`${t} 정리 실패: ${error.message}`);
          removed++;
        }
      }
      if (removed) console.log(`   🧹 시트에서 지워진 현장참석 ${removed}건 삭제`);
    }
    if (gas.onsite.unknown) {
      lateWarnings.push(`⚠️ '현장참석' 탭에 명단에 없는 조 이름이 ${gas.onsite.unknown}칸 있어 넣지 않았습니다 — 조 이름을 확인하세요.`);
    }
  }
}

// -------------------------------------------------------------------- 과제
if (Array.isArray(gas.homework) && gas.homework.length) {
  console.log('▶ dg_homework');
  const uuidById = new Map(saved.map(m => [normId(`${m.name}${m.phone || ''}`), m.id]));

  // 낸 날짜로 기수를 가린다 — 같은 사람이 지난 기수에 낸 같은 강의를 이번 기수로 넣지 않는다 (docs/RULES.md).
  // ⚠️ 시트의 과제소감문출석.gs 와 같은 규칙 · 같은 숫자다. 한쪽만 고치면 시트와 앱이 어긋난다.
  const HOMEWORK_LEAD_DAYS = 21;
  const lectureKey = v => trim(v).replace(/\s/g, '').replace(/^제?(\d+)강.*$/, '$1강');
  const dayOf = new Map();                                  // 강의 → 수업 날짜. 이름이 겹치면 앞의 것
  for (const s of sessionRows) if (s.name && !dayOf.has(lectureKey(s.name))) dayOf.set(lectureKey(s.name), s.session_date);
  const firstDay = [...sheetSessionDates].sort()[0];
  const isPast = (when, lecture) => {
    const day = dayOf.get(lectureKey(lecture)) || firstDay;  // 몇 강인지 모르면 첫 수업으로 견준다
    if (!when || !day) return false;                         // 날짜를 모르면 지금 기수로 본다
    return when.slice(0, 10) < new Date(Date.parse(day) - HOMEWORK_LEAD_DAYS * 864e5).toISOString().slice(0, 10);
  };

  const rows = [];
  const unknown = [];
  let blank = 0, past = 0;
  for (const h of gas.homework) {
    // 형태를 확인하고 넣는다. 날짜가 아니면 비워 둔다 ('260823' 이라고 적은 칸은 2614년으로 온다).
    const when = /^20\d\d-/.test(trim(h.submittedAt)) && Date.parse(trim(h.submittedAt)) ? trim(h.submittedAt) : null;
    if (isPast(when, h.lecture)) { past++; continue; }        // 이름을 찾기 전에 뺀다 — 지난 기수 사람까지 '명단에 없음' 으로 나온다
    const uuid = uuidById.get(normId(h.id));
    if (!uuid) { unknown.push(trim(h.id)); continue; }

    const lecture = trim(h.lecture);
    const kind = trim(h.kind);
    const content = trim(h.content);

    // **아이디만 있고 몇 강·종류·제출이 모두 빈 행은 제출이 아니다.**
    //
    // 시트를 읽는 GAS(DG_readHomework)가 거르는 것은 아이디뿐이라, 폼에서
    // 문항을 안 고르고 낸 응답이 그대로 넘어온다. 기본키가
    // (cohort_id, member_id, lecture, kind) 라 ('','') 짜리 행이 사람마다
    // 하나씩 자리 잡고, 화면에 '(미기재)' 로 남아 제출 건수를 부풀렸다.
    //
    // ⚠️ 셋 중 하나라도 있으면 넣는다 — '몇 강' 을 안 적고 낸 진짜 제출은
    //    지워선 안 된다. 제출 시각은 기준에 넣지 않는다.
    if (!lecture && !kind && !content) { blank++; continue; }

    rows.push({
      cohort_id: COHORT_ID,
      member_id: uuid,
      lecture,
      kind,
      content: content || null,
      submitted_at: when,
    });
  }

  // 실명은 안 적는다 — 공개 저장소이고 Actions 로그도 공개다 (CLAUDE.md 6).
  if (past) console.log(`   ℹ️ 지난 기수 때 낸 과제 ${past}건은 넣지 않았습니다 (그 강의 수업 ${HOMEWORK_LEAD_DAYS / 7}주 전보다 먼저 낸 것).`);
  if (blank) console.log(`   ℹ️ 내용이 빈 응답 ${blank}건은 제출로 세지 않았습니다.`);

  if (unknown.length) {
    const uniq = [...new Set(unknown)];
    console.log(`   ⚠️ 명단에 없어 무시 ${uniq.length}명 ` +
                peopleList(uniq, '아래 갈래를 보고 시트·폼을 고치세요'));
    console.log('      폼에 적은 이름·연락처가 명단과 다르면 여기 나옵니다.');
    // 이름만 늘어놓으면 무엇을 고쳐야 할지 모른다. 손볼 곳이 갈래마다 다르다 —
    // 번호가 다르면 폼 응답을, 이름이 한 글자 다르면 오타를, 아예 없으면 명단을.
    for (const [label, list] of classifyUnknownIds(uniq, saved)) {
      if (list.length) console.log(`      · ${label} ${list.length}명 ${peopleList(list)}`);
    }
  }

  await upsert('dg_homework', rows, 'cohort_id,member_id,lecture,kind');
  console.log(`   ${rows.length}건 반영`);
  counted.homework = rows.length;

  // 이미 들어간 빈 행을 지운다.
  //
  // dg_homework 는 upsert 만 하는 표라(정리 단계가 없다) 시트에서 그 줄을
  // 지워도 DB 에 영영 남는다. 위에서 안 넣기 시작해도 옛것은 그대로다.
  //
  // 안전장치를 두지 않는 까닭: 이 조건에 걸리는 행은 **애초에 있어선 안 되는
  // 것**이다. content 는 위에서 빈 값이면 null 로 넣으므로 is.null 로 견준다 —
  // 링크가 있는 '(미기재)' 행(몇 강을 안 적고 낸 진짜 제출)은 여기 안 걸린다.
  {
    const { data: junk, error } = await sb.from('dg_homework')
      .select('member_id').eq('cohort_id', COHORT_ID)
      .eq('lecture', '').eq('kind', '').is('content', null);
    if (error) {
      console.log(`   ⚠️ 빈 과제 조회 실패 — ${error.message}`);
    } else if (junk && junk.length) {
      const { error: delErr } = await sb.from('dg_homework').delete()
        .eq('cohort_id', COHORT_ID)
        .eq('lecture', '').eq('kind', '').is('content', null);
      if (delErr) throw new Error(`dg_homework 정리 실패: ${delErr.message}`);
      console.log(`   🧹 내용이 빈 과제 ${junk.length}건 삭제`);
    }
  }
}

// 정리 단계가 이것을 본다 — 시트가 값을 준 칸이 무엇인지.
let attendanceUpserted = [];

if (attendanceBySheetId.length) {
  console.log('▶ dg_attendance');
  const uuidById = new Map(saved.map(m => [normId(`${m.name}${m.phone || ''}`), m.id]));
  const attRows = [];
  const orphans = [];
  for (const a of attendanceBySheetId) {
    const uuid = uuidById.get(a._id);
    if (!uuid) { orphans.push(a._id); continue; }
    attRows.push({ member_id: uuid, session_date: a.session_date, status: a.status });
  }
  if (orphans.length) {
    const uniq = [...new Set(orphans)];
    console.log(`   ⚠️ 명단에 없어 무시 ${uniq.length}명 ${peopleList(uniq)}`);
  }
  await upsert('dg_attendance', attRows, 'member_id,session_date');
  console.log(`   ${attRows.length}건 반영`);
  counted.attendance = attRows.length;
  attendanceUpserted = attRows;
}

// ---- 시트에서 지운 출석은 DB 에서도 지운다 -----------------------------
//
// upsert 만 하면 한 번 들어간 X 가 영영 남는다. 시트를 비워도 앱은 계속
// 결석이라고 말한다 — 명단에 갓 올라온 사람이 지난 회차 결석으로 뜨던 것이
// 이것이다. 원본은 시트이므로 **시트에 없으면 없는 것**이다.
//
// 김밥(위)과 같은 규칙이다.
//   · **지금 명단에 있는 사람**만 건드린다. 시트에서 내려간 사람(inactive)의
//     옛 기록까지 지우면 이력이 사라진다 — 시트가 '없다' 고 말한 적이 없다.
//   · **시트가 아는 회차**만 본다. 시트에 열이 없는 날짜는 판단할 근거가 없다.
const rosterUuids = new Set(saved.map(m => m.id));
// ⚠️ **시트가 아는 회차 목록**(sheetSessionDates)에서 뽑는다.
// 값이 있는 칸에서 뽑으면 전원이 빈칸인 회차가 빠져 나가 영영 정리되지 않고,
// sessionRows 에서 뽑으면 옛 GAS 갈래에서 목록이 비어 조용히 건너뛴다.
// 회차를 못 받아 왔으면 목록이 비고 아무것도 안 지운다 — 그건 옳다.
const sheetDates = [...new Set(sheetSessionDates)].sort();
// 시트가 값을 준 (회차 → uuid) 집합. 여기 없는 것이 '시트에서 지워진 칸' 이다.
const keepByDate = new Map();
for (const a of attendanceUpserted) {
  if (!keepByDate.has(a.session_date)) keepByDate.set(a.session_date, new Set());
  keepByDate.get(a.session_date).add(a.member_id);
}

if (sheetDates.length) {
  // 회차마다 왕복하면 39번이다. 범위로 한 번에 받고 여기서 가른다.
  // dg_attendance 에는 cohort_id 열이 없다 — 명단 uuid 로 좁힌다.
  const dbRows = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb.from('dg_attendance')
      .select('member_id,session_date')
      .gte('session_date', sheetDates[0])
      .lte('session_date', sheetDates[sheetDates.length - 1])
      .order('member_id').order('session_date')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`dg_attendance 조회 실패: ${error.message}`);
    dbRows.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }

  const staleByDate = new Map();
  let removed = 0;
  for (const r of dbRows) {
    if (!rosterUuids.has(r.member_id)) continue;          // 내려간 사람은 그대로 둔다
    if (!sheetDates.includes(r.session_date)) continue;   // 시트가 모르는 회차
    if (keepByDate.get(r.session_date)?.has(r.member_id)) continue;
    if (!staleByDate.has(r.session_date)) staleByDate.set(r.session_date, []);
    staleByDate.get(r.session_date).push(r.member_id);
    removed++;
  }

  // ⚠️ 안전장치. GAS 가 부분 응답을 주면 전 회차가 빈칸으로 보여 출석이
  // 통째로 지워진다. 수상하면 **아무것도 안 하고 멈춘다.**
  //
  // 두 가지를 본다.
  //   · 시트가 출석을 **한 칸도** 안 줬는데 지울 것이 있다 → 거의 틀림없이 잘못 읽었다
  //   · 지우려는 양이 전체의 20% 를 넘는다 (최소 20건은 봐준다 — 한 회차를
  //     통째로 지우는 일은 실제로 있다)
  const sheetEmpty = attendanceUpserted.length === 0;
  const limit = Math.max(20, Math.floor((attendanceUpserted.length + removed) * 0.2));
  if (removed > 0 && (sheetEmpty || removed > limit) && !ALLOW_PURGE) {
    console.log(`⛔ 시트에서 사라진 출석이 ${removed}건입니다 — 너무 많아 멈춥니다.`);
    console.log(sheetEmpty
      ? '   시트가 출석을 한 칸도 주지 않았습니다. GAS 응답을 먼저 확인하세요.'
      : `   기준은 ${limit}건입니다 (읽어 온 ${attendanceUpserted.length}건의 20%).`);
    console.log('   시트를 제대로 읽었는지 확인하고, 정말 지운 것이 맞다면');
    console.log('   워크플로를 --allow-purge 로 한 번 돌리면 됩니다.');
    process.exit(1);
  }

  for (const [date, ids] of staleByDate) {
    // 한 번에 다 싣지 않는다. uuid 250개면 주소가 9KB 를 넘는다.
    for (let i = 0; i < ids.length; i += 100) {
      const { error: delErr } = await sb.from('dg_attendance').delete()
        .eq('session_date', date).in('member_id', ids.slice(i, i + 100));
      if (delErr) throw new Error(`dg_attendance 정리 실패(${date}): ${delErr.message}`);
    }
  }
  // 실명은 안 찍는다 — 공개 저장소라 Actions 로그를 누구나 읽는다.
  if (removed) console.log(`   🧹 시트에서 지워진 출석 ${removed}건 삭제`);
}

// -------------------------------------------------------------- 끝 표시
//
// **반드시 맨 마지막이다.** 화면의 자동 새로고침이 이 줄 하나를 보고
// '이제 읽어도 된다' 를 판단한다.
//
// dg_members.updated_at 을 보면 안 되는 이유: 그것은 위에서 **첫 번째**로
// 튄다. 출석·과제·김밥이 아직 하나도 안 들어간 시점에 화면이 새로 읽고,
// 폴링은 그 시각을 이미 본 것으로 올려 버려 두 번째 새로고침이 안 온다.
//
// 표가 아직 없으면(마이그레이션 전) 조용히 넘어간다 — 동기화가 이것 때문에
// 죽으면 안 된다. 화면은 dg_attendance.updated_at 으로 물러난다.
//
// 걸린 시간은 버튼을 누른 때(워크플로 실행 요청)부터다. 이 스크립트가 돈 시간만 재면 사람이
// 기다린 시간보다 훨씬 짧다. 워크플로 밖에서 돌리면 스크립트가 시작한 때부터 잰다.
const askedAt = Date.parse(process.env.SYNC_REQUESTED_AT || '');
const tookSec = Math.max(1, Math.round((Date.now() - (askedAt || performance.timeOrigin)) / 1000));
{
  const row = {
    cohort_id: COHORT_ID,
    members: saved.length,
    attendance: counted.attendance,
    lunch: counted.lunch,
    homework: counted.homework,
  };
  let { error } = await sb.from('dg_sync_log').insert({ ...row, seconds: tookSec });
  // seconds 열이 아직 없으면 그것만 빼고 남긴다. 끝 표시가 없으면 화면이 끝난 줄을 모른다.
  if (error && /seconds/.test(error.message || '')) {
    console.log('ℹ️ 걸린 시간을 남기지 못했습니다 — supabase/dg_sync_seconds.sql 을 한 번 실행하세요.');
    ({ error } = await sb.from('dg_sync_log').insert(row));
  }
  if (error) {
    console.log(`⚠️ dg_sync_log 를 남기지 못했습니다 — ${error.message}`);
    console.log('   supabase/dg_sync_log.sql 을 Supabase SQL Editor 에서 한 번 실행하세요.');
    console.log('   (동기화 자체는 끝났습니다. 화면 자동 새로고침만 늦어집니다.)');
  }
}

if (lateWarnings.length) {
  console.log('');
  for (const line of lateWarnings) console.log(line);
}
console.log(`\n✅ 동기화 완료 — ${tookSec}초 걸림`);
