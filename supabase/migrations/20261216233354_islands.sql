-- 섬 개척단(islands): 정답을 모아 안개 바다를 걷고 섬을 차지하는 수학 놀이 앱. 1단계 = 수업 모드(우리 반 안의 짧은 경기).
-- 경기 방식: 개인 경기(solo) · 랜덤 모둠경기(random) · 모둠경기 교사 선택(pick). 모둠경기는 모둠 점수만 보여 준다(개인 점수·순위 없음).
-- 교사는 자기 경기만 다룬다(RLS). 학생은 표에 직접 접근하지 못하고 서버 함수(islands-student)만 거친다.
-- 학생은 학생 id 로만 기록한다(쌤허브 학생 개인정보 관리 v1.0: 실명·별명을 복사해 두지 않는다). 학생이 지워지면 기록에서 빠지거나 비어도 깨지지 않는다.
-- 판 모양(map)과 규칙은 화면·서버가 함께 쓰는 site/js/rules.js 에서 만든다. 이 파일은 표·권한·교사용 함수만 만든다. apps 표 등록은 포털 관리자 화면에서 한다.

-- ------------------------------------------------------------------
-- 1. 표
-- ------------------------------------------------------------------
create table public.islands_matches (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  mode text not null check (mode in ('solo', 'random', 'pick')),
  groups smallint check (groups between 2 and 8),                  -- 모둠 수(모둠경기만)
  pack jsonb not null check (jsonb_typeof(pack) = 'object' and char_length(pack::text) <= 200),   -- 문제: { ops: ["add","sub"], levels: [1,2] }
  minutes smallint not null check (minutes in (3, 5, 10, 15, 20)),
  status text not null default 'lobby' check (status in ('lobby', 'running', 'ended')),
  assign jsonb not null default '{}' check (jsonb_typeof(assign) = 'object' and char_length(assign::text) <= 20000),   -- 교사 선택 모둠: { 학생 id: 모둠 번호(0부터) }
  map jsonb check (map is null or (jsonb_typeof(map) = 'object' and char_length(map::text) <= 60000)),   -- 시작할 때 만든 판
  created_at timestamptz not null default now(),
  started_at timestamptz,
  ends_at timestamptz,
  ended_at timestamptz,
  check ((mode = 'solo') = (groups is null)),
  check (status = 'lobby' or (map is not null and started_at is not null and ends_at is not null)),
  check ((status = 'ended') = (ended_at is not null))
);
create index islands_matches_teacher_idx on public.islands_matches (teacher_id, created_at desc);
-- 교사마다 대기·진행 중인 경기는 하나(학생이 "앱 전체"로 들어오면 그 경기로)
create unique index islands_matches_one_open on public.islands_matches (teacher_id) where status <> 'ended';

