-- 섬피스 바다모험(islands): 모둠 이름(별칭). 교사가 학생들 희망을 받아 넣거나 자동으로("햇살" → 화면에는 "햇살 모둠").
-- 이름은 모둠 번호 순서의 글자 목록(모둠마다 6글자까지, 8개까지). 개인 경기는 빈 목록. 학생 이름이 아니라 모둠 이름이다.
create function public.islands_names_ok(p jsonb) returns boolean
  language sql immutable set search_path = '' as $$
  select jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 8
     and not exists (select 1 from jsonb_array_elements(p) e where jsonb_typeof(e) <> 'string' or char_length(e #>> '{}') > 6)
$$;
alter table public.islands_matches add column names jsonb not null default '[]' check (public.islands_names_ok(names));
grant insert (names) on public.islands_matches to authenticated;
grant update (names) on public.islands_matches to authenticated;
