-- 섬피스 바다모험: 반별 경기(class). 같은 학년 여러 반이 한 바다에서 동시에 겨룬다. 한 반 = 한 팀(설계: docs/반별-경기-설계.md).
--  - 여는 선생님이 경기를 만들면 학년 코드(6글자)가 생기고, 같은 학교 담임이 코드를 넣으면 그 반이 팀으로 들어온다(islands_classes).
--    같은 학교 = 포털 profiles.school_code(나이스 확인값)가 같을 때. 학교를 등록하지 않은 선생님은 만들거나 들어오지 못한다.
--  - 학생은 자기 선생님 반의 팀으로 들어온다(islands_join 3인자). 반 밖으로 학생 정보가 나가지 않게,
--    선생님은 자기 반 학생 기록만 읽고, 다른 반은 팀 합계(islands_team_totals: 참가 수·정답 수)만 본다.
--  - 시작·일찍 끝내기는 여는 선생님만(지금처럼 경기 주인만). 들어온 선생님은 지도·칸·팀·반 목록을 읽기만 한다.

-- ------------------------------------------------------------------
-- 1. 경기 방식·학년 코드
-- ------------------------------------------------------------------
do $$
declare c record;
begin
  -- 방식 목록과 "개인 경기만 모둠 수 없음" 검사를 반별까지 넓힌다(이름이 자동이라 정의로 찾는다)
  for c in select conname, pg_get_constraintdef(oid) d from pg_constraint
            where conrelid = 'public.islands_matches'::regclass and contype = 'c' loop
    if c.d like '%mode = ANY%' or c.d like '%(mode = ''solo''::text) = (groups IS NULL)%' then
      execute format('alter table public.islands_matches drop constraint %I', c.conname);
    end if;
  end loop;
end $$;
alter table public.islands_matches add constraint islands_matches_mode_ok check (mode in ('solo', 'random', 'pick', 'class'));
alter table public.islands_matches add constraint islands_matches_groups_ok check ((mode in ('solo', 'class')) = (groups is null));
alter table public.islands_matches add column code text check (code is null or code ~ '^[A-HJ-NP-Z2-9]{6}$');
alter table public.islands_matches add constraint islands_matches_code_ok check ((mode = 'class') = (code is not null));
create unique index islands_matches_open_code on public.islands_matches (code) where status <> 'ended';

-- 경기에 들어온 반. team = 지도의 팀 번호(여는 선생님 반이 0). label = "4학년 2반"(반 별명 설정대로)
create table public.islands_classes (
  match_id uuid not null references public.islands_matches(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  team smallint not null check (team between 0 and 7),
  label text not null check (char_length(label) between 1 and 40),
  joined_at timestamptz not null default now(),
  primary key (match_id, teacher_id),
  unique (match_id, team)
);
create index islands_classes_teacher_idx on public.islands_classes (teacher_id);
alter table public.islands_classes enable row level security;
revoke all on public.islands_classes from anon, authenticated;

-- 반 이름: 포털 classLabel 과 같은 규칙. 담임 반이 없으면 "학급 n"
create function public.islands_class_label(p_teacher uuid, p_team int) returns text
  language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when p.homeroom_nickname is not null and p.homeroom_nick_only then p.homeroom_nickname
      when p.homeroom_grade is null or p.homeroom_class is null then p.homeroom_nickname
      when p.homeroom_nickname is not null then p.homeroom_grade || '학년 ' || p.homeroom_class || '반 · ' || p.homeroom_nickname
      else p.homeroom_grade || '학년 ' || p.homeroom_class || '반' end
      from public.profiles p where p.id = p_teacher), '학급 ' || (p_team + 1))
$$;
revoke execute on function public.islands_class_label(uuid, int) from public, anon, authenticated;

-- 반별 경기를 만들면: 학교 확인, 학년 코드, 여는 선생님 반을 팀 0 으로
create function public.islands_class_new() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  abc constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text;
begin
  if new.mode <> 'class' then new.code := null; return new; end if;
  if (select school_code from public.profiles where id = new.teacher_id) is null then
    raise exception '반별 경기는 쌤허브에 소속 학교를 등록한 뒤 열 수 있어요' using errcode = '23514';
  end if;
  if exists (select 1 from public.islands_classes k join public.islands_matches m on m.id = k.match_id
              where k.teacher_id = new.teacher_id and m.status <> 'ended') then
    raise exception '이미 들어가 있는 반별 경기가 있어요' using errcode = '23505';
  end if;
  loop
    c := (select string_agg(substr(abc, 1 + floor(random() * 32)::int, 1), '') from generate_series(1, 6));
    exit when not exists (select 1 from public.islands_matches where code = c and status <> 'ended');
  end loop;
  new.code := c;
  return new;
