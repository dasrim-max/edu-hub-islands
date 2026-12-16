---
name: ssamhub-student-privacy
description: 쌤허브 학생 개인정보 관리 v1.0(가명 방식)을 앱에 적용하고 점검한다. 쌤허브 앱(포털 또는 앱별 저장소 edu-hub-*)에서 학생 화면, 학생용 서버 함수, 학생 글·점수·순위·명단처럼 학생이 나오는 기능을 만들거나 고칠 때, 학생 이름을 보여 줄 때, 앱 DB 에 학생 정보를 저장할 때, 앱 업데이트 전 개인정보 점검을 할 때 쓴다. "학생 이름", "실명", "순위표", "글쓴이", "학생 명단", "개인정보 점검" 같은 말이 나오면 쓴다.
---

# 쌤허브 학생 개인정보 관리 v1.0 — 앱에 적용하기

쌤허브는 **학생 실명을 서버에 저장하지 않는다**(가명 방식). 이 스킬은 앱이 그 규칙을 지키게 하는 작업 순서와 점검표다.

## 0. 기준 문서(먼저 읽기, 이 스킬과 다르면 문서가 맞다)

규칙의 원본은 **포털 저장소 `dasrim-max/edu-hub` 의 main** 에 있다. 앱별 저장소 세션이면 포털 main 을 읽기 전용으로 받아 읽는다.

1. `CLAUDE.md` — "쌤허브 학생 개인정보 관리 v1.0" 줄
2. `docs/쌤허브-앱-개발-공통.md` 5-5 (코드 예시, "v1.0 규칙 한눈에" 표)
3. `docs/변경-기록.md` — 앱 README 의 "공통 규칙 기준 날짜" 뒤로 바뀐 줄의 "앱이 할 일"
4. 자세한 설계가 필요할 때만 `docs/학생-가명-설계.md`

## 1. 핵심 규칙

| 무엇 | 규칙 |
|---|---|
| 서버·앱 DB | 학생은 **학생 id**(`me.id`, 서버 `s.student_id`)로만 기록. 이름·별명을 복사해 두지 않는다. `students` 표에는 실명 칸이 없다(학년·반·번호·별명·비밀 그림 해시만) |
| 학생 실명이 있는 곳 | 교사 컴퓨터의 실명 표(IndexedDB)와, 교사가 QR 로 넣은 교실 태블릿(한 반만). 둘 다 서버를 거치지 않는다 |
| 교사 화면 이름 | `await loadRoster(hub.user.id)` 다음 `nameOf(student)` (`/shared/roster.js`). 실명 표가 없으면 저절로 "7번 · 파란고래" |
| 학생 화면 이름 | 자기는 `me.label`, 목록의 줄은 `labelFor(s, me)` (`/shared/index.js`). 자기 줄은 "★ 나". 교실 태블릿이면 이 둘이 실명을 돌려주니 앱은 할 일 없음 |
| 학생 정보 모양 | `{ id, grade, class_no, number, nickname }`. 서버가 학생에게 글쓴이·순위를 돌려줄 때 **학년·반도 함께** 보낸다(태블릿 실명 찾기에 필요) |
| 입력 칸 | 학생이 실명을 적는 칸을 만들지 않는다(이름·모둠원 이름 입력 포함) |
| 확인 수준 | 점수·순위로 경쟁하는 앱은 관리자 앱 등록에서 "학생 확인 최소 수준 = 비밀 그림 이상"(`apps.min_verify`) |
| 학년 말 삭제 | 3월 1일에 지난 학년 학생이 지워진다. `student_id` 가 null 이거나 `student` 가 없어도 화면·서버가 깨지지 않게(글쓴이 없이 보여 주기 등) |
| 새 개인정보 | 앱이 새 개인정보(사진 속 얼굴, 음성 등 포함)를 모으려면 앱에서 정하지 말고 "포털에 요청할 것"으로 남긴다(처리방침·`PRIVACY_VERSION` 은 포털이 고친다) |

## 2. 코드 모양

