// scripts/members-data.js
//
// 데이터 접근 계층. UI 는 이 파일의 함수만 쓰고 백엔드를 알지 못한다.
// 백엔드를 또 바꾸더라도 화면 코드는 건드리지 않는다.
//
// 원본 분담
//   조회(명단·조·위치·배치도·안내방)  Supabase 가 원본. 시트에서 일 1회 동기화된다.
//   출석                              시트가 원본. 쓰기는 GAS 로 가고, DB 는 비추기만 한다.
//
// **누가 무엇을 읽는가 (v135)** — 아래 '두 가지 모드' 참고.
//   조회 화면  표를 직접 읽지 않는다. 이름+뒤 4자리를 서버 함수(dg_lookup)가 확인하고
//              본인 것(조장이면 자기 조 것)만 준다. 명단을 브라우저에 저장하지도 않는다.
//   관리자 화면 표를 읽되 로그인 토큰으로. 표는 관리자만 읽게 잠겨 있다.
//
// 출석 **읽기**도 DB 다 (v131). 예전에는 조장이 조원 명단을 열 때 GAS 로 시트
// 전체를 읽었는데(refreshAttendance), 한 번에 11~102초가 걸렸다. DB 가 뒤처지는
// 폭은 정해져 있다 — 앱에서 저장한 것은 GAS 가 그 자리에서 DB 에 밀고, 시트를
// 손으로 고친 것은 10분 트리거(DG_pushToDb)가 옮긴다. 그 10분 사이에 시트를 먼저
// 고친 칸은 저장할 때 GAS 가 '본 값(seen)' 과 견주어 지킨다 (saveAttendance).

// import 에 붙은 ?v= 는 캐시 무효화용이다. 이 파일들을 고치면 번호를 함께 올린다.
import { sbSelect, sbRpc, getActiveCohortId, getCachedCohortId, setAuthTokenProvider } from './supabase-config.js?v=156';
import { getAdminToken } from './admin-auth.js?v=156';

export const MODULE_VERSION = 'dg members-data v2 (Supabase 조회·출석 읽기 + GAS 출석 쓰기)';

// 출석 쓰기(doPost) 전용. 읽기는 이 URL 을 타지 않는다 — doGet 은 동기화만 쓴다.
const GAS_API_URL =
  'https://script.google.com/macros/s/AKfycbz1tpAmZB0NEHX0TppV-wrq7ud4IG5PmwukVNuZNT5y46tucKpSyRDnfjLosAyno90r2A/exec';

// ============================================================================
// 두 가지 모드 — 조회 화면(public)과 관리자 화면(admin)
//
// **조회 화면은 명단을 받지 않는다** (v135). 예전에는 열릴 때 전원의 이름 · 뒤 4자리 · 조 ·
// 역할을 받아 브라우저 안에서 찾았다 — 사이트를 여는 누구나 전 명단을 갖게 됐다.
// 지금은 이름+뒤 4자리를 서버 함수(dg_lookup)가 확인하고 **본인 것만** 준다.
// 조장 · 서브튜터 · 관리자 역할이면 자기 조 것까지 온다.
//
//   public  조회 화면. 표를 직접 읽지 않는다. lookupMember() 가 받은 묶음에서 전부 답한다.
//   admin   관리자 화면. 표를 읽되 **관리자 토큰으로** (표는 관리자만 읽게 잠겨 있다).
//
// 화면이 쓰는 함수 이름은 두 모드가 같다. 어디서 답이 오는지만 다르다.
// ============================================================================
let dataMode = 'public';

/** 관리자 화면이 맨 먼저 부른다. 조회 화면은 부르지 않는다 (기본이 public). */
export function setDataMode(mode) {
  dataMode = mode === 'admin' ? 'admin' : 'public';
  // 관리자 화면에서만 표 조회에 로그인 토큰을 싣는다.
  setAuthTokenProvider(dataMode === 'admin' ? getAdminToken : null);
}

const isPublic = () => dataMode === 'public';

// **명단을 브라우저에 저장하지 않는다.** v134 까지는 전 명단을 localStorage 에 써 두고
// 다음에 열 때 바로 그렸다. 그 브라우저를 쓰는 다음 사람이 그대로 읽는다 — 표를 잠근 뜻이
// 없어진다. 옛 저장분이 남아 있으면 지운다. ('마지막으로 조회한 이름 · 번호' 는 script.js 가
// 따로 기억한다 — 본인 것 한 줄이라 그대로 둔다.)
const LEGACY_CACHE_KEYS = [
  'dg_members_v1', 'dg_location_map_v1', 'dg_team_links_v1', 'dg_sessions_v1', 'dg_cohort_v1',
];
function purgeLegacyCache() {
  for (const k of LEGACY_CACHE_KEYS) {
    try { localStorage.removeItem(k); } catch { /* 무시 */ }
  }
}
purgeLegacyCache();

const state = {
  cohortId: null,
  members: [],
  locationMap: {},
  teamLinks: {},
  sessions: [],     // [{ key:'11/02', date:'2025-11-02' }] — 연도는 GAS 가 확정한다
  session: '',      // 지금 보고 있는 회차 (YYYY-MM-DD). ensureSession() 이 채운다
  loaded: false,
  // 조회 화면에서 마지막으로 받은 묶음 (public 모드). 없으면 null.
  //   { name, phone }  다시 조회할 때 쓸 입력 · selfId 본인 uuid
  //   lunch · homework 본인 것 (dg_lookup 이 준 행 그대로)
  //   team             조장일 때만 { lunch, homework } — 조원 것
  lookup: null,
};
const subscribers = new Set();

function notify(event) {
  for (const cb of subscribers) {
    try { cb(event); } catch (e) { console.log('subscriber error', e); }
  }
}

// ============================================================================
// DB → UI 형태 변환
//
// 화면이 member.team · member.telegramLink 처럼 직접 읽고 있어
// 그 모양을 유지한다 (UI 변경을 피하려는 의도).
// ============================================================================
/**
 * 안내방 링크는 조 이름으로 찾는다. 그런데 그 이름을 두 사람이 각각 손으로
 * 적는다 — 명단은 출석부 탭에, 링크는 DG링크 탭에. 'o1' 과 'O1', 'O 1' 은
 * 같은 조인데 글자로는 다르다.
 *
 * 딱 맞는 것을 먼저 찾고, 없으면 공백을 지우고 대문자로 맞춰 한 번 더 찾는다.
 * 못 찾으면 그 조원 화면에서 안내방 버튼이 통째로 사라지는데, 오류가 나지
 * 않아서 아무도 알아채지 못한다.
 */
function normTeamKey(v) {
  return String(v ?? '').replace(/\s+/g, '').toUpperCase();
}

function makeTeamLinkLookup(teamLinks) {
  const index = {};
  for (const [k, v] of Object.entries(teamLinks || {})) {
    const key = normTeamKey(k);
    if (key && !(key in index)) index[key] = v;   // 먼저 적힌 줄이 이긴다
  }
  return (team) => {
    if (!team) return '';
    return teamLinks?.[team] || index[normTeamKey(team)] || '';
  };
}

function buildMemberRow(m, linkOf, attByMember) {
  return {
    id: `${m.name}${m.phone || ''}`,
    _uuid: m.id,
    name: m.name,
    phone: m.phone || '',
    team: m.team || '',
    team_no: m.team_no ?? '',
    // 출석부 시트의 줄 번호. 명단 차례를 시트와 똑같이 맞추는 데 쓴다.
    sheet_row: m.sheet_row ?? null,
    location: m.location || '',
    role: m.role || '',
    // 나이 · 담당교역자는 **표에서 읽지 않는다** — anon 에게 그 열이 안 열려 있다
    // (supabase/dg_admin_lock.sql). 관리자일 때만 applyAdminExtras 가 채운다.
    pastor: '',
    age: '',
    lunch: m.lunch || '',
    telegramLink: linkOf(m.team),
    attendance: attByMember.get(m.id) || '',
  };
}

// ============================================================================
// 서버 통신
// ============================================================================
// 'YYYY-MM-DD' (로컬 기준). 시트도 같은 시간대를 쓴다.
function todayISO() {
  return new Date().toLocaleDateString('sv-SE');
}

// dg_members 에서 **누구나 읽어도 되는 열.** `select=*` 를 쓰면 안 된다 — 나이 · 담당교역자
// 열에 권한이 없어서 요청이 통째로 거절되고(42501) 조회 화면이 죽는다.
// ⚠️ 표에 열을 더해 화면에서 쓰려면 여기에 적고, DB 에서도 anon 에게 그 열을 열어 줘야 한다
//    (dg_admin_lock.sql 을 다시 실행하면 나이 · 교역자만 빼고 전부 다시 열린다).
const MEMBER_PUBLIC_COLUMNS =
  'id,cohort_id,name,phone,team,team_no,sheet_row,location,role,lunch,status';

/**
 * 관리자만 볼 수 있는 값(나이 · 담당교역자)을 덧붙인다.
 *
 * 관리자 세션이 없으면 아무것도 안 한다 (조회 화면은 늘 그렇다 — 요청도 안 나간다).
 * DB 함수 dg_admin_member_extras 가 토큰의 관리자 표시를 확인하고 준다. 관리자가
 * 아니면 빈 목록이 온다.
 *
 * 실패해도 명단은 그대로 쓴다 — 나이 · 교역자 칸만 빈다. 다만 **조용히 비면 안 되므로**
 * 상태를 남기고(adminExtrasStatus) 관리자 화면이 그것을 보고 알린다.
 */
let adminExtras = 'none';   // 'none' 세션 없음 · 'ok' · 'failed'

async function applyAdminExtras(members, cohortId) {
  let token = null;
  try { token = await getAdminToken(); } catch { token = null; }
  if (!token) { adminExtras = 'none'; return; }

  try {
    const rows = await sbRpc('dg_admin_member_extras', { p_cohort: cohortId }, token);
    const byId = new Map((rows || []).map(r => [r.member_id, r]));
    for (const m of members) {
      const x = byId.get(m._uuid);
      if (!x) continue;
      m.age = x.age ?? '';
      m.pastor = x.pastor || '';
    }
    adminExtras = 'ok';
  } catch (err) {
    console.log('관리자 전용 값(나이 · 담당교역자) 조회 실패:', err);
    adminExtras = 'failed';
  }
}

/** 관리자 전용 값을 받아 왔는가 — 'none'(세션 없음) · 'ok' · 'failed'. */
export function adminExtrasStatus() {
  return adminExtras;
}

async function fetchFromServer(cohortId) {
  const enc = encodeURIComponent(cohortId);

  const [members, teamLinkRows, locationRows, attendance, sessionRows] = await Promise.all([
    sbSelect(`dg_members?select=${MEMBER_PUBLIC_COLUMNS}&cohort_id=eq.${enc}&status=eq.active&order=team,team_no`),
    // order 가 있어야 sbSelect 가 1000행 넘게 나눠 받는다.
    sbSelect(`dg_team_links?select=team,chat_url&cohort_id=eq.${enc}&order=team`),
    sbSelect('dg_locations?select=location,image_url,detail_url&order=location'),
    // 오늘 회차의 출석만 가져온다.
    //
    // 전 회차를 받아 '멤버별 가장 최근 행' 을 쓰면 안 된다. 동기화가 빈 값을
    // 건너뛰기 때문에 각자 마지막으로 출석한 회차의 O 가 남아, 오늘 아무도
    // 체크하지 않았는데 전원 출석한 것처럼 보인다.
    // 체크박스가 뜻하는 것은 언제나 '오늘' 이다.
    sbSelect(`dg_attendance?select=member_id,status,` +
             `dg_members!inner(cohort_id)&dg_members.cohort_id=eq.${enc}` +
             `&session_date=eq.${todayISO()}&order=member_id`),
    // 회차 목록. 본인 출석 그리드 · 조장 회차 선택 · 전체 출석표가 쓴다.
    sbSelect(`dg_sessions?select=session_date,label,name&cohort_id=eq.${enc}&order=session_date`),
  ]);

  const teamLinks = {};
  for (const t of teamLinkRows) if (t.team) teamLinks[t.team] = t.chat_url || '';
  const linkOf = makeTeamLinkLookup(teamLinks);

  const locationMap = {};
  for (const l of locationRows) {
    if (!l.location) continue;
    locationMap[l.location] = l.image_url || '';
    if (l.detail_url) locationMap[`${l.location}링크`] = l.detail_url;
  }

  // 위에서 오늘 회차로 좁혀 왔으므로 멤버당 한 행이다.
  // 오늘 회차가 없으면 비어 있고, 체크박스는 전부 해제된 상태로 뜬다 (그게 맞다).
  const attByMember = new Map();
  for (const a of attendance) attByMember.set(a.member_id, a.status ?? '');

  const sessions = (sessionRows || []).map(s => ({
    date: s.session_date,
    key: s.label || String(s.session_date).slice(5).replace('-', '/'),
    name: s.name || '',
  }));

  return {
    members: members.map(m => buildMemberRow(m, linkOf, attByMember)),
    locationMap,
    teamLinks,
    sessions,
  };
}

// ============================================================================
// 공개 API — 조회
// ============================================================================

// ----------------------------------------------------------------------------
// 조회 화면 — 서버가 확인하고 본인 것만 준다 (dg_lookup)
// ----------------------------------------------------------------------------

