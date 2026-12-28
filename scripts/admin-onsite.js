// 관리자 화면 — 출석 관리 안의 '온라인 → 현장' (v145).
//
// 온라인 성도가 어느 현장조로 가는지 정하고(한 번 정하면 기억한다), 그 주에 미리 연락한 분은
// 사전 배정, 오신 분은 현장 참석으로 적는다. 규칙은 docs/RULES.md '온라인 성도의 현장참석'.
//
// 원본은 시트의 '현장참석' 탭이다. 저장은 GAS 로 가서 시트에 적히고, 출석 칸의 O 도 거기서 넣는다.
// 조장이 이름으로 찾아 더한 분도 여기 바로 나온다.

import {
  compareMemberOrder, getMembers, getOnsiteAdmin, getSessions, getToday,
  isOnlineMember, isPastSession, loadAttendanceForSession, saveOnsite,
} from './members-data.js?v=156';
import { h } from './dom.js?v=156';
import { mdText } from './lunch-request.js?v=156';
import { matches } from './hangul.js?v=156';

let root = null;
let compareTeam = (a, b) => a.localeCompare(b, 'ko');
let nearest = () => null;

const S = {
  data: null, error: '', loading: false,
  session: '',
  status: new Map(),       // 이 주의 출석 칸 (uuid → 값)
  draft: new Map(),        // 저장하기 전 (uuid → { onsite?, state? }). 저장된 것과 다른 것만
  open: null,              // 지난 기록을 펼쳐 둔 사람
  rest: false, q: '',      // 아직 정하지 않은 분을 펼쳤는가 · 이름으로 좁히기
  busy: false, say: '', bad: false,
};

/** 처음 연결한다. admin.js 가 한 번 부른다. */
export function setupOnsite(el, { compareTeamName, nearestSessionDate }) {
  root = el;
  compareTeam = compareTeamName;
  nearest = nearestSessionDate;
  window.addEventListener('beforeunload', (e) => { if (S.draft.size) e.preventDefault(); });
}

/** 열 때 · 새로 가져왔을 때. 고르는 중이면 덮지 않는다. */
export async function openOnsite({ quiet = false } = {}) {
  if (!root || S.busy || (S.data && S.draft.size)) return;
  const all = getSessions({ all: true });
  if (!all.some(s => s.date === S.session)) S.session = nearest(all, getToday()) || '';
  if (!quiet || !S.data) { S.loading = true; render(); }
  await load();
}

async function load() {
  const session = S.session;
  try {
    const [data, status] = await Promise.all([getOnsiteAdmin(), loadAttendanceForSession(session)]);
    if (session !== S.session) return;       // 그새 주차를 바꿨다 — 늦게 온 답은 버린다
    S.data = data; S.status = status; S.error = '';
  } catch (err) {
    S.error = err.message;
  }
  S.loading = false;
  render();
}

// ---------------------------------------------------------------- 값

const savedTeam = (id) => S.data.teams.get(id) || '';
const record = (id) => S.data.records.get(id)?.get(S.session) || null;
const teamOf = (id) => S.draft.get(id)?.onsite ?? savedTeam(id);
const stateOf = (id) => S.draft.get(id)?.state ?? record(id)?.state ?? '';

function change(id, key, value, saved) {
  const d = { ...S.draft.get(id) };
  if (value === saved) delete d[key]; else d[key] = value;
  if (Object.keys(d).length) S.draft.set(id, d); else S.draft.delete(id);
  S.say = '';
}

function setTeam(id, team) {
  change(id, 'onsite', team, savedTeam(id));
  if (!team) change(id, 'state', record(id)?.state ?? '', record(id)?.state ?? '');   // 갈 조가 없으면 새로 고른 것도 무른다
}

const lecture = (date) => getSessions({ all: true }).find(s => s.date === date)?.name || mdText(date);
const came = (id) => [...(S.data.records.get(id) || [])].filter(([, r]) => r.state === 'came').sort(([a], [b]) => a.localeCompare(b));

function people() {
  return getMembers().filter(m => isOnlineMember(m) || S.data.teams.has(m._uuid))
    .sort((a, b) => compareTeam(a.team, b.team) || compareMemberOrder(a, b));
}

/** 갈 수 있는 현장조 — 온라인이 아닌 조 전부 */
function places() {
  const by = new Map();
  for (const m of getMembers()) if (m.team && !isOnlineMember(m) && !by.has(m.team)) by.set(m.team, String(m.location || '').trim());
  return [...by].sort(([a], [b]) => compareTeam(a, b));
}

// ---------------------------------------------------------------- 저장

