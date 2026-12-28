// 온라인 성도 현장참석의 가짜 서버 — supabase/dg_onsite.sql 과 GAS action:'onsite' 와 **같은 규칙**.
//
// 화면 검증과 미리보기가 쓴다. SQL 이 진짜로 이렇게 도는지는 verify-db 가, GAS 가 시트에
// 이렇게 적는지는 verify-gas-save 가 진짜 코드로 본다.
//
// 브라우저에서도 그대로 도는 순수 함수만 둔다 (미리보기가 페이지 안에 넣는다).
//
// fx.onsite = { teams: { uuid: 현장조 }, records: [{ member_id, session_date, onsite_team, state }] }
//   prev  — 체크하기 전 출석 값 · fresh — 조장이 더하면서 현장조가 처음 정해졌다
//           (시트에서는 둘 다 '현장참석' 탭 칸의 메모)

const ONLINE = '온라인';
const TUTOR = /조장|서브튜터|관리자/;
export const onsiteFx = (fx) => (fx.onsite = fx.onsite || { teams: {}, records: [] });
const plain = ({ session_date, onsite_team, state }) => ({ session_date, onsite_team, state });
const byDate = (a, b) => a.session_date.localeCompare(b.session_date);
const isOnline = (m) => String(m?.location ?? '').trim() === ONLINE;
const active = (fx) => (fx.members || []).filter(m => (m.status ?? 'active') === 'active');
const byTeam = (a, b) => String(a.team).localeCompare(String(b.team)) || (a.team_no ?? 0) - (b.team_no ?? 0) || a.name.localeCompare(b.name);
const squash = (v) => String(v ?? '').replace(/\s/g, '').normalize('NFC');

/** dg_lookup 이 조장에게 주는 것 */
export function onsiteForTeam(fx, me, mates) {
  const o = onsiteFx(fx);
  const own = new Set(mates.map(m => m.id));
  return {
    can_add: !isOnline(me),
    guests: active(fx)
      .filter(m => m.cohort_id === me.cohort_id && !own.has(m.id)
        && (o.teams[m.id] === me.team || o.records.some(r => r.member_id === m.id && r.onsite_team === me.team)))
      .sort(byTeam)
      .map(m => ({ id: m.id, name: m.name, phone: m.phone ?? '', team: m.team ?? '', onsite_team: o.teams[m.id] || '',
                   records: o.records.filter(r => r.member_id === m.id).sort(byDate).map(plain) })),
    own: o.records.filter(r => own.has(r.member_id))
      .sort((a, b) => a.member_id.localeCompare(b.member_id) || byDate(a, b))
      .map(r => ({ member_id: r.member_id, ...plain(r) })),
  };
}

/**
 * dg_onsite_find — 온라인 성도를 이름으로 찾는다. 뒤 4자리는 주지 않는다.
 * 같은 온라인 조에 같은 이름이 둘이면 누구인지 가를 수 없으므로 한 줄로 묶고 id 를 안 준다 (same: 몇 분).
 * 이름 뒤에 4자리까지 넣으면 그 한 분만.
 */
export function onsiteFind(fx, { p_name, p_phone, p_query, p_session }) {
  const o = onsiteFx(fx);
  const me = active(fx).find(m => squash(m.name) === squash(p_name) && String(m.phone ?? '') === String(p_phone ?? ''));
  const [, q, digits] = squash(p_query).replace(/[ㄱ-ㅎㅏ-ㅣ]/g, '').match(/^(.*?)(\d*)$/);
  const tail = digits.length === 4 ? digits : '';                  // 덜 친 번호는 떼고 본다
  if (!me || !TUTOR.test(me.role || '') || !me.team || isOnline(me) || q.length < 2) return { people: [] };
  const all = active(fx).filter(m => m.cohort_id === me.cohort_id && isOnline(m));
  const hits = all.filter(m => (tail ? squash(m.name) === q && String(m.phone) === tail : squash(m.name).includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name) || byTeam(a, b));
  const people = [];
  for (const m of hits) {
    const same = all.filter(x => squash(x.name) === squash(m.name) && x.team === m.team).length;
    if (!tail && same > 1) {
      if (!people.some(p => p.same && p.name === m.name && p.team === m.team)) people.push({ name: m.name, team: m.team ?? '', same });
      continue;
    }
    const w = o.records.find(r => r.member_id === m.id && r.session_date === p_session);
    people.push({ id: m.id, name: m.name, team: m.team ?? '', onsite_team: o.teams[m.id] || '',
                  week: w ? { onsite_team: w.onsite_team, state: w.state } : null });
  }
  return { people: people.slice(0, 5) };
}

/** 관리자 화면이 읽는 두 표. 다른 표면 null */
export function onsiteTable(fx, name) {
  const o = onsiteFx(fx);
  if (name === 'dg_onsite_members') return Object.entries(o.teams).map(([member_id, onsite_team]) => ({ member_id, onsite_team }));
  if (name === 'dg_onsite') return o.records.map(r => ({ member_id: r.member_id, ...plain(r) }));
  return null;
}

