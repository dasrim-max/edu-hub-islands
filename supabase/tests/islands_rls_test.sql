-- 섬 개척단 RLS·함수 시험. 한 트랜잭션 안에서 실행하고 마지막에 롤백한다 → 가짜 데이터는 남지 않음.
-- 실행: Supabase SQL Editor 또는 MCP execute_sql 에 그대로 붙여 넣는다. 마지막 결과 표의 pass 가 모두 true 여야 한다.
begin;
set local search_path = public;
insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('11111111-1111-4111-8111-111111111111','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t1@test.invalid','{"provider":"kakao"}','{"name":"교사A"}',now(),now()),
       ('22222222-2222-4222-8222-222222222222','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t2@test.invalid','{"provider":"kakao"}','{"name":"교사B"}',now(),now()),
       ('33333333-3333-4333-8333-333333333333','00000000-0000-0000-0000-000000000000','authenticated','authenticated','t3@test.invalid','{"provider":"kakao"}','{"name":"미인증"}',now(),now());
update profiles set teacher_status='verified' where id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
insert into students (id, teacher_id, grade, class_no, number) values
  ('aaaaaaaa-0000-4000-8000-000000000001','11111111-1111-4111-8111-111111111111',2,3,1),
  ('aaaaaaaa-0000-4000-8000-000000000002','11111111-1111-4111-8111-111111111111',2,3,2),
  ('aaaaaaaa-0000-4000-8000-000000000003','11111111-1111-4111-8111-111111111111',2,3,3),
  ('aaaaaaaa-0000-4000-8000-000000000004','11111111-1111-4111-8111-111111111111',2,3,4),
  ('bbbbbbbb-0000-4000-8000-000000000001','22222222-2222-4222-8222-222222222222',1,1,1);

create temp table r (n int generated always as identity, name text, pass bool) on commit drop;
-- 시험용 판: 반지름 3(37칸), 모항 3곳 / 모항 8곳
create temp table mp (name text primary key, map jsonb) on commit drop;
insert into mp values
  ('s3', jsonb_build_object('v',1,'R',3,'seed',1,'k',(select jsonb_agg(0) from generate_series(1,37)),'h',(select jsonb_agg(0) from generate_series(1,37)),
         'i',(select jsonb_agg(-1) from generate_series(1,37)),'islands','[]'::jsonb,'homes','[1,9,17]'::jsonb)),
  ('s8', jsonb_build_object('v',1,'R',3,'seed',1,'k',(select jsonb_agg(0) from generate_series(1,37)),'h',(select jsonb_agg(0) from generate_series(1,37)),
         'i',(select jsonb_agg(-1) from generate_series(1,37)),'islands','[]'::jsonb,'homes','[1,5,9,13,17,21,25,29]'::jsonb)),
  ('bad', jsonb_build_object('v',1,'R',3,'k','[0]'::jsonb,'h','[0]'::jsonb,'i','[0]'::jsonb,'homes','[1]'::jsonb));
grant all on r, mp to authenticated, anon; grant usage, select on sequence r_n_seq to authenticated, anon;

-- ------------------------------------------------------------------
-- 교사A: 개인 경기 만들기
-- ------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
insert into islands_matches (teacher_id, mode, groups, pack, minutes)
values ('11111111-1111-4111-8111-111111111111','solo',null,'{"ops":["add","sub"],"levels":[1,2]}',5);
reset role;   -- 시험에서 부르기 쉽게 번호를 정해 둔다(교사는 id 칸을 쓸 수 없다)
update islands_matches set id='50000000-0000-4000-8000-00000000000a' where teacher_id='11111111-1111-4111-8111-111111111111' and status<>'ended';
set local role authenticated;
insert into r(name,pass) select '교사A: 개인 경기 만들기', (select count(*) from islands_matches)=1;
do $$ begin
  insert into islands_matches (teacher_id, mode, groups, pack, minutes) values ('11111111-1111-4111-8111-111111111111','random',3,'{}',5);
  insert into r(name,pass) values ('교사A: 열린 경기는 하나만', false);
exception when unique_violation then insert into r(name,pass) values ('교사A: 열린 경기는 하나만', true); end $$;
do $$ begin
  insert into islands_matches (teacher_id, mode, groups, pack, minutes) values ('22222222-2222-4222-8222-222222222222','solo',null,'{}',5);
  insert into r(name,pass) values ('교사A: 다른 교사 이름으로 경기 못 만듦', false);
exception when others then insert into r(name,pass) values ('교사A: 다른 교사 이름으로 경기 못 만듦', true); end $$;
do $$ begin
  update islands_matches set status='running' where id='50000000-0000-4000-8000-00000000000a';
  insert into r(name,pass) values ('교사A: 시작 단추(islands_start) 없이 진행으로 못 바꿈', false);
