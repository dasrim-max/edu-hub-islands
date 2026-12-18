-- 문제 범위 꾸러미 길이 한도 1500 → 4000 (1·2·5·6학년 모든 차시를 고르면 약 2100자)
alter table public.islands_matches drop constraint if exists islands_matches_pack_check;
alter table public.islands_matches add constraint islands_matches_pack_check
  check (jsonb_typeof(pack) = 'object' and char_length(pack::text) <= 4000);
