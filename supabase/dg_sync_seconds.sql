-- dg_sync_log.seconds — 그 동기화에 걸린 시간(초)
--
-- Supabase Dashboard → SQL Editor 에 붙여넣고 실행. 여러 번 돌려도 안전하다.
-- 먼저 있어야 하는 것: dg_sync_log.sql (이미 실행됨)
--
-- '시트에서 지금 가져오기' 를 누른 때(= GitHub 실행 요청)부터 다 끝난 때까지다. 스크립트가 돈
-- 시간만 재면 화면에서 기다린 시간보다 훨씬 짧다 (실행 준비 · 설치가 빠진다).
--
-- 끝 표시 줄에 같이 넣는다 (scripts/sync-sheet-to-db.mjs). 화면은 그 줄이 새로 생긴 것을 보고
-- 끝난 줄 알므로, 그때 걸린 시간도 같이 와 있다.
-- 예전 줄은 null 이고 화면은 시각만 보인다.
--
-- 개인정보가 아니다. 읽기 권한은 표에 걸린 것(누구나)을 그대로 따른다.

alter table public.dg_sync_log add column if not exists seconds integer;

-- 확인 — seconds 가 보이면 됐다. 다음 동기화부터 값이 찬다.
select finished_at, seconds from public.dg_sync_log order by finished_at desc limit 1;
