-- 온라인 성도의 현장참석 (앱 v145 · GAS v38). 규칙은 docs/RULES.md '온라인 성도의 현장참석'
--
-- Supabase Dashboard → SQL Editor 에 붙여넣고 실행. 여러 번 실행해도 된다 (기록은 안 지워진다).
-- dg_admin.sql 을 먼저 실행해 두어야 한다.
-- **이 파일 다음에 dg_lookup.sql 을 다시 실행한다** — 조장 화면은 dg_lookup 으로 자료를 받는다.
--
-- 원본은 **시트의 '현장참석' 탭**이다. GAS 가 거기 먼저 적고 이어서 dg_onsite_apply 로 여기에 넣는다.
-- 시트를 손으로 고친 것은 다음 동기화 때 들어온다.
--
-- ⚠️ 규칙을 고치면 tests/lib/onsite-fake.mjs 도 같이 고친다. verify-db 가 둘을 견준다.

do $$
begin
  if to_regprocedure('public.dg_is_admin()') is null then
    raise exception 'dg_is_admin() 이 없습니다 — supabase/dg_admin.sql 을 먼저 실행하세요';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. 표 둘 — 관리자만 읽는다
-- ---------------------------------------------------------------------------
-- 사람마다 하나: 갈 현장조. 줄이 없으면 아직 안 정한 것이다.
create table if not exists public.dg_onsite_members (
  cohort_id   text not null,
  member_id   uuid not null references public.dg_members(id) on delete cascade,
  onsite_team text not null check (onsite_team <> ''),
  updated_at  timestamptz not null default now(),
  primary key (cohort_id, member_id)
);

-- 주마다: 그 주에 간(갈) 조. 정해 둔 현장조와 다를 수 있다 (이번 주만 다른 조로 온 분).
create table if not exists public.dg_onsite (
  cohort_id    text not null,
  member_id    uuid not null references public.dg_members(id) on delete cascade,
  session_date date not null,
  onsite_team  text not null check (onsite_team <> ''),
  state        text not null check (state in ('came', 'planned')),   -- 현장 참석 · 사전 배정
  updated_at   timestamptz not null default now(),
  primary key (cohort_id, member_id, session_date)
);
create index if not exists dg_onsite_date_idx on public.dg_onsite (cohort_id, session_date);

do $$
declare
  t text;
begin
  foreach t in array array['dg_onsite_members', 'dg_onsite'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', 'admin read ' || t, t);
    execute format('create policy %I on public.%I for select using (public.dg_is_admin())', 'admin read ' || t, t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);        -- 위 정책이 관리자만 남긴다
    execute format('grant all on table public.%I to service_role', t);
  end loop;
end $$;

-- 온라인 조인가. 앱(isOnlineMember) · GAS(DG_isOnline_)와 같은 규칙이다 — 장소가 '온라인'
create or replace function public.dg_is_online(p_location text)
returns boolean language sql immutable as $$
  select trim(coalesce(p_location, '')) = '온라인';
$$;

-- ---------------------------------------------------------------------------
-- 2. 조장에게 — dg_lookup 이 부른다
--
--   can_add  이름으로 찾아 더할 수 있는가 (온라인 조의 조장은 아니다)
--   guests   현장조가 이 조인 분 + 이 조에 온 적이 있는 분, 그리고 그분의 현장 기록
--   own      자기 조원이 현장에 간 기록 (온라인 조의 조장이 본다)
-- ---------------------------------------------------------------------------
create or replace function public.dg_onsite_for_team(p_cohort text, p_team text, p_location text)
returns jsonb
language sql
stable
set search_path = public
as $$
  select jsonb_build_object(
    'can_add', not public.dg_is_online(p_location),
    'guests', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', m.id, 'name', m.name, 'phone', coalesce(m.phone, ''), 'team', coalesce(m.team, ''),
               'onsite_team', coalesce(h.onsite_team, ''),
               'records', coalesce((
                 select jsonb_agg(jsonb_build_object('session_date', r.session_date, 'onsite_team', r.onsite_team, 'state', r.state)
                        order by r.session_date)
                 from public.dg_onsite r where r.cohort_id = p_cohort and r.member_id = m.id), '[]'::jsonb))
             order by m.team, m.team_no, m.name)
      from public.dg_members m
      left join public.dg_onsite_members h on h.cohort_id = p_cohort and h.member_id = m.id
      where m.cohort_id = p_cohort and m.status = 'active' and m.team is distinct from p_team
        and (h.onsite_team = p_team
             or exists (select 1 from public.dg_onsite r
                        where r.cohort_id = p_cohort and r.member_id = m.id and r.onsite_team = p_team))), '[]'::jsonb),
    'own', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', r.member_id, 'session_date', r.session_date,
                                          'onsite_team', r.onsite_team, 'state', r.state)
             order by r.member_id, r.session_date)
      from public.dg_onsite r
      join public.dg_members m on m.id = r.member_id
      where r.cohort_id = p_cohort and m.cohort_id = p_cohort and m.status = 'active' and m.team = p_team), '[]'::jsonb));