-- 참가한 학생(기기). team = 개인 경기면 자기 번호, 모둠경기면 모둠 번호(0부터)
create table public.islands_players (
  match_id uuid not null references public.islands_matches(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  team smallint not null check (team between 0 and 35),
  q jsonb,                                       -- 지금 문제 { n, t, a } — 정답 a 는 학생에게 보내지 않는다
  qn int not null default 0,                     -- 문제 번호(두 번 누르기 막기)
  correct int not null default 0,
  wrong int not null default 0,
  streak int not null default 0,
  best int not null default 0,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  primary key (match_id, student_id)
);
create index islands_players_team_idx on public.islands_players (match_id, team);

-- 팀(모항). 시작할 때 만든다. 개인 경기는 student_id 가 그 학생(지워지면 비어도 팀은 남는다)
create table public.islands_teams (
  match_id uuid not null references public.islands_matches(id) on delete cascade,
  idx smallint not null check (idx between 0 and 35),
  student_id uuid references public.students(id) on delete set null,
  home int not null check (home >= 0),
  primary key (match_id, idx)
);

-- 판의 칸 상태. 칸 하나 = 한 줄(여럿이 동시에 풀어도 서로 다른 칸은 부딪치지 않게). ver 로 같은 칸의 동시 고침을 막는다
create table public.islands_tiles (
  match_id uuid not null references public.islands_matches(id) on delete cascade,
  idx int not null check (idx between 0 and 400),
  o smallint not null default -1 check (o between -1 and 35),   -- 주인 팀(-1 없음)
  l int not null default 0 check (l between 0 and 999),         -- 불빛
  g timestamptz,                                                -- 보호 끝
  p jsonb not null default '{}' check (jsonb_typeof(p) = 'object' and char_length(p::text) <= 2000),   -- 팀마다 모은 정답
  rt smallint[] not null default '{}',                          -- 항로를 그은 팀
  sn smallint[] not null default '{}',                          -- 안개를 걷은 팀
  ver int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (match_id, idx)
);

-- ------------------------------------------------------------------
-- 2. 권한(RLS). 교사: 인증된 교사 + 자기 경기. 학생: 정책 없음(서버 함수가 service 키로 접근)
-- ------------------------------------------------------------------
create function public.islands_owns(p_match uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select (select private.is_verified_teacher())
     and exists (select 1 from public.islands_matches m where m.id = p_match and m.teacher_id = (select auth.uid()))
$$;
revoke execute on function public.islands_owns(uuid) from public, anon;
grant execute on function public.islands_owns(uuid) to authenticated;

alter table public.islands_matches enable row level security;
alter table public.islands_players enable row level security;
alter table public.islands_teams   enable row level security;
alter table public.islands_tiles   enable row level security;
revoke all on public.islands_matches, public.islands_players, public.islands_teams, public.islands_tiles from anon, authenticated;

-- 교사가 쓸 수 있는 칸만. 판·칸·팀은 islands_start 로만 만들고, 학생 기록은 서버 함수만 쓴다
grant select, delete on public.islands_matches to authenticated;
grant insert (teacher_id, mode, groups, pack, minutes) on public.islands_matches to authenticated;
grant update (assign, status, ended_at) on public.islands_matches to authenticated;
grant select on public.islands_players, public.islands_teams, public.islands_tiles to authenticated;
grant update (team) on public.islands_players to authenticated;   -- 교사 선택 모둠: 들어온 학생의 모둠 바꾸기

create policy islands_matches_owner on public.islands_matches for all to authenticated
  using (teacher_id = (select auth.uid()) and (select private.is_verified_teacher()))
  with check (teacher_id = (select auth.uid()) and (select private.is_verified_teacher()));
create policy islands_players_read on public.islands_players for select to authenticated using ((select public.islands_owns(match_id)));
create policy islands_players_team on public.islands_players for update to authenticated
  using ((select public.islands_owns(match_id))) with check ((select public.islands_owns(match_id)));
create policy islands_teams_read on public.islands_teams for select to authenticated using ((select public.islands_owns(match_id)));
create policy islands_tiles_read on public.islands_tiles for select to authenticated using ((select public.islands_owns(match_id)));

-- 경기 규칙을 지키게: 끝난 경기는 다시 열지 못하고, 대기 → 진행은 islands_start 로만
create function public.islands_match_guard() returns trigger
  language plpgsql set search_path = '' as $$
begin
  if old.status = 'ended' and new.status <> 'ended' then
    raise exception '끝난 경기는 다시 열 수 없어요' using errcode = '23514';
  end if;
  if new.status = 'lobby' and old.status <> 'lobby' then
    raise exception '시작한 경기는 대기로 돌릴 수 없어요' using errcode = '23514';
  end if;
  if old.status = 'lobby' and new.status = 'running' and current_setting('islands.starting', true) is distinct from 'on' then
    raise exception '경기 시작은 시작 단추로만 해요' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function public.islands_match_guard() from public, anon, authenticated;
create trigger islands_matches_guard before update on public.islands_matches for each row execute function public.islands_match_guard();

-- 모둠경기에서 교사가 바꾸는 모둠 번호는 모둠 수 안에서만, 개인 경기는 바꾸지 못한다
create function public.islands_player_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare m public.islands_matches;
begin
  if new.team is distinct from old.team and current_user = 'authenticated' then
    select * into m from public.islands_matches where id = new.match_id;
    if m.mode = 'solo' or new.team >= m.groups then
      raise exception '모둠 번호가 맞지 않아요' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
revoke execute on function public.islands_player_guard() from public, anon, authenticated;
create trigger islands_players_guard before update on public.islands_players for each row execute function public.islands_player_guard();

-- ------------------------------------------------------------------
-- 3. 함수
-- ------------------------------------------------------------------
-- 경기 시작(교사): 화면이 rules.js 로 만든 판을 받아 칸·팀을 만들고 시계를 건다
create function public.islands_start(p_match uuid, p_map jsonb) returns public.islands_matches
  language plpgsql security definer set search_path = '' as $$
declare
  m public.islands_matches;
  n int;
  teams int;
  r int;
begin
  if not (select public.islands_owns(p_match)) then
    raise exception '권한이 없어요' using errcode = '42501';
  end if;
  select * into m from public.islands_matches where id = p_match for update;
  if m.status <> 'lobby' then
    raise exception '이미 시작한 경기예요' using errcode = '23514';
  end if;
  r := (p_map ->> 'R')::int;
  n := jsonb_array_length(p_map -> 'k');
  if r is null or r not between 3 and 10 or n <> 3 * r * (r + 1) + 1 or jsonb_array_length(p_map -> 'h') <> n
     or jsonb_array_length(p_map -> 'i') <> n or jsonb_typeof(p_map -> 'homes') <> 'array' then
    raise exception '판 모양이 맞지 않아요' using errcode = '23514';
  end if;
  if m.mode = 'solo' then
    select count(*) into teams from public.islands_players where match_id = p_match;
    if teams = 0 then
      raise exception '아직 들어온 학생이 없어요' using errcode = '23514';
    end if;
    teams := (select max(team) + 1 from public.islands_players where match_id = p_match);
  else
    teams := m.groups;
  end if;
  if jsonb_array_length(p_map -> 'homes') < teams then
    raise exception '모항 수가 모자라요' using errcode = '23514';
  end if;
  insert into public.islands_tiles (match_id, idx) select p_match, g from generate_series(0, n - 1) g;
  insert into public.islands_teams (match_id, idx, student_id, home)
  select p_match, t, (select pl.student_id from public.islands_players pl where pl.match_id = p_match and pl.team = t and m.mode = 'solo' limit 1),
         (p_map -> 'homes' ->> t)::int
    from generate_series(0, teams - 1) t;
  perform set_config('islands.starting', 'on', true);
  update public.islands_matches
     set map = p_map, status = 'running', started_at = now(), ends_at = now() + make_interval(mins => m.minutes)
   where id = p_match
  returning * into m;
  perform set_config('islands.starting', 'off', true);
  return m;
end $$;
revoke execute on function public.islands_start(uuid, jsonb) from public, anon;
grant execute on function public.islands_start(uuid, jsonb) to authenticated;

-- 학생 참가(서버 함수만 부름, service 키): 경기를 잠그고 팀을 정해 한 번만 넣는다. 이미 있으면 그대로 돌려준다
--   개인 경기: 들어온 순서대로 0, 1, 2 … (진행 중에 늦게 오면 남은 모항을 받는다. 모항이 다 차면 'full')
--   랜덤 모둠: 사람이 가장 적은 모둠 / 교사 선택 모둠: 교사가 정한 모둠(없으면 가장 적은 모둠)
create function public.islands_join(p_match uuid, p_student uuid) returns public.islands_players
  language plpgsql security definer set search_path = '' as $$
declare
  m public.islands_matches;
  pl public.islands_players;
  t int;
  homes int;
begin
  select * into pl from public.islands_players where match_id = p_match and student_id = p_student;
  if found then return pl; end if;
  select * into m from public.islands_matches where id = p_match for update;
  if not found or m.status = 'ended' then
    raise exception 'ended' using errcode = 'P0001';
  end if;
  select * into pl from public.islands_players where match_id = p_match and student_id = p_student;
  if found then return pl; end if;
  if m.mode = 'solo' then
    t := coalesce((select max(team) + 1 from public.islands_players where match_id = p_match), 0);
    if m.status = 'running' then
      homes := jsonb_array_length(m.map -> 'homes');
      if t >= homes then
        raise exception 'full' using errcode = 'P0001';
      end if;
      insert into public.islands_teams (match_id, idx, student_id, home) values (p_match, t, p_student, (m.map -> 'homes' ->> t)::int);
    end if;
  else
    t := case when m.mode = 'pick' and (m.assign ->> p_student::text) ~ '^[0-9]$' and (m.assign ->> p_student::text)::int < m.groups
              then (m.assign ->> p_student::text)::int end;
    if t is null then
      select g into t from generate_series(0, m.groups - 1) g
       order by (select count(*) from public.islands_players x where x.match_id = p_match and x.team = g), g limit 1;
    end if;
  end if;
  insert into public.islands_players (match_id, student_id, team) values (p_match, p_student, t) returning * into pl;
  return pl;
end $$;
revoke execute on function public.islands_join(uuid, uuid) from public, anon, authenticated;
grant execute on function public.islands_join(uuid, uuid) to service_role;

-- 경기 목록의 참가 인원(교사 화면). 부른 교사의 권한(RLS)으로 센다
create function public.islands_match_counts() returns table (match_id uuid, players bigint, correct bigint)
  language sql stable security invoker set search_path = '' as $$
  select m.id, (select count(*) from public.islands_players p where p.match_id = m.id),
         (select coalesce(sum(p.correct), 0) from public.islands_players p where p.match_id = m.id)
    from public.islands_matches m
$$;
revoke execute on function public.islands_match_counts() from public, anon;
grant execute on function public.islands_match_counts() to authenticated;