/** 조회가 안 된 까닭. code: 'limited'(틀린 시도가 너무 많다) · 'network'(연결 · 서버) */
export class LookupError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'LookupError';
    this.code = code;
  }
}

// 폰 자판에서 전각 숫자('５３２６') · 전각 영문이 들어오는 일이 있다. 서버도 번호는 다듬지만
// 이름에 섞인 전각 영문 · 숫자는 여기서 맞춘다.
function cleanLookupInput(name, phone) {
  const half = (v) => String(v || '').replace(/[Ａ-Ｚａ-ｚ０-９]/g,
    (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  return {
    name: half(name).trim().replace(/\s/g, '').normalize('NFC'),
    phone: half(phone).trim().replace(/[^0-9]/g, ''),
  };
}

/**
 * dg_lookup 이 준 묶음을 화면이 쓰는 꼴로 펼친다.
 *
 * 본인 한 명, 조장이면 자기 조 전원이 state.members 가 된다 — **그 밖의 사람은 여기 없다.**
 * 출결은 예전처럼 각 사람의 attendanceByDate 에 넣는다 (화면 · 저장이 그 자리를 본다).
 */
function applyLookupBundle(bundle, cred) {
  const teamLinks = {};
  for (const l of bundle.links || []) if (l.team) teamLinks[l.team] = l.chat_url || '';
  const linkOf = makeTeamLinkLookup(teamLinks);

  const locationMap = {};
  const loc = bundle.location;
  if (loc && loc.location) {
    locationMap[loc.location] = loc.image_url || '';
    if (loc.detail_url) locationMap[`${loc.location}링크`] = loc.detail_url;
  }

  const sessions = (bundle.sessions || []).map(s => ({
    date: s.session_date,
    key: s.label || String(s.session_date).slice(5).replace('-', '/'),
    name: s.name || '',
  }));

  const none = new Map();
  const rows = bundle.team ? bundle.team.members : [bundle.member];
  const members = rows.map(m => buildMemberRow(m, linkOf, none));
  // 조 명단에 본인이 없을 리는 없지만(같은 조 · 활성), 없으면 따로 넣어 둔다.
  if (!members.some(m => m._uuid === bundle.member.id)) {
    members.push(buildMemberRow(bundle.member, linkOf, none));
  }

  const byUuid = new Map(members.map(m => [m._uuid, m]));
  for (const m of members) m.attendanceByDate = {};
  const self = byUuid.get(bundle.member.id);
  for (const a of bundle.attendance || []) self.attendanceByDate[a.session_date] = a.status ?? '';
  for (const a of bundle.team?.attendance || []) {
    const m = byUuid.get(a.member_id);
    if (m) m.attendanceByDate[a.session_date] = a.status ?? '';
  }

  const previousCohort = state.cohortId;
  Object.assign(state, {
    cohortId: bundle.cohort || state.cohortId,
    members, teamLinks, locationMap, sessions, loaded: true,
    lookup: {
      name: cred.name, phone: cred.phone, selfId: bundle.member.id,
      lunch: bundle.lunch || [],
      homework: bundle.homework || [],
      team: bundle.team ? { lunch: bundle.team.lunch || [], homework: bundle.team.homework || [],
                            // 김밥 신청을 받는 동안에만 온다 (dg_lunch_request.sql). 아니면 null.
                            lunchRequest: bundle.team.lunch_request || null,
                            // 온라인 성도의 현장참석 (dg_onsite.sql). 그 SQL 을 아직 안 넣었으면 null.
                            onsite: bundle.team.onsite || null } : null,
    },
  });
  // 보고 있던 회차가 있으면 그 회차 값으로 맞춘다 (없으면 ensureSession 이 정한다).
  if (state.session) for (const m of members) m.attendance = m.attendanceByDate[state.session] || '';

  if (previousCohort && state.cohortId && previousCohort !== state.cohortId) {
    notify({ type: 'cohort-changed', from: previousCohort, to: state.cohortId });
  }
  return self;
}

async function callLookup(cred) {
  let bundle;
  try {
    bundle = await sbRpc('dg_lookup', { p_name: cred.name, p_phone: cred.phone });
  } catch (err) {
    console.log('조회 실패:', err);
    throw new LookupError('조회 서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'network');
  }
  if (bundle && bundle.limited) {
    throw new LookupError('조회를 너무 여러 번 시도했습니다. 잠시 후 다시 시도해 주세요.', 'limited');
  }
  return bundle && bundle.found ? bundle : null;
}

/**
 * 이름 + 전화 뒷 4자리로 조회한다 (조회 화면).
 *
 * **서버가 확인한다.** 이름은 정확히 맞아야 한다 — 일부만 치거나 초성만 쳐서는 안 나온다.
 * (그렇게 받으면 뒤 4자리를 차례로 넣어 보는 것만으로 명단을 긁어 갈 수 있다.)
 *
 * @returns 본인 행. 못 찾으면 null
 * @throws {LookupError} 틀린 시도가 너무 많거나(limited) 연결이 안 될 때(network)
 */
export async function lookupMember(name, phone) {
  const cred = cleanLookupInput(name, phone);
  if (!cred.name || !cred.phone) return null;
  const bundle = await callLookup(cred);
  if (!bundle) return null;
  return applyLookupBundle(bundle, cred);
}

/**
 * 지금 보고 있는 사람을 서버에서 다시 받는다 (같은 이름 · 번호로).
 *
 * 회차를 바꾼 뒤 · 배경 갱신 때 부른다. 화면은 이미 받은 묶음으로 먼저 그리고,
 * 이것이 끝나면 새 값으로 다시 그린다.
 *
 * @returns 새 본인 행. 볼 사람이 없거나 그새 명단에서 빠졌으면 null
 */
export async function refreshLookup() {
  const cur = state.lookup;
  if (!cur) return null;
  const bundle = await callLookup({ name: cur.name, phone: cur.phone });
  // 그새 다른 사람을 조회했으면 이 답은 버린다.
  if (state.lookup !== cur) return getCurrentMember();
  if (!bundle) return null;
  return applyLookupBundle(bundle, { name: cur.name, phone: cur.phone });
}

/** 지금 조회돼 있는 본인 행 (조회 화면). 없으면 null. */
export function getCurrentMember() {
  const cur = state.lookup;
  return cur ? (state.members.find(m => m._uuid === cur.selfId) || null) : null;
}

export async function refresh() {
  // 조회 화면: 표를 읽지 않는다. 보고 있는 사람이 있으면 그 사람만 다시 받는다.
  if (isPublic()) {
    if (state.lookup) await refreshLookup();
    state.loaded = true;
    notify({ type: 'refresh' });
    return true;
  }

  const cohortId = await getActiveCohortId();
  const previous = state.cohortId;
  const fresh = await fetchFromServer(cohortId);
  // 관리자 세션이 있을 때만 나이 · 담당교역자를 덧붙인다. 없으면 요청도 안 나간다.
  await applyAdminExtras(fresh.members, cohortId);

  // 회차별로 읽어 둔 출결(attendanceByDate — loadAttendanceForSession 이 채운다)은
  // 이 응답에 없다. 그대로 갈아끼우면 화면이 붙들고 있던 회차별 값이 통째로 사라진다.
  //
  // 관리자 출석 관리는 로드 시점 값을 스냅숏으로 떠 두기 때문에 여기서 비면
  // '아직 아무도 안 찍힘' 으로 보인다. 그 상태에서 일괄 버튼을 누르면
  // 시트에 있던 기록이 통째로 덮인다. 조장 화면도 다시 그릴 때 이 값을 쓴다.
  //
  // 기수가 바뀌었으면 이전 값은 남의 것이므로 옮기지 않는다.
  if (previous === cohortId) {
    const prevAtt = new Map(
      state.members.filter(m => m.attendanceByDate).map(m => [m.id, m.attendanceByDate])
    );
    for (const m of fresh.members) {
      const att = prevAtt.get(m.id);
      if (!att) continue;
      m.attendanceByDate = att;
      if (state.session) m.attendance = att[state.session] || '';
    }
  }

  Object.assign(state, fresh, { cohortId, loaded: true });
  // 과제는 여기서 받아오지 않지만, 시트에서 새로 가져온 뒤라면 그것도 옛것이다.
  // 버려 두면 다음에 필요할 때 다시 받는다.
  homeworkAllCache = null;

  if (previous && previous !== cohortId) {
    console.log(`대상 전환 감지: ${previous} → ${cohortId}`);
    notify({ type: 'cohort-changed', from: previous, to: cohortId });
  }
  notify({ type: 'refresh' });
  return true;
}

/**
 * 화면을 열 때 한 번 부른다.
 *
 *   조회 화면  받을 것이 없다 — 바로 끝난다. 명단은 조회할 때 본인 것만 받는다.
 *   관리자 화면 전 명단을 받는다 (관리자 토큰으로).
 *
 * 예전에는 localStorage 에 둔 명단으로 먼저 그리고 뒤에서 새로 받았다. 명단을 브라우저에
 * 저장하지 않게 되면서 그 길은 없앴다 (cacheHit 은 늘 false — 호출부 호환용으로 남긴다).
 *
 * @param {boolean} forceRefresh 조회 화면에서도 보고 있는 사람을 다시 받는다 (자동 새로고침)
 */
export async function ensureLoaded({ forceRefresh = false } = {}) {
  if (isPublic()) {
    if (forceRefresh) await refresh();
    state.loaded = true;
    return { cacheHit: false, backgroundRefreshing: false };
  }
  await refresh();
  return { cacheHit: false, backgroundRefreshing: false };
}

export function getMembers() {
  return state.members;
}

export function getCohortId() {
  return state.cohortId;
}

export function getTeamMembers(teamName) {
  if (!teamName) return [];
  return state.members.filter(m => m.team === teamName);
}

export function getLocationImage(location) {
  if (!location) return null;
  return state.locationMap[String(location).trim()] || null;
}

export function getTeamLink(teamName) {
  if (!teamName) return null;
  return makeTeamLinkLookup(state.teamLinks)(teamName) || null;
}

// ============================================================================
// 공개 API — 출결
//
// 출결의 원본은 시트다. 쓰기는 GAS 를 거쳐 시트로 가고, DB 는 비추기만 한다.
// 두 곳에서 쓰면 어느 쪽이 최신인지 판단할 근거가 사라지기 때문이다.
// 화면은 아래 함수들만 쓰고 그 사실을 알 필요가 없다.
// ============================================================================

/**
 * 본인의 회차별 출결. 조원이 자기 이력을 볼 때 쓴다.
 *
 * Supabase 에서 읽는다. 시트가 원본이지만 여기서 GAS 를 부르면 모든 조회에
 * 왕복이 붙어 조회를 빠르게 둔 의미가 없어진다. 10분 트리거가 DB 를 맞추고
 * 있어 지연은 그 정도다.
 *
 * @returns [{ date, key, status }] — 지나간 회차만, 오래된 것부터
 */
/**
 * 한 사람의 출결 · 김밥 · 과제 행.
 *
 *   조회 화면  **본인 것만** — 조회할 때 받은 묶음에서. 다른 사람 것은 여기 없다(서버가 안 준다).
 *   관리자 화면 표에서 (관리자 토큰으로). 개인 상세가 아무나 열어 볼 때 쓴다.
 */
async function ownRecords(member) {
  if (isPublic()) {
    const cur = state.lookup;
    const self = getCurrentMember();
    if (!cur || !self || member._uuid !== cur.selfId) return { attRows: [], lunchRows: [], hwRows: [] };
    return {
      // 묶음이 아니라 지금 값에서 — 방금 저장한 출결이 들어 있다.
      attRows: Object.entries(self.attendanceByDate || {})
        .map(([session_date, status]) => ({ session_date, status })),
      lunchRows: cur.lunch,
      hwRows: cur.homework,
    };
  }
  const [attRows, lunchRows, hwRows] = await Promise.all([
    sbSelect(`dg_attendance?select=session_date,status&member_id=eq.${member._uuid}&order=session_date`),
    sbSelect(`dg_lunch?select=session_date,applied&member_id=eq.${member._uuid}&order=session_date`)
      .catch(() => []),
    // kind 까지 받는다. 과제만 낸 것과 과제+소감문을 낸 것은 다른 이야기다.
    sbSelect(`dg_homework?select=lecture,kind,content,submitted_at&member_id=eq.${member._uuid}&order=lecture`)
      .catch(() => []),
  ]);
  return { attRows, lunchRows, hwRows };
}

export async function getMyAttendance(member) {
  if (!member || !member._uuid) return [];

  const { attRows, lunchRows, hwRows } = await ownRecords(member);

  const byDate = new Map(attRows.map(r => [r.session_date, r.status ?? '']));
  const lunchSet = new Set(lunchRows.filter(r => r.applied).map(r => r.session_date));

  // 과제는 '몇 강' 이라 날짜가 없다. 회차에 이름이 적혀 있을 때만 붙인다.
  // 이름이 없으면 순서로 짐작해야 하는데, 그러면 엉뚱한 회차에 붙는다.
  //
  // 두 갈래로 나눈다 — 인정 대상(과제+소감문)과, 냈지만 종류가 모자란 것.
  // 뒤엣것도 '안 냈다' 가 아니므로 화면에 그대로 보여 준다.
  const hwNames = new Set();
  const hwKinds = new Map();
  for (const r of hwRows) {
    const k = normalizeLecture(r.lecture);
    if (!k) continue;
    if (isFullHomework(r.kind)) hwNames.add(k);
    if (!hwKinds.has(k)) hwKinds.set(k, []);
    hwKinds.get(k).push(r.kind || '');
  }
  const today = todayISO();

  // 지난 회차 + **다가오는 회차 하나**. 조별 매트릭스(buildSessionColumns)와
  // 같은 규칙이다 — 예전에는 여기서만 `date <= today` 로 잘라서, 같은 사람을
  // 두고 조별 보기는 '09/06 김밥 신청' 을 보여주는데 개인 화면은 그 회차를
  // 아예 모르는 어긋남이 났다.
  //
  // ⚠️ **세는 곳은 upcoming 을 빼야 한다.** '총 22회차' 가 23이 되면 안 되고,
  //    아직 오지 않은 주를 결석이나 미제출로 세면 더 나쁘다.
  return getSessions({ throughNext: true }).map(s => ({
      date: s.date,
      key: s.key,
      name: s.name || '',
      status: byDate.get(s.date) || '',
      lunch: lunchSet.has(s.date),
      // homework = **인정 대상**. 종류가 모자란 제출은 kinds 로만 넘긴다.
      homework: !!(s.name && hwNames.has(normalizeLecture(s.name))),
      homeworkKinds: (s.name && hwKinds.get(normalizeLecture(s.name))) || [],
      // 아직 오지 않은 주. 그리는 것은 맞고, 세는 것은 아니다.
      upcoming: s.date > today,
  }));
}

/**
 * **다가오는 회차의 김밥 신청 — 전부.**
 *
 * 결과 카드의 '김밥' 한 줄은 시트에서 **오늘 이후 가장 가까운 열**을 읽은 값이다.
 * 그런데 김밥 요약은 오래 **지나간 회차만** 세어서, 이번에 명단에 올라온 사람은
 * '카드 O · 신청 내역 없음' 이 늘 났다. 그 어긋남을 메우는 자리다.
 *
 * **한 건만 보면 안 된다** — 한 달치를 한꺼번에 신청하는 일이 흔하다.
 * 그리드는 다가오는 회차 하나만 그리지만(매트릭스와 같은 규칙), 요약은 신청한
 * 미래 회차를 다 보여준다.
 *
 * getMyAttendance 도 이 사람의 dg_lunch 를 다 읽지만, 그 함수는 회차 목록
 * (dg_sessions)에 있는 날짜만 줄로 만든다. 김밥 탭에만 있는 날짜는 거기 없다.
 *
 * @returns [{ date, key }] — 이른 회차부터. 없으면 빈 배열
 */
export async function getUpcomingLunches(member) {
  if (!member || !member._uuid) return [];
  const today = todayISO();

  let rows;
  if (isPublic()) {
    // 본인 김밥은 조회할 때 받은 묶음에 다 있다 (다가오는 것까지).
    const cur = state.lookup;
    rows = (cur && member._uuid === cur.selfId ? cur.lunch : [])
      .filter(r => r.applied && r.session_date > today)
      .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)));
  } else {
    rows = await sbSelect(
      `dg_lunch?select=session_date&member_id=eq.${member._uuid}` +
      `&applied=is.true&session_date=gt.${encodeURIComponent(today)}` +
      '&order=session_date'
    ).catch(() => []);
  }

  // 회차 이름은 dg_sessions 가 안다. 김밥 탭에만 있는 날짜면 날짜로 적는다.
  return rows.map(r => {
    const s = state.sessions.find(x => x.date === r.session_date);
    return {
      date: r.session_date,
      key: s?.key || String(r.session_date).slice(5).replace('-', '/'),
    };
  });
}

