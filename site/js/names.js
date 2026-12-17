// 섬피스 바다모험 모둠 이름(순수 함수: 화면이 쓰고 시험이 확인)
export const groupName = (t) => `${t + 1}모둠`;

/** 모둠 이름(별칭): 교사가 학생들 희망을 받아 넣거나 자동으로. "햇살" → 화면에는 "햇살 모둠" */
export const AUTO_NAMES = ["햇살", "파도", "고래", "별빛", "무지개", "바람", "구름", "산호", "돌고래", "등대"];
export const NAME_MAX = 6;
/** 이름 하나 다듬기: 앞뒤 빈칸·끝의 "모둠" 빼고 6글자까지 */
export const cleanName = (x) => String(x ?? "").replace(/\s+/g, " ").trim().replace(/\s*모둠$/, "").trim().slice(0, NAME_MAX);
/** 모둠 수만큼 이름 목록(빈 칸·겹치는 이름은 자동 이름으로 채움) */
export function fillNames(list, n, rnd = Math.random) {
  const out = Array.from({ length: n }, (_, i) => cleanName(list?.[i]));
  const used = new Set();
  out.forEach((x, i) => { if (x && used.has(x)) out[i] = ""; else if (x) used.add(x); });
  const pool = AUTO_NAMES.filter((x) => !used.has(x)).sort(() => rnd() - 0.5);
  return out.map((x, i) => x || pool.shift() || `${i + 1}`);
}
/** 화면에 보이는 모둠 이름: "햇살 모둠"(이름이 없으면 "1모둠") */
export const teamName = (names, t) => {
  const x = cleanName(names?.[t]);
  return !x ? groupName(t) : /^\d+$/.test(x) ? `${x}모둠` : `${x} 모둠`;
};
