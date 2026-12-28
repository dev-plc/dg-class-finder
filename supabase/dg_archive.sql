-- 기수 마무리 백업 — 시트의 탭을 줄 그대로 담는 표
--
-- Supabase Dashboard → SQL Editor 에 붙여넣고 실행. 여러 번 실행해도 된다 (담아 둔 백업은 안 지워진다).
-- dg_admin.sql 을 먼저 실행해 두어야 한다 (dg_is_admin() 을 쓴다).
--
-- 왜 필요한가
--   명단 · 출석 · 김밥 · 과제 표는 기수(cohort_id)별로 나뉘어 있어 새 기수가 시작돼도 남는다.
--   그런데 그 표에는 시트의 **전부**가 있지 않다 — 신청 원본(DG신청), 명단과 안 맞아 빠진 과제,
--   하차, 돌봄일정, 결석 사유 메모, 셀 노트가 없다. 시트를 비우기 전에 그것까지 담는다.
--
-- 담는 것은 GAS(dev 계정 독립 프로젝트 v36~)가 한다. 관리자 화면 '기수 마무리 · DB 백업' 버튼.
-- ⚠️ 연락처 · 생년월일이 들어간다. **관리자만** 읽는다. 앱 화면은 줄 내용을 읽지 않는다 (건수만).
-- ⚠️ dg_members 를 참조하지 않는다 — 명단이 바뀌거나 지워져도 백업은 그대로여야 한다.

do $$
begin
  if to_regprocedure('public.dg_is_admin()') is null then
    raise exception 'dg_is_admin() 이 없습니다 — supabase/dg_admin.sql 을 먼저 실행하세요';
  end if;
end $$;

-- 백업 한 번. finished_at 이 비어 있으면 **끝나지 않은** 백업이다 (창을 닫았거나 중간에 실패).
create table if not exists public.dg_archive_runs (
  id          uuid primary key default gen_random_uuid(),
  cohort_id   text not null,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  tabs        jsonb not null default '{}'::jsonb    -- { "탭 이름": { rows, notes, digest } }
);

create table if not exists public.dg_archive (
  run_id  uuid not null references public.dg_archive_runs(id) on delete cascade,
  tab     text not null,
  row_no  int  not null,                            -- 시트의 줄 번호 (1부터). 빈 줄은 담지 않는다
  cells   jsonb not null,                           -- 그 줄의 값 배열 (뒤쪽 빈칸은 뺀다)
  notes   jsonb,                                    -- 셀 노트 [[열 번호, 글], …]. 없으면 null
  primary key (run_id, tab, row_no)
);

create index if not exists dg_archive_runs_cohort_idx on public.dg_archive_runs (cohort_id, started_at desc);

alter table public.dg_archive_runs enable row level security;
alter table public.dg_archive      enable row level security;

-- 새 표는 기본으로 anon · authenticated 에게 권한이 붙어 만들어질 수 있다. 먼저 다 걷는다.
revoke all on table public.dg_archive_runs, public.dg_archive from anon, authenticated;
grant select on table public.dg_archive_runs, public.dg_archive to authenticated;   -- 아래 정책이 관리자만 남긴다
grant all    on table public.dg_archive_runs, public.dg_archive to service_role;

drop policy if exists "admin read dg_archive_runs" on public.dg_archive_runs;
create policy "admin read dg_archive_runs" on public.dg_archive_runs for select using (public.dg_is_admin());
drop policy if exists "admin read dg_archive" on public.dg_archive;
create policy "admin read dg_archive" on public.dg_archive for select using (public.dg_is_admin());

-- 확인 — 두 줄이 보이고 anon_can_read 가 둘 다 false 여야 한다.
select c.relname as table_name,
       has_any_column_privilege('anon', c.oid, 'select') as anon_can_read,
       (select string_agg(p.polname, ', ') from pg_policy p where p.polrelid = c.oid) as policy
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relname in ('dg_archive_runs', 'dg_archive')
order by 1;

-- 담아 둔 것을 볼 때 (예: 마지막 백업의 DG신청):
--   select row_no, cells from dg_archive
--   where run_id = (select id from dg_archive_runs where finished_at is not null order by started_at desc limit 1)
--     and tab = 'DG신청' order by row_no;