/**
 * 강의명을 견주기 좋게 다듬는다.
 *
 * 과제는 구글 폼으로 받고 회차 이름은 시트에서 온다. 두 곳에 사람이 따로
 * 적기 때문에 글자가 어긋난다. 그대로 비교하면 📝 가 한 번도 안 뜨는데,
 * 오류가 안 나서 알아채기 어렵다.
 *
 *   '18 강' · '제18강' · '18강 ' → '18강'
 *   '교재' → '교제'  (섞여 적힌다)
 */
export function normalizeLecture(v) {
  const raw = String(v || '').replace(/\s/g, '');
  const m = raw.match(/^제?(\d+)강/);
  if (m) return m[1] + '강';
  if (/^자유교재/.test(raw)) return '자유교제';
  if (/^교재/.test(raw)) return '교제';
  return raw.toLowerCase();
}

/**
 * 조 전체의 김밥·과제. 전체 출석표가 칸마다 🍙 · 📝 를 찍는 데 쓴다.
 *
 * 사람마다 따로 부르면 조원 수만큼 왕복이 생긴다. member_id 를 묶어 한 번에
 * 받는다 (조 하나라 목록이 길어질 일은 없다).
 *
 * @returns { lunch: Map(uuid → Set(YYYY-MM-DD)), homework: Map(uuid → Set(강의명)) }
 */
export async function getTeamExtras(members) {
  const empty = { lunch: new Map(), homework: new Map() };
  const ids = (members || []).map(m => m._uuid).filter(Boolean);
  if (!ids.length) return empty;

  const list = `(${ids.join(',')})`;

  // 조회 화면: 조장이 받은 묶음에 조원의 김밥 · 과제(몇 강 · 종류)가 있다. 조장이 아니면 비어 있다.
  const [lunchRows, hwRows] = isPublic()
    ? [state.lookup?.team?.lunch || [], state.lookup?.team?.homework || []]
    : await Promise.all([
        sbSelect(`dg_lunch?select=member_id,session_date&member_id=in.${list}` +
                 `&applied=is.true&order=member_id,session_date`).catch(() => []),
        sbSelect(`dg_homework?select=member_id,lecture,kind&member_id=in.${list}` +
                 `&order=member_id,lecture`).catch(() => []),
      ]);

  const lunch = new Map();
  for (const r of lunchRows) {
    if (!lunch.has(r.member_id)) lunch.set(r.member_id, new Set());
    lunch.get(r.member_id).add(r.session_date);
  }

  // homework = **인정 대상만**(과제+소감문). homeworkKinds = 실제로 낸 종류 그대로.
  // 화면이 '과제만 냈다' 를 말할 수 있어야 해서 둘 다 넘긴다.
  const homework = new Map();
  const homeworkKinds = new Map();
  for (const r of hwRows) {
    const key = normalizeLecture(r.lecture);
    if (!key) continue;
    if (isFullHomework(r.kind)) {
      if (!homework.has(r.member_id)) homework.set(r.member_id, new Set());
      homework.get(r.member_id).add(key);
    }
    if (!homeworkKinds.has(r.member_id)) homeworkKinds.set(r.member_id, new Map());
    const byLec = homeworkKinds.get(r.member_id);
    if (!byLec.has(key)) byLec.set(key, []);
    byLec.get(key).push(r.kind || '');   // 종류가 비어도 '냈다' 는 사실은 남긴다
  }

  return { lunch, homework, homeworkKinds };
}

/**
 * 조원 명단 차례 — **시트의 출석부 순서와 같게.**
 *
 * 종이 출석부와 시트를 나란히 놓고 짚어 가며 대조하는 것이 이 앱의 주 용도다.
 * 두 순서가 다르면 한 사람을 찾을 때마다 명단 전체를 훑게 되고, 그러다 옆줄에
 * 체크한다.
 *
 * 'No.' 열(team_no)로 정렬하던 것을 시트 줄 번호(sheet_row)로 바꿨다. No. 는
 * 비어 있거나 조를 다시 짜면서 어긋난 칸이 있어서, 그 사람만 명단 끝으로 밀렸다.
 * sheet_row 가 아직 없는 데이터(동기화 전)에서는 예전 규칙으로 물러난다.
 */
export function compareMemberOrder(a, b) {
  const n = (v) => {
    const x = Number(v);
    return v === null || v === undefined || v === '' || !Number.isFinite(x) ? Infinity : x;
  };
  return n(a.sheet_row) - n(b.sheet_row)
      || n(a.team_no) - n(b.team_no)
      || String(a.name || '').localeCompare(String(b.name || ''), 'ko');
}

/** 역할이 있는 사람인가. 비었거나 '조원' 이면 아니다. */
export function isLeadRole(role) {
  const r = String(role || '').trim();
  return r !== '' && r !== '조원';
}

/**
 * 조장·부조장 같은 **역할을 맨 위로**, 그 안팎은 시트 순서로.
 *
 * 예전에는 `{ 관리자:1, 조장:2, 서브튜터:3, 조원:4 }` 표를 **두 파일에 복사해 두고**
 * (matrix-renderer.js · script.js) `|| 4` 로 물러났다. 그래서 그 표에 없는
 * **'부조장' 이 조원과 같은 등급**이 돼 명단 가운데 끼어 있었다. 시트에 역할이
 * 하나 늘 때마다 같은 일이 **조용히** 난다 — 오류가 안 나므로 아무도 모른다.
 *
 * 서열을 코드에 박지 않는 까닭: 조장과 부조장 중 누가 위인지는 조직이 정할
 * 일이고, **시트가 이미 그 차례로 적혀 있다.** 종이 출석부가 멀쩡했던 것도
 * 거기서는 시트 순서(compareMemberOrder)를 그대로 썼기 때문이다.
 *
 * ⚠️ compareMemberOrder 자체는 건드리지 않는다. 출력물·관리자 명단은 역할을
 * 올리지 않고 시트를 그대로 비추는 편이 맞다.
 */
export function compareLeadFirst(a, b) {
  const la = isLeadRole(a.role) ? 0 : 1;
  const lb = isLeadRole(b.role) ? 0 : 1;
  return (la - lb) || compareMemberOrder(a, b);
}

/** 회차 이름이 강의인지 (수료에 들어가는지). '자유교제' 같은 주는 아니다. */
export function isClassSession(name) {
  return /^\d+강$/.test(normalizeLecture(name));
}

// 과제는 회차 날짜가 없고 강의명만 있다. 회차를 바꿀 때마다 다시 받을 이유가
// 없으므로 한 번 받아 두고 강의명으로 걸러 쓴다.
//
// 두 가지를 지켜야 한다.
//   1. **실패를 캐시하지 않는다.** 못 받은 것을 빈 배열로 넣어 두면 그 뒤로는
//      조회조차 하지 않아, 과제 칸이 영영 비는데 오류도 안 난다.
//   2. **시트에서 새로 가져오면 버린다.** 안 그러면 동기화를 해도 옛 과제가
//      그대로 남는다 — refresh() 가 지운다.
let homeworkAllCache = null;

/**
 * 한 회차의 김밥·과제를 **전 인원**에 대해 받는다. 출석부 출력이 쓴다.
 *
 * getTeamExtras 와 달리 member_id 목록을 URL 에 싣지 않는다. 조 하나면 몰라도
 * 전 인원(229명)이면 uuid 목록만 8KB 가 넘어 주소가 감당하지 못한다.
 * 회차로 좁히면 인원수만큼의 행이라 그럴 필요가 없다.
 *
 * 과제가 왜 안 붙었는지도 같이 돌려준다. 빈 칸만 보여 주면 아무도 원인을
 * 알 수 없다 — 회차 이름이 없는 것과, 폼에 다르게 적힌 것은 손볼 곳이 다르다.
 *
 * @returns { lunch: Set(uuid), homework: Set(uuid),
 *            hwLoaded: boolean,          // 과제를 실제로 읽었는가
 *            hwTotal: number,            // 전체 과제 건수
 *            hwNear: [{lecture, n}] }    // 숫자는 같은데 표기가 다른 것
 */
export async function getSessionExtras(sessionDate, lectureName) {
  const empty = { lunch: new Set(), homework: new Set(), homeworkKinds: new Map(),
                  hwLoaded: false, hwTotal: 0, hwNear: [] };
  if (!sessionDate) return empty;

  const lunchRows = await sbSelect(
    `dg_lunch?select=member_id&session_date=eq.${encodeURIComponent(sessionDate)}` +
    `&applied=is.true&order=member_id`
  ).catch(() => []);

  let hwLoaded = true;
  if (!homeworkAllCache) {
    try {
      homeworkAllCache = await sbSelect(
        'dg_homework?select=member_id,lecture,kind&order=member_id,lecture'
      );
    } catch (err) {
      console.log('과제 조회 실패:', err);
      hwLoaded = false;      // 캐시에 남기지 않는다 — 다음에 다시 받는다
    }
  }
  const hwRows = homeworkAllCache || [];

  // 강의명은 시트와 폼에 따로 적혀 글자가 어긋난다. 정규화한 뒤에 견준다.
  const key = normalizeLecture(lectureName);
  const mine = key ? hwRows.filter(r => normalizeLecture(r.lecture) === key) : [];
  // **인정 대상만** homework 다. 종이 출석부에 '냈음' 이 찍히면 현장에서
  // 되돌릴 길이 없으므로 여기서는 종류를 반드시 본다.
  const homework = new Set(mine.filter(r => isFullHomework(r.kind)).map(r => r.member_id));
  // 종류가 모자란 제출. '안 냈다' 와는 다른 이야기라 따로 넘긴다.
  const homeworkKinds = new Map();
  for (const r of mine) {
    if (!homeworkKinds.has(r.member_id)) homeworkKinds.set(r.member_id, []);
    homeworkKinds.get(r.member_id).push(r.kind || '');
  }

  return {
    lunch: new Set(lunchRows.map(r => r.member_id)),
    homework,
    homeworkKinds,
    hwLoaded,
    hwTotal: hwRows.length,
    // '이 강의로 낸 사람이 아무도 없다' 일 때만 강의명 힌트를 준다.
    // homework(인정 대상)로 재면 안 된다 — 전원이 과제만 냈을 때 엉뚱하게
    // '강의명이 어긋났나' 를 묻게 된다. 그건 종류 문제이지 이름 문제가 아니다.
    hwNear: mine.length ? [] : nearbyLectures(hwRows, lectureName),
  };
}

