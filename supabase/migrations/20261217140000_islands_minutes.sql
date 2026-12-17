-- 섬피스 바다모험: 경기 시간 직접 입력(2026-12-17). 3·5·10·15·20분만 받던 것을 1~60분 아무 값이나 받게.
alter table public.islands_matches drop constraint if exists islands_matches_minutes_check;
alter table public.islands_matches add constraint islands_matches_minutes_check check (minutes between 1 and 60);