$$;

-- ---------------------------------------------------------------------------
-- 3. 이름으로 찾기 — 조장 화면의 '다른 분이 오셨으면'
--
-- 누구인지는 **dg_lookup 이 확인한다.** 조회와 같은 확인 · 같은 시도 제한을 쓰려고 그대로 부른다.
--   · 현장조의 조장에게만 답한다. 온라인 조의 사람만 찾아진다
--   · 두 글자부터, 한 번에 5명까지. **뒤 4자리는 주지 않는다** — 조회할 때 쓰는 번호다
--   · 같은 온라인 조에 같은 이름이 둘이면 누구인지 가를 수 없다. 한 줄로 묶고 id 를 안 준다 (same = 몇 분)
--   · 이름 뒤에 4자리까지 넣으면 그 한 분만. 이때도 dg_lookup 으로 확인해 틀린 번호가 시도로 남는다
-- 돌려주는 것: { people: [{ id, name, team, onsite_team, week } | { name, team, same }] } 또는 { limited: true }
-- ---------------------------------------------------------------------------
create or replace function public.dg_onsite_find(p_name text, p_phone text, p_query text, p_session date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  c_max    constant int := 5;
  v_me     jsonb := public.dg_lookup(p_name, p_phone);
  v_hit    jsonb;
  v_cohort text;
  v_query  text;
  v_tail   text;
  v_id     uuid := null;
begin
  if (v_me ->> 'limited')::boolean then return jsonb_build_object('limited', true); end if;
  if not (v_me ->> 'found')::boolean
     or not public.dg_is_tutor_role(v_me #>> '{member,role}')
     or coalesce(v_me #>> '{member,team}', '') = ''
     or public.dg_is_online(v_me #>> '{member,location}') then
    return jsonb_build_object('people', '[]'::jsonb);
  end if;
  v_cohort := v_me ->> 'cohort';

  -- 덜 친 글자(ㄱ · ㅏ)와 덜 친 번호는 떼고 본다.
  v_query := normalize(regexp_replace(coalesce(p_query, ''), '\s', '', 'g'), NFC);
  v_query := regexp_replace(v_query, '[ㄱ-ㅎㅏ-ㅣ]', '', 'g');
  v_tail  := substring(v_query from '[0-9]+$');
  v_query := regexp_replace(v_query, '[0-9]+$', '');
  if length(v_query) < 2 or length(v_query) > 40 then return jsonb_build_object('people', '[]'::jsonb); end if;

  if length(v_tail) = 4 then
    v_hit := public.dg_lookup(v_query, v_tail);
    if (v_hit ->> 'limited')::boolean then return jsonb_build_object('limited', true); end if;
    if not (v_hit ->> 'found')::boolean then return jsonb_build_object('people', '[]'::jsonb); end if;
    v_id := (v_hit #>> '{member,id}')::uuid;
  end if;

  return jsonb_build_object('people', coalesce((
    with online as (
      select m.id, m.name, coalesce(m.team, '') as team, m.team_no,
             normalize(regexp_replace(m.name, '\s', '', 'g'), NFC) as key
      from public.dg_members m
      where m.cohort_id = v_cohort and m.status = 'active' and public.dg_is_online(m.location)
    ), hits as (
      select o.*, case when v_id is null then count(*) over (partition by o.key, o.team) else 1 end as same
      from online o
      where case when v_id is null then position(v_query in o.key) > 0 else o.id = v_id end
    ), lines as (
      select h.name, h.team, h.team_no, h.id, 0::bigint as same from hits h where h.same = 1
      union all
      select min(h.name), h.team, min(h.team_no), null, count(*) from hits h where h.same > 1 group by h.key, h.team
    ), top as (
      select * from lines l order by l.name collate "C", l.team collate "C", l.team_no limit c_max
    )
    select jsonb_agg(
             case when t.id is null then jsonb_build_object('name', t.name, 'team', t.team, 'same', t.same)
             else jsonb_build_object('id', t.id, 'name', t.name, 'team', t.team,
                    'onsite_team', coalesce((select g.onsite_team from public.dg_onsite_members g
                                             where g.cohort_id = v_cohort and g.member_id = t.id), ''),
                    'week', (select jsonb_build_object('onsite_team', r.onsite_team, 'state', r.state) from public.dg_onsite r
                             where r.cohort_id = v_cohort and r.member_id = t.id and r.session_date = p_session))
             end order by t.name collate "C", t.team collate "C", t.team_no)
    from top t), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. 저장 — GAS 만 부른다 (service_role). 시트에 적은 **뒤에** 부른다
--
-- 누가 보냈는지 · 해도 되는지는 GAS 가 이미 확인했다. 여기서는 시트에 적힌 **그대로** 맞춘다 —
-- 같은 것을 다시 불러도 결과가 같다.
-- p_people = [{ "id": uuid, "onsite_team": "C3", "status": "O" | "" | null,
--               "records": [{ "session_date", "onsite_team", "state" }, …] }]   ← 그 사람의 기록 전부
--   status 는 p_session 의 출석 칸이다. null 이면 출석은 건드리지 않고, '' 이면 지운다.
-- ---------------------------------------------------------------------------
create or replace function public.dg_onsite_apply(p_cohort text, p_session date, p_people jsonb)
returns int
language plpgsql
set search_path = public
as $$
declare
  p       jsonb;
  v_id    uuid;
  v_saved int := 0;
begin
  for p in select * from jsonb_array_elements(p_people) loop
    select m.id into v_id from public.dg_members m where m.id = (p ->> 'id')::uuid and m.cohort_id = p_cohort;
    if not found then raise exception '이 기수의 명단에 없는 사람입니다.'; end if;

    if coalesce(p ->> 'onsite_team', '') = '' then
      delete from public.dg_onsite_members g where g.cohort_id = p_cohort and g.member_id = v_id;
    else
      insert into public.dg_onsite_members (cohort_id, member_id, onsite_team) values (p_cohort, v_id, p ->> 'onsite_team')
      on conflict (cohort_id, member_id) do update set onsite_team = excluded.onsite_team, updated_at = now();
    end if;

    delete from public.dg_onsite r
    where r.cohort_id = p_cohort and r.member_id = v_id
      and not exists (select 1 from jsonb_array_elements(p -> 'records') x where (x ->> 'session_date')::date = r.session_date);
    insert into public.dg_onsite (cohort_id, member_id, session_date, onsite_team, state)
    select p_cohort, v_id, (x ->> 'session_date')::date, x ->> 'onsite_team', x ->> 'state'
    from jsonb_array_elements(p -> 'records') x
    on conflict (cohort_id, member_id, session_date) do update
      set onsite_team = excluded.onsite_team, state = excluded.state, updated_at = now();

    if p ->> 'status' = '' then
      delete from public.dg_attendance a where a.member_id = v_id and a.session_date = p_session;
    elsif p ->> 'status' is not null then
      insert into public.dg_attendance (member_id, session_date, status) values (v_id, p_session, p ->> 'status')
      on conflict (member_id, session_date) do update set status = excluded.status, updated_at = now();
    end if;
    v_saved := v_saved + 1;
  end loop;
  return v_saved;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. 누가 부를 수 있는가 — 새 함수는 기본으로 모두에게 열린다. 먼저 다 걷고 필요한 것만 연다
-- ---------------------------------------------------------------------------
revoke all on function
  public.dg_is_online(text), public.dg_onsite_for_team(text, text, text),
  public.dg_onsite_find(text, text, text, date), public.dg_onsite_apply(text, date, jsonb)
from public, anon, authenticated;
grant execute on function public.dg_onsite_find(text, text, text, date) to anon, authenticated;   -- 안에서 조장인지 본다
grant execute on function public.dg_onsite_apply(text, date, jsonb) to service_role;

-- 확인 — 두 줄이 보이고 anon_can_read 는 false, policy 는 'admin read …' 여야 한다.
select c.relname as table_name,
       has_any_column_privilege('anon', c.oid, 'select') as anon_can_read,
       (select string_agg(p.polname, ', ') from pg_policy p where p.polrelid = c.oid) as policy
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname in ('dg_onsite_members', 'dg_onsite')
order by 1;
