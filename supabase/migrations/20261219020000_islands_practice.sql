-- 개인 연습(컴퓨터와 겨루기, 2026-12-19 선생님 결정)
-- 교사가 연습 방(islands_matches.mode = 'practice')을 만들고 학생 초대 QR 을 주면, 학생은 저마다 자기 기기에서 컴퓨터와 겨룬다.
--   practice = { lv: 0 쉬움 | 1 보통 | 2 어려움, free: 학생이 난이도·범위를 바꿀 수 있는지 }, pack = 학생 기본 문제 범위
--   연습 방은 "시작"하지 않는다(대기 lobby 로 열려 있다가 교사가 닫으면 ended). 판·칸은 학생 기기에서만 만든다.
-- 한 판이 끝나면 결과만 islands_practice_runs 에 남는다(서버 함수 islands-student 의 practice_save 만 쓴다). 학생은 학생 id 로만.
-- 교사는 자기 연습 방의 결과만 읽는다(RLS).

alter table public.islands_matches drop constraint if exists islands_matches_mode_ok;
alter table public.islands_matches add constraint islands_matches_mode_ok check (mode in ('solo', 'random', 'pick', 'class', 'practice'));
alter table public.islands_matches drop constraint if exists islands_matches_groups_ok;
alter table public.islands_matches add constraint islands_matches_groups_ok check ((mode in ('solo', 'class', 'practice')) = (groups is null));
alter table public.islands_matches drop constraint if exists islands_matches_check1;
alter table public.islands_matches add constraint islands_matches_check1
  check (status = 'lobby' or mode = 'practice' or (map is not null and started_at is not null and ends_at is not null));

alter table public.islands_matches add column if not exists practice jsonb;
alter table public.islands_matches drop constraint if exists islands_matches_practice_ok;
alter table public.islands_matches add constraint islands_matches_practice_ok check (
  (mode = 'practice') = (practice is not null)
  and (practice is null or (jsonb_typeof(practice) = 'object' and char_length(practice::text) <= 200)));
grant insert (practice) on public.islands_matches to authenticated;

-- 연습 방은 시작하지 않는다
create or replace function public.islands_match_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if old.status = 'ended' and new.status <> 'ended' then
    raise exception '끝난 경기는 다시 열 수 없어요' using errcode = '23514';
  end if;
  if new.status = 'lobby' and old.status <> 'lobby' then
    raise exception '시작한 경기는 대기로 돌릴 수 없어요' using errcode = '23514';
  end if;
  if new.mode = 'practice' and new.status = 'running' then
    raise exception '개인 연습 방은 따로 시작하지 않아요' using errcode = '23514';
  end if;
  if old.status = 'lobby' and new.status = 'running' and current_setting('islands.starting', true) is distinct from 'on' then
    raise exception '경기 시작은 시작 단추로만 해요' using errcode = '23514';
  end if;
  return new;
end $$;

create table if not exists public.islands_practice_runs (
  id bigint generated always as identity primary key,
  match_id uuid not null references public.islands_matches(id) on delete cascade,
  student_id uuid references public.students(id) on delete set null,
  pack jsonb not null check (jsonb_typeof(pack) = 'object' and char_length(pack::text) <= 4000),   -- 이 판의 문제 범위
  lv smallint not null check (lv between 0 and 2),                                               -- 컴퓨터 난이도
  secs int not null check (secs between 0 and 3700),                                             -- 한 판 시간(초)
  correct int not null check (correct between 0 and 2000),
  wrong int not null check (wrong between 0 and 2000),
  score int not null check (score between 0 and 9999),                                           -- 내 점수
  bot int not null check (bot between 0 and 9999),                                               -- 컴퓨터 점수
  won boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists islands_practice_runs_match_idx on public.islands_practice_runs (match_id, created_at desc);
create index if not exists islands_practice_runs_student_idx on public.islands_practice_runs (student_id);

alter table public.islands_practice_runs enable row level security;
revoke all on public.islands_practice_runs from anon, authenticated;
grant select on public.islands_practice_runs to authenticated;
drop policy if exists islands_practice_runs_read on public.islands_practice_runs;
create policy islands_practice_runs_read on public.islands_practice_runs for select to authenticated
  using ((select public.islands_owns(match_id)));

-- 경기 목록의 학생 수·정답 수: 연습 방은 결과를 남긴 학생 수·정답 합
create or replace function public.islands_match_counts() returns table (match_id uuid, players bigint, correct bigint)
  language sql stable set search_path = '' as $$
  select m.id,
         case when m.mode = 'practice' then (select count(distinct r.student_id) from public.islands_practice_runs r where r.match_id = m.id)
              else (select count(*) from public.islands_players p where p.match_id = m.id) end,
         case when m.mode = 'practice' then (select coalesce(sum(r.correct), 0) from public.islands_practice_runs r where r.match_id = m.id)
              else (select coalesce(sum(p.correct), 0) from public.islands_players p where p.match_id = m.id) end
    from public.islands_matches m
$$;
