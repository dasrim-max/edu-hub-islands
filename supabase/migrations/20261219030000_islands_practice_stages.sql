-- 해적 도전(개인 연습, 2026-12-19 선생님 결정): 난이도 3단계 → 해적 10단계(lv 0~9 = 1단계 막내 선원 ~ 10단계 전설의 대선장).
-- 방 설정 practice = { lv: 선생님이 정한 단계 0~9, climb: 1단계부터 차례로 깨기, free: 학생이 문제 범위를 바꿀 수 있는지 } (jsonb 200글자 제한은 그대로).
-- 진행(깬 단계·별)은 따로 저장하지 않고 islands_practice_runs 에서 계산한다(같은 방이면 다른 기기에서도 이어서).
do $$
declare c text;
begin
  for c in select conname from pg_constraint
            where conrelid = 'public.islands_practice_runs'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%lv%'
  loop
    execute format('alter table public.islands_practice_runs drop constraint %I', c);
  end loop;
end $$;
alter table public.islands_practice_runs add constraint islands_practice_runs_lv_check check (lv between 0 and 9);
