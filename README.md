# 섬 개척단

문제를 맞힌 만큼 안개 낀 바다를 걷고, 항로를 긋고, 섬에 깃발을 꽂아 차지하는 쌤허브 수학 놀이 앱입니다. 쉬는 시간·점심시간이나 수업 마무리에 짧게(3~20분) 씁니다.

- 쌤허브 공통 규칙 기준 날짜: **2026-12-16** (변경 기록 2026-12-16 까지 확인)
- 앱 이름 섬 개척단 · slug `islands` · 사이트 주소 `/islands/` · 앱 버전 1.0 · 애플 기본 스타일(판 그림은 밝은 만화 바다)
- 지금은 **1단계(수업 모드)**: 우리 반 안의 경기. 시즌 모드(학교 순위)·아이템 가방·모항 넓히기는 다음 단계.

## 하는 일

- 경기 방식 3가지: **개인 경기** · **랜덤 모둠경기**(사람이 적은 모둠부터 자동) · **모둠경기 교사 선택**(학생 명단에서 미리 정하거나 들어온 학생을 옮김). 모둠경기는 모둠 점수만 보여 줍니다.
- 문제: 덧셈·뺄셈, 1~2학년 수준 5단계에서 골라 무작위로 나옵니다(`site/js/problems.js`). 학년·단원별 문제 묶음은 다음에 더합니다.
- 판: 육각 바다에 높이가 다른 섬들. 모항(뺏기지 않음)에서 출발해
  안개 걷기(정답 2) → 항로(1, 소용돌이 4) → 깃발(작은 섬 3 · 해안 4 · 언덕 8 · 봉우리 12) → 불빛 밝히기(+1, 세 배까지).
  남의 땅은 그 땅의 불빛만큼 정답을 모아 빼앗고, 빼앗긴 뒤 30초는 보호됩니다.
- 점수: 가진 땅 높이의 합, 2칸 이상 섬을 통째로 가지면 그 섬 점수 두 배.
- 교사 화면은 큰 화면(TV)용 판 + 순위 + 남은 시간, 학생 화면은 판 + 문제 + 숫자 단추(실제 키보드도 됨).
- **한 대로 차례 경기**(서버 없음): 전자칠판·TV 한 대로 모둠(2~6)이 돌아가며. 차례 시간(20·30·45·60·90초)·바퀴(3~8번)를 고르고,
  차례마다 문제 4개가 한꺼번에 보여 모둠원이 다음 문제를 미리 풀어요. 이 기기에만 저장(새로 고침해도 이어서 하기).
  - 로그인한 교사: 경기 목록의 "한 대로 차례 경기"(`?turn=1`)
  - **체험판**: 쌤허브가 띄운 창이 아닌 주소(`/islands/`)는 로그인 없이 이 차례 경기만 열려요(`initApp({ guest: true })`). 설정·끝 화면에 쌤허브 가입 안내.

## 구조

```
site/                         사이트(포털이 /islands 로 합침)
  index.html  css/islands.css(화면 틀)  css/islands-art.css + img/art.svg(판 그림)
  js/main.js(입구)  rules.js(판 규칙)  problems.js(문제)  board.js(판 그리기)
  js/list.js(경기 목록·새 경기)  match.js(대기·진행·결과)  student.js(학생 화면)
  js/turn-core.js(차례 경기 규칙)  turn.js(차례 경기 화면 · 체험판)
supabase/migrations/          DB(표 islands_*, RLS, 시작·참가 함수)
supabase/tests/               권한 시험(islands_rls_test.sql, 32개)
supabase/functions/islands-student/   학생용 서버 함수(상태 읽기·답 내기), rules.js·problems.js 는 site 사본
preview/                      가짜 서버로 화면 확인(배포 안 함): preview/index.html, ?as=student&me=N, ?bots=N
```

## 시험

```bash
node --experimental-strip-types --test supabase/functions/islands-student/logic.test.ts
```

권한 시험은 `supabase/tests/islands_rls_test.sql` 을 SQL Editor 에 붙여 넣어 돌립니다(마지막 표가 모두 true, 끝에 롤백).

## 배포

`main` 에 합치면 `.github/workflows/deploy.yml` 이 학생 함수를 배포하고 포털 사이트를 다시 빌드합니다. 필요한 GitHub 비밀 값: `SUPABASE_ACCESS_TOKEN`, `PORTAL_READ_TOKEN`, `CF_PAGES_DEPLOY_HOOK`. DB 변경은 자동 적용하지 않고, 운영 교사 승인 뒤 직접 적용합니다.

## 버전 기록

| 버전 | 날짜 | 바뀐 것 |
|---|---|---|
| 1.0 | 2026-12-16 | 1단계 수업 모드: 개인·랜덤 모둠·교사 선택 모둠, 덧셈·뺄셈 1~2학년 |
| (작업 중) | 2026-12-17 | 한 대로 차례 경기(서버 없음) + 로그인 없는 체험판 |
