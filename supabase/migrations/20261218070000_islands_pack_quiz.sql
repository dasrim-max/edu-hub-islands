-- 섬피스: 문제 범위(pack)를 쌤허브 공통 문제 만들기 꾸러미로(2026-12-18)
-- 새 꾸러미 { "v": 2, "lessons": ["m11-3:add1", ...] } 는 차시를 많이 고르면 200글자를 넘어요(1~2학년 전 차시 약 650글자).
-- 글자 수 한도만 200 → 1500 으로 늘려요. 모양 검사(객체)는 그대로, 옛 { ops, levels } 경기도 그대로 읽혀요.
alter table public.islands_matches drop constraint if exists islands_matches_pack_check;
alter table public.islands_matches add constraint islands_matches_pack_check
  check (jsonb_typeof(pack) = 'object' and char_length(pack::text) <= 1500);
