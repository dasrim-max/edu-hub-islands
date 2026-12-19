// 섬피스 바다모험 화면 공통 도구. 교사·학생이 입력한 글은 모두 textContent 로만 넣어요(h()의 text·자식 글자).
import { h } from "/shared/ui.js";
export { h };

export const SLUG = "islands";
export const APP_NAME = "섬피스 바다모험";
export const VERSION = "1.0";   // 선생님이 정할 때만 올려요. initApp({ appVersion }) 로 넘겨 쌤허브 앱 이름표에 보여요
export const FN = "islands-student";
export const QUIZ_GRADES = [1, 2, 3, 4, 5, 6];  // 문제 고르기에 보일 학년(2026-12-18: 5·6학년, 이어서 3·4학년도 열음. 3~6학년은 교과서 줄 옆에 "교육과정 성취기준"도 보임)

/** append/replaceChildren 은 null·false 를 글자로 넣으므로, 빈 값을 걸러서 넣어요 */
const only = (a) => a.flat().filter((x) => x != null && x !== false && x !== "");
export const put = (el, ...kids) => el.append(...only(kids));
export const fill = (el, ...kids) => el.replaceChildren(...only(kids));

/** 경기 방식 */
export const MODES = [
  { id: "solo", label: "개인 경기", hint: "한 명이 한 기기로, 저마다 항구 하나에서 시작해요. 순위에 학생 이름표가 보여요." },
  { id: "random", label: "랜덤 모둠경기", hint: "모둠 수만 정하면 들어온 학생을 모둠에 고르게 나눠요. 모둠 점수만 보여요." },
  { id: "pick", label: "모둠경기 (선생님이 모둠 정하기)", hint: "학생 명단에서 모둠을 직접 짜요. 정하지 않은 학생은 사람이 적은 모둠으로 가요. 모둠 점수만 보여요." },
  { id: "class", label: "반별 경기", hint: "같은 학교 여러 반이 한 바다에서 동시에 겨뤄요. 학년 코드를 다른 반 선생님께 알려 주면 그 반이 들어와요. 반 인원에 맞춰 정답 수를 조절해요." },
  { id: "practice", label: "개인 연습", hint: "학생이 저마다 컴퓨터와 겨뤄요. 학생 초대 QR로 들어와 범위를 확인하고 바로 시작해요. 결과는 연습 방 화면에 모여요." },
];
/** 개인 연습 컴퓨터 난이도(0 쉬움 · 1 보통 · 2 어려움) */
export const LEVELS = [
  { id: 0, label: "쉬움", tip: "천천히 넓혀요" },
  { id: 1, label: "보통", tip: "나와 비슷해요" },
  { id: 2, label: "어려움", tip: "빠르고 정확해요" },
];
export const levelOf = (lv) => LEVELS.find((x) => x.id === Number(lv)) || LEVELS[1];
export const modeOf = (id) => MODES.find((m) => m.id === id) || MODES[0];
export const MINUTES = [3, 5, 10, 15, 20];
/** 선생님이 직접 넣는 경기 시간(분): 1~60 (DB islands_matches.minutes 도 같은 범위) */
export const MIN_MINUTES = 1, MAX_MINUTES = 60;
export const okMinutes = (n) => Number.isInteger(n) && n >= MIN_MINUTES && n <= MAX_MINUTES;
/** 점수 줄 아이콘(img/ico-*.svg: coin 점수 · land 땅 · trophy 순위 · round 바퀴). 글자는 text 로만 */
export const iconUrl = (name) => new URL(`../img/ico-${name}.svg`, import.meta.url).href;
export const stat = (icon, text) => h("span", { class: "isl-stat" },
  h("img", { class: "isl-stat__ic", src: iconUrl(icon), alt: "", "aria-hidden": "true", decoding: "async" }), h("span", { text }));
/** "지금 3점 · 땅 2칸 · 1위" → 아이콘 붙은 세 조각(모양이 다르면 글자 그대로) */
export function ptsStats(text) {
  const m = String(text || "").match(/^지금 (\d+)점 · 땅 (\d+)칸 · (\d+)위$/);
  return m ? [stat("coin", `지금 ${m[1]}점`), stat("land", `땅 ${m[2]}칸`), stat("trophy", `${m[3]}위`)] : [String(text || "")];
}
export const groupName = (t) => `${t + 1}모둠`;

// 모둠 이름(별칭)은 names.js(순수 함수, 시험 가능)
export { AUTO_NAMES, NAME_MAX, cleanName, fillNames, teamName } from "./names.js";

/** 누른 칸에 따라 정답이 하는 일(학생 화면 문구) */
export const ACT_TEXT = {
  fog: { title: "안개 걷기", tip: "다 걷으면 그 둘레가 보여요" },
  route: { title: "항로 긋기", tip: "우리 배가 지나갈 뱃길이에요. 다른 모둠이 지나간 바다도 지나갈 수 있어요" },
  flag: { title: "깃발 꽂기", tip: "다 모으면 우리 땅이 돼요" },
  capture: { title: "빼앗기", tip: "그 땅의 깃발 높이만큼 정답을 모으면 우리 땅이 돼요" },
  light: { title: "깃발 올리기", tip: "깃발을 높이 올리면 다른 모둠이 섬을 차지하기 힘들어요" },
};

export const when = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
/** 남은 시간 "4:05" */
export const clock = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

/** 오류 문구 한 곳 */
export function friendly(err) {
  const m = String(err?.message || "");
  if (err?.code === "42501" || /row-level security|permission denied|권한/i.test(m)) return "권한이 없어요. 로그인 상태와 선생님 인증을 확인해 주세요.";
  if (err?.code === "23505") return "이미 열린 경기가 있어요. 그 경기를 끝낸 뒤 새로 만들어 주세요.";
  // 우리 DB 함수가 낸 한국어 문구는 그대로, DB 제약 위반 영어 원문(…violates check constraint…)은 보여 주지 않는다
  const kind = ["23514", "P0001", "P0002"].includes(err?.code);
  if (kind && /[가-힣]/.test(m)) return m;
  if (kind) return "지금 상태에서는 할 수 없어요. 경기 목록을 새로 불러온 뒤 다시 해 주세요.";
  if (/Failed to fetch|NetworkError|network/i.test(m)) return "인터넷 연결이 불안정해요. 연결을 확인하고 다시 해 주세요.";
  return "저장하지 못했어요. 잠시 뒤에 다시 해 주세요.";
}