/**
 * 누가 어느 강의의 과제를 냈는지 한 번에 받는다.
 *
 * 하차 검토가 쓴다 — 공지 규칙상 '예습과제와 소감문을 낸 결석' 은 한 달에
 * 한 번까지 출석으로 인정되므로, 결석 회차마다 과제가 있었는지 알아야 한다.
 *
 * 강의명 정규화를 밖으로 내보내지 않는 이유: 시트('18강')와 폼('제18강')이
 * 따로 적히기 때문에 견주는 규칙이 한 곳에만 있어야 한다. 화면은 회차 이름을
 * 그대로 넘기고 판단은 여기서 한다.
 *
 * @returns { loaded, has(uuid, lectureName) }
 *          loaded=false 는 '안 냈다' 가 아니라 '모른다' 다 — 화면이 구별해서
 *          말해야 한다. 못 받아 온 것을 미제출로 세면 없는 결석을 만든다.
 */
export async function getHomeworkChecker() {
  let loaded = true;
  if (!homeworkAllCache) {
    try {
      homeworkAllCache = await sbSelect(
        'dg_homework?select=member_id,lecture,kind&order=member_id,lecture');
    } catch (err) {
      console.log('과제 조회 실패:', err);
      loaded = false;      // 실패는 캐시하지 않는다 — 다음에 다시 받는다
    }
  }

  // byMember  = **인정 대상**(과제+소감문)을 낸 강의
  // kindMember = 종류에 상관없이 낸 것 — 강의별 실제 종류 목록
  const byMember = new Map();
  const kindMember = new Map();
  for (const r of homeworkAllCache || []) {
    const key = normalizeLecture(r.lecture);
    if (!key) continue;
    if (isFullHomework(r.kind)) {
      if (!byMember.has(r.member_id)) byMember.set(r.member_id, new Set());
      byMember.get(r.member_id).add(key);
    }
    if (!kindMember.has(r.member_id)) kindMember.set(r.member_id, new Map());
    const byLec = kindMember.get(r.member_id);
    if (!byLec.has(key)) byLec.set(key, []);
    byLec.get(key).push(r.kind || '');   // 종류가 비어도 '냈다' 는 사실은 남긴다
  }

  const count = new Map();
  for (const r of homeworkAllCache || []) {
    count.set(r.member_id, (count.get(r.member_id) || 0) + 1);
  }

  return {
    loaded,
    /**
     * 그 강의를 **출석으로 인정받을 수 있게** 냈는가.
     *
     * 종류가 '과제+소감문' 인 것만이다. 예전에는 제출 기록이 하나라도 있으면
     * true 였고, 그래서 과제만 낸 사람이 '과제+소감문 제출' 로 읽혔다.
     */
    has(uuid, lectureName) {
      const key = normalizeLecture(lectureName);
      return !!key && !!byMember.get(uuid)?.has(key);
    },
    /**
     * 그 강의에 실제로 낸 종류. 화면은 이것을 **그대로** 찍는다.
     *
     * '소감문이 빠졌다' 처럼 적으려면 폼 선택지가 정확히 무엇인지 알아야 하는데
     * 코드는 모른다. 낸 것을 그대로 보여 주고 기준은 따로 알린다.
     */
    kinds(uuid, lectureName) {
      const key = normalizeLecture(lectureName);
      return (key && kindMember.get(uuid)?.get(key)) || [];
    },
    /**
     * 그 사람이 지금까지 낸 과제 현황.
     *
     * 심방 전에 확인할 값이다 — 규칙 1번이 '결석자 심방시 반드시 과제 제출을
     * 확인할 것' 이라고 말한다. 결석했어도 과제로 공부가 이어졌는지가
     * 다음 참석의 조건이기 때문이다.
     *
     * total 은 제출 건수(같은 강의 예습과제·소감문은 따로 센다),
     * latest 는 강 번호가 가장 큰 것 — '9강' 과 '19강' 을 문자열로 견주면
     * 9강이 뒤로 간다.
     */
    stats(uuid) {
      // latest 는 종류를 안 가린다 — '몇 강까지 냈나' 를 보는 값이다.
      const lectures = kindMember.get(uuid);
      if (!lectures) return { total: 0, latest: '' };
      let latest = '', latestNo = -1;
      for (const key of lectures.keys()) {
        const no = Number(key.match(/^(\d+)강$/)?.[1] ?? -1);
        if (no > latestNo) { latestNo = no; latest = key; }
      }
      return { total: count.get(uuid) || 0, latest };
    },
  };
}

/**
 * 붙지 않은 이유를 화면이 말할 수 있게, 숫자는 같은데 표기가 다른 것을 모은다.
 *
 *   회차 '18강' · 폼 '18과' → [{ lecture: '18과', n: 3 }]
 *
 * 정규화가 '제18강' · '18 강' 까지는 흡수하므로, 여기 걸리는 것은 사람이
 * 시트나 폼에서 직접 고쳐야 하는 것들이다.
 */
function nearbyLectures(rows, lectureName) {
  const num = String(lectureName || '').match(/\d+/)?.[0];
  if (!num) return [];

  const key = normalizeLecture(lectureName);
  const count = new Map();
  for (const r of rows) {
    const raw = String(r.lecture || '').trim();
    if (!raw || normalizeLecture(raw) === key) continue;
    if (!raw.includes(num)) continue;
    count.set(raw, (count.get(raw) || 0) + 1);
  }

  return [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([lecture, n]) => ({ lecture, n }));
}

/**
 * 본인이 낸 과제 목록.
 *
 * '몇 강' 은 회차 날짜로 바꾸지 않는다 — 몇 번째 회차가 몇 강인지 시트가
 * 말해주지 않아서, 순서로 짐작하면 엉뚱한 회차에 붙는다. 적힌 그대로 보여준다.
 *
 * @returns [{ lecture, kind, content, submittedAt }] — 최근 낸 것부터
 */
export async function getMyHomework(member) {
  if (!member || !member._uuid) return [];

  // 조회 화면: 본인 과제는 묶음에 있다 (제출 링크까지 — 자기 것만). 차례는 아래에서 다시 세운다.
  const rows = isPublic()
    ? (state.lookup && member._uuid === state.lookup.selfId ? state.lookup.homework : [])
    : await sbSelect(
        `dg_homework?select=lecture,kind,content,submitted_at` +
        // 시각이 비어 있는 건이 섞여도 순서가 흔들리지 않게 lecture 를 보조로 둔다.
        `&member_id=eq.${member._uuid}&order=submitted_at.desc.nullslast,lecture.desc`);

  // 강 번호가 큰 것부터. DB 정렬만으로는 어긋난다 — 문자열로 견주면 '9강' 이
  // '19강' 보다 뒤로 가고, 제출 시각이 비어 있는 건이 섞이면 그 사이에서
  // 차례가 흔들린다. 사람이 보는 기준은 '몇 강' 이므로 여기서 다시 세운다.
  const lectureNo = (v) => {
    const m = normalizeLecture(v).match(/^(\d+)강$/);
    return m ? Number(m[1]) : -1;      // '자유교제' 처럼 번호가 없는 것은 뒤로
  };

  return rows
    .map(r => ({
      lecture: r.lecture || '',
      kind: r.kind || '',
      content: r.content || '',
      submittedAt: r.submitted_at || '',
    }))
    // **아이디만 있고 몇 강·종류·제출이 모두 빈 행은 제출이 아니다.**
    //
    // 시트를 읽는 GAS(DG_readHomework)가 거르는 것은 아이디뿐이라, 폼에서
    // 문항을 안 고르고 낸 응답이 그대로 들어온다. dg_homework 의 기본키가
    // (cohort_id, member_id, lecture, kind) 라 ('','') 짜리 한 행이 사람마다
    // 하나씩 자리 잡고, 화면에 '(미기재)' 한 줄로 남아 '총 N건 제출' 까지
    // 부풀렸다 — 넷을 낸 사람이 다섯 건으로 보였다.
    //
    // ⚠️ 셋 중 하나라도 있으면 남긴다. '몇 강' 을 안 적고 낸 **진짜 제출**은
    //    지금처럼 '(미기재)' 로 보여주는 것이 맞다 — 사람이 고칠 거리다.
    //    제출 시각은 기준에 넣지 않는다. 타임스탬프만 있는 것은 제출이 아니다.
    .filter(r => r.lecture.trim() || r.kind.trim() || r.content.trim())
    .sort((a, b) =>
      lectureNo(b.lecture) - lectureNo(a.lecture)
      // 같은 강이면 늦게 낸 것부터 (재제출이 위로)
      || String(b.submittedAt).localeCompare(String(a.submittedAt))
      || String(a.kind).localeCompare(String(b.kind), 'ko'));
}

/**
 * 제출 칸 하나에 든 링크를 낱개로 가른다.
 *
 * 파일을 두 개 이상 올리면 폼이 한 칸에 쉼표로 이어 붙인다.
 *
 *   https://drive.google.com/open?id=AAA, https://drive.google.com/open?id=BBB
 *
 * 통째로 href 에 넣으면 두 번째 주소까지 한 주소로 읽혀 열리지 않는다.
 * 쉼표로 자르지 않고 `http(s)://` 로 시작하는 덩어리를 찾는 이유는, 구분자가
 * 쉼표일 때도 줄바꿈일 때도 있고 사이에 '1번,' 같은 말이 끼기도 해서다.
 *
 * 주소가 하나도 없으면 링크는 빈 배열이고 적은 글이 text 로 남는다 —
 * 손으로 소감문을 적어 낸 사람이 있다.
 *
 * @returns { links: string[], text: string }
 */
export function splitSubmissionLinks(content) {
  const raw = String(content == null ? '' : content).trim();
  if (!raw) return { links: [], text: '' };

  const links = [];
  // 공백·쉼표는 주소에 들어가지 않는다. 뒤에 붙은 문장부호는 따로 떼어낸다.
  for (const m of raw.matchAll(/https?:\/\/[^\s,]+/gi)) {
    const url = m[0].replace(/[.,;)\]}]+$/, '');
    if (url && !links.includes(url)) links.push(url);   // 같은 파일을 두 번 낸 칸도 있다
  }

  const text = raw.replace(/https?:\/\/[^\s,]+/gi, ' ')
                  .replace(/[\s,]+/g, ' ')
                  .trim();

  return { links, text };
}

/**
 * 회차 목록. 아직 지나지 않은 회차는 뺀다 —
 * 미래 회차에 O/X 가 들어가면 결석 수가 부풀려진다.
 */
/**
 * 회차 목록.
 *
 * 기본은 **지난 회차만**. 조회 화면(튜터용)이 미리 찍히면 결석 수가 부풀려진다.
 * 관리자 화면은 지난 주차 정정이 주 업무라 { all: true } 로 전 주차를 받는다.
 * 두 화면의 정책이 다르다는 것을 알고 쓸 것.
 */
export function getSessions({ all = false, throughNext = false } = {}) {
  if (all) return state.sessions.slice();
  const today = todayISO();
  const past = state.sessions.filter(s => s.date <= today);
  if (!throughNext) return past;

  // 다가오는 회차 하나만 더. 전체 출석표가 쓴다 — 다음 주에 무엇을 하는지 보여야
  // 조장이 준비를 한다. state.sessions 는 시간순이라 첫 미래 회차가 다음 회차다.
  //
  // ⚠️ 기본값(인자 없이 부르기)은 절대 이걸 포함하면 안 된다. 회차 선택칸이
  // 그 값을 쓰는데, 예정 주차를 미리 찍으면 GAS 가 거부해서 저장이 실패한다.
  const next = state.sessions.find(s => s.date > today);
  return next ? [...past, next] : past;   // 마지막 회차 뒤라면 지금과 똑같다
}

/**
 * 오늘 (YYYY-MM-DD, 기기 날짜). 미래 회차를 가려내는 데 쓴다.
 *
 * 예전에는 GAS 가 준 '오늘' 을 먼저 썼는데, 그 값은 시트 전체를 읽는 왕복
 * (refreshAttendance)에 딸려 왔다. 그 왕복을 없앴으므로 기기 날짜를 쓴다 —
 * 그전에도 GAS 응답이 오기 전에는 늘 이 값이었다. 미래 회차 저장은 GAS 가
 * 서버 시계로 한 번 더 막는다.
 */
export function getToday() {
  return todayISO();
}

