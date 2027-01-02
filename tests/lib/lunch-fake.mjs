// 김밥 신청의 가짜 서버 — supabase/dg_lunch_request.sql 과 **같은 규칙**을 자바스크립트로.
//
// 화면 검증과 미리보기가 쓴다. SQL 이 진짜로 이렇게 도는지는 verify-db 가 실제 Postgres 에서
// 이 파일의 답과 날짜마다 견준다 — 한쪽만 고치면 거기서 걸린다.
//
// 브라우저에서도 그대로 도는 순수 함수만 둔다 (미리보기가 페이지 안에 넣는다).
//
// fx.lunchReq = { mode, openMonth, periods: { 'YYYY-MM': { dates, close } }, notes: [{ id, body }],
//                 requests: [{ member_id, month, dates, saved_at, by_admin }] }

const emptyReq = () => ({ mode: 'closed', openMonth: null, periods: {}, notes: [], requests: [] });
export const lunchReq = (fx) => (fx.lunchReq = fx.lunchReq || emptyReq());

const shift = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** 달마다 수업일 · 받을 주 · 열리는 날 · 마감 */
export function lunchMonths(fx) {
  const q = lunchReq(fx);
  const days = (fx.sessions || []).map(s => s.session_date).sort();
  return [...new Set(days.map(d => d.slice(0, 7)))].map((month) => {
    const class_dates = days.filter(d => d.startsWith(month));
    const p = q.periods[month];
    const chosen = class_dates.filter(d => p?.dates?.includes(d));
    const dates = chosen.length ? chosen : class_dates;
    const auto_close = shift(dates[0], -1);
    return {
      month, class_dates, dates, auto_close, close_on: p?.close || auto_close,
      opens_on: days.filter(d => d < class_dates[0]).pop() || null,
    };
  });
}

/** dg_lunch_is_over — 마감일 낮 12시부터 지난 것이다. now 는 한국 시각 '2027-03-06T11:59', 날짜만 주면 그날 0시 */
const isOver = (closeOn, now) => now >= `${closeOn}T12:00`;

/** dg_lunch_window — 지금 받는 중인가 */
export function lunchWindow(fx, now) {
  const q = lunchReq(fx);
  const months = lunchMonths(fx);
  const opened = q.mode === 'open' ? months.find(m => m.month === q.openMonth && !isOver(m.close_on, now)) : null;
  const mode = q.mode === 'open' && !opened ? 'closed' : q.mode;
  const m = opened || months.find(x => !isOver(x.close_on, now));
  if (!m) return { mode, open: false, month: null };
  const open = mode === 'open' || (mode === 'auto' && !!m.opens_on && now >= m.opens_on);
  return { mode, open, month: m.month, dates: m.dates, class_dates: m.class_dates, opens_on: m.opens_on, close_on: m.close_on };
}

/** dg_lookup 이 조장에게 주는 것. 받는 중이 아니면 null */
export function lunchForTeam(fx, ids, now) {
  const w = lunchWindow(fx, now);
  if (!w.open) return null;
  const q = lunchReq(fx);
  return {
    month: w.month, dates: w.dates, class_dates: w.class_dates, close_on: w.close_on,
    notes: q.notes.map(n => n.body),
    saved: q.requests.filter(r => r.month === w.month && ids.has(r.member_id))
      .map(r => ({ member_id: r.member_id, dates: r.dates })),
  };
}

export class LunchError extends Error {}

