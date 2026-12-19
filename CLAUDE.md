# 섬피스 바다모험(edu-hub-islands) 작업 규칙

- 쌤허브 앱이다(정답을 모아 안개 바다를 걷고 섬을 차지하는 수학 놀이). 화면·디자인·공통 모듈 규칙은 포털 저장소(dasrim-max/edu-hub)의 `CLAUDE.md` 와 `packages/shared/ui/DESIGN.md` 를 따른다. 공통 모듈이 필요하면 고치지 말고 "포털에 요청할 것"으로 남긴다.
- 다른 게임(구구땅 등)의 이름·그림·모양을 따라 만들지 않는다. 바다 섬 개척은 이 앱만의 규칙이다.
- 앱 화면 틀(`site/css/islands.css`)은 `--as-*`·`--ss-*` 변수만 쓴다. 판 그림의 색(바다·모래·풀·바위·팀 색)은 꾸미기 전용 파일 `site/css/islands-art.css` 와 `site/img/art.svg` 에만 둔다(모아보드 꾸미기와 같은 예외). 칸 위치 같은 값은 인라인 스타일이 아니라 SVG 속성·CSS 변수로 넘긴다.
- 사이트로 나가는 것은 `site/` 뿐이다. `preview/` 는 가짜 서버로 화면을 확인하는 것이라 배포하지 않는다.
- 학생은 학생 id 로만 기록한다(실명은 서버에 없다). 교사 화면은 `nameOf`, 학생 화면은 `me.label`·`labelFor`. 모둠경기는 모둠 점수만 보여 준다(개인 점수·순위 없음). 반별 경기는 선생님마다 자기 반 학생 기록만 읽고(DB 권한), 다른 반은 반 합계(`islands_team_totals`)만 본다 — 학생 정보가 반 밖으로 나가지 않게. 학생이 지워져도 깨지지 않게 만든다.
- 판 규칙(`site/js/rules.js`)은 화면과 서버가 함께 쓴다. 고치면 `cp site/js/rules.js supabase/functions/islands-student/` 로 서버 쪽 사본을 맞춘다.
- **문제는 쌤허브 공통 문제 만들기 모듈**(포털 `/shared/quiz.js`·`quiz-picker.js`, 서버 `../_shared/quiz.js`, 2026-12-18)을 쓴다: 교사는 `mountQuizPicker` 로 학년·학기·단원·차시를 고르고(고른 것이 없으면 만들기·시작 단추를 막음), 문제는 `makeQuestion(pack)`, 채점은 서버 `isRight`. 섬피스 안에 문제 만드는 코드를 따로 두지 않는다(새 유형·단원은 포털에 요청). 꾸러미 `{ v:2, lessons }` 는 DB `islands_matches.pack` 에 저장, 옛 `{ ops, levels }` 도 읽힌다.
- **문제 글자·답 칸도 공통**(`/shared/quiz-answer.js`, 2026-12-18 분수·소수·두 칸 답): 문제는 `renderQuestion(el, q)`(분수 `[3/4]` 를 쌓은 분수로), 답은 `mountAnswer({ root, q, onSubmit })`(q.f 에 맞는 칸·화면 숫자판). 섬피스 숫자판을 따로 만들지 않는다. 서버는 학생에게 `publicQuestion(q, n)`(rules.js: 글자·형식·단위 u·보기 c·도형 그림 g 만, 정답 a 없음)을 보내고, 받은 답은 `cleanAnswer` 후 `isRight`, 틀리면 `answerText(q)` 로 정답 글자를 보낸다. 태블릿(가로)에서 문제 패널은 두 칸(왼쪽 문제, 오른쪽 답 칸·숫자판)으로 스크롤 없이. 도형 그림(2026-12-18, `.ss-fig`)은 지금 문제에만, 높이를 화면에 맞춰 줄이고 그림 문제일 때는 다음 문제 미리 보기를 숨긴다.
- 시험: 포털의 `supabase/functions/_shared` 를 이 저장소 `supabase/functions/_shared` 로 복사한 뒤(배포 워크플로도 같게 함)
  `node --import ./supabase/functions/islands-student/test-hooks.mjs --experimental-strip-types --test supabase/functions/islands-student/logic.test.ts` 를 돌린다(사본이 다르면 시험이 실패한다).