exception when others then insert into r(name,pass) values ('교사A: 시작 단추(islands_start) 없이 진행으로 못 바꿈', true); end $$;
do $$ begin
  update islands_matches set map='{}' where id='50000000-0000-4000-8000-00000000000a';
  insert into r(name,pass) values ('교사A: 판(map)을 직접 못 고침', false);
exception when insufficient_privilege then insert into r(name,pass) values ('교사A: 판(map)을 직접 못 고침', true); end $$;
do $$ begin
  perform islands_start('50000000-0000-4000-8000-00000000000a', (select map from mp where name='s3'));
  insert into r(name,pass) values ('교사A: 학생이 없으면 시작 못 함', false);
exception when check_violation then insert into r(name,pass) values ('교사A: 학생이 없으면 시작 못 함', true); end $$;
do $$ begin
  perform islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000001');
  insert into r(name,pass) values ('교사A: 학생 참가 함수는 못 부름(서버 함수만)', false);
exception when insufficient_privilege then insert into r(name,pass) values ('교사A: 학생 참가 함수는 못 부름(서버 함수만)', true); end $$;
reset role;

-- 서버 함수(service 키): 개인 경기 참가 = 들어온 순서대로 0, 1 / 같은 학생은 그대로
create temp table j (n int generated always as identity, team int) on commit drop;
insert into j(team) select team from islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000001');
insert into j(team) select team from islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000002');
insert into j(team) select team from islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000001');
insert into r(name,pass) select '서버: 개인 경기 참가 순서대로 번호(같은 학생은 그대로)',
  (select array_agg(team order by n) from j)='{0,1,0}'
  and (select count(*) from islands_players where match_id='50000000-0000-4000-8000-00000000000a')=2;

-- 교사A: 시작
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
do $$ begin
  perform islands_start('50000000-0000-4000-8000-00000000000a', (select map from mp where name='bad'));
  insert into r(name,pass) values ('교사A: 모양이 틀린 판으로 시작 못 함', false);
exception when check_violation then insert into r(name,pass) values ('교사A: 모양이 틀린 판으로 시작 못 함', true); end $$;
select islands_start('50000000-0000-4000-8000-00000000000a', (select map from mp where name='s3'));
insert into r(name,pass) select '교사A: 시작 → 진행 중, 칸 37개, 팀 2개(학생 연결)',
  (select status from islands_matches where id='50000000-0000-4000-8000-00000000000a')='running'
  and (select ends_at > started_at from islands_matches where id='50000000-0000-4000-8000-00000000000a')
  and (select count(*) from islands_tiles where match_id='50000000-0000-4000-8000-00000000000a')=37
  and (select count(*) from islands_teams where match_id='50000000-0000-4000-8000-00000000000a' and student_id is not null)=2;
do $$ begin
  perform islands_start('50000000-0000-4000-8000-00000000000a', (select map from mp where name='s3'));
  insert into r(name,pass) values ('교사A: 두 번 시작 못 함', false);
exception when check_violation then insert into r(name,pass) values ('교사A: 두 번 시작 못 함', true); end $$;
do $$ begin
  update islands_players set team=1 where student_id='aaaaaaaa-0000-4000-8000-000000000001';
  insert into r(name,pass) values ('교사A: 개인 경기는 번호 못 바꿈', false);
exception when check_violation then insert into r(name,pass) values ('교사A: 개인 경기는 번호 못 바꿈', true); end $$;
do $$ begin
  update islands_tiles set o=0 where match_id='50000000-0000-4000-8000-00000000000a';
  insert into r(name,pass) values ('교사A: 칸을 직접 못 고침', false);
exception when insufficient_privilege then insert into r(name,pass) values ('교사A: 칸을 직접 못 고침', true); end $$;
do $$ begin
  update islands_players set correct=99 where student_id='aaaaaaaa-0000-4000-8000-000000000001';
  insert into r(name,pass) values ('교사A: 학생 점수를 직접 못 고침', false);
exception when insufficient_privilege then insert into r(name,pass) values ('교사A: 학생 점수를 직접 못 고침', true); end $$;
insert into r(name,pass) select '교사A: 경기 목록 인원 수', (select players from islands_match_counts() where match_id='50000000-0000-4000-8000-00000000000a')=2;
reset role;

-- 서버: 진행 중에 늦게 온 학생은 남은 모항(팀 줄도 생김), 모항이 다 차면 full
insert into j(team) select team from islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000003');
insert into r(name,pass) select '서버: 늦게 온 학생은 남은 모항',
  (select team from j order by n desc limit 1)=2
  and (select home from islands_teams where match_id='50000000-0000-4000-8000-00000000000a' and idx=2)=17;