/**
 * 지금 볼 회차를 정한다 — 비었거나 목록에 없으면 **가장 최근에 지난 회차.**
 *
 * GAS 의 currentSession 과 같은 규칙이다. 예전에는 그 값이 GAS 응답(11~102초)에
 * 딸려 와서, 기다리는 동안 회차가 비어 있었다. 그런데 회차 선택칸은 첫 항목을
 * 보여주므로 **화면에는 11/01 이 보이는데 앱은 회차를 모르는** 상태가 됐고,
 * 그때 저장하면 '회차를 알 수 없어 저장하지 못했습니다' 가 떴다.
 *
 * 캐시된 회차 목록으로 바로 정해진다 (동기 함수).
 * @returns 회차 날짜, 회차가 하나도 없으면 ''
 */
export function ensureSession() {
  const done = getSessions();
  if (!done.length) return '';
  if (!state.session || !done.some(s => s.date === state.session)) {
    setSession(done[done.length - 1].date);
  }
  return state.session;
}

/**
 * **지난 회차인가** — 지금 진행 중인 회차보다 앞선 회차인가.
 *
 * 화면이 들고 있는 명단은 늘 **오늘의 명단**이다. 그것을 기준으로 지난 회차를
 * 저장하면 그때 명단에 없던 사람에게까지 결석(X)이 나간다. 실제로 그렇게 찍혔다 —
 * 이번에 처음 합류한 사람들이 18·19강 결석으로 남은 것이 이 경로다.
 *
 * 막지는 않는다. 그 주에 저장을 깜빡하고 다음 주에 채우는 일이 있기 때문이다.
 * 대신 저장 직전에 한 번 묻는다 (script.js · admin.js).
 *
 * '지금 진행 중인 회차' = 지나간 회차 중 마지막. getSessions() 가 기본으로
 * 지난 회차만 주므로 그 끝을 쓴다.
 */
export function isPastSession(date) {
  if (!date) return false;
  const done = getSessions();
  return done.length > 0 && date < done[done.length - 1].date;
}

/**
 * 한 회차의 출결만 DB 에서 읽어 온다.
 *
 * 관리자 출석 관리와 조장 화면이 쓴다. 예전에는 GAS 로 시트 전체(261명 × 39회차)를
 * 읽어 통째로 내려받았기 때문에 화면을 열 때도 주차를 바꿀 때도 몇 초씩 —
 * 조장 화면은 11~102초 — 걸렸다. 정작 화면이 쓰는 건 한 회차뿐이다.
 *
 * `members` 를 주면 그 사람들만 묻는다 (조장 화면 — 한 조, 몇 명).
 *
 * DB 는 시트보다 뒤처질 수 있지만 그 폭이 정해져 있다 —
 * GAS 10분 트리거가 시트와 DB 를 맞추고, 앱에서 저장한 것은 저장하는 그 자리에서
 * 밀어넣는다. 시트를 손으로 고친 직후가 급하면 '시트에서 지금 가져오기' 를 쓴다.
 *
 * 덮어쓰기 보호는 어차피 서버에서 한 번 더 걸린다 — GAS 가 시트의 현재 값을
 * 보고 O/X 가 아닌 칸이면 거부(kept)하므로, DB 가 뒤처져 있어도 '◎' 가 O/X 로
 * 덮이는 일은 없다.
 */
export async function loadAttendanceForSession(date, { members } = {}) {
  if (!date) return new Map();

  // 조회 화면: 조회할 때 받은 묶음에 자기 조의 **전 회차**가 들어 있다 — 서버에 다시 묻지 않는다.
  // (회차를 바꾸면 바로 그려지는 까닭이다. 새 값은 refreshLookup 이 뒤에서 받아 온다.)
  if (isPublic()) {
    const out = new Map();
    for (const m of state.members) {
      const v = (m.attendanceByDate || {})[date] ?? '';
      out.set(m._uuid, v);
      if (date === state.session) m.attendance = v || '';
    }
    notify({ type: 'session-attendance-loaded', session: date });
    return out;
  }

  const ids = members ? members.map(m => m._uuid).filter(Boolean) : null;
  if (ids && !ids.length) return new Map();
  const only = ids ? `&member_id=in.(${ids.join(',')})` : '';

  const rows = await sbSelect(
    `dg_attendance?select=member_id,status&session_date=eq.${encodeURIComponent(date)}${only}&order=member_id`
  );
  const byUuid = new Map(rows.map(r => [r.member_id, r.status ?? '']));

  // 물은 사람만 고친다. 묻지 않은 사람을 빈칸으로 덮으면 다른 화면이 들고 있던 값이 지워진다.
  const asked = ids ? new Set(ids) : null;
  for (const m of state.members) {
    if (asked && !asked.has(m._uuid)) continue;
    m.attendanceByDate = m.attendanceByDate || {};
    m.attendanceByDate[date] = byUuid.get(m._uuid) ?? '';
    if (date === state.session) m.attendance = m.attendanceByDate[date] || '';
  }

  notify({ type: 'session-attendance-loaded', session: date });
  return byUuid;
}

/**
 * 한 조의 전 회차 출결. 조장 화면의 전체 출석표가 쓴다.
 *
 * 렌더러에는 `getStatus` 로 넘긴다 (CLAUDE.md 5 · docs/HANDOVER.md 함정 1).
 * m.attendanceByDate 는 이제 **읽은 회차만** 들어 있어서, 안 넘기면 한 열만 찬다.
 *
 * @returns Map(uuid → Map('YYYY-MM-DD' → status)) — getAttendanceHistory 와 같은 모양
 */
export async function getTeamAttendance(members) {
  const out = new Map();
  const ids = (members || []).map(m => m._uuid).filter(Boolean);
  if (!ids.length) return out;

  // 조회 화면: 묶음으로 받은 값(과 그 뒤 저장한 값)이 각 사람의 attendanceByDate 에 있다.
  if (isPublic()) {
    const want = new Set(ids);
    for (const m of state.members) {
      if (!want.has(m._uuid)) continue;
      out.set(m._uuid, new Map(Object.entries(m.attendanceByDate || {})
        .map(([d, v]) => [d, String(v ?? '').trim()])));
    }
    return out;
  }

  const rows = await sbSelect(
    `dg_attendance?select=member_id,session_date,status&member_id=in.(${ids.join(',')})` +
    `&order=member_id,session_date`
  );
  for (const r of rows) {
    if (!out.has(r.member_id)) out.set(r.member_id, new Map());
    out.get(r.member_id).set(r.session_date, String(r.status ?? '').trim());
  }
  return out;
}

/**
 * 지나간 회차 전체의 출결을 한 번에 받는다. 결석 현황이 쓴다.
 *
 * 회차마다 따로 부르면 20회차면 20번 왕복이다. 한 번에 받아 사람별로 접는다.
 * 인원 250명 × 20회차 = 5000행 정도라 order 를 붙여 나눠 받으면 된다.
 *
 * 기수를 dg_members 로 좁힌다 — 지난 기수 행까지 세면 결석 수가 부풀어
 * 엉뚱한 사람이 하차 대상으로 올라온다.
 *
 * @returns Map(uuid → Map('YYYY-MM-DD' → status))
 */
export async function getAttendanceHistory() {
  const cohortId = state.cohortId || await getActiveCohortId();
  const enc = encodeURIComponent(cohortId);

  const rows = await sbSelect(
    `dg_attendance?select=member_id,session_date,status,` +
    `dg_members!inner(cohort_id)&dg_members.cohort_id=eq.${enc}` +
    `&order=member_id,session_date`
  );

  const out = new Map();
  for (const r of rows) {
    if (!out.has(r.member_id)) out.set(r.member_id, new Map());
    out.get(r.member_id).set(r.session_date, String(r.status ?? '').trim());
  }
  return out;
}

/**
 * 출결 표기가 '결석' 인가.
 *
 * X 만 결석이다. 빈칸은 '아직 안 찍음' 이지 결석이 아니고, ◎(지난 기수 이수) ·
 * −(수업 없음) · 돌봄 도 결석이 아니다. 여기서 빈칸을 결석으로 세면 이번 주
 * 출석을 아직 안 찍은 조가 통째로 하차 대상으로 올라온다.
 */
export function isAbsent(status) {
  return String(status ?? '').trim().toUpperCase() === 'X';
}

/**
 * 시트가 '과제' 로 인정해 준 칸.
 *
 * 출석부(DB) 시트에 붙은 GAS(`과제소감문출석.gs`)가, 과제+소감문을 낸 사람의
 * 결석 칸(X)을 '과제' 로 바꿔 놓는다. 사람이 확인하고 찍은 값이므로 앱이
 * 다시 따지지 않는다. 자세한 것은 docs/RULES.md.
 */
export const MAKEUP_STATUS = '과제';

export function isMakeup(status) {
  return String(status ?? '').trim() === MAKEUP_STATUS;
}

/**
 * 출석으로 세는가. O 와 '과제'.
 *
 * 화면 네 곳이 저마다 `=== 'O'` 를 쓰고 있었다. 한 곳만 고치면 같은 사람의
 * 출석 수가 화면마다 달라진다 — 여기 하나만 본다.
 */
export function isPresent(status) {
  return String(status ?? '').trim().toUpperCase() === 'O' || isMakeup(status);
}

/**
 * 현장에 안 왔는가. 결석(X) + 과제 인정.
 *
 * 결석자 명단이 보는 것이 이것이다. 교역자 출석관리 원칙 1·3 — 결석자
 * 심방 때 과제·소감문 제출을 확인해야 하므로, **과제를 냈어도 명단에서
 * 빠지면 안 된다.** 출석 인정(isPresent)과 현장 참석은 다른 물음이다.
 */
export function isMissing(status) {
  return isAbsent(status) || isMakeup(status);
}

/**
 * 돌봄으로 섬긴 주.
 *
 * 출석 집계에서는 여전히 '그 외' 다 — isPresent 에 넣으면 조 요약·결석 현황·
 * 하차 검토가 한꺼번에 바뀐다. 여기서 따로 두는 까닭은 **과제 안내 하나** 때문이다:
 * 그 자리에 있었으니 예습과제는 묻고, 소감문은 안 묻는다 (homeworkRule).
 *
 * 시트에 적힌 그대로 견준다 — isMakeup('과제') 과 같은 규칙이다.
 */
export const CARE_STATUS = '돌봄';

export function isCare(status) {
  return String(status ?? '').trim() === CARE_STATUS;
}

/**
 * 출석 인정 대상인 제출인가 — 과제 **종류**를 본다.
 *
 * 폼의 '어떤 과제인가요?' 값이 `dg_homework.kind` 로 들어온다. 과제만 낸 것과
 * 과제+소감문을 낸 것은 다른 이야기인데, 앱은 오랫동안 `select=lecture` 만 해서
 * **그 강의에 제출이 하나라도 있으면** 인정으로 쳤다. 과제만 낸 사람이 화면에서
 * '과제+소감문 제출' 로 읽히던 것이 그것이다.
 *
 * ⚠️ 시트에 붙은 GAS(`scripts/gas/sheet-bound/과제소감문출석.gs`)와 **같은 규칙**이다.
 *      if (String(assignment).indexOf('과제+소감문') === -1) return;
 * 공백을 지우거나 대소문자를 맞추지 않는다 — GAS 가 안 하기 때문이다.
 * **한쪽만 바꾸면** 시트는 '과제' 로 안 바꿨는데 화면은 인정하는 어긋남이 난다.
 */
export const HOMEWORK_FULL = '과제+소감문';

export function isFullHomework(kind) {
  return String(kind ?? '').indexOf(HOMEWORK_FULL) !== -1;
}

/**
 * 그 회차에 **무엇을 요구하는가.** 출결 표기가 정한다.
 *
 *   'full' 과제+소감문이라야 인정 — 결석(X)을 메우는 제출이다 (공지 규칙 5)
 *   'any'  예습과제만 내면 끝. 종류를 안 가린다
 *   'none' 아무것도 묻지 않는다
 *
 * **빈칸이 'none' 인 것이 핵심이다.** 빈칸은 아래 셋 중 하나인데 앱은 구별할
 * 수 없고, 셋 다 요구할 근거가 없다.
 *   · 합류 전      — 명단에 들어오기 전 회차
 *   · 하차 기간    — 나갔다가 돌아온 사람의 그 사이. DG 는 재합류가 있다.
 *                    7월 합류 → 8월 하차 → 10월 재합류이면 8~9월은 비어 있다.
 *   · 아직 저장 전 — 조장이 그 회차를 아직 안 찍었다
 *
 * **돌봄은 'any' 다.** 그 자리에 있었으므로 예습과제는 낼 수 있고, 내야 한다.
 * 소감문은 결석을 메우는 것이라 묻지 않는다.
 *
 * **'과제' 는 'none' 이다.** 시트가 이미 과제+소감문을 확인하고 찍은 값이다.
 * 제출 기록(dg_homework)은 동기화로만 와서 몇 시간 늦는다 — 그 사이 'any' 로
 * 읽으면 칸은 '과제' 인데 목록은 '예습과제 안 냄' 이라고 말했다.
 *
 * −(수업 없음) · ◎(지난 기수 이수) 는 사람이 시트에 일부러 넣은 예외 표기다.
 * 예외라고 적어 둔 칸에 과제를 묻지 않는다. 뜻을 모르는 그 밖의 표기도 같다.
 *
 * ⚠️ 예전에는 '첫 기록이 찍힌 회차부터 센다' 는 창으로 가렸다. 그것은 하차를
 *    담지 못했고(첫 기록은 7월이라 8~9월이 딸려 나왔다), 빈칸→X 저장이
 *    지난 회차를 채우면 창 자체가 1주차로 밀려 무력해졌다.
 */
