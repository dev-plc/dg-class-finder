// 관리자 화면 — 김밥 신청 탭 (v143).
//
// 달마다 언제 · 어느 주를 받는지 정하고, 조장 화면에 보일 메모를 적고, 들어온 신청을 본다.
// 받는 중인가 · 언제 열리고 닫히는가는 DB 가 정한다 (supabase/dg_lunch_request.sql 의
// dg_lunch_window). 여기는 그 답을 보여주고 설정만 바꾼다.
//
// 신청 자체의 원본은 시트의 DG신청 탭이다. 고치기 · 대신 입력도 GAS 로 가서 시트에 적힌다.

import {
  compareMemberOrder, getLunchAdmin, getMembers, getSessions, getSheetLunch,
  saveLunch, saveLunchNote, saveLunchPeriod, setLunchMode,
} from './members-data.js?v=144';
import { copyText, dayText, isFullMonth, mdText, monthText, periodText, sameDates } from './lunch-request.js?v=144';

// 온라인 · 오프라인 조는 모여서 먹는 날에만 신청한다. '아직 입력 안 한 조' 로 재촉하지 않는다.
const OPTIONAL_PLACES = new Set(['온라인', '오프라인']);

let root = null;
let compareTeam = (a, b) => a.localeCompare(b, 'ko');

const S = {
  data: null, error: '', loading: false,
  month: null,             // 보고 있는 달
  sheet: new Map(),        // 시트에서 온 신청 (uuid → 날짜)
  picked: [], close: null, dirty: false,          // 저장하기 전의 기간. close 가 null 이면 저절로
  hint: '', bad: false,
  refit: null,             // 기간을 바꾼 뒤 '이미 신청한 사람도 맞출까요?' { people }
  note: null, noteText: '', askNote: null,        // 고치는 메모 id ('new' 면 추가)
  fix: null, fixDates: new Map(), fixDirty: false,  // 고치는 조, 사람마다 받을 날짜
  setup: null,             // 기간 · 메모를 펴 두었는가. null 이면 저절로 (받는 중에는 접는다)
  busy: '', say: '', sayBad: false, sayAt: '',    // 하는 일 · 끝난 뒤 한 줄과 그 자리
};

/** 탭을 처음 연결한다. admin.js 가 한 번 부른다. */
export function setupLunchTab(el, { compareTeamName }) {
  root = el;
  compareTeam = compareTeamName;
}

/** 탭을 열 때 · 시트에서 새로 가져왔을 때. 고치는 중이면 덮지 않는다. */
export async function openLunchTab({ quiet = false } = {}) {
  if (!root) return;
  if (S.data && (S.dirty || S.note !== null || S.fix || S.refit || S.busy)) return;
  if (!quiet || !S.data) { S.loading = true; render(); }
  await load(S.month);
}

const monthOf = () => S.data?.months.find(m => m.month === S.month) || null;

async function load(month) {
  try {
    accept(await getLunchAdmin(month));
    S.sheet = await getSheetLunch(monthOf()?.class_dates || []);
    S.error = '';
  } catch (err) {
    S.error = err.message;
  }
  S.loading = false;
  render();
}

// 고치던 글이나 고른 주를 말없이 버리지 않는다.
const noteDirty = () => S.note !== null
  && S.noteText.trim() !== (S.note === 'new' ? '' : S.data.notes.find(n => n.id === S.note)?.body || '').trim();
const mayDrop = (what) => !what || confirm('저장하지 않은 것이 있습니다. 버릴까요?');

function accept(data) {
  S.data = data;
  S.month = data.month;
  resetPeriod();
}

function resetPeriod() {
  const m = monthOf();
  S.picked = m ? m.dates.slice() : [];
  S.close = m && m.close_on !== m.auto_close ? m.close_on : null;
  S.dirty = false;
  S.hint = ''; S.bad = false;
}

// 한 가지 일을 하는 동안 다른 단추를 막는다. 실패하면 까닭을 그 자리에 적는다.
async function run(name, work, done = '') {
  if (S.busy) return;
  S.busy = name; S.say = ''; S.sayBad = false;
  render();
  try {
    await work();
    S.say = done;
  } catch (err) {
    console.log(`김밥 신청 ${name} 실패:`, err);
    S.say = err.message; S.sayBad = true;
  }
  S.sayAt = name;
  S.busy = '';
  render();
}