end $$;
revoke execute on function public.islands_class_new() from public, anon, authenticated;
create trigger islands_matches_class_new before insert on public.islands_matches for each row execute function public.islands_class_new();

create function public.islands_class_host() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.mode = 'class' then
    insert into public.islands_classes (match_id, teacher_id, team, label)
    values (new.id, new.teacher_id, 0, public.islands_class_label(new.teacher_id, 0));
  end if;
  return new;
end $$;
revoke execute on function public.islands_class_host() from public, anon, authenticated;
create trigger islands_matches_class_host after insert on public.islands_matches for each row execute function public.islands_class_host();

-- ------------------------------------------------------------------
-- 2. 권한: 경기 주인 + 들어온 반 선생님
-- ------------------------------------------------------------------
-- 이 경기를 볼 수 있는 선생님(주인 또는 들어온 반)
create function public.islands_member(p_match uuid) returns boolean
  language sql stable security definer set search_path = '' as $$
  select (select private.is_verified_teacher())
     and (exists (select 1 from public.islands_matches m where m.id = p_match and m.teacher_id = (select auth.uid()))
       or exists (select 1 from public.islands_classes k where k.match_id = p_match and k.teacher_id = (select auth.uid())))
$$;
revoke execute on function public.islands_member(uuid) from public, anon;
grant execute on function public.islands_member(uuid) to authenticated;

-- 학생 기록 한 줄을 볼 수 있는지: 반별 경기는 자기 반(팀)만, 그 밖은 지금처럼 경기 주인
create function public.islands_sees_player(p_match uuid, p_team int) returns boolean
  language sql stable security definer set search_path = '' as $$
  select (select private.is_verified_teacher()) and (
    exists (select 1 from public.islands_matches m where m.id = p_match and m.mode <> 'class' and m.teacher_id = (select auth.uid()))
    or exists (select 1 from public.islands_classes k where k.match_id = p_match and k.team = p_team and k.teacher_id = (select auth.uid())))
$$;
revoke execute on function public.islands_sees_player(uuid, int) from public, anon;
grant execute on function public.islands_sees_player(uuid, int) to authenticated;

create policy islands_matches_member on public.islands_matches for select to authenticated using ((select public.islands_member(id)));
grant select on public.islands_classes to authenticated;
create policy islands_classes_read on public.islands_classes for select to authenticated using ((select public.islands_member(match_id)));

drop policy islands_players_read on public.islands_players;
create policy islands_players_read on public.islands_players for select to authenticated using (public.islands_sees_player(match_id, team));
drop policy islands_teams_read on public.islands_teams;
create policy islands_teams_read on public.islands_teams for select to authenticated using ((select public.islands_member(match_id)));
drop policy islands_tiles_read on public.islands_tiles;
create policy islands_tiles_read on public.islands_tiles for select to authenticated using ((select public.islands_member(match_id)));

-- 반별 경기에서는 선생님이 학생 팀을 바꾸지 못한다(학생 팀 = 자기 반)
create or replace function public.islands_player_guard() returns trigger
  language plpgsql set search_path = '' as $$
declare m public.islands_matches;
begin
  if new.team is distinct from old.team and current_user = 'authenticated' then
    select * into m from public.islands_matches where id = new.match_id;
    if m.mode in ('solo', 'class') or new.team >= m.groups then
      raise exception '모둠 번호가 맞지 않아요' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;

-- ------------------------------------------------------------------
-- 3. 함수
-- ------------------------------------------------------------------
-- 반 들어오기(선생님): 학년 코드 → 같은 학교·대기 중인 반별 경기에 내 반을 다음 팀으로. 이미 들어와 있으면 그대로
create function public.islands_class_join(p_code text) returns uuid
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  m public.islands_matches;
  mine text;
  t int;
begin
  if not (select private.is_verified_teacher()) then
    raise exception '권한이 없어요' using errcode = '42501';
  end if;
  select * into m from public.islands_matches where code = upper(trim(p_code)) and status <> 'ended' for update;
  if not found then
    raise exception '코드에 맞는 반별 경기가 없어요. 코드를 다시 확인해 주세요' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.islands_classes where match_id = m.id and teacher_id = me) then return m.id; end if;
  if m.status <> 'lobby' then
    raise exception '이미 시작한 경기예요. 다음 경기에 함께해요' using errcode = '23514';
  end if;
  select school_code into mine from public.profiles where id = me;
  if mine is null then
    raise exception '쌤허브에 소속 학교를 먼저 등록해 주세요' using errcode = '23514';
  end if;
  if mine is distinct from (select school_code from public.profiles where id = m.teacher_id) then
    raise exception '같은 학교 선생님만 들어올 수 있어요' using errcode = '42501';
  end if;
  if exists (select 1 from public.islands_matches x where x.teacher_id = me and x.status <> 'ended') then
    raise exception '선생님이 연 경기가 아직 열려 있어요. 그 경기를 끝낸 뒤 들어와 주세요' using errcode = '23505';
  end if;
  if exists (select 1 from public.islands_classes k join public.islands_matches x on x.id = k.match_id
              where k.teacher_id = me and x.status <> 'ended') then
    raise exception '이미 들어가 있는 반별 경기가 있어요' using errcode = '23505';
  end if;
  select coalesce(max(team) + 1, 0) into t from public.islands_classes where match_id = m.id;
  if t > 7 then
    raise exception '반은 8개까지 들어올 수 있어요' using errcode = '23514';
  end if;
  insert into public.islands_classes (match_id, teacher_id, team, label) values (m.id, me, t, public.islands_class_label(me, t));
  return m.id;