export function homeworkRule(status) {
  // '과제' 가 isPresent 보다 먼저다 — isPresent 는 '과제' 도 출석으로 센다.
  if (isMakeup(status)) return 'none';                      // 과제 (시트가 확인함)
  if (isAbsent(status)) return 'full';                      // X
  if (isPresent(status) || isCare(status)) return 'any';    // O · 돌봄
  return 'none';                                            // 빈칸 · − · ◎
}

/** 낸 종류를 화면에 적을 글자로. 종류가 비어 있는 옛 기록도 있다. */
export function homeworkKindLabel(kinds) {
  const named = (kinds || []).filter(Boolean);
  return named.length ? named.join(' · ') : '종류 미기재';
}

/**
 * 앱이 쓸 수 있는 출결 값인가.
 *
 * '◎'(지난 기수 이수) · '−'(집계 제외) · '돌봄' 같은 표기는 사람이 시트에
 * 직접 넣은 것이고 앱은 그 뜻을 모른다. 화면에서 덮어쓸 수 있게 두면
 * 무심코 누른 한 번에 지난 기수 기록이 사라진다. 고쳐야 하면 시트에서 고친다.
 *
 * GAS 의 DG_ALLOWED_STATUS 와 같은 규칙이다 — 한쪽만 바꾸면 저장이 조용히
 * 거부되거나(kept) 화면과 시트가 어긋난다.
 */
export function isEditableStatus(v) {
  const s = String(v || '').trim().toUpperCase();
  return s === '' || s === 'O' || s === 'X';
}

/** 지금 화면이 보고 있는 회차 (YYYY-MM-DD). */
export function getSession() {
  return state.session;
}

/** 회차를 바꾸고 각 인원의 표시값을 그 회차 것으로 맞춘다. */
export function setSession(date) {
  if (!state.sessions.some(s => s.date === date)) return false;
  state.session = date;
  for (const m of state.members) {
    m.attendance = (m.attendanceByDate || {})[date] || '';
  }
  notify({ type: 'session-changed', session: date });
  return true;
}

/**
 * 출결 저장.
 *
 * 사람이 시트에 직접 넣은 다른 표기(돌봄 · ◎ · 과제 …)는 GAS 가 거부한다(kept).
 *
 * **`seen` — 화면에 띄웠던 값.** DB 는 시트보다 최대 10분 뒤처진다(10분 트리거).
 * 그 사이 시트에 손으로 넣은 O 를 화면은 빈칸으로 보여주고, 조장이 그대로 저장하면
 * X 가 나가 **시트의 O 가 말없이 덮였다.** 그래서 사람마다 화면에 띄웠던 값을 함께
 * 보낸다. GAS(v32~)는 시트의 지금 칸이 그 값과 다르면 쓰지 않고 `changed` 로
 * 돌려준다 — 이미 잡고 있는 잠금 안에서 견주므로 왕복이 늘지 않는다.
 * GAS v31 은 seen 을 모르니 무시한다 (예전처럼 쓴다).
 *
 * @param {string} session  'YYYY-MM-DD'
 * @param {Array}  changes  [{ name, phone, status, seen? }, ...]
 * @returns {{ saved, kept, missing, changed: [{ id, name, current }], dbPushed }}
 */
export async function saveAttendance(session, changes) {
  if (!session) throw new Error('회차가 지정되지 않았습니다.');
  if (!changes || !changes.length) return { saved: 0, missing: [] };

  // 관리자 세션이 있으면 토큰을 함께 보낸다. GAS(v34~)는 **기록을 지우는 저장**(빈 값)을
  // 관리자 토큰이 있을 때만 받는다. O/X 저장은 토큰 없이도 된다 (조장 화면).
  const token = await adminTokenOrNull();
  // 조회 화면에서는 **누가 저장하는지**를 함께 보낸다 — 조회한 그 사람(이름+뒤 4자리).
  // GAS(v35~)가 시트 명단에서 그 사람이 조장 · 서브튜터 · 관리자인지, 저장하려는 사람이
  // 전부 그 사람의 조인지 확인한 뒤에만 쓴다. 예전에는 주소만 알면 누구나 O/X 를 썼다.
  const by = isPublic() && state.lookup
    ? { name: state.lookup.name, phone: state.lookup.phone } : null;
  const res = await fetch(GAS_API_URL, {
    method: 'POST',
    // application/json 으로 보내면 preflight 때문에 CORS 로 막힌다.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ session, batch: changes, ...(by ? { by } : {}), ...(token ? { token } : {}) }),
  });
  const result = await res.json();
  if (!result.success) throw new Error(gasFailureMessage(result, '출결 저장 실패'));

  // 시트에 이미 다른 표기가 있어 두고 온 사람(kept)과, 시트에서 행을 못 찾은
  // 사람(missing)은 실제로 저장되지 않았다. 화면에 반영하면 저장된 것처럼
  // 보이고, 다음 갱신 때 조용히 옛 값으로 되돌아간다.
  const keptIds = new Set((result.kept || []).map(s => String(s).replace(/\(.*\)$/, '')));
  const missingIds = new Set((result.missing || []).map(String));
  // 시트가 먼저 바뀌어 안 쓴 사람(changed) — 화면은 **시트의 지금 값**으로 맞춘다.
  const changedCur = new Map((result.changed || []).map(x => [String(x.id), String(x.current ?? '')]));

  const put = (m, v) => {
    m.attendanceByDate = m.attendanceByDate || {};
    m.attendanceByDate[session] = v;
    if (session === state.session) m.attendance = v;
  };
  const changed = [];
  for (const c of changes) {
    const m = state.members.find(x => x.name === c.name && x.phone === c.phone);
    if (!m || keptIds.has(m.id) || missingIds.has(m.id)) continue;
    if (changedCur.has(m.id)) {
      put(m, changedCur.get(m.id));
      changed.push({ id: m.id, name: m.name, phone: m.phone, current: changedCur.get(m.id) });
      continue;
    }
    put(m, c.status);
  }

  return {
    saved: result.saved || 0,
    kept: result.kept || [],
    missing: result.missing || [],
    changed,
    // false 면 시트에는 들어갔지만 DB 에는 아직 — 다른 기기는 10분 트리거 뒤에 본다.
    // v18 이전 GAS 처럼 이 값을 안 주면 undefined 다 (알리지 않는다).
    dbPushed: result.dbPushed,
  };
}

// ============================================================================
// 김밥 신청 (v143) — supabase/dg_lunch_request.sql · GAS v37 action:'lunch'
//
// 원본은 시트의 DG신청 탭이다. 앱은 GAS 로 보내고, GAS 가 시트에 적은 뒤 DB 에 넣는다.
// **받는 중인가 · 무슨 달 · 어느 주인가는 DB 함수 dg_lunch_window 하나가 정한다.**
// ============================================================================

/**
 * 조장 화면 — 지금 받는 김밥 신청. 받는 중이 아니거나 조장이 아니면 null.
 *
 * 사람마다 dates 는 받을 날짜들이다. 아직 앱에 저장한 적이 없는 사람은 시트에서 온
 * 신청(폼으로 미리 낸 것)으로 채운다 — 이미 낸 사람을 안 낸 것처럼 보여주지 않는다.
 *
 * @returns {{ month, dates, classDates, closeOn, notes: string[], entered: boolean,
 *             people: Map(uuid → { saved: boolean, dates: string[], prev: boolean }) } | null}
 */
export function getLunchRequest() {
  const team = state.lookup?.team;
  const req = team?.lunchRequest;
  if (!isPublic() || !req) return null;

  const saved = new Map((req.saved || []).map(r => [r.member_id, r.dates || []]));
  const applied = new Map();
  for (const l of team.lunch) {
    if (!applied.has(l.member_id)) applied.set(l.member_id, new Set());
    applied.get(l.member_id).add(l.session_date);
  }
  // 지난달 = 이 달 앞에서 수업이 있었던 마지막 달. 한 번이라도 신청했으면 '지난달 신청' 이다.
  const prevMonth = state.sessions.map(s => s.date.slice(0, 7)).filter(m => m < req.month).pop() || '';

  const people = new Map();
  for (const m of state.members) {
    const have = applied.get(m._uuid) || new Set();
    people.set(m._uuid, {
      saved: saved.has(m._uuid),
      dates: saved.get(m._uuid) || req.dates.filter(d => have.has(d)),
      prev: !!prevMonth && [...have].some(d => d.startsWith(prevMonth)),
    });
  }
  return {
    month: req.month, dates: req.dates, classDates: req.class_dates, closeOn: req.close_on,
    notes: req.notes || [], entered: saved.size > 0, people,
  };
}

/**
 * 김밥 신청 저장. 조장이면 자기 조만 · 받는 동안만, 관리자면 언제나 (GAS 가 확인한다).
 *
 * ⚠️ 목록을 `batch` 라는 이름으로 보내지 않는다. 옛 GAS(v36 까지)는 action:'lunch' 를 몰라
 *    출석 저장으로 읽는다 — status 가 없으니 **빈 값**이 되고, 관리자 토큰이 있으면 그날
 *    출석이 지워진다. `people` 이면 옛 GAS 는 '저장할 대상이 없습니다' 로 끝낸다.
 *
 * @param {string} month  'YYYY-MM'
 * @param {Array<{ id, name, phone, dates: string[] }>} people  id 는 화면용(_uuid)
 * @returns {Promise<{ saved: number, missing: string[] }>}
 */
export async function saveLunch(month, people) {
  const token = await adminTokenOrNull();
  const by = isPublic() && state.lookup
    ? { name: state.lookup.name, phone: state.lookup.phone } : null;
  // GAS 는 한 번에 100명까지 받는다 (DG_MAX_BATCH). 기간을 바꿔 전원을 맞출 때만 넘는다.
  if (people.length > 100) {
    const first = await saveLunch(month, people.slice(0, 100));
    const rest = await saveLunch(month, people.slice(100));
    return { saved: first.saved + rest.saved, missing: [...first.missing, ...rest.missing] };
  }
  const res = await fetch(GAS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'lunch', month,
      people: people.map(({ name, phone, dates }) => ({ name, phone, dates })),
      ...(by ? { by } : {}), ...(token ? { token } : {}),
    }),
  });
  const result = await res.json();
  if (!result.success) {
    const err = new Error(!(result.version >= 37)
      ? '스크립트가 아직 옛 버전입니다. 관리자에게 알려 주세요 (doGet.js v37 재배포).'
      : gasFailureMessage(result, '김밥 신청을 저장하지 못했습니다.'));
    err.code = result.code || '';
    throw err;
  }

  // 받아 둔 묶음도 맞춘다 — 다시 조회하기 전에 화면이 옛 값으로 돌아가지 않게.
  const missing = new Set((result.missing || []).map(String));
  const team = state.lookup?.team;
  if (isPublic() && team?.lunchRequest?.month === month) {
    const done = people.filter(p => !missing.has(`${p.name}${p.phone}`.replace(/[^a-zA-Z0-9가-힣]/g, '')));
    const ids = new Set(done.map(p => p.id));
    team.lunchRequest.saved = (team.lunchRequest.saved || []).filter(r => !ids.has(r.member_id))
      .concat(done.map(p => ({ member_id: p.id, dates: p.dates })));
    team.lunch = team.lunch.filter(l => !(ids.has(l.member_id) && l.session_date.startsWith(month)))
      .concat(done.flatMap(p => p.dates.map(d => ({ member_id: p.id, session_date: d }))));
  }
  return { saved: result.saved || 0, missing: [...missing] };
}

const lunchRpc = (name, args) => adminRpc(name, args,
  '김밥 신청 표가 아직 없습니다 — supabase/dg_lunch_request.sql 을 실행했는지 확인하세요.');

/** 관리자 화면 — 설정 · 달 목록 · 메모 · 그 달의 신청. month 를 안 주면 지금 받을 달. */
export const getLunchAdmin = (month = null) => lunchRpc('dg_lunch_admin', { p_month: month });
/** mode: 'auto' · 'open' · 'closed'. open 이면 어느 달을 여는지(month)도. */
export const setLunchMode = (mode, month) => lunchRpc('dg_lunch_set_mode', { p_mode: mode, p_month: month });
/** 달의 기간. closeOn 이 null 이면 '첫 수업 전날' 로 저절로 정해진다. */
export const saveLunchPeriod = (month, dates, closeOn) =>
  lunchRpc('dg_lunch_set_period', { p_month: month, p_dates: dates, p_close: closeOn });
/** 안내 메모. id 가 null 이면 새로, body 가 null 이면 지운다. */
export const saveLunchNote = (id, body) => lunchRpc('dg_lunch_set_note', { p_id: id, p_body: body });

/** 시트에서 온 김밥 신청(dg_lunch) — 그 날짜들만. Map(uuid → 날짜 배열) */
export async function getSheetLunch(dates) {
  const out = new Map();
  if (!dates.length) return out;
  const rows = await sbSelect(`dg_lunch?select=member_id,session_date&cohort_id=eq.${encodeURIComponent(state.cohortId)}`
    + `&session_date=in.(${dates.join(',')})&applied=is.true&order=member_id,session_date`);
  for (const r of rows) {
    if (!out.has(r.member_id)) out.set(r.member_id, []);
    out.get(r.member_id).push(r.session_date);
  }
  return out;
}

