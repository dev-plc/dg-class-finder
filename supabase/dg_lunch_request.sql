-- 김밥 신청 — 조장이 앱에서 출석과 함께 넣는 것 (앱 v143 · GAS v37)
--
-- Supabase Dashboard → SQL Editor 에 붙여넣고 실행. 여러 번 실행해도 된다 (설정 · 메모 · 신청은 안 지워진다).
-- dg_admin.sql · dg_lunch.sql 을 먼저 실행해 두어야 한다.
-- **이 파일 다음에 dg_lookup.sql 을 다시 실행한다** — 조장 화면은 dg_lookup 으로만 자료를 받는다.
--
-- 이 파일만으로는 화면이 안 바뀐다. 처음 상태는 '닫힘' 이고, 관리자가 '김밥 신청' 탭에서
-- 자동 이나 지금 열기를 골라야 조장 화면에 김밥 칸이 나타난다.
--
-- 원본은 지금처럼 **시트의 DG신청 탭**이다. GAS 가 거기 먼저 적고, 이어서 dg_lunch_apply 로
-- 여기에 넣는다. dg_lunch 는 동기화가 시트의 김밥 탭으로 다시 채우는 표라 '누가 언제 무엇을
-- 넣었나 · 아직 안 넣은 조가 어디인가' 를 담지 못한다 — 그것이 dg_lunch_requests 다.
--
-- ⚠️ 안내 메모에는 계좌번호가 든다. **아무도 표를 직접 읽지 않는다.** 함수가 주는 것만 나간다
--    (조장에게는 받는 동안만, 관리자에게는 언제나).
-- ⚠️ 규칙을 고치면 tests/lib/lunch-fake.mjs 도 같이 고친다. verify-db 가 둘을 날짜마다 견준다.

do $$
begin
  if to_regprocedure('public.dg_is_admin()') is null then
    raise exception 'dg_is_admin() 이 없습니다 — supabase/dg_admin.sql 을 먼저 실행하세요';
  end if;
  if to_regclass('public.dg_lunch') is null then
    raise exception 'dg_lunch 표가 없습니다 — supabase/dg_lunch.sql 을 먼저 실행하세요';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. 표 넷
-- ---------------------------------------------------------------------------
-- 기수마다 한 줄. 줄이 없으면 '닫힘' 이다.
create table if not exists public.dg_lunch_settings (
  cohort_id  text primary key,
  mode       text not null default 'closed' check (mode in ('auto', 'open', 'closed')),
  open_month text check (open_month ~ '^\d{4}-\d{2}$'),        -- mode = 'open' 일 때 여는 달
  updated_at timestamptz not null default now()
);

-- 달마다 다르게 정한 기간. 줄이 없으면 한 달 전체 · 첫 수업 전날 낮 12시 마감이다.
create table if not exists public.dg_lunch_periods (
  cohort_id  text not null,
  month      text not null check (month ~ '^\d{4}-\d{2}$'),
  dates      date[] not null,                                 -- 받을 수업일
  close_on   date,                                            -- 이 날 낮 12시까지. null = 첫 수업 전날
  updated_at timestamptz not null default now(),
  primary key (cohort_id, month)
);

create table if not exists public.dg_lunch_notes (
  id         bigint generated always as identity primary key,
  cohort_id  text not null,
  body       text not null,
  updated_at timestamptz not null default now()
);

-- 사람마다 달마다 한 줄. dates 가 비었으면 '신청 안 함' 으로 **입력한** 것이다 (안 넣은 것과 다르다).
create table if not exists public.dg_lunch_requests (
  cohort_id text not null,
  member_id uuid not null references public.dg_members(id) on delete cascade,
  month     text not null check (month ~ '^\d{4}-\d{2}$'),
  dates     date[] not null default '{}',
  by_admin  boolean not null default false,
  saved_at  timestamptz not null default now(),
  primary key (cohort_id, month, member_id)
);