// ---------------------------------------------------------------- 신청 셈

const requests = () => new Map((S.data?.requests || []).map(r => [r.member_id, r]));

/** 사람마다 받을 날짜. 앱에 저장한 것이 있으면 그것, 없으면 시트에서 온 것(폼으로 낸 것). */
function datesOf(uuid, saved = requests()) {
  return saved.get(uuid)?.dates || S.sheet.get(uuid) || [];
}

function teams() {
  const saved = requests();
  const by = new Map();
  for (const m of getMembers()) {
    const name = String(m.team || '').trim();
    if (!name) continue;
    if (!by.has(name)) by.set(name, { name, people: [] });
    by.get(name).people.push(m);
  }
  return [...by.values()].sort((a, b) => compareTeam(a.name, b.name)).map((t) => {
    t.people.sort(compareMemberOrder);
    const lead = t.people.find(m => /조장/.test(m.role || '') && !/부조장/.test(m.role || ''))
      || t.people.find(m => /조장|서브튜터|관리자/.test(m.role || ''));
    const rows = t.people.map(m => saved.get(m._uuid)).filter(Boolean);
    const last = rows.map(r => r.saved_at).sort().pop() || '';
    return {
      ...t,
      lead: lead ? lead.name : '(조장 없음)',
      place: String(t.people[0].location || '').trim() || '-',
      optional: OPTIONAL_PLACES.has(String(t.people[0].location || '').trim()),
      entered: rows.length > 0,
      byAdmin: !!last && rows.find(r => r.saved_at === last).by_admin,
      savedAt: last,
      on: t.people.filter(m => datesOf(m._uuid, saved).length).length,
    };
  });
}

// 저장 시각 — '2/28 14:20' (한국 시각)
function whenText(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { month: 'numeric', day: 'numeric',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Seoul' })
    .formatToParts(new Date(iso)).map(x => [x.type, x.value]));
  return `${p.month}/${p.day} ${p.hour}:${p.minute}`;
}

const lectureOf = (date) => getSessions({ all: true }).find(s => s.date === date)?.name || '';

// ---------------------------------------------------------------- 그리기

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  if (tag === 'button') el.type = 'button';
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'on') el.addEventListener('click', v);
    else if (k === 'value') el.value = v;
    else if (k === 'pressed') el.setAttribute('aria-pressed', !!v.on);
    else el.setAttribute(k === 'cls' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return el;
}
const say = (name) => (S.sayAt === name && S.say
  ? h('p', { cls: `lq-say${S.sayBad ? ' bad' : ''}`, role: 'status' }, S.say) : null);