do $$ begin
  perform islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000004');
  insert into r(name,pass) values ('서버: 모항이 다 차면 full', false);
exception when raise_exception then insert into r(name,pass) values ('서버: 모항이 다 차면 full', sqlerrm = 'full'); end $$;

-- ------------------------------------------------------------------
-- 교사B·미인증·로그인 안 한 사람
-- ------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
insert into r(name,pass) select '교사B: 교사A의 경기·학생·칸·팀 안 보임',
  (select count(*) from islands_matches)=0 and (select count(*) from islands_players)=0
  and (select count(*) from islands_tiles)=0 and (select count(*) from islands_teams)=0
  and (select count(*) from islands_match_counts())=0;
do $$ begin
  perform islands_start('50000000-0000-4000-8000-00000000000a', (select map from mp where name='s3'));
  insert into r(name,pass) values ('교사B: 남의 경기 시작 못 함', false);
exception when insufficient_privilege then insert into r(name,pass) values ('교사B: 남의 경기 시작 못 함', true); end $$;
update islands_matches set status='ended', ended_at=now() where id='50000000-0000-4000-8000-00000000000a';
delete from islands_matches where id='50000000-0000-4000-8000-00000000000a';
select set_config('request.jwt.claims', '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);
do $$ begin
  insert into islands_matches (teacher_id, mode, groups, pack, minutes) values ('33333333-3333-4333-8333-333333333333','solo',null,'{}',5);
  insert into r(name,pass) values ('미인증 교사: 경기 못 만듦', false);
exception when others then insert into r(name,pass) values ('미인증 교사: 경기 못 만듦', true); end $$;
reset role;
insert into r(name,pass) select '교사B: 남의 경기 끝내기·지우기 안 됨', (select status from islands_matches where id='50000000-0000-4000-8000-00000000000a')='running';
set local role anon;
do $$ begin
  perform count(*) from islands_matches;
  insert into r(name,pass) values ('로그인 안 한 사람: 경기 못 봄', false);
exception when insufficient_privilege then insert into r(name,pass) values ('로그인 안 한 사람: 경기 못 봄', true); end $$;
reset role;

-- ------------------------------------------------------------------
-- 교사A: 끝내기 → 다시 못 엶, 학생 참가 ended
-- ------------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
update islands_matches set status='ended', ended_at=now() where id='50000000-0000-4000-8000-00000000000a';
insert into r(name,pass) select '교사A: 경기 끝내기', (select status from islands_matches where id='50000000-0000-4000-8000-00000000000a')='ended';
do $$ begin
  update islands_matches set status='running', ended_at=null where id='50000000-0000-4000-8000-00000000000a';
  insert into r(name,pass) values ('교사A: 끝난 경기 다시 못 엶', false);
exception when check_violation then insert into r(name,pass) values ('교사A: 끝난 경기 다시 못 엶', true); end $$;
-- 랜덤 모둠경기(3모둠)
insert into islands_matches (teacher_id, mode, groups, pack, minutes)
values ('11111111-1111-4111-8111-111111111111','random',3,'{"ops":["add"],"levels":[1]}',3);
reset role;   -- 시험에서 부르기 쉽게 번호를 정해 둔다(교사는 id 칸을 쓸 수 없다)
update islands_matches set id='50000000-0000-4000-8000-00000000000b' where teacher_id='11111111-1111-4111-8111-111111111111' and status<>'ended';
set local role authenticated;
reset role;
do $$ begin
  perform islands_join('50000000-0000-4000-8000-00000000000a','aaaaaaaa-0000-4000-8000-000000000004');
  insert into r(name,pass) values ('서버: 끝난 경기에는 참가 못 함(ended)', false);
exception when raise_exception then insert into r(name,pass) values ('서버: 끝난 경기에는 참가 못 함(ended)', sqlerrm = 'ended'); end $$;
select islands_join('50000000-0000-4000-8000-00000000000b', id) from students where teacher_id='11111111-1111-4111-8111-111111111111' order by number;
insert into r(name,pass) select '서버: 랜덤 모둠은 사람이 적은 모둠부터(0,1,2,0)',
  (select array_agg(team order by s.number) from islands_players p join students s on s.id=p.student_id where match_id='50000000-0000-4000-8000-00000000000b')='{0,1,2,0}';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select islands_start('50000000-0000-4000-8000-00000000000b', (select map from mp where name='s8'));
insert into r(name,pass) select '교사A: 모둠경기 시작 → 팀 3개(학생 칸 비움)',
  (select count(*) from islands_teams where match_id='50000000-0000-4000-8000-00000000000b')=3
  and (select count(*) from islands_teams where match_id='50000000-0000-4000-8000-00000000000b' and student_id is not null)=0;
update islands_matches set status='ended', ended_at=now() where id='50000000-0000-4000-8000-00000000000b';

-- 모둠 이름(별칭)
update islands_matches set names='["햇살","파도","고래"]' where id='50000000-0000-4000-8000-00000000000b';
insert into r(name,pass) select '교사A: 모둠 이름 저장', (select names->>0 from islands_matches where id='50000000-0000-4000-8000-00000000000b')='햇살';
do $$ begin
  update islands_matches set names='["일곱글자넘는이름"]' where id='50000000-0000-4000-8000-00000000000b';
  insert into r(name,pass) values ('모둠 이름: 6글자 넘으면 막힘', false);
exception when check_violation then insert into r(name,pass) values ('모둠 이름: 6글자 넘으면 막힘', true); end $$;
do $$ begin
  update islands_matches set names='[1,2]' where id='50000000-0000-4000-8000-00000000000b';
  insert into r(name,pass) values ('모둠 이름: 글자만', false);
exception when check_violation then insert into r(name,pass) values ('모둠 이름: 글자만', true); end $$;

-- 교사 선택 모둠경기(2모둠): 1·2번은 2모둠(1)으로 미리 정함
insert into islands_matches (teacher_id, mode, groups, pack, minutes)
values ('11111111-1111-4111-8111-111111111111','pick',2,'{"ops":["sub"],"levels":[2]}',10);
reset role;   -- 시험에서 부르기 쉽게 번호를 정해 둔다(교사는 id 칸을 쓸 수 없다)
update islands_matches set id='50000000-0000-4000-8000-00000000000c' where teacher_id='11111111-1111-4111-8111-111111111111' and status<>'ended';
set local role authenticated;
update islands_matches set assign='{"aaaaaaaa-0000-4000-8000-000000000001":1,"aaaaaaaa-0000-4000-8000-000000000002":1}' where id='50000000-0000-4000-8000-00000000000c';
reset role;
select islands_join('50000000-0000-4000-8000-00000000000c', id) from students where teacher_id='11111111-1111-4111-8111-111111111111' order by number;
insert into r(name,pass) select '서버: 교사 선택 모둠은 정한 모둠, 나머지는 적은 모둠(1,1,0,0)',
  (select array_agg(team order by s.number) from islands_players p join students s on s.id=p.student_id where match_id='50000000-0000-4000-8000-00000000000c')='{1,1,0,0}';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
update islands_players set team=1 where match_id='50000000-0000-4000-8000-00000000000c' and student_id='aaaaaaaa-0000-4000-8000-000000000003';
insert into r(name,pass) select '교사A: 들어온 학생의 모둠 바꾸기', (select team from islands_players where match_id='50000000-0000-4000-8000-00000000000c' and student_id='aaaaaaaa-0000-4000-8000-000000000003')=1;
do $$ begin
  update islands_players set team=2 where match_id='50000000-0000-4000-8000-00000000000c' and student_id='aaaaaaaa-0000-4000-8000-000000000003';
  insert into r(name,pass) values ('교사A: 모둠 수 밖의 번호 못 씀', false);
exception when check_violation then insert into r(name,pass) values ('교사A: 모둠 수 밖의 번호 못 씀', true); end $$;
reset role;

-- ------------------------------------------------------------------
-- 지우기: 학생·경기
-- ------------------------------------------------------------------
delete from students where id='aaaaaaaa-0000-4000-8000-000000000001';
insert into r(name,pass) select '학생 삭제: 참가 기록은 빠지고 개인 경기 팀은 학생 칸만 비며 남음',
  (select count(*) from islands_players where student_id='aaaaaaaa-0000-4000-8000-000000000001')=0
  and (select count(*) from islands_teams where match_id='50000000-0000-4000-8000-00000000000a')=3
  and (select student_id is null from islands_teams where match_id='50000000-0000-4000-8000-00000000000a' and idx=0);
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
delete from islands_matches where id='50000000-0000-4000-8000-00000000000a';
reset role;
insert into r(name,pass) select '경기 삭제: 참가·칸·팀도 함께 지워짐',
  (select count(*) from islands_players where match_id='50000000-0000-4000-8000-00000000000a')=0
  and (select count(*) from islands_tiles where match_id='50000000-0000-4000-8000-00000000000a')=0
  and (select count(*) from islands_teams where match_id='50000000-0000-4000-8000-00000000000a')=0;

select n, name, pass from r order by n;
rollback;