async function save() {
  const byId = new Map(getMembers().map(m => [m._uuid, m]));
  const list = [...S.draft].filter(([id]) => byId.has(id)).map(([id, d]) => {
    const m = byId.get(id);
    return { id, name: m.name, phone: m.phone, ...d };
  });
  S.busy = true; S.say = ''; S.bad = false;
  render();
  try {
    const { saved, kept, missing } = await saveOnsite(S.session, list);
    S.draft.clear();
    S.say = `${saved}명 저장했습니다.`
      + (kept.length ? ` 출석 칸에 다른 표기가 있어 O 를 넣지 않은 분: ${kept.map(k => `${k.name} ${k.status}`).join(', ')}.` : '')
      + (missing.length ? ` 시트 명단에서 찾지 못한 분: ${missing.join(', ')}.` : '');
    S.bad = missing.length > 0;
    await load();
  } catch (err) {
    console.log('현장참석 저장 실패:', err);
    S.say = err.message; S.bad = true;
  }
  S.busy = false;
  render();
}

// ---------------------------------------------------------------- 그리기

function render() {
  if (!root) return;
  // 누를 때마다 새로 그린다. 누르던 자리와 치던 자리를 잃지 않게 한다.
  const at = root.contains(document.activeElement) ? document.activeElement : null;
  const key = at?.dataset.k || '', caret = at?.selectionStart;

  if (!S.data) {
    root.replaceChildren(S.error
      ? h('div', { cls: 'os-card' }, h('p', { cls: 'lq-say bad', role: 'alert' }, S.error), h('button', { cls: 'lq-plain', on: () => openOnsite() }, '다시 시도'))
      : h('p', { cls: 'lq-hint' }, '불러오는 중…'));
    return;
  }
  const list = people();
  const fixed = list.filter(m => savedTeam(m._uuid));
  const rest = list.filter(m => !savedTeam(m._uuid));
  root.replaceChildren(...[
    picker(),
    h('dl', { cls: 'os-guide' },
      h('div', {}, h('dt', {}, '사전 배정'), h('dd', {}, '미리 연락하신 분. 출석부 출력에 나옵니다. 출석은 아직 안 들어갑니다.')),
      h('div', {}, h('dt', {}, '현장 참석'), h('dd', {}, '오신 분. 그 주 출석이 O 가 됩니다. 연락 없이 오셔도 조장이 화면에서 체크하거나 이름으로 더할 수 있습니다.'))),
    S.error ? h('p', { cls: 'lq-say bad', role: 'alert' }, `새로 불러오지 못했습니다: ${S.error}`) : null,
    sumLine(list),
    h('div', { cls: 'os-card' },
      h('h3', {}, `현장조가 정해진 분 ${fixed.length}`),
      fixed.length ? fixed.map(row) : h('p', { cls: 'lq-hint' }, '아직 없습니다. 아래에서 현장조를 골라 주세요.'),
      restBox(rest)),
    saveBar()].filter(Boolean));
  if (key) {
    const el = root.querySelector(`[data-k="${CSS.escape(key)}"]`);
    el?.focus({ preventScroll: true });
    if (el?.tagName === 'INPUT') el.setSelectionRange(caret, caret);
  }
}

function picker() {
  const today = getToday();
  const sel = h('select', { cls: 'att-select', 'data-k': 'session', 'aria-label': '주차', disabled: S.busy },
    getSessions({ all: true }).map(s => h('option', { value: s.date }, `${s.key}${s.name ? ` · ${s.name}` : ''}${s.date > today ? ' (예정)' : ''}`)));
  sel.value = S.session;
  sel.addEventListener('change', () => {
    if (S.draft.size && !confirm(`저장하지 않은 변경 ${S.draft.size}명이 있습니다. 버리고 주차를 바꿀까요?`)) { sel.value = S.session; return; }
    S.draft.clear();
    Object.assign(S, { session: sel.value, say: '', open: null, status: new Map() });
    render();
    load();
  });
  return h('div', { cls: 'att-pickers' }, h('label', { cls: 'att-picker' }, h('span', { cls: 'att-picker-label' }, '주차'), sel));
}

function sumLine(list) {
  const n = { planned: 0, came: 0 };
  const by = new Map();
  for (const m of list) {
    const st = stateOf(m._uuid);
    if (!st) continue;
    n[st]++;
    const t = weekTeam(m._uuid);
    by.set(t, (by.get(t) || 0) + 1);
  }
  const teams = [...by].sort(([a], [b]) => compareTeam(a, b)).map(([t, c]) => `${t} ${c}`).join(' · ');
  return h('p', { cls: 'os-sum', role: 'status' }, h('span', {}, '사전 배정 ', h('b', {}, `${n.planned}명`)), h('span', {}, '현장 참석 ', h('b', {}, `${n.came}명`)),
    teams ? h('span', {}, teams) : null);
}

/** 이 주에 가는(간) 조. 정해 둔 현장조와 다를 수 있다 — 조장이 이번 주만 더한 분. 현장조를 바꾸면 안 지난 주는 따라간다(서버가 한다) */
function weekTeam(id) {
  const r = record(id), d = S.draft.get(id);
  return r && d?.state === undefined && !(d?.onsite && r.team === savedTeam(id) && !isPastSession(S.session)) ? r.team : teamOf(id);
}