alter table public.dg_lunch_settings enable row level security;
alter table public.dg_lunch_periods  enable row level security;
alter table public.dg_lunch_notes    enable row level security;
alter table public.dg_lunch_requests enable row level security;   -- 정책 없음 = 아무도 직접 못 읽는다
revoke all on table public.dg_lunch_settings, public.dg_lunch_periods, public.dg_lunch_notes, public.dg_lunch_requests
  from anon, authenticated;
grant all on table public.dg_lunch_settings, public.dg_lunch_periods, public.dg_lunch_notes, public.dg_lunch_requests
  to service_role;

-- ---------------------------------------------------------------------------
-- 2. 지금 받는 중인가 — **이 함수 하나가 정한다** (조회 · GAS · 관리자 화면이 모두 쓴다)
-- ---------------------------------------------------------------------------
-- 달마다: 수업일 · 받을 주 · 열리는 날(그 달 앞의 마지막 수업일) · 마감
create or replace function public.dg_lunch_months(p_cohort text)
returns table (month text, class_dates date[], dates date[], opens_on date, auto_close date, close_on date)
language sql
stable
set search_path = public
as $$
  with days as (
    select to_char(s.session_date, 'YYYY-MM') as month, array_agg(s.session_date order by s.session_date) as class_dates
    from public.dg_sessions s
    where s.cohort_id = p_cohort
    group by 1
  ), chosen as (
    select d.month, d.class_dates, p.close_on,
           -- 고른 날이 회차표에서 사라졌으면 뺀다. 하나도 안 남으면 한 달 전체로 본다.
           coalesce(nullif(array(select x from unnest(d.class_dates) x where x = any(p.dates) order by x), '{}'),
                    d.class_dates) as dates
    from days d
    left join public.dg_lunch_periods p on p.cohort_id = p_cohort and p.month = d.month
  )
  select c.month, c.class_dates, c.dates,
         (select max(s.session_date) from public.dg_sessions s
          where s.cohort_id = p_cohort and s.session_date < c.class_dates[1]),
         c.dates[1] - 1,
         coalesce(c.close_on, c.dates[1] - 1)
  from chosen c
  order by c.month;
$$;

-- 마감이 지났는가 — 마감일의 **낮 12시**부터 지난 것이다. 시각은 여기 한 곳에만 있다.
-- 바꾸면 화면 글자(scripts/lunch-request.js closeText)와 tests/lib/lunch-fake.mjs 도 같이 고친다.
create or replace function public.dg_lunch_is_over(p_close_on date, p_now timestamp)
returns boolean language sql immutable as $$
  select p_now >= p_close_on + time '12:00';
$$;

create or replace function public.dg_lunch_window_at(p_cohort text, p_now timestamp)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_mode  text;
  v_month text;
  m       record;
begin
  select s.mode, s.open_month into v_mode, v_month from public.dg_lunch_settings s where s.cohort_id = p_cohort;
  v_mode := coalesce(v_mode, 'closed');

  if v_mode = 'open' then
    select * into m from public.dg_lunch_months(p_cohort) x where x.month = v_month and not public.dg_lunch_is_over(x.close_on, p_now);
    if not found then v_mode := 'closed'; end if;             -- 연 달의 마감이 지나면 닫힘으로 돌아간다
  end if;
  if v_mode <> 'open' then
    select * into m from public.dg_lunch_months(p_cohort) x where not public.dg_lunch_is_over(x.close_on, p_now) order by x.month limit 1;
    if not found then return jsonb_build_object('mode', v_mode, 'open', false, 'month', null); end if;
  end if;

  return jsonb_build_object(
    'mode', v_mode,
    -- 자동은 앞달 마지막 수업일에 열린다. 기수의 첫 달은 앞에 수업이 없어 저절로 열리지 않는다.
    'open', v_mode = 'open' or (v_mode = 'auto' and m.opens_on is not null and p_now >= m.opens_on),
    'month', m.month, 'dates', to_jsonb(m.dates), 'class_dates', to_jsonb(m.class_dates),
    'opens_on', m.opens_on, 'close_on', m.close_on);