/** 관리자 함수들 — dg_lunch_admin · dg_lunch_set_mode · dg_lunch_set_period · dg_lunch_set_note */
export function lunchRpc(fx, name, args, now) {
  const today = now.slice(0, 10);
  const q = lunchReq(fx);
  const all = lunchMonths(fx);
  const find = (month) => all.find(m => m.month === month);
  if (name === 'dg_lunch_set_mode') {
    const { p_mode, p_month } = args;
    if (!['auto', 'open', 'closed'].includes(p_mode)) throw new LunchError('모르는 값입니다.');
    if (p_mode === 'open') {
      if (!find(p_month)) throw new LunchError('수업이 없는 달입니다.');
      if (isOver(find(p_month).close_on, now)) throw new LunchError('마감이 지난 달입니다. 마감일을 먼저 늦춘 뒤 여세요.');
    }
    Object.assign(q, { mode: p_mode, openMonth: p_mode === 'open' ? p_month : null });
  }
  if (name === 'dg_lunch_set_period') {
    const m = find(args.p_month);
    if (!m) throw new LunchError('수업이 없는 달입니다.');
    const dates = [...new Set(args.p_dates || [])].sort();
    if (!dates.length) throw new LunchError('한 주 이상은 골라야 합니다.');
    if (dates.some(d => !m.class_dates.includes(d))) throw new LunchError('그 달의 수업일이 아닌 날짜가 있습니다.');
    if (args.p_close && args.p_close > dates[dates.length - 1]) throw new LunchError('마감일은 마지막으로 받을 주보다 늦을 수 없습니다.');
    if (dates.length === m.class_dates.length && !args.p_close) delete q.periods[m.month];
    else q.periods[m.month] = { dates, close: args.p_close || null };
  }
  if (name === 'dg_lunch_set_note') {
    const body = String(args.p_body ?? '').replace(/\s+$/, '');
    if (body.length > 1000) throw new LunchError('메모가 너무 깁니다. 1000자까지 적을 수 있습니다.');
    if (args.p_id == null) {
      if (!body) throw new LunchError('빈 메모는 저장할 수 없습니다.');
      q.notes.push({ id: 1 + Math.max(0, ...q.notes.map(n => n.id)), body });
    } else if (!body) q.notes = q.notes.filter(n => n.id !== args.p_id);
    else {
      const note = q.notes.find(n => n.id === args.p_id);
      if (!note) throw new LunchError('이미 지워진 메모입니다. 새로 고침 해 주세요.');
      note.body = body;
    }
    return q.notes.map(n => ({ ...n }));
  }

  const w = lunchWindow(fx, now);
  const months = lunchMonths(fx).filter(m => m.class_dates[m.class_dates.length - 1] >= today)
    .map(m => ({ ...m, over: isOver(m.close_on, now) }));
  const month = months.some(m => m.month === args.p_month) ? args.p_month : (w.month || months[0]?.month || null);
  return {
    today, mode: w.mode, window: w, month, months, notes: q.notes.map(n => ({ ...n })),
    requests: q.requests.filter(r => r.month === month).map(({ month: _, ...r }) => ({ ...r })),
  };
}

/** GAS action:'lunch' 의 답. 시트에 적는 규칙은 verify-gas-lunch 가 진짜 코드로 본다 */
export function lunchSave(fx, body, now, { admin = false, savedAt = `${now.slice(0, 10)}T05:20:00Z` } = {}) {
  const q = lunchReq(fx);
  const w = lunchWindow(fx, now);
  const no = (code, message) => ({ success: false, version: 37, code, message });
  if (!admin && !(w.open && w.month === body.month)) return no('lunch-closed', '지금은 김밥 신청을 받지 않습니다.');
  if (!admin && body.people.some(p => p.dates.some(d => !w.dates.includes(d)))) {
    return no('lunch-closed', '신청 기간이 바뀌었습니다. 화면을 새로 고친 뒤 다시 저장해 주세요.');
  }
  const missing = [];
  let saved = 0;
  for (const p of body.people) {
    const m = (fx.members || []).find(x => x.name === p.name && String(x.phone) === String(p.phone));
    if (!m) { missing.push(`${p.name}${p.phone}`); continue; }
    q.requests = q.requests.filter(r => !(r.member_id === m.id && r.month === body.month));
    q.requests.push({ member_id: m.id, month: body.month, dates: p.dates.slice(), saved_at: savedAt, by_admin: admin && !body.by });
    fx.lunch = (fx.lunch || []).filter(l => !(l.member_id === m.id && l.session_date.startsWith(body.month)))
      .concat(p.dates.map(d => ({ member_id: m.id, session_date: d, applied: true })));
    saved++;
  }
  return { success: true, version: 37, month: body.month, saved, missing };
}
