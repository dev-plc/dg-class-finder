-- 출석부 메모 — 관리자 화면 '출석부 출력 → 메모 넣기' 에 적는 글 (앱 v148)
--
-- Supabase Dashboard → SQL Editor 에 붙여넣고 실행. 여러 번 실행해도 된다 (적어 둔 메모는 안 지워진다).
-- dg_admin.sql 만 먼저 실행돼 있으면 된다 (dg_is_admin() 을 쓴다). 김밥 신청 · 현장참석 SQL 과는 상관없다.
--
-- **앱 v148 보다 먼저 실행한다.** 이 파일만으로는 화면이 안 바뀐다.
--
-- 그전에는 메모가 쓰던 브라우저(localStorage)에만 있어 다른 기기에서 안 보였다. 원본은 이 표다 —
-- 시트에는 없으므로 '기수 마무리 · DB 백업'(시트의 탭을 담는 것)에도 들어가지 않는다.
-- 기수(cohort_id)마다 따로라 새 기수에 섞이지 않는다.
--
-- ⚠️ 메모에는 사람 이름이 들 수 있다. **아무도 표를 직접 읽지 않는다.** 관리자인지 보는 함수로만 나간다.
-- ⚠️ 규칙을 고치면 tests/lib/harness.mjs 의 printMemoRpc(화면 검증의 가짜 서버)도 같이 고친다.

do $$
begin
  if to_regprocedure('public.dg_is_admin()') is null then
    raise exception 'dg_is_admin() 이 없습니다 — supabase/dg_admin.sql 을 먼저 실행하세요';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. 표
-- ---------------------------------------------------------------------------
create table if not exists public.dg_print_memos (
  cohort_id    text   not null,
  id           text   not null check (id <> '' and length(id) <= 64),   -- 앱이 만들어 보낸다. 두 번 보내도 하나다
  seq          bigint generated always as identity,                     -- 목록 차례 = 넣은 차례
  session_date date   not null,
  body         text   not null check (btrim(body) <> '' and length(body) <= 300),
  place        text   not null check (place in ('note', 'leader')),     -- 특이사항 · 조장 줄
  teams        text[] not null check (cardinality(teams) > 0),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (cohort_id, id)
);

alter table public.dg_print_memos enable row level security;   -- 정책 없음 = 아무도 직접 못 읽는다
revoke all on table public.dg_print_memos from anon, authenticated;
grant all on table public.dg_print_memos to service_role;

-- ---------------------------------------------------------------------------
-- 2. 안에서만 쓰는 것
-- ---------------------------------------------------------------------------
create or replace function public.dg_print_memo_list(p_cohort text)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id, 'date', m.session_date, 'text', m.body, 'place', m.place, 'teams', to_jsonb(m.teams))
         order by m.session_date, m.seq), '[]'::jsonb)
  from public.dg_print_memos m
  where m.cohort_id = p_cohort;
$$;