end $$;
revoke execute on function public.islands_class_join(text) from public, anon;
grant execute on function public.islands_class_join(text) to authenticated;

-- 반 나가기(들어온 선생님, 대기 중에만). 뒤 반들의 팀 번호를 당겨 빈자리가 없게, 그 반 학생 기록도 뺀다
create function public.islands_class_leave(p_match uuid) returns void
  language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  m public.islands_matches;
  t int;
  k record;
begin
  select * into m from public.islands_matches where id = p_match for update;
  if not found or m.teacher_id = me then
    raise exception '여는 선생님은 나갈 수 없어요. 경기를 지워 주세요' using errcode = '42501';
  end if;
  select team into t from public.islands_classes where match_id = p_match and teacher_id = me;
  if t is null then return; end if;
  if m.status <> 'lobby' then
    raise exception '시작한 경기에서는 나갈 수 없어요' using errcode = '23514';
  end if;
  delete from public.islands_players where match_id = p_match and team = t;
  delete from public.islands_classes where match_id = p_match and teacher_id = me;
  update public.islands_players set team = team - 1 where match_id = p_match and team > t;
  for k in select teacher_id from public.islands_classes where match_id = p_match and team > t order by team loop   -- 한 줄씩(팀 번호 겹침 없이)
    update public.islands_classes set team = team - 1 where match_id = p_match and teacher_id = k.teacher_id;
  end loop;
end $$;
revoke execute on function public.islands_class_leave(uuid) from public, anon;
grant execute on function public.islands_class_leave(uuid) to authenticated;

-- 팀마다 참가 수·정답 수(반별 경기 순위·정답 수 맞추기). 학생 id 는 돌려주지 않는다
create function public.islands_team_totals(p_match uuid) returns table (team smallint, players bigint, correct bigint)
  language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select public.islands_member(p_match)) then
    raise exception '권한이 없어요' using errcode = '42501';
  end if;
  return query select p.team, count(*), coalesce(sum(p.correct), 0)::bigint
    from public.islands_players p where p.match_id = p_match group by p.team order by p.team;
end $$;
revoke execute on function public.islands_team_totals(uuid) from public, anon;
grant execute on function public.islands_team_totals(uuid) to authenticated;

-- 경기 시작: 반별 경기는 들어온 반 수가 팀 수(2반 이상)
create or replace function public.islands_start(p_match uuid, p_map jsonb) returns public.islands_matches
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
  elsif m.mode = 'class' then
    select count(*) into teams from public.islands_classes where match_id = p_match;
    if teams < 2 then
      raise exception '반이 두 개 이상 들어와야 시작할 수 있어요' using errcode = '23514';
    end if;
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

-- 학생 참가(반별 경기): 학생을 초대한 선생님(p_teacher)의 반 팀으로. 그 밖의 방식은 지금 함수(2인자) 그대로
create function public.islands_join(p_match uuid, p_student uuid, p_teacher uuid) returns public.islands_players
  language plpgsql security definer set search_path = '' as $$
declare
  m public.islands_matches;
  pl public.islands_players;
  t int;
begin
  select * into m from public.islands_matches where id = p_match;
  if not found or m.mode <> 'class' then
    return public.islands_join(p_match, p_student);
  end if;
  select * into pl from public.islands_players where match_id = p_match and student_id = p_student;
  if found then return pl; end if;
  if m.status = 'ended' then
    raise exception 'ended' using errcode = 'P0001';
  end if;
  select team into t from public.islands_classes where match_id = p_match and teacher_id = p_teacher;
  if t is null then
    raise exception 'not_class' using errcode = 'P0001';
  end if;
  insert into public.islands_players (match_id, student_id, team) values (p_match, p_student, t)
    on conflict (match_id, student_id) do nothing returning * into pl;
  if pl is null then
    select * into pl from public.islands_players where match_id = p_match and student_id = p_student;
  end if;
  return pl;
end $$;
revoke execute on function public.islands_join(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.islands_join(uuid, uuid, uuid) to service_role;