function render() {
  if (!root) return;
  // 누를 때마다 새로 그린다. 누르던 자리를 잃지 않게 같은 단추에 다시 초점을 준다.
  const key = root.contains(document.activeElement) ? document.activeElement.dataset.k : '';

  if (S.error && !S.data) {
    root.replaceChildren(h('div', { cls: 'lq-card' }, h('p', { cls: 'lq-say bad', role: 'alert' }, S.error),
      h('button', { cls: 'lq-plain', on: () => openLunchTab() }, '다시 시도')));
    return;
  }
  if (!S.data) {
    root.replaceChildren(h('p', { cls: 'lq-hint' }, '김밥 신청을 불러오는 중…'));
    return;
  }
  const m = monthOf();
  root.replaceChildren(h('div', { cls: 'lq-card' },
    S.error ? h('p', { cls: 'lq-say bad', role: 'alert' }, `새로 불러오지 못했습니다: ${S.error}`) : null,
    m ? topBox(m) : h('p', { cls: 'lq-hint' }, '남은 수업이 없습니다. 시트에 새 기수의 날짜를 넣으면 여기에 나타납니다.'),
    m && setupShut(m) ? setupLine(m) : [m ? periodBox(m) : null, noteBox(m)],
    m ? statusBox(m) : null));

  if (key) root.querySelector(`[data-k="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
}

const isLive = (m) => S.data.window.open && S.data.window.month === m.month;
const isOver = (m) => m.close_on < S.data.today;

// 받는 동안 매번 보는 것은 현황이다. 한 번 정해 둔 기간 · 메모는 한 줄로 접는다.
const setupShut = (m) => (S.setup === null ? isLive(m) || isOver(m) : !S.setup)
  && !S.dirty && S.note === null && !S.refit;

function setupLine(m) {
  const n = S.data.notes.length;
  return h('div', { cls: 'lq-set' },
    h('p', {}, h('span', {}, h('b', {}, '기간 '), periodText(m.month, m.dates, m.class_dates)),
      h('span', {}, h('b', {}, '안내 메모 '), n ? `${n}개` : '없음')),
    h('button', { cls: 'lq-plain', 'data-k': 'setup', 'aria-expanded': 'false', on: () => { S.setup = true; render(); } }, '기간 · 메모 바꾸기'));
}

// 상태를 한 낱말로. 글을 안 읽어도 받는 중인지 보이게 한다.
function stateBadge(m) {
  const [cls, text] = isLive(m) ? ['on', '받는 중'] : isOver(m) ? ['', '마감'] : S.data.mode === 'auto' && m.opens_on ? ['wait', '열릴 예정'] : ['', '안 받음'];
  return h('span', { cls: `lq-badge ${cls}` }, text);
}

function statusText(m) {
  const w = S.data.window;
  const until = `${dayText(m.close_on)} 밤에 닫힙니다.`;
  const over = m.close_on < S.data.today;
  if (w.open && w.month === m.month) return until;
  if (over) return `${dayText(m.close_on)} 밤에 마감했습니다. 아래에서 고칠 수는 있습니다.`;
  if (S.data.mode === 'open') return `지금은 ${monthText(w.month)} 신청을 받는 중입니다.`;
  if (S.data.mode === 'closed') {
    return '조장 화면에 김밥 칸이 안 보입니다.'
      + (m.opens_on ? ` '자동' 을 누르면 ${m.opens_on > S.data.today ? `${dayText(m.opens_on)}에` : '바로'} 열리고, ${until}` : '');
  }
  if (!m.opens_on) return "기수의 첫 달은 저절로 열리지 않습니다. 받으려면 '지금 열기' 를 누르세요.";
  return `${dayText(m.opens_on)}에 저절로 열리고, ${until}`;
}

function topBox(m) {
  const { mode, window: w } = S.data;
  const seg = (v, label) => h('button', {
    'data-k': `mode-${v}`, disabled: !!S.busy,
    pressed: { on: v === 'open' ? mode === 'open' && w.month === m.month : mode === v },
    on: () => run('mode', async () => { S.data = await setLunchMode(v, m.month); }),   // 고르던 기간은 그대로 둔다
  }, label);
  const month = h('select', { id: 'lqMonth', cls: 'lq-pick', 'data-k': 'month', 'aria-label': '볼 달', disabled: !!S.busy },
    S.data.months.map(x => h('option', { value: x.month }, monthText(x.month))));
  month.value = m.month;
  month.addEventListener('change', () => {
    if (!mayDrop(S.dirty || S.fixDirty)) { month.value = m.month; return; }
    const next = month.value;
    Object.assign(S, { fix: null, fixDirty: false, refit: null, say: '', setup: null });
    run('month', () => load(next));
  });
  return h('div', { cls: 'lq-top' },
    h('div', {}, h('h2', {}, '🍙', month, '김밥 신청', stateBadge(m)), h('p', { role: 'status' }, statusText(m)), say('mode')),
    h('div', { cls: 'lq-seg', role: 'group', 'aria-label': '신청 받기' },
      seg('auto', '자동'), seg('open', '지금 열기'), seg('closed', '받지 않음')));
}

// 고른 첫 수업의 전날
function dayBefore(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function periodBox(m) {
  const pick = (dates) => {
    if (!dates.length) {
      S.hint = "한 주 이상은 골라야 합니다. 받지 않으려면 위에서 '받지 않음' 을 누르세요."; S.bad = true;
    } else {
      S.picked = m.class_dates.filter(d => dates.includes(d));
      S.dirty = true; S.hint = ''; S.bad = false;
    }
    render();
  };
  const quick = (n, label) => {
    const want = m.class_dates.slice(0, n);
    return h('button', { cls: 'lq-quick', 'data-k': `quick-${n}`, pressed: { on: sameDates(S.picked, want) }, on: () => pick(want) }, label);
  };
  const auto = dayBefore(S.picked[0]);
  const close = S.close || auto;

  const closeInput = h('input', { type: 'date', id: 'lqClose', 'data-k': 'close', value: close,
    max: S.picked[S.picked.length - 1] });
  closeInput.addEventListener('change', () => {
    if (!closeInput.value) { closeInput.value = close; return; }
    S.close = closeInput.value === auto ? null : closeInput.value;
    S.dirty = true; S.hint = ''; S.bad = false;
    render();
  });

  // 받는 중에 편 것이면 다시 접을 수 있다
  const fold = isLive(m) || isOver(m) ? h('button', { cls: 'att-mini-btn', 'data-k': 'setup', 'aria-expanded': 'true', on: () => {
    if (!mayDrop(S.dirty || noteDirty())) return;
    resetPeriod();
    Object.assign(S, { setup: false, note: null, askNote: null, refit: null });
    render();
  } }, '접기') : null;
  return h('section', { cls: 'lq-box' }, h('h3', { cls: 'lq-h3' }, '신청 기간', fold),
    h('div', { cls: 'lq-line' }, h('span', { cls: 'lq-lb' }, '한 번에'),
      quick(m.class_dates.length, '한 달 전체'),
      m.class_dates.length > 1 ? quick(1, '첫 1주') : null,
      m.class_dates.length > 2 ? quick(2, '첫 2주') : null),
    h('div', { cls: 'lq-line' }, h('span', { cls: 'lq-lb' }, '받을 주'),
      m.class_dates.map(d => h('button', {
        cls: 'lq-wk', 'data-k': `wk-${d}`, pressed: { on: S.picked.includes(d) },
        on: () => pick(S.picked.includes(d) ? S.picked.filter(x => x !== d) : [...S.picked, d]),
      }, mdText(d), h('small', {}, lectureOf(d) || ' ')))),
    h('div', { cls: 'lq-line' }, h('label', { cls: 'lq-lb', for: 'lqClose' }, '마감일'), closeInput,
      S.close ? h('button', { cls: 'lq-quick', 'data-k': 'close-auto', on: () => { S.close = null; S.dirty = true; render(); } }, '첫 수업 전날로 되돌리기') : null),
    h('div', { cls: 'lq-line lq-end' },
      h('p', { cls: `lq-hint${S.bad ? ' bad' : ''}`, role: 'status' },
        S.hint || `${periodText(m.month, S.picked, m.class_dates)} · 마감 ${dayText(close)} 밤`),
      h('button', { cls: 'lq-go', 'data-k': 'period', disabled: !S.dirty || !!S.busy, on: () => savePeriod(m) },
        S.busy === 'period' ? '저장 중…' : S.dirty ? '기간 저장' : '저장됨')),
    say('period'), refitBox());
}

function savePeriod(m) {
  const before = m.dates;
  run('period', async () => {
    accept(await saveLunchPeriod(m.month, S.picked, S.close));
    const now = monthOf().dates;
    // 이미 들어온 신청은 저절로 안 바뀐다. 달 전체로 신청한 사람은 새 기간으로,
    // 몇 주만 골라 둔 사람은 새 기간 안의 주만 남긴다.
    const byId = new Map(getMembers().map(x => [x._uuid, x]));
    const people = S.data.requests.filter(r => r.dates.length && byId.has(r.member_id)).map((r) => {
      const dates = sameDates(r.dates, before) ? now : r.dates.filter(d => now.includes(d));
      return { m: byId.get(r.member_id), dates, same: sameDates(dates, r.dates) };
    }).filter(p => !p.same);
    S.refit = people.length ? { people, month: m.month } : null;
  });
}

function refitBox() {
  if (!S.refit) return null;
  const { people, month } = S.refit;
  return h('div', { cls: 'lq-ask' },
    h('p', {}, `이미 신청한 ${people.length}명은 앞의 기간 그대로입니다. 새 기간으로 맞출까요?`),
    h('div', { cls: 'lq-line' },
      h('button', {
        cls: 'lq-go', 'data-k': 'refit', disabled: !!S.busy,
        on: () => run('refit', async () => {
          await saveLunch(month, people.map(({ m, dates }) => ({ id: m._uuid, name: m.name, phone: m.phone, dates })));
          S.refit = null;
          await load(S.month);
        }, `${people.length}명을 새 기간으로 맞췄습니다.`),
      }, S.busy === 'refit' ? '맞추는 중…' : '맞추기'),
      h('button', { cls: 'lq-plain', disabled: !!S.busy, on: () => { S.refit = null; render(); } }, '그대로 두기')));
}

function noteBox(m) {
  const { notes } = S.data;
  const editor = (id) => {
    const box = h('textarea', { 'aria-label': '메모 내용', 'data-k': 'note-text', placeholder: '예) 계좌 안내, 받는 곳, 알릴 점', maxlength: 1000 });
    box.value = S.noteText;
    box.addEventListener('input', () => { S.noteText = box.value; });
    return h('div', { cls: 'lq-edit' }, box, h('div', { cls: 'lq-line' },
      h('button', {
        cls: 'lq-go', disabled: !!S.busy,
        on: () => {
          const body = S.noteText.replace(/\s+$/, '');
          if (!body.trim()) { root.querySelector('.lq-edit textarea')?.focus(); return; }
          run('note', async () => { S.data.notes = await saveLunchNote(id === 'new' ? null : id, body); S.note = null; });
        },
      }, S.busy === 'note' ? '저장 중…' : '메모 저장'),
      h('button', { cls: 'lq-plain', on: () => { if (mayDrop(noteDirty())) { S.note = null; render(); } } }, '취소')));
  };
  const edit = (id, text) => {
    if (!mayDrop(noteDirty())) return;
    Object.assign(S, { note: id, noteText: text, askNote: null });
    render();
    root.querySelector('.lq-edit textarea')?.focus({ preventScroll: true });
  };
  return h('section', { cls: 'lq-box' }, h('h3', {}, '안내 메모'),
    h('p', { cls: 'lq-hint' }, '조장 화면에만, 신청을 받는 동안에만 보입니다. 달이 바뀌어도 지울 때까지 남습니다.'),
    notes.map(n => (S.note === n.id ? editor(n.id) : h('div', { cls: 'lq-memo' }, h('p', {}, n.body),
      h('div', { cls: 'lq-acts' }, S.askNote === n.id
        ? [h('span', {}, '지울까요?'),
          h('button', { cls: 'lq-plain del', 'data-k': `note-yes-${n.id}`, disabled: !!S.busy,
            on: () => run('note', async () => { S.data.notes = await saveLunchNote(n.id, null); S.askNote = null; }) }, '삭제'),
          h('button', { cls: 'lq-plain', on: () => { S.askNote = null; render(); } }, '취소')]
        : [h('button', { cls: 'lq-plain', 'data-k': `note-edit-${n.id}`, on: () => edit(n.id, n.body) }, '수정'),
          h('button', { cls: 'lq-plain del', 'data-k': `note-del-${n.id}`, on: () => { if (mayDrop(noteDirty())) { S.askNote = n.id; S.note = null; render(); } } }, '삭제')])))),
    S.note === 'new' ? editor('new') : null,
    !notes.length && S.note !== 'new' ? h('p', { cls: 'lq-hint' }, '적어 둔 메모가 없습니다.') : null,
    S.note === null ? h('button', { cls: 'lq-plain lq-add', 'data-k': 'note-new', on: () => edit('new', '') }, '+ 메모 추가') : null,
    say('note'));
}

function statusBox(m) {
  const list = teams();
  const saved = requests();
  const need = list.filter(t => !t.optional);
  const miss = need.filter(t => !t.entered);
  // 열기 전에는 '아직' 이 아니다 — 재촉하는 빨간 글도, 보낼 문구도 내지 않는다.
  const began = isLive(m) || isOver(m) || need.some(t => t.entered);
  const everyone = getMembers().filter(x => String(x.team || '').trim());
  const eaters = everyone.map(x => ({ x, dates: datesOf(x._uuid, saved) })).filter(p => p.dates.length);

  const places = new Map();
  for (const { x, dates } of eaters) {
    const place = String(x.location || '').trim() || '(장소 없음)';
    if (!places.has(place)) places.set(place, []);
    places.get(place).push(dates);
  }
  const placeRows = [...places].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko'));
  // 받는 주 + 누군가 따로 신청한 주
  const weeks = m.class_dates.filter(d => m.dates.includes(d) || eaters.some(p => p.dates.includes(d)));
  const count = (rows, d) => rows.filter(dates => dates.includes(d)).length;

  const byForm = eaters.filter(({ x }) => !saved.has(x._uuid)).length;
  const differ = everyone.filter(x => saved.has(x._uuid)
    && !sameDates(saved.get(x._uuid).dates, S.sheet.get(x._uuid) || []));

  return h('section', { cls: 'lq-box' },
    h('h3', {}, '신청 현황', h('button', { cls: 'att-mini-btn', 'data-k': 'reload', disabled: !!S.busy,
      on: () => run('reload', () => load(S.month)) }, S.busy === 'reload' ? '불러오는 중…' : '새로 고침')),
    h('div', { cls: 'lq-nums' },
      h('div', {}, '입력한 조', h('b', {}, `${need.length - miss.length} / ${need.length}`)),
      h('div', { cls: 'l' }, '신청한 사람', h('b', {}, `${eaters.length}명`))),
    began ? null : h('p', { cls: 'lq-hint' }, '아직 받기 전입니다. 열리면 조마다 입력했는지가 여기에 나타납니다.'),
    differ.length ? h('p', { cls: 'lq-say bad', role: 'status' },
      `시트의 김밥 탭과 다른 사람이 ${differ.length}명 있습니다 (${differ.slice(0, 5).map(x => `${x.team} ${x.name}`).join(', ')}`
      + `${differ.length > 5 ? ' …' : ''}). 시트를 직접 고쳤거나 김밥 탭의 수식이 달라졌을 때 이렇게 됩니다.`) : null,
    byForm ? h('p', { cls: 'lq-hint' }, `신청 폼이나 시트로 낸 ${byForm}명이 들어 있습니다.`) : null,

    eaters.length ? h('div', { cls: 'lq-blk' }, h('h4', {}, '주마다 준비할 수량'),
      h('div', { cls: 'lq-tbl' }, h('table', { cls: 'lq-weeks' },
        h('thead', {}, h('tr', {}, h('th', {}, '장소'), weeks.map(d => h('th', { cls: 'n' }, mdText(d), h('small', {}, lectureOf(d)))))),
        h('tbody', {},
          placeRows.length > 1 ? placeRows.map(([place, rows]) => h('tr', {}, h('td', {}, place), weeks.map(d => h('td', { cls: 'n' }, String(count(rows, d)))))) : null,
          h('tr', { cls: 'sum' }, h('td', {}, placeRows.length > 1 ? '합계' : placeRows[0][0]),
            weeks.map(d => h('td', { cls: 'n' }, String(count(eaters.map(p => p.dates), d))))))))) : null,

    began && miss.length ? h('div', { cls: 'lq-blk' }, h('h4', {}, `아직 입력 안 한 조 ${miss.length}`,
      isLive(m) ? h('button', { cls: 'att-mini-btn', 'data-k': 'msg', on: (e) => copyMissing(e.currentTarget, m, miss) }, '조장에게 보낼 문구 복사') : null),
      h('p', { cls: 'lq-hint' }, '조를 누르면 대신 입력할 수 있습니다.'),
      h('div', { cls: 'lq-miss' }, miss.map(t => h('button', { 'data-k': `miss-${t.name}`, disabled: !!S.busy, on: () => openFix(t, true) }, t.name)))) : null,

    h('div', { cls: 'lq-blk' }, h('h4', {}, '조별 현황'), say('fix'),
      h('div', { cls: 'lq-tbl' }, h('table', { cls: 'lq-teams' },
        h('thead', {}, h('tr', {}, ['조', '장소', '조장', '신청 / 인원', '상태', ''].map(x => h('th', {}, x)))),
        h('tbody', {}, list.map(t => teamRows(m, t, began)))))));
}

/** 조 하나를 편다. 고르던 것이 있으면 먼저 묻는다. */
function openFix(t, scroll = false) {
  if (!mayDrop(S.fixDirty)) return;
  Object.assign(S, { fix: t ? t.name : null, fixDirty: false, say: '',
    fixDates: new Map((t ? t.people : []).map(p => [p._uuid, datesOf(p._uuid).slice()])) });
  render();
  if (scroll) root.querySelector('.lq-open')?.scrollIntoView({ block: 'center' });
}

async function copyMissing(btn, m, miss) {
  const ok = await copyText(`${monthText(m.month)} 김밥 신청을 ${dayText(m.close_on)} 밤까지 받습니다.\n`
    + `기간: ${periodText(m.month, m.dates, m.class_dates)}\n`
    + `아직 입력 안 한 조: ${miss.map(t => t.name).join(', ')}`);
  btn.textContent = ok ? '복사됨' : '복사 안 됨';
  setTimeout(() => { btn.textContent = '조장에게 보낼 문구 복사'; }, 1500);
}

function teamRows(m, t, began) {
  const open = S.fix === t.name;
  const state = t.entered
    ? [h('span', { cls: 'ok' }, t.byAdmin ? '관리자 입력' : '입력함'), h('span', { cls: 'when' }, ` · ${whenText(t.savedAt)}`)]
    : h('span', { cls: t.optional || !began ? 'opt' : 'no' }, t.optional ? '필요할 때만' : began ? '아직' : '받기 전');
  const row = h('tr', { cls: open ? 'lq-open' : null }, h('td', {}, h('b', {}, t.name)), h('td', {}, t.place), h('td', {}, t.lead),
    h('td', { cls: 'n' }, `${t.entered || t.on ? t.on : '–'} / ${t.people.length}`), h('td', {}, state),
    h('td', {}, h('button', {
      cls: 'att-mini-btn', 'data-k': `fix-${t.name}`, 'aria-expanded': String(open), disabled: !!S.busy,
      on: () => openFix(open ? null : t),
    }, open ? '접기' : t.entered ? '고치기' : '대신 입력')));
  return open ? [row, fixRow(m, t)] : row;
}

function fixRow(m, t) {
  const set = (uuid, dates) => { S.fixDates.set(uuid, m.class_dates.filter(d => dates.includes(d))); S.fixDirty = true; render(); };
  return h('tr', { cls: 'lq-fix' }, h('td', { colspan: 6 },
    h('p', { cls: 'lq-hint' }, `'전체' 는 ${sameDates(m.dates, m.class_dates) ? '한 달 모두' : m.dates.map(mdText).join(', ')} 입니다. 한 사람만 다른 주로 받을 때는 그 주를 누르세요.`),
    t.people.map((p) => {
      const now = S.fixDates.get(p._uuid) || [];
      const full = sameDates(now, m.dates);
      return h('div', { cls: 'lq-one' }, h('b', {}, p.name),
        h('button', { cls: 'lq-wk', 'data-k': `all-${p._uuid}`, pressed: { on: full },
          'aria-label': `${p.name} 정해 둔 기간 전체`, on: () => set(p._uuid, full ? [] : m.dates) }, '전체'),
        m.class_dates.map(d => h('button', { cls: 'lq-wk', 'data-k': `one-${p._uuid}-${d}`, pressed: { on: now.includes(d) },
          'aria-label': `${p.name} ${mdText(d)}`,
          on: () => set(p._uuid, now.includes(d) ? now.filter(x => x !== d) : [...now, d]) }, mdText(d))));
    }),
    h('div', { cls: 'lq-line' },
      h('button', {
        cls: 'lq-go', 'data-k': 'fix-save', disabled: !!S.busy,
        on: () => run('fix', async () => {
          const people = t.people.map(p => ({ id: p._uuid, name: p.name, phone: p.phone, dates: S.fixDates.get(p._uuid) || [] }));
          const { missing } = await saveLunch(m.month, people);
          S.fix = null; S.fixDirty = false;
          await load(S.month);
          if (missing.length) throw new Error(`시트 명단에 없어 저장하지 못했습니다: ${missing.join(', ')}`);
        }, `${t.name} 조를 저장했습니다.`),
      }, S.busy === 'fix' ? '저장 중…' : '저장'),
      h('button', { cls: 'lq-plain', disabled: !!S.busy, on: () => openFix(null) }, '취소'))));
}
