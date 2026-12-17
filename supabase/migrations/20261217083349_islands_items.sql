-- 섬피스 바다모험: 정식판 미스터리 상자·아이템(2026-12-17)
-- 상자 자리는 판(map)에서 계산해요(rules.js placeBoxes). 상자를 연 팀 = 그 칸에 처음 항로를 그은 팀(칸 줄의 ver 로 한 번만).
-- 가방은 팀마다(개인 경기 = 학생, 모둠경기 = 모둠, 반별 경기 = 반). 쓰는 중인 아이템(한 칸 더·정답 2배)은 끝나는 시각.
-- 학생은 DB 를 직접 쓰지 못해요: 아래 함수는 서버 함수(islands-student, service_role)만 불러요.

alter table public.islands_teams
  add column if not exists bag jsonb not null default '{}'::jsonb,   -- { scope: 1, step: 0, double: 2 }
  add column if not exists fx jsonb not null default '{}'::jsonb;    -- { step: "끝나는 시각", double: "끝나는 시각" }

alter table public.islands_teams drop constraint if exists islands_teams_bag_ok;
alter table public.islands_teams add constraint islands_teams_bag_ok check (jsonb_typeof(bag) = 'object' and jsonb_typeof(fx) = 'object');

-- 가방에 아이템 하나 넣기 → 새 가방
create or replace function public.islands_bag_add(p_match uuid, p_team int, p_item text) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  b jsonb;
begin
  if p_item not in ('scope', 'step', 'double') then
    raise exception 'bad_item' using errcode = '22023';
  end if;
  update public.islands_teams
     set bag = jsonb_set(bag, array[p_item], to_jsonb(least(coalesce((bag ->> p_item)::int, 0) + 1, 99)))
   where match_id = p_match and idx = p_team
  returning bag into b;
  if b is null then
    raise exception 'no_team' using errcode = 'P0002';
  end if;
  return b;
end $$;

-- 아이템 쓰기: 가방에서 하나 빼고, 한 칸 더·정답 2배는 p_secs 초 동안 켜요(이미 켜져 있으면 'active'). → { bag, fx }
create or replace function public.islands_item_use(p_match uuid, p_team int, p_item text, p_secs int default 0) returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare
  t public.islands_teams;
begin
  if p_item not in ('scope', 'step', 'double') then
    raise exception 'bad_item' using errcode = '22023';
  end if;
  select * into t from public.islands_teams where match_id = p_match and idx = p_team for update;
  if not found then
    raise exception 'no_team' using errcode = 'P0002';
  end if;
  if coalesce((t.bag ->> p_item)::int, 0) < 1 then
    raise exception 'empty' using errcode = '23514';
  end if;
  if p_item <> 'scope' then
    if (t.fx ->> p_item) is not null and (t.fx ->> p_item)::timestamptz > now() then
      raise exception 'active' using errcode = '23514';
    end if;
    t.fx := jsonb_set(t.fx, array[p_item], to_jsonb(now() + make_interval(secs => greatest(1, least(p_secs, 600)))));
  end if;
  t.bag := jsonb_set(t.bag, array[p_item], to_jsonb((t.bag ->> p_item)::int - 1));
  update public.islands_teams set bag = t.bag, fx = t.fx where match_id = p_match and idx = p_team;
  return jsonb_build_object('bag', t.bag, 'fx', t.fx);
end $$;

revoke all on function public.islands_bag_add(uuid, int, text) from public, anon, authenticated;
revoke all on function public.islands_item_use(uuid, int, text, int) from public, anon, authenticated;
grant execute on function public.islands_bag_add(uuid, int, text) to service_role;
grant execute on function public.islands_item_use(uuid, int, text, int) to service_role;