/** GAS action:'onsite' 의 답 */
export function onsiteSave(fx, body, today, { admin = false } = {}) {
  admin = admin && !body.by;                  // 관리자로 로그인한 브라우저의 조장 화면은 조장의 규칙대로
  const o = onsiteFx(fx);
  const no = (message, code = '') => ({ success: false, version: 38, code, message });
  const find = (p) => {
    // 찾아서 더한 분은 뒤 4자리를 모른다 — 고유 번호(uuid)로 온다
    const hit = active(fx).filter(m => (p.uuid ? m.id === p.uuid : m.name === p.name && String(m.phone) === String(p.phone)));
    return hit.length === 1 ? hit[0] : null;
  };
  if (!(fx.sessions || []).some(s => s.session_date === body.session)) return no('회차를 찾지 못했습니다.');
  const by = body.by && find(body.by);
  if (!admin) {
    if (!by || !TUTOR.test(by.role || '')) return no('조장 · 서브튜터만 현장참석을 저장할 수 있습니다.');
    if (isOnline(by)) return no('현장참석은 현장조의 조장이 저장합니다.');
    if (body.people.some(p => p.onsite !== undefined || (p.state !== 'came' && p.state !== ''))) return no('현장조와 사전 배정은 관리자만 정할 수 있습니다.');
    if (body.people.some((p) => { const m = find(p); return m && !isOnline(m) && o.teams[m.id] !== by.team; })) return no('온라인 조의 분만 더할 수 있습니다.');
  }
  if (body.session > today && body.people.some(p => p.state === 'came')) return no('아직 안 지난 주차에는 현장 참석을 저장할 수 없습니다.');
  if (body.session < today && body.people.some(p => p.state === 'planned')) return no('지난 주차에는 사전 배정을 할 수 없습니다.');
  if (body.people.some(p => p.onsite && !active(fx).some(m => m.team === p.onsite && !isOnline(m)))) return no('명단에 없는 현장조입니다.');
  if (admin && body.people.some((p) => { const m = find(p); return m && p.state && !(p.onsite ?? o.teams[m.id]); })) return no('현장조를 먼저 정해 주세요.');

  const missing = [], people = [];
  body.people.forEach((p, i) => {
    const m = find(p);
    if (!m) { missing.push(p.name); return; }
    const was = o.records.find(r => r.member_id === m.id && r.session_date === body.session);
    if (!admin && was && was.onsite_team !== by.team && (was.state === 'came' || p.state === '')) {
      people.push({ i, taken: was.onsite_team });
      return;
    }
    if (p.onsite !== undefined) {
      // 안 지난 주의 기록은 새 현장조를 따라간다. 지난 주의 기록은 그때 간 조로 남는다
      const old = o.teams[m.id];
      if (p.onsite) for (const r of o.records) if (r.member_id === m.id && r.session_date >= today && r.onsite_team === old) r.onsite_team = p.onsite;
      if (p.onsite) o.teams[m.id] = p.onsite; else delete o.teams[m.id];
    }
    const cell = (fx.attendance = fx.attendance || []).find(a => a.member_id === m.id && a.session_date === body.session);
    let status = cell?.status ?? '', kept = false;
    const put = (v) => {
      fx.attendance = fx.attendance.filter(a => !(a.member_id === m.id && a.session_date === body.session));
      if (v) fx.attendance.push({ member_id: m.id, session_date: body.session, status: v });
      status = v;
    };
    if (p.state !== undefined) {
      let { prev, fresh } = was || {};
      if (p.state === 'came') {
        if (['', 'O', 'X'].includes(status.toUpperCase())) {
          if (was?.state !== 'came') prev = status;
          put('O');
        } else kept = true;
        if (!o.teams[m.id]) { o.teams[m.id] = by.team; fresh = true; }
      } else {
        if (was?.state === 'came' && prev !== undefined && status.toUpperCase() === 'O') put(prev);
        if (!p.state && fresh && p.onsite === undefined && !o.records.some(r => r.member_id === m.id && r !== was)) delete o.teams[m.id];
        prev = undefined; fresh = undefined;
      }
      o.records = o.records.filter(r => r !== was);
      if (p.state) o.records.push({ member_id: m.id, session_date: body.session, onsite_team: admin ? o.teams[m.id] : by.team, state: p.state, prev, fresh });
    }
    const now = o.records.find(r => r.member_id === m.id && r.session_date === body.session);
    people.push({ i, phone: m.phone ?? '', onsite: o.teams[m.id] || '', state: now?.state || '', team: now?.onsite_team || '', status, kept });
  });
  return { success: true, version: 38, session: body.session, saved: people.filter(p => !p.taken).length, missing, people };
}