end;
$$;

-- 한국 시각으로 지금
create or replace function public.dg_lunch_now() returns timestamp language sql stable as $$
  select now() at time zone 'Asia/Seoul';
$$;

create or replace function public.dg_lunch_window(p_cohort text)
returns jsonb language sql stable set search_path = public as $$
  select public.dg_lunch_window_at(p_cohort, public.dg_lunch_now());
$$;

-- ---------------------------------------------------------------------------
-- 3. 조장에게 — dg_lookup 이 부른다. 받는 중이 아니면 null
-- ---------------------------------------------------------------------------
create or replace function public.dg_lunch_for_team(p_cohort text, p_team text)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  w jsonb := public.dg_lunch_window(p_cohort);
begin
  if not (w ->> 'open')::boolean then return null; end if;
  return jsonb_build_object(
    'month', w -> 'month', 'dates', w -> 'dates', 'class_dates', w -> 'class_dates', 'close_on', w -> 'close_on',
    'notes', coalesce((select jsonb_agg(n.body order by n.id) from public.dg_lunch_notes n where n.cohort_id = p_cohort), '[]'::jsonb),
    'saved', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', r.member_id, 'dates', to_jsonb(r.dates)) order by r.member_id)
      from public.dg_lunch_requests r
      join public.dg_members t on t.id = r.member_id
      where r.cohort_id = p_cohort and r.month = w ->> 'month'
        and t.cohort_id = p_cohort and t.status = 'active' and t.team = p_team), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. 관리자 화면 — 읽기 하나, 고치기 셋. 전부 안에서 관리자인지 본다
-- ---------------------------------------------------------------------------
create or replace function public.dg_lunch_require_admin() returns void language plpgsql stable as $$
begin
  if not public.dg_is_admin() then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.dg_lunch_admin(p_cohort text, p_month text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_now    timestamp := public.dg_lunch_now();
  v_today  date := v_now::date;
  w        jsonb;
  v_months jsonb;
  v_month  text;
begin
  perform public.dg_lunch_require_admin();
  w := public.dg_lunch_window(p_cohort);
  select coalesce(jsonb_agg(to_jsonb(x) || jsonb_build_object('over', public.dg_lunch_is_over(x.close_on, v_now)) order by x.month), '[]'::jsonb)
    into v_months
  from public.dg_lunch_months(p_cohort) x
  where x.class_dates[cardinality(x.class_dates)] >= v_today;     -- 다 지난 달은 고를 수 없다

  v_month := coalesce(
    (select e ->> 'month' from jsonb_array_elements(v_months) e where e ->> 'month' = p_month),
    w ->> 'month', v_months -> 0 ->> 'month');

  return jsonb_build_object(
    'today', v_today, 'mode', w -> 'mode', 'window', w, 'month', v_month, 'months', v_months,
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body) order by n.id)
                       from public.dg_lunch_notes n where n.cohort_id = p_cohort), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('member_id', r.member_id, 'dates', to_jsonb(r.dates),
                                          'saved_at', r.saved_at, 'by_admin', r.by_admin) order by r.member_id)
      from public.dg_lunch_requests r where r.cohort_id = p_cohort and r.month = v_month), '[]'::jsonb));
end;
$$;

