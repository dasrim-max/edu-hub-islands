# 섬피스 바다모험(edu-hub-islands) 작업 규칙

- 쌤허브 앱이다(정답을 모아 안개 바다를 걷고 섬을 차지하는 수학 놀이). 화면·디자인·공통 모듈 규칙은 포털 저장소(dasrim-max/edu-hub)의 `CLAUDE.md` 와 `packages/shared/ui/DESIGN.md` 를 따른다. 공통 모듈이 필요하면 고치지 말고 "포털에 요청할 것"으로 남긴다.
- 다른 게임(구구땅 등)의 이름·그림·모양을 따라 만들지 않는다. 바다 섬 개척은 이 앱만의 규칙이다.
- 앱 화면 틀(`site/css/islands.css`)은 `--as-*`·`--ss-*` 변수만 쓴다. 판 그림의 색(바다·모래·풀·바위·팀 색)은 꾸미기 전용 파일 `site/css/islands-art.css` 와 `site/img/art.svg` 에만 둔다(모아보드 꾸미기와 같은 예외). 칸 위치 같은 값은 인라인 스타일이 아니라 SVG 속성·CSS 변수로 넘긴다.
- 사이트로 나가는 것은 `site/` 뿐이다. `preview/` 는 가짜 서버로 화면을 확인하는 것이라 배포하지 않는다.
- 학생은 학생 id 로만 기록한다(실명은 서버에 없다). 교사 화면은 `nameOf`, 학생 화면은 `me.label`·`labelFor`. 모둠경기는 모둠 점수만 보여 준다(개인 점수·순위 없음). 반별 경기는 선생님마다 자기 반 학생 기록만 읽고(DB 권한), 다른 반은 반 합계(`islands_team_totals`)만 본다 — 학생 정보가 반 밖으로 나가지 않게. 학생이 지워져도 깨지지 않게 만든다.
- 판 규칙(`site/js/rules.js`)과 문제(`site/js/problems.js`)는 화면과 서버가 함께 쓴다. 고치면
  `cp site/js/rules.js site/js/problems.js supabase/functions/islands-student/` 로 서버 쪽 사본을 맞추고
  `node --experimental-strip-types --test supabase/functions/islands-student/logic.test.ts` 를 돌린다(사본이 다르면 시험이 실패한다).
- 한 대로 차례 경기·체험판(`site/js/turn-core.js`·`turn.js`)은 서버에 저장하지 않는다(경기는 이 기기 `local("islands")` 에만). 손님 방은 만들지 않는다(2026-12-17). 예외 하나: "태블릿으로 하기(QR)"(`relay.js`·`watch.js`)는 태블릿의 경기 상태를 선생님 PC 로 **실시간 방송으로 전달만** 한다(DB·저장 없음, 학생 정보 없음, 보내는 것은 지도·칸 상태·모둠 이름·점수·시간뿐, 받는 쪽은 모양을 확인한 뒤 textContent 로 그림, 2026-12-17 운영 교사 요청). 이 밖에 체험판에서 서버로 보내는 기능을 더하지 않는다.
- 채점은 서버에서만 한다(학급 경기). 정답(`q.a`)은 학생에게 보내지 않는다.
- DB 변경은 `supabase/migrations/` 에 쓰고 `supabase/tests/islands_rls_test.sql` 로 권한을 확인한다. **실제 DB 적용은 사용자 승인 뒤에만.**
- `main` 에 합치면 GitHub Actions 가 학생 함수(islands-student)를 배포하고 포털 사이트를 다시 빌드한다.

## 대화 규칙

- 개발 용어(PR, 머지, 커밋, 브랜치, 배포, 마이그레이션, RLS 등)는 대화에서 처음 쓸 때 한 번, 괄호 안에 뜻이나 원래 단어를 함께 적는다. 예: PR(Pull Request, "제 변경을 합쳐 주세요"라는 요청서)