-- 앞뒤 빈칸 · 빈 것 · 겹친 것을 빼고 **온 차례 그대로**
create or replace function public.dg_print_memo_teams(p_teams text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce(array_agg(t order by n), '{}')
  from (select btrim(x) as t, min(o) as n
        from unnest(p_teams) with ordinality as u(x, o)
        where btrim(coalesce(x, '')) <> ''
        group by 1) s;
$$;

create or replace function public.dg_print_memo_guard(p_cohort text)
returns void
language plpgsql
set search_path = public
as $$
begin
  if not public.dg_is_admin() then
    raise exception '관리자만 할 수 있습니다.' using errcode = '42501';
  end if;
  if coalesce(p_cohort, '') = '' then raise exception '기수를 알 수 없습니다.'; end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. 화면이 부르는 셋 — 전부 안에서 관리자인지 보고, 그 기수의 메모 전부를 돌려준다
-- ---------------------------------------------------------------------------
create or replace function public.dg_print_memos(p_cohort text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.dg_print_memo_guard(p_cohort);
  return public.dg_print_memo_list(p_cohort);
end;
$$;

-- 넣기 — [{ id, date, text, place, teams }]. 추가 · 지난 주차 가져오기 · 브라우저 메모 옮기기가 다 이것이다.
-- 같은 주차 · 같은 글 · 같은 곳이 이미 있으면 새로 만들지 않고 그 메모에 조를 더한다.
-- 같은 id 가 이미 있으면 건드리지 않는다 (답을 못 받아 다시 보낸 것이다).
create or replace function public.dg_print_memo_add(p_cohort text, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  it      jsonb;
  v_date  date;
  v_body  text;
  v_place text;
  v_teams text[];
  v_same  text;
begin
  perform public.dg_print_memo_guard(p_cohort);
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception '모르는 값입니다.'; end if;
  if jsonb_array_length(p_items) > 500 then raise exception '한 번에 500개까지 넣을 수 있습니다.'; end if;
  -- 두 기기가 같은 글을 같은 때 넣어도 줄이 둘 생기지 않게 차례로 세운다
  perform pg_advisory_xact_lock(hashtext('dg_print_memos'), hashtext(p_cohort));

  for it in select value from jsonb_array_elements(p_items) loop
    v_date  := (it ->> 'date')::date;
    v_body  := btrim(coalesce(it ->> 'text', ''), E' \t\r\n');
    v_place := case when it ->> 'place' = 'leader' then 'leader' else 'note' end;
    v_teams := public.dg_print_memo_teams(array(
      select jsonb_array_elements_text(case when jsonb_typeof(it -> 'teams') = 'array' then it -> 'teams' else '[]'::jsonb end)));
    if v_date is null then raise exception '주차가 없는 메모입니다.'; end if;
    if v_body = '' then raise exception '빈 메모는 저장할 수 없습니다.'; end if;
    if length(v_body) > 300 then raise exception '메모가 너무 깁니다. 300자까지 적을 수 있습니다.'; end if;
    if cardinality(v_teams) = 0 then raise exception '메모를 넣을 조가 없습니다.'; end if;

    if exists (select 1 from public.dg_print_memos m where m.cohort_id = p_cohort and m.id = it ->> 'id') then continue; end if;

    select m.id into v_same from public.dg_print_memos m
    where m.cohort_id = p_cohort and m.session_date = v_date and m.place = v_place and m.body = v_body
    order by m.seq limit 1;
    if found then
      update public.dg_print_memos m
      set teams = public.dg_print_memo_teams(m.teams || v_teams), updated_at = now()
      where m.cohort_id = p_cohort and m.id = v_same and not v_teams <@ m.teams;
    else
      insert into public.dg_print_memos (cohort_id, id, session_date, body, place, teams)
      values (p_cohort, coalesce(nullif(it ->> 'id', ''), gen_random_uuid()::text), v_date, v_body, v_place, v_teams);
    end if;
  end loop;
  return public.dg_print_memo_list(p_cohort);
end;
$$;

-- 고치기 · 지우기 (p_text 가 비었으면 지운다).
-- 다른 기기에서 이미 지운 메모를 고치려 하면 되살리지 않고 알린다. 이미 지운 것을 또 지우는 것은 괜찮다.
create or replace function public.dg_print_memo_edit(
  p_cohort text, p_id text, p_text text default null, p_place text default null, p_teams text[] default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_body  text   := btrim(coalesce(p_text, ''), E' \t\r\n');
  v_teams text[] := public.dg_print_memo_teams(p_teams);
begin
  perform public.dg_print_memo_guard(p_cohort);
  if v_body = '' then
    delete from public.dg_print_memos m where m.cohort_id = p_cohort and m.id = p_id;
    return public.dg_print_memo_list(p_cohort);
  end if;
  if length(v_body) > 300 then raise exception '메모가 너무 깁니다. 300자까지 적을 수 있습니다.'; end if;
  if cardinality(v_teams) = 0 then raise exception '메모를 넣을 조가 없습니다.'; end if;
  update public.dg_print_memos m
  set body = v_body, place = case when p_place = 'leader' then 'leader' else 'note' end, teams = v_teams, updated_at = now()
  where m.cohort_id = p_cohort and m.id = p_id;
  if not found then raise exception '다른 기기에서 이미 지운 메모입니다.'; end if;
  return public.dg_print_memo_list(p_cohort);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. 누가 부를 수 있는가 — 새 함수는 기본으로 누구나 실행할 수 있다. 다 걷고 셋만 연다
-- ---------------------------------------------------------------------------
revoke all on function
  public.dg_print_memo_list(text), public.dg_print_memo_teams(text[]), public.dg_print_memo_guard(text),
  public.dg_print_memos(text), public.dg_print_memo_add(text, jsonb),
  public.dg_print_memo_edit(text, text, text, text, text[])
from public, anon, authenticated;
grant execute on function
  public.dg_print_memos(text), public.dg_print_memo_add(text, jsonb),
  public.dg_print_memo_edit(text, text, text, text, text[])
to authenticated;                                              -- 안에서 관리자인지 다시 본다

-- 확인 — 한 줄이 보이고 anon_can_read · admin_can_read 가 모두 false 여야 한다 (함수로만 나간다).
select c.relname as table_name,
       has_any_column_privilege('anon', c.oid, 'select')          as anon_can_read,
       has_any_column_privilege('authenticated', c.oid, 'select') as admin_can_read,
       (select count(*) from public.dg_print_memos)               as memos
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname = 'dg_print_memos';