function row(m) {
  const id = m._uuid, team = teamOf(id), st = stateOf(id), r = record(id), list = came(id);
  const today = getToday();
  const sel = h('select', { cls: `os-team${team ? '' : ' none'}`, 'data-k': `team-${id}`, 'aria-label': `${m.name} 현장조`, disabled: S.busy },
    h('option', { value: '' }, savedTeam(id) ? '현장조 없음' : '현장조 고르기'),
    places().map(([t, place]) => h('option', { value: t }, place ? `${t} · ${place}` : t)));
  sel.value = team;
  sel.addEventListener('change', () => { setTeam(id, sel.value); render(); });

  const btn = (v, label, blocked, why) => h('button', {
    cls: `os-btn ${v}`, 'data-k': `${v}-${id}`, pressed: { on: st === v }, disabled: S.busy || !team || (blocked && st !== v),
    title: !team ? '현장조를 먼저 고르세요' : blocked ? why : null, 'aria-label': `${m.name} ${label}`,
    on: () => { change(id, 'state', st === v ? '' : v, r?.state ?? ''); render(); },
  }, `${st === v ? '✓' : '+'} ${label}`);

  const notes = [];
  const week = weekTeam(id);
  if (st && week && week !== team) notes.push(`이 주는 ${week}`);
  if (r?.state === 'came' && st === 'came') {
    const v = String(S.status.get(id) ?? '').trim();
    if (v.toUpperCase() !== 'O') notes.push(`출석 칸이 ${v ? `'${v}'` : '빈칸'}입니다`);
  }
  const open = S.open === id;
  return h('div', { cls: `os-row${S.draft.has(id) ? ' dirty' : ''}${team || st ? '' : ' none'}` },
    h('div', { cls: 'os-who' },
      h('p', {}, h('b', {}, m.name), ` ${m.phone} · ${m.team}`, notes.map(t => h('em', {}, t))),
      list.length ? h('button', { cls: 'os-hist', 'data-k': `hist-${id}`, 'aria-expanded': String(open), on: () => { S.open = open ? null : id; render(); } },
        `현장에 ${list.length}번 · 최근 ${lecture(list[list.length - 1][0])} ${open ? '▴' : '▾'}`) : null),
    // 갈 조가 없으면 누를 수 없다. 못 누르는 단추로 줄을 채우지 않는다
    sel, team || st ? h('div', { cls: 'os-btns' },
      btn('planned', '사전 배정', S.session < today, '이미 지난 주차입니다'),
      btn('came', '현장 참석', S.session > today, '수업 날부터 누를 수 있습니다')) : h('p', { cls: 'os-none' }, '현장조를 먼저 고르세요'),
    open ? h('p', { cls: 'os-past' }, list.slice().reverse().map(([d, x]) => h('span', {}, h('b', {}, lecture(d)), ` ${mdText(d)} · ${x.team}`))) : null);
}

function restBox(rest) {
  if (!rest.length) return null;
  const head = h('div', { cls: 'os-rest' }, h('h3', {}, `아직 정하지 않은 분 ${rest.length}`),
    h('button', { cls: 'lq-plain', 'data-k': 'rest', 'aria-expanded': String(S.rest), on: () => { S.rest = !S.rest; S.q = ''; render(); } }, S.rest ? '접기' : '펼치기'));
  // 접어 두어도 고르던 분은 남긴다 — 안 보이면 무엇이 저장되는지 알 수 없다
  const show = rest.filter(m => S.draft.has(m._uuid) || (S.rest && (!S.q || matches(m.name, S.q))));
  if (!S.rest) return [head, show.map(row)];
  const q = h('input', { type: 'search', cls: 'os-q', 'data-k': 'q', value: S.q, placeholder: '이름으로 찾기 (초성도 됩니다)', 'aria-label': '이름으로 찾기' });
  q.addEventListener('input', (e) => { if (!e.isComposing) { S.q = q.value.trim(); render(); } });
  q.addEventListener('compositionend', () => { S.q = q.value.trim(); render(); });
  return [head, q, show.length ? show.map(row) : h('p', { cls: 'lq-hint' }, '맞는 분이 없습니다.')];
}

function saveBar() {
  const n = S.draft.size;
  return h('div', { cls: `os-bar${n || S.say ? ' on' : ''}` },
    h('p', { cls: S.say ? `lq-say${S.bad ? ' bad' : ''}` : '', role: 'status' }, S.say || (n ? `${n}명 바뀜 · 저장\u00a0전` : '바뀐 것 없음')),
    n ? h('button', { cls: 'lq-plain', 'data-k': 'undo', disabled: S.busy, on: () => { S.draft.clear(); S.say = ''; render(); } }, '되돌리기') : null,
    h('button', { cls: 'lq-go', 'data-k': 'save', disabled: !n || S.busy, on: save }, S.busy ? '저장 중…' : n ? `${n}명 저장` : '저장'));
}