create or replace function public.dg_lunch_set_mode(p_cohort text, p_mode text, p_month text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_close date;
begin
  perform public.dg_lunch_require_admin();
  if p_mode is null or p_mode not in ('auto', 'open', 'closed') then raise exception '모르는 값입니다.'; end if;
  if p_mode = 'open' then
    select x.close_on into v_close from public.dg_lunch_months(p_cohort) x where x.month = p_month;
    if not found then raise exception '수업이 없는 달입니다.'; end if;
    if public.dg_lunch_is_over(v_close, public.dg_lunch_now()) then
      raise exception '마감이 지난 달입니다. 마감일을 먼저 늦춘 뒤 여세요.';
    end if;
  end if;
  insert into public.dg_lunch_settings (cohort_id, mode, open_month)
  values (p_cohort, p_mode, case when p_mode = 'open' then p_month end)
  on conflict (cohort_id) do update
    set mode = excluded.mode, open_month = excluded.open_month, updated_at = now();
  return public.dg_lunch_admin(p_cohort, p_month);
end;
$$;

create or replace function public.dg_lunch_set_period(p_cohort text, p_month text, p_dates date[], p_close date default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_class date[];
  v_dates date[];
begin
  perform public.dg_lunch_require_admin();
  select x.class_dates into v_class from public.dg_lunch_months(p_cohort) x where x.month = p_month;
  if not found then raise exception '수업이 없는 달입니다.'; end if;
  v_dates := array(select distinct d from unnest(p_dates) d where d is not null order by d);
  if cardinality(v_dates) = 0 then raise exception '한 주 이상은 골라야 합니다.'; end if;
  if not v_dates <@ v_class then raise exception '그 달의 수업일이 아닌 날짜가 있습니다.'; end if;
  if p_close > v_dates[cardinality(v_dates)] then
    raise exception '마감일은 마지막으로 받을 주보다 늦을 수 없습니다.';
  end if;

  if cardinality(v_dates) = cardinality(v_class) and p_close is null then
    delete from public.dg_lunch_periods p where p.cohort_id = p_cohort and p.month = p_month;   -- 기본값으로 돌아왔다
  else
    insert into public.dg_lunch_periods (cohort_id, month, dates, close_on)
    values (p_cohort, p_month, v_dates, p_close)
    on conflict (cohort_id, month) do update
      set dates = excluded.dates, close_on = excluded.close_on, updated_at = now();
  end if;
  return public.dg_lunch_admin(p_cohort, p_month);
end;
$$;

-- p_id 가 null 이면 새로 넣고, p_body 가 비었으면 지운다. 남은 메모 전부를 돌려준다.
create or replace function public.dg_lunch_set_note(p_cohort text, p_id bigint default null, p_body text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body text := regexp_replace(coalesce(p_body, ''), '\s+$', '');
begin
  perform public.dg_lunch_require_admin();
  if length(v_body) > 1000 then raise exception '메모가 너무 깁니다. 1000자까지 적을 수 있습니다.'; end if;
  if p_id is null then
    if v_body = '' then raise exception '빈 메모는 저장할 수 없습니다.'; end if;
    insert into public.dg_lunch_notes (cohort_id, body) values (p_cohort, v_body);
  elsif v_body = '' then
    delete from public.dg_lunch_notes n where n.id = p_id and n.cohort_id = p_cohort;
  else
    update public.dg_lunch_notes n set body = v_body, updated_at = now() where n.id = p_id and n.cohort_id = p_cohort;
    if not found then raise exception '이미 지워진 메모입니다. 새로 고침 해 주세요.'; end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'body', n.body) order by n.id)
                   from public.dg_lunch_notes n where n.cohort_id = p_cohort), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. 저장 — GAS 만 부른다 (service_role). 시트에 적은 **뒤에** 부른다
--
-- 누가 보냈는지 · 마감이 지났는지는 GAS 가 이미 확인했다. 여기서는 날짜만 다시 본다.
-- p_people = [{ "name", "phone", "dates": ["2027-03-07", …] }, …]
-- 신청 줄과 그 달의 dg_lunch 를 한 번에 맞춘다 — 하나라도 안 되면 전부 안 된 것이 된다.
-- ---------------------------------------------------------------------------
create or replace function public.dg_lunch_apply(p_cohort text, p_month text, p_people jsonb, p_by_admin boolean default false)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_class   date[];
  v_dates   date[];
  v_id      uuid;
  v_key     text;
  v_saved   int := 0;
  v_missing jsonb := '[]'::jsonb;
  p         jsonb;