학생 화면:
```js
import { labelFor } from "/shared/index.js";
title.textContent = me.label;                    // "7번 · 파란고래" (태블릿이면 실명)
row.textContent = labelFor(r.student, me);       // 친구는 "8번 · 노란펭귄", 자기는 "★ 나"
```

교사 화면:
```js
import { loadRoster, nameOf } from "/shared/roster.js";
await loadRoster(hub.user.id);
cell.textContent = nameOf(student);              // 실명 표가 있으면 "김민준"
addEventListener("ss:roster", redraw);           // 학생 명단 화면에서 실명 표가 바뀌면 다시 그리기
```

학생 서버 함수(Edge Function):
```ts
const r = await studentRequest(req, "myapp");    // s.student = { grade, class_no, number, nickname }
if ("res" in r) return r.res;
// 저장: student_id: r.s.student_id   (이름 칸을 두지 않는다)
// 읽기: student:students(id, grade, class_no, number, nickname)
```

글자는 늘 `textContent` 로 넣는다(`innerHTML` 금지).

## 3. 작업 순서

1. 0번 문서를 읽고, 이 앱 README 의 "공통 규칙 기준 날짜" 뒤로 바뀐 "앱이 할 일"을 확인한다.
2. 아래 4번 점검 명령으로 실명을 쓰거나 저장하는 곳을 찾는다.
3. 1·2번 규칙대로 고친다. 앱 DB 를 바꿔야 하면 **적용 전에 선생님께 묻는다**(DB 는 실제 사이트와 하나뿐, 시험 중에는 "더하기만", 실제 DB 시험은 한 트랜잭션 안에서 하고 되돌린다).
4. 학생 서버 함수가 있으면, 포털 공통 코드(`_shared`)가 바뀐 뒤에는 **앱 서버 함수를 다시 배포**한다(공통 코드가 함께 묶여 배포되기 때문).
5. 5번 확인을 하고, 앱 README 의 "공통 규칙 기준 날짜"를 올린다.

## 4. 점검 명령(앱 저장소 맨 위에서)

```bash
grep -rnE "(student|me|st|s\.student|r\.student)\.name\b|students\([^)]*\bname\b|author_name|student_name|real_?name" site supabase --include=*.js --include=*.ts --include=*.sql
```
```bash
grep -rnE "innerHTML" site --include=*.js
```
나온 줄마다 "학생 실명을 읽거나 저장하나?"를 본다. 선생님 글의 글쓴이(`author_name` 에 "선생님")나 예전 화면을 위한 `me.label || me.name` 처럼 학생 실명이 아닌 것은 그대로 둔다. `students(… name …)` 은 칸이 없어 오류가 나므로 꼭 고친다.

## 5. 확인(브라우저·휴대폰 ≤720px)

- 실명 표가 없는 기기: 학생 화면에 "7번 · 파란고래", 자기 줄은 "★ 나".
- 교사 컴퓨터(실명 표 있음): 교사 화면에 실명.
- 교실 태블릿(학생 명단 → [교실 태블릿에 실명 넣기(이 반)] QR 로 넣음): 같은 반 친구가 실명.
- 개발자 도구 네트워크 탭: 서버로 가는 요청과 서버 응답에 학생 실명이 없다.
- 학생이 지워진 기록(학생 id 가 null)이 있어도 화면이 깨지지 않는다.
- 저장이 실패하면 학생 화면에 오류 문구가 뜬다("선생님이 확인하면 보여요" 같은 성공 안내를 먼저 띄우지 않는다).

## 6. 하지 않는 것

- 앱에서 실명 표·태블릿 QR·학생 입장을 따로 만들지 않는다(포털 공통 모듈 소관). 필요한 기능이 없으면 "포털에 요청할 것"으로 남긴다.
- `students` 표나 `student-join`·`student-session` 을 앱 저장소에서 고치지 않는다.
- 다른 반·다른 학교에 보이는 화면(학교 간 순위표 등)은 v1.0 범위가 아니다. 만들기 전에 포털에서 규칙을 먼저 정한다(설계 문서 11-2: 다른 학교에는 "학교명 · 별명"만).