- 한 대로 차례 경기·체험판(`site/js/turn-core.js`·`turn.js`)은 서버에 저장하지 않는다(경기는 이 기기 `local("islands")` 에만). 손님 방은 만들지 않는다(2026-12-17). 예외 하나: "태블릿으로 하기(QR)"(공통 `/shared/relay.js` 채널 `isl-turn`, 앱 `codes.js`·`watch.js`)는 태블릿의 경기 상태를 선생님 PC 로 **실시간 방송으로 전달만** 한다(DB·저장 없음, 학생 정보 없음, 보내는 것은 지도·칸 상태·모둠 이름·점수·시간뿐, 받는 쪽은 모양을 확인한 뒤 textContent 로 그림, 2026-12-17 운영 교사 요청). 예외 둘: **체험판 "모둠 태블릿 경기"**(2026-12-19 운영 교사 결정, `site/js/group.js`·`group-core.js`)는 선생님 PC 가 판을 맡고(채점·규칙 모두 PC) 모둠 태블릿(1~6대)과 **실시간 방송으로 전달만** 한다(채널 `isl-grp-<코드>`, 코드는 G 로 시작, DB·저장 없음, 학생 정보 없음 — 모둠 이름만, 받은 값은 모양 확인 후 textContent). 사용량 지키기: 태블릿 6대·한 판 30분까지, PC 판 보내기는 0.4초에 한 번까지 + 3초마다 한 번, 끄는 스위치 `common.js` 의 `TRIAL_GROUP`(false 로 바꾸고 일괄반영). 경기를 열 때 쌤허브 앱 사용량 한도의 체험판 몫을 확인한다(`/shared/quota.js` 의 `reserveTrial("islands", { devices: 모둠 수, minutes: 경기 시간 })`, 다 썼거나 멈춘 앱이면 `showQuotaScreen`, 인터넷 문제면 그냥 열림). 이 밖에 체험판에서 서버로 보내는 기능을 더하지 않는다.
- **화면 아래 맞춤 규칙(운영 교사, 2026-12-17)**: 태블릿 기준으로 화면 맨 아래에 있는 구역(설정 패널·옆 패널 등)은 **아래쪽을 태블릿 화면 아래쪽에 맞춘다**(스크롤 막대 없이 한 화면). 탭·방식(개인별·모둠별·반별 등)을 바꿔도 그 구역의 크기와 맨 아래 줄(예: 경기 시간·경기 만들기) 자리가 **변하지 않게** 하고, 항목은 그 안에 고르게 나눠 놓는다(항목 사이 줄은 빈 곳 가운데). 확인 크기: 960×600·1024×690·1180×720·1280×680·1280×720·1366×768(가로). 정식판 첫 화면은 태블릿에서도 오른쪽 그림을 지우지 않고 설정 칸을 좁혀(설정 : 만든 경기 : 그림 ≈ 7 : 3 : 3) 맞춘다. 휴대폰(≤860px)은 위에서 아래로 쌓는다. 새 화면·고칠 때 모두 지킨다.
- **설명 문구를 넣지 않는다(운영 교사, 2026-12-19)**: 메뉴·단추와 관련 없는 단순한 설명(사용법·규칙 풀이·"~하면 ~돼요" 안내)이나 상태를 늘어놓는 문구는 화면에 넣지 않는다. 남기는 것은 없으면 진행하기 힘들거나 문제가 생기는 문구뿐이다(오류·연결 끊김·확인 창·빈 상태·"차시를 하나 이상 골라 주세요"처럼 단추가 막힌 이유·입력 규칙). 설명이 필요하면 운영 교사가 따로 요청한다. 새 화면·고칠 때 모두 지킨다.
- 채점은 서버에서만 한다(학급 경기). 정답(`q.a`)은 학생에게 보내지 않는다.
- **해적 도전(개인 연습, 2026-12-19)**은 예외로 판·채점이 학생 기기(`site/js/practice-core.js`)에서 돈다(연습용, 점수 조작 가능을 받아들임). 서버는 방 설정과 내 진행(단계별 별·열린 단계, `rules.js` 의 `practiceProgress`)을 주고(action `practice`) 한 판 결과만 `islands_practice_runs` 에 남긴다(action `practice_save`, 학생 id 로만, 한 학생 20초에 한 번, 차례로 깨기면 열린 단계까지만, "선생님 범위만"이면 범위는 서버가 방 설정으로 덮어씀, 한 단계만이면 단계도). 방(`islands_matches.mode = 'practice'`, `practice = { lv: 0~9, climb, free }`)은 시작하지 않고 대기로 열렸다가 닫으면 끝남(결과 남음). 해적 그림(캐릭터, 2026-12-19 운영 교사 제작)은 `site/img/pirates/1~10.webp`, 단계 이름은 `site/js/pirates.js`. 체험판에는 넣지 않는다.
- DB 변경은 `supabase/migrations/` 에 쓰고 `supabase/tests/islands_rls_test.sql` 로 권한을 확인한다. **실제 DB 적용은 사용자 승인 뒤에만.**
- `main` 에 합치면 GitHub Actions 가 학생 함수(islands-student)를 배포하고 포털 사이트를 다시 빌드한다.

## 대화 규칙

- 개발 용어(PR, 머지, 커밋, 브랜치, 배포, 마이그레이션, RLS 등)는 대화에서 처음 쓸 때 한 번, 괄호 안에 뜻이나 원래 단어를 함께 적는다. 예: PR(Pull Request, "제 변경을 합쳐 주세요"라는 요청서)