begin
  select x.class_dates into v_class from public.dg_lunch_months(p_cohort) x where x.month = p_month;
  if not found then raise exception '수업이 없는 달입니다.'; end if;

  for p in select * from jsonb_array_elements(p_people) loop
    v_dates := array(select distinct d::date from jsonb_array_elements_text(coalesce(p -> 'dates', '[]'::jsonb)) d order by 1);
    if not v_dates <@ v_class then raise exception '그 달의 수업일이 아닌 날짜가 있습니다.'; end if;
    v_key := regexp_replace((p ->> 'name') || (p ->> 'phone'), '[^a-zA-Z0-9가-힣]', '', 'g');   -- GAS 의 DG_normalizeId 와 같다
    select m.id into v_id from public.dg_members m
    where m.cohort_id = p_cohort and m.status = 'active'
      and regexp_replace(m.name || m.phone, '[^a-zA-Z0-9가-힣]', '', 'g') = v_key
    limit 1;
    if v_id is null then v_missing := v_missing || to_jsonb(v_key); continue; end if;

    insert into public.dg_lunch_requests (cohort_id, member_id, month, dates, by_admin)
    values (p_cohort, v_id, p_month, v_dates, coalesce(p_by_admin, false))
    on conflict (cohort_id, month, member_id) do update
      set dates = excluded.dates, by_admin = excluded.by_admin, saved_at = now();

    delete from public.dg_lunch l
    where l.cohort_id = p_cohort and l.member_id = v_id and l.session_date = any(v_class) and not l.session_date = any(v_dates);
    insert into public.dg_lunch (cohort_id, member_id, session_date, applied)
    select p_cohort, v_id, d, true from unnest(v_dates) d
    on conflict (cohort_id, member_id, session_date) do update set applied = true, updated_at = now();
    v_saved := v_saved + 1;
  end loop;
  return jsonb_build_object('saved', v_saved, 'missing', v_missing);
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. 누가 부를 수 있는가
--
-- 새 함수는 기본으로 anon · authenticated 에게도 실행 권한이 붙는다. 먼저 다 걷고 필요한 것만 연다.
-- ---------------------------------------------------------------------------
revoke all on function
  public.dg_lunch_months(text), public.dg_lunch_window_at(text, timestamp), public.dg_lunch_window(text),
  public.dg_lunch_now(), public.dg_lunch_is_over(date, timestamp),
  public.dg_lunch_for_team(text, text), public.dg_lunch_require_admin(),
  public.dg_lunch_admin(text, text), public.dg_lunch_set_mode(text, text, text),
  public.dg_lunch_set_period(text, text, date[], date), public.dg_lunch_set_note(text, bigint, text),
  public.dg_lunch_apply(text, text, jsonb, boolean)
from public, anon, authenticated;
grant execute on function
  public.dg_lunch_admin(text, text), public.dg_lunch_set_mode(text, text, text),
  public.dg_lunch_set_period(text, text, date[], date), public.dg_lunch_set_note(text, bigint, text)
to authenticated;                                              -- 안에서 관리자인지 다시 본다
grant execute on function
  public.dg_lunch_months(text), public.dg_lunch_window_at(text, timestamp), public.dg_lunch_window(text),
  public.dg_lunch_now(), public.dg_lunch_is_over(date, timestamp),
  public.dg_lunch_apply(text, text, jsonb, boolean)
to service_role;

-- 확인 — 네 줄이 보이고 anon_can_read · admin_can_read 가 모두 false 여야 한다 (함수로만 나간다).
select c.relname as table_name,
       has_any_column_privilege('anon', c.oid, 'select')          as anon_can_read,
       has_any_column_privilege('authenticated', c.oid, 'select') as admin_can_read
from pg_class c
where c.relnamespace = 'public'::regnamespace
  and c.relname in ('dg_lunch_settings', 'dg_lunch_periods', 'dg_lunch_notes', 'dg_lunch_requests')
order by 1;