// ============================================================================
// 온라인 성도의 현장참석 (v145) — supabase/dg_onsite.sql · GAS v38 action:'onsite'
//
// 원본은 시트의 '현장참석' 탭이다. 규칙은 docs/RULES.md '온라인 성도의 현장참석'.
// 김밥 신청과는 잇지 않는다.
// ============================================================================

/** 온라인 조의 사람인가 — 장소가 '온라인'. (오프라인 · 온라인DG 같은 다른 글자는 아니다) */
export const isOnlineMember = (m) => String(m?.location || '').trim() === '온라인';

const byDate = (rows) => new Map((rows || []).map(r => [r.session_date, { team: r.onsite_team || '', state: r.state }]));

/**
 * 조장 화면 — 온라인에서 올 수 있는 분(guests)과, 우리 조원의 현장 기록(own).
 * 조장이 아니거나 서버가 아직 모르면 null.
 *
 * guests 는 현장조가 우리 조인 분과, 현장조는 다른 조인데 어느 주에 우리 조로 온 분이다.
 * 앞의 분은 늘, 뒤의 분은 그 주에만 보인다 — 화면이 onsite(정해 둔 현장조)로 가른다.
 *
 * @returns {{ canAdd: boolean,
 *             guests: Array<{ id, name, phone, team, onsite, records: Map(날짜 → { team, state }) }>,
 *             own: Map(uuid → Map(날짜 → { team, state })) } | null}
 *   canAdd 는 명단에 없는 분을 찾아 더할 수 있는가 (온라인 조의 조장은 아니다)
 *   state 는 'came'(현장 참석) · 'planned'(사전 배정)
 */
export function getTeamOnsite() {
  const o = state.lookup?.team?.onsite;
  if (!isPublic() || !o) return null;
  const own = new Map();
  for (const r of o.own || []) {
    if (!own.has(r.member_id)) own.set(r.member_id, new Map());
    own.get(r.member_id).set(r.session_date, { team: r.onsite_team || '', state: r.state });
  }
  return {
    canAdd: !!o.can_add,
    guests: (o.guests || []).map(g => ({
      id: g.id, name: g.name, phone: g.phone || '', team: g.team || '', onsite: g.onsite_team || '', records: byDate(g.records),
    })),
    own,
  };
}

/**
 * 조장 화면 — 온라인 성도를 이름으로 찾는다. **두 글자부터, 맞는 분만** 온다 (서버가 조장인지 확인한다).
 * 뒤 4자리는 안 온다.
 *
 * @param {string} query  이름. 같은 온라인 조에 같은 이름이 둘이면 뒤 4자리까지 붙여야 한 분이 나온다
 * @returns {Promise<Array<{ id, name, team, onsite, week: { team, state } | null, same: number }>>}
 *   onsite 정해 둔 현장조 · week 그 주(session)의 기록
 *   same 이 0 이 아니면 같은 조에 같은 이름이 그만큼 있다는 줄이다 — id 가 없어 고를 수 없다
 */
export async function findOnsite(query, session) {
  let r;
  try {
    r = await sbRpc('dg_onsite_find', {
      p_name: state.lookup?.name || '', p_phone: state.lookup?.phone || '', p_query: query, p_session: session,
    });
  } catch (err) {
    console.log('온라인 성도 찾기 실패:', err);
    throw new Error('찾지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
  if (r?.limited) throw new Error('잠시 뒤에 다시 찾아 주세요.');
  return (r?.people || []).map(p => ({
    id: p.id || '', name: p.name, team: p.team || '', onsite: p.onsite_team || '', same: p.same || 0,
    week: p.week ? { team: p.week.onsite_team || '', state: p.week.state } : null,
  }));
}

/**
 * 관리자 — 정해 둔 현장조와 기록 전부.
 * @returns {Promise<{ teams: Map(uuid → 현장조), records: Map(uuid → Map(날짜 → { team, state })) }>}
 */
export async function getOnsiteAdmin() {
  const at = `&cohort_id=eq.${encodeURIComponent(state.cohortId)}`;
  let people, rows;
  try {
    [people, rows] = await Promise.all([
      sbSelect(`dg_onsite_members?select=member_id,onsite_team${at}&order=member_id`),
      sbSelect(`dg_onsite?select=member_id,session_date,onsite_team,state${at}&order=member_id,session_date`),
    ]);
  } catch (err) {
    console.log('현장참석 조회 실패:', err);
    throw new Error(/PGRST205|42P01|\(404\)/.test(err.message)
      ? '현장참석 표가 아직 없습니다 — supabase/dg_onsite.sql 을 실행했는지 확인하세요.'
      : /\(40[13]\)/.test(err.message) ? '관리자 로그인이 만료됐습니다. 다시 로그인해 주세요.'
        : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
  const records = new Map();
  for (const r of rows) {
    if (!records.has(r.member_id)) records.set(r.member_id, new Map());
    records.get(r.member_id).set(r.session_date, { team: r.onsite_team || '', state: r.state });
  }
  return { teams: new Map(people.filter(p => p.onsite_team).map(p => [p.member_id, p.onsite_team])), records };
}

/**
 * 현장참석 저장. 조장이면 온라인 성도의 '현장 참석' 만, 관리자면 현장조 · 사전 배정까지 (GAS 가 확인한다).
 *
 * ⚠️ 김밥과 같은 까닭으로 목록을 `batch` 라고 부르지 않는다 (saveLunch 머리말).
 *
 * @param {string} session  'YYYY-MM-DD'
 * @param {Array<{ id, name, phone?, team?, state?: 'came'|'planned'|'', onsite?: string }>} people
 *   state 를 안 주면 그 주 기록은 그대로, onsite 를 안 주면 현장조는 그대로.
 *   **찾아서 더한 분은 뒤 4자리를 모른다.** phone 이 없으면 고유 번호(id)로 보낸다 — 이름과 조로 보내면
 *   같은 조의 동명이인에게 적힐 수 있다.
 * @returns {Promise<{ saved: number, missing: string[], kept: Array<{ name, status }>, taken: Array<{ name, team }> }>}
 *   kept  — 출석 칸에 다른 표기(과제 · 돌봄 …)가 있어 O 를 안 넣은 분
 *   taken — 그새 다른 조에서 체크해 저장하지 않은 분
 */
export async function saveOnsite(session, people) {
  const token = await adminTokenOrNull();
  const by = isPublic() && state.lookup
    ? { name: state.lookup.name, phone: state.lookup.phone } : null;
  const res = await fetch(GAS_API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      action: 'onsite', session,
      people: people.map(({ id, name, phone, state: st, onsite }) => ({
        name, ...(phone ? { phone } : { uuid: id }), ...(st !== undefined ? { state: st } : {}), ...(onsite !== undefined ? { onsite } : {}),
      })),
      ...(by ? { by } : {}), ...(token ? { token } : {}),
    }),
  });
  const result = await res.json();
  if (!result.success) {
    const err = new Error(!(result.version >= 38)
      ? '스크립트가 아직 옛 버전입니다. 관리자에게 알려 주세요 (doGet.js v38 재배포).'
      : gasFailureMessage(result, '현장참석을 저장하지 못했습니다.'));
    err.code = result.code || '';
    throw err;
  }

  // 답은 보낸 차례(i)마다 { i, phone, onsite: 현장조, state, team: 이 주에 간 조, status: 출석 칸, kept, taken }.
  // 받아 둔 묶음과 출석 값을 맞춘다 — 다시 조회하기 전에 화면이 옛 값으로 돌아가지 않게.
  const kept = [], taken = [];
  const box = state.lookup?.team?.onsite;
  const mine = state.members.find(m => m._uuid === state.lookup?.selfId)?.team || '';
  for (const r of result.people || []) {
    const p = people[r.i];
    if (!p) continue;
    const who = `${p.name}(${p.phone || r.phone || p.team || ''})`;     // 동명이인이 있어도 누구인지 보이게
    if (r.taken) { taken.push({ name: who, team: r.taken }); continue; }
    if (r.kept) kept.push({ name: who, status: r.status });
    const m = state.members.find(x => x._uuid === p.id);
    if (m && p.state !== undefined) {
      m.attendanceByDate = m.attendanceByDate || {};
      m.attendanceByDate[session] = r.status ?? '';
      if (session === state.session) m.attendance = r.status ?? '';
    }
    if (isPublic() && box) {
      box.guests = box.guests || [];
      let g = box.guests.find(x => x.id === p.id);
      if (!g) box.guests.push(g = { id: p.id, name: p.name, phone: r.phone || '', team: p.team || '', records: [] });
      g.onsite_team = r.onsite || '';
      g.records = (g.records || []).filter(x => x.session_date !== session)
        .concat(r.state ? [{ session_date: session, onsite_team: r.team, state: r.state }] : []);
      // 체크를 풀어 우리 조와 이을 것이 없어진 분은 뺀다 (다시 조회해도 서버가 안 준다).
      if (g.onsite_team !== mine && !g.records.some(x => x.onsite_team === mine)) box.guests = box.guests.filter(x => x !== g);
    }
  }
  // 관리자 화면은 결석 현황 · 종이 출석부도 이 값을 쓴다. 다시 읽게 한다.
  if (!isPublic()) notify({ type: 'refresh' });
  return { saved: result.saved || 0, missing: (result.missing || []).map(String), kept, taken };
}

/**
 * 시트 → DB 동기화를 지금 실행한다 (GitHub Actions).
 *
 * 명단·편성·위치·과제는 2시간마다 도는 워크플로로만 DB 에 들어온다. 수업 직전에
 * 장소를 옮기거나 인원을 추가하면 그때까지 앱에 안 나오는데, 지금까지는 관리자가
 * GitHub 에 들어가 워크플로를 손으로 돌리는 것 말고 방법이 없었다.
 *
 * 워크플로 실행에는 토큰이 필요하고 그 토큰은 앱에 둘 수 없다. GAS 를 거친다.
 */
export async function requestSheetSync() {
  // 동기화 실행은 관리자만 (GAS v34~). 토큰을 함께 보낸다.
  const token = await adminTokenOrNull();
  const res = await fetch(GAS_API_URL, {
    method: 'POST',
    // application/json 으로 보내면 preflight 때문에 CORS 로 막힌다.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'sync', ...(token ? { token } : {}) }),
  });
  const result = await res.json();
  return {
    success: !!result.success,
    message: result.success ? (result.message || '') : gasFailureMessage(result, '요청 실패'),
  };
}

/**
 * 기수 마무리 백업 — 작업 시트의 탭과 보기용 시트의 지난 주차 탭을 줄 그대로 DB 에 담는다
 * (GAS v39 · supabase/dg_archive.sql). 그보다 옛 스크립트는 보기용을 빼고 담으므로 받지 않는다.
 *
 * 탭마다 나눠 부른다. 한 번에 하면 GAS 실행 한도(6분)에 걸린다. 같은 탭을 다시 불러도
 * 겹치지 않으므로(지우고 다시 넣는다), 응답이 끊긴 탭은 한 번 더 부른다.
 *
 * @param {(p: { tab: string, rows?: number, index: number, total: number }) => void} [onTab]
 *   탭을 시작할 때와 끝낼 때(rows 가 있다) 부른다
 * @returns {Promise<{ cohort: string, finishedAt: string, tabs: number, view: number, rows: number, skipped: string[] }>} view 는 보기용에서 담은 탭 수
 */
export async function backupCourse(onTab = () => {}) {
  const call = async (msg) => {
    const token = await adminTokenOrNull();
    const res = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'archive', ...msg, ...(token ? { token } : {}) }),
    });
    const result = await res.json();
    const old = !(result.version >= 39);
    if (result.success && !old) return result;
    const err = new Error(old
      ? '스크립트가 아직 옛 버전입니다. doGet.js v39 를 재배포한 뒤 다시 누르세요 (dev 계정 독립 프로젝트).'
      : gasFailureMessage(result, '백업하지 못했습니다.'));
    err.refused = true;      // GAS 가 까닭을 말했다 — 다시 불러도 같다
    throw err;
  };

  const { run, tabs, skipped } = await call({ step: 'start' });
  for (const [index, tab] of tabs.entries()) {
    onTab({ tab, index, total: tabs.length });
    let done;
    try {
      done = await call({ step: 'tab', run, tab });
    } catch (err) {
      if (err.refused) throw err;
      done = await call({ step: 'tab', run, tab });
    }
    onTab({ tab, rows: done.rows, index, total: tabs.length });
  }
  const end = await call({ step: 'finish', run });
  return { cohort: end.cohort, finishedAt: end.finishedAt, tabs: end.tabs, view: end.view, rows: end.rows, skipped: skipped || [] };
}

/** 마지막으로 **끝난** 백업. 없으면 null. 줄 내용(dg_archive)은 읽지 않는다 — 연락처가 있다. */
export async function getLastBackup() {
  const [row] = await sbSelect(
    'dg_archive_runs?select=cohort_id,finished_at,tabs&finished_at=not.is.null&order=started_at.desc&limit=1');
  return row ? { cohort: row.cohort_id, finishedAt: row.finished_at, tabs: row.tabs || {} } : null;
}

async function adminTokenOrNull() {
  try { return await getAdminToken(); } catch { return null; }
}

/**
 * 관리자 함수 하나를 부른다. 거절한 까닭을 화면에 보일 글로 바꾼다.
 * @param {string} missing  함수가 아직 없을 때(SQL 을 안 넣었을 때) 보일 글
 */
async function adminRpc(name, args, missing) {
  const token = await adminTokenOrNull();
  try {
    return await sbRpc(name, { p_cohort: state.cohortId, ...args }, token);
  } catch (err) {
    console.log(`${name} 실패:`, err);
    const say = (text) => Object.assign(new Error(text), { code: err.code });
    if (err.code === 'PGRST202') throw say(missing);
    if (!token || err.code === '42501' || err.code === 'PGRST301') {
      throw say('관리자 로그인이 만료됐습니다. 다시 로그인해 주세요.');
    }
    // P0001 = 함수가 일부러 거절한 것(raise exception). 그 글을 그대로 보인다.
    throw say(err.code === 'P0001' ? err.reason : '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }
}

// ============================================================================
// 출석부 메모 (관리자 화면 '출석부 출력') — 원본은 DB 다 (supabase/dg_print_memo.sql)
//
// 셋 다 **이 기수의 메모 전부**를 돌려준다: [{ id, date, text, place, teams }] (넣은 차례).
// 답이 안 오면 끝없이 기다리지 않는다 — 출석부가 메모 때문에 안 나오면 안 된다. 넣기 · 고치기 ·
// 지우기는 다시 해도 결과가 같아서, 답을 못 받았으면 그냥 한 번 더 누르면 된다.
// ============================================================================
const PRINT_MEMO_WAIT_MS = 10000;

function memoRpc(name, args) {
  let timer;
  const late = new Promise((_, no) => {
    timer = setTimeout(() => no(new Error('서버가 답하지 않습니다. 잠시 후 다시 시도해 주세요.')), PRINT_MEMO_WAIT_MS);
  });
  const work = adminRpc(name, args, '메모 표가 아직 없습니다 — supabase/dg_print_memo.sql 을 실행했는지 확인하세요.');
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export const getPrintMemos = () => memoRpc('dg_print_memos', {});
/** items: [{ id, date, text, place, teams }]. 같은 주차 · 글 · 곳이 있으면 그 메모에 조만 더해진다. */
export const addPrintMemos = (items) => memoRpc('dg_print_memo_add', { p_items: items });
/** 고치기. memo 가 null 이면 지운다. */
export const editPrintMemo = (id, memo) => memoRpc('dg_print_memo_edit', memo
  ? { p_id: id, p_text: memo.text, p_place: memo.place, p_teams: memo.teams }
  : { p_id: id, p_text: null });

/**
 * GAS 가 거절한 까닭을 화면에 보일 문구로.
 *
 * `admin-required` 는 관리자 토큰이 없거나 죽었다는 뜻이다 (GAS v34~). 토큰은 1시간짜리라
 * 새로 받지 못하면(오래 꺼 둔 탭 등) 이렇게 된다 — 할 일은 다시 로그인하는 것이다.
 */
function gasFailureMessage(result, fallback) {
  if (result && result.code === 'admin-required') {
    return '관리자 로그인이 만료됐습니다. 다시 로그인해 주세요.';
  }
  // 조장으로 확인되지 않았다 (GAS v35~). 시트 명단의 역할 · 조와 다르다는 뜻이다.
  if (result && result.code === 'not-tutor') {
    return '조장으로 확인되지 않아 저장하지 못했습니다. 다시 조회한 뒤 시도해 주세요. '
         + '계속되면 관리자에게 알려 주세요.';
  }
  return (result && result.message) || fallback;
}

// ============================================================================
// 구독·캐시 관리
// ============================================================================

export function subscribe(callback) {
  subscribers.add(callback);
  return () => subscribers.delete(callback);
}

// ============================================================================
// 자동 새로고침 (Polling)
//
// 무엇을 보는가가 전부다.
//
// 예전에는 dg_members.updated_at 을 봤다. 그런데 동기화는 dg_members 를
// **맨 먼저** 쓰고 dg_attendance 를 **맨 마지막**에 쓴다. 게다가 dg_members
// 에는 BEFORE UPDATE 트리거가 있어 값이 안 바뀌어도 시각이 튄다. 그래서
//
//   1. 첫 표가 끝나는 순간 "바뀌었다" 고 보고 새로 읽었고
//   2. 그때 출석·과제·김밥은 아직 하나도 안 들어와 있었으며
//   3. 폴링이 그 시각을 이미 본 것으로 올려 버려 **두 번째 새로고침이
//      영영 오지 않았다.** 다음 동기화(2시간 뒤)까지 옛 값을 붙들었다.
//
// 그래서 지금은 동기화가 **다 끝나고** 남기는 dg_sync_log 한 줄만 본다.
// 그 표가 아직 없으면(마이그레이션 전) dg_attendance.updated_at 으로
// 물러난다 — 그것도 맨 마지막에 쓰이고 트리거가 있어 upsert 마다 튄다.
// ============================================================================
const POLL_INTERVAL_MS = 120000;   // 평상시 2분
let lastSyncMark = null;           // 마지막으로 '읽었다' 고 확인한 표시
let pollTimer = null;
let pollBusy = false;              // 새로고침 중에 또 들어오지 않게
let pollGen = 0;                   // 다시 걸 때마다 올린다 (옛 루프가 살아남지 않게)
let pollUnloadHooked = false;

/**
 * **마지막 동기화 한 줄** — 언제 끝났고 몇 건이 들어갔나.
 *
 * 관리자 화면이 보여준다. 이 값을 화면에 안 띄웠더니, dg_sync_log 에 줄이
 * 하나도 안 쌓이는 채로 **51일이 지나도 아무도 몰랐다** (시퀀스 권한이 빠져
 * insert 가 막혔는데 스크립트는 경고만 남기고 지나갔다).
 *
 * 폴링이 쓰는 fetchSyncMark 와 같은 표를 읽지만 쓰임이 다르다 — 그쪽은
 * '바뀌었나' 만 보고, 이쪽은 사람에게 보여줄 값이다.
 *
 * @returns { finishedAt, seconds, members, attendance, lunch, homework } | null
 *   seconds — 버튼을 누른 때부터 걸린 시간. 모르면 null (supabase/dg_sync_seconds.sql)
 */
/**
 * 대상(기수)을 알고 있는가 — 받아 왔거나 지난번 것을 기억하고 있거나.
 *
 * 모르는 동안은 '동기화 기록이 없다' 고 말하면 안 된다. **모르는 것이지 없는 것이 아니다.**
 * 관리자 화면을 처음 여는 브라우저에서 명단이 오기 전 잠깐, 빨간 경고가 떴다 사라졌다.
 */
export function knowsCohort() {
  return !!(state.cohortId || getCachedCohortId());
}

export async function getLastSync(cohortId) {
  const id = cohortId || getCachedCohortId();
  if (!id) return null;
  const read = (cols) => sbSelect(
    `dg_sync_log?select=${cols}&cohort_id=eq.${encodeURIComponent(id)}&order=finished_at.desc&limit=1`);
  const cols = 'finished_at,members,attendance,lunch,homework';
  try {
    let rows;
    try {
      rows = await read(cols + ',seconds');
    } catch (err) {
      // 열이 아직 없으면 시각만 읽는다. 여기서 포기하면 멀쩡한 기록을 '없다' 고 말한다.
      if (!/seconds/.test(err?.message || '')) throw err;
      rows = await read(cols);
    }
    if (!rows || !rows.length) return null;     // 표는 있는데 줄이 없다
    const r = rows[0];
    return {
      finishedAt: r.finished_at || null,
      seconds: r.seconds ?? null,
      members: r.members ?? null,
      attendance: r.attendance ?? null,
      lunch: r.lunch ?? null,
      homework: r.homework ?? null,
    };
  } catch {
    return null;      // 표가 없다(404) — 화면은 '기록 없음' 으로 말한다
  }
}

/**
 * 동기화가 끝났다는 표시. 없으면 null 을 돌려주고 폴링은 조용히 쉰다.
 *
 * 표가 아직 없을 수 있으므로(supabase/dg_sync_log.sql 미실행) 실패하면
 * dg_attendance 로 물러난다. dg_attendance 에는 cohort_id 열이 없어서
 * getAttendanceHistory() 가 이미 쓰는 dg_members!inner 조인을 그대로 쓴다.
 */
async function fetchSyncMark(cohortId) {
  const enc = encodeURIComponent(cohortId);
  try {
    const rows = await sbSelect(
      `dg_sync_log?select=finished_at&cohort_id=eq.${enc}` +
      '&order=finished_at.desc&limit=1');
    if (rows && rows.length) return rows[0].finished_at || null;
    // 줄이 하나도 없다 = 표는 있는데 아직 동기화가 안 돌았다. 물러난다.
  } catch {
    // 표가 없다(404). 아래로.
  }
  // 조회 화면은 출결 표를 읽을 수 없다 (관리자만). 물러날 곳이 없으면 쉰다.
  if (isPublic()) return null;
  try {
    const rows = await sbSelect(
      'dg_attendance?select=updated_at,dg_members!inner(cohort_id)' +
      `&dg_members.cohort_id=eq.${enc}&order=updated_at.desc&limit=1`);
    if (rows && rows.length) return rows[0].updated_at || null;
  } catch {
    // 둘 다 못 읽으면 폴링은 아무것도 하지 않는다.
  }
  return null;
}

/**
 * 데이터가 바뀌면 저절로 다시 읽는다.
 *
 * @param {object|number} opts  숫자를 주면 intervalMs 로 본다 (옛 호출부 호환).
 * @param {number} opts.intervalMs  폴링 간격. 기본 2분.
 * @param {number} opts.burstMs     이 시간 동안만 intervalMs 로 촘촘히 보고,
 *                                  지나면 평상시 간격으로 돌아온다.
 *                                  '시트에서 가져오기' 직후에 쓴다.
 * @param {string} opts.since       지금 화면이 알고 있는 끝 표시. 화면을 연 지 2분이 안 되어 아직
 *                                  한 번도 안 봤을 때만 쓴다. 안 주면 첫 번째로 본 것을 기준으로
 *                                  삼는데, 다른 창에 다녀오는 사이 끝났으면 그 끝 표시가 기준이
 *                                  되어 새로 읽지 않는다.
 */
export function startAutoRefresh(opts = {}) {
  const { intervalMs = POLL_INTERVAL_MS, burstMs = 0, since = null } =
    (typeof opts === 'number') ? { intervalMs: opts } : (opts || {});

  stopAutoRefresh();
  if (lastSyncMark === null) lastSyncMark = since;
  // 돌고 있던 tick 이 await 중이면 그 finally 가 타이머를 다시 건다.
  // 세대를 올려 두면 옛 루프는 거기서 스스로 멈춘다 (안 그러면 둘이 같이 돈다).
  const gen = ++pollGen;

  const burstUntil = burstMs > 0 ? Date.now() + burstMs : 0;

  // setInterval 이 아니라 타이머를 다시 거는 방식이다. 한 번의 새로고침이
  // 간격보다 오래 걸려도 겹쳐 들어오지 않는다.
  const tick = async () => {
    pollTimer = null;
    if (gen !== pollGen) return;
    try {
      // 배경 탭에서는 쉰다. 돌아오면 다음 차례에 알아서 따라잡는다.
      if (typeof document !== 'undefined' && document.hidden) return;
      if (pollBusy) return;

      // 조회 화면은 조회한 뒤에야 대상(기수)을 안다. 아직 아무도 안 봤으면 볼 것도 없다.
      const cohortId = state.cohortId || (isPublic() ? null : await getActiveCohortId());
      if (!cohortId) return;

      const mark = await fetchSyncMark(cohortId);
      if (!mark) return;

      if (lastSyncMark === null) { lastSyncMark = mark; return; }
      if (mark === lastSyncMark) return;

      // ⚠️ 깃발은 **새로고침이 성공한 뒤에** 올린다. 먼저 올리면 한 번
      // 실패했을 때 다시 시도할 근거가 사라진다 (예전 버그가 그랬다).
      pollBusy = true;
      try {
        await ensureLoaded({ forceRefresh: true });
        lastSyncMark = mark;
      } finally {
        pollBusy = false;
      }
    } catch (err) {
      console.log('자동 새로고침 실패 — 다음 차례에 다시 시도합니다:', err);
    } finally {
      if (gen === pollGen) {
        const next = (burstUntil && Date.now() < burstUntil) ? intervalMs : POLL_INTERVAL_MS;
        pollTimer = setTimeout(tick, next);
      }
    }
  };

  pollTimer = setTimeout(tick, intervalMs);

  if (!pollUnloadHooked && typeof window !== 'undefined') {
    pollUnloadHooked = true;
    window.addEventListener('beforeunload', stopAutoRefresh);
  }
}

/** 폴링을 멈춘다. 다시 부르려면 startAutoRefresh(). */
export function stopAutoRefresh() {
  pollGen++;
  if (pollTimer) { clearTimeout(pollTimer); pollTimer = null; }
}
