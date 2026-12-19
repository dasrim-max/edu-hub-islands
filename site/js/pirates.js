// 섬피스 바다모험 해적 도전 — 해적 단계와 그림.
// 단계 1~10: 선원(1~3) · 간부(4~6) · 지휘관(7~9) · 전설(10). 그림은 운영 교사가 만든 그림(2026-12-19, img/pirates/<단계>.webp, 256×256 배경 투명).
// 그림을 바꿀 때는 같은 이름·크기로 파일만 바꾸고, 이름이 그림과 달라지면 아래 name 도 함께 고쳐요.
export const PIRATES = [
  { n: 1, name: "막내 선원", tier: "선원" },
  { n: 2, name: "망원경 선원", tier: "선원" },
  { n: 3, name: "갑판 선원", tier: "선원" },
  { n: 4, name: "항해사", tier: "간부" },
  { n: 5, name: "갑판장", tier: "간부" },
  { n: 6, name: "포수 대장", tier: "간부" },
  { n: 7, name: "일등 항해사", tier: "지휘관" },
  { n: 8, name: "부선장", tier: "지휘관" },
  { n: 9, name: "선장", tier: "지휘관" },
  { n: 10, name: "전설의 대선장", tier: "전설" },
];

/** lv 0~9 → { n, name, tier } */
export const pirateOf = (lv) => PIRATES[Math.max(0, Math.min(PIRATES.length - 1, Number(lv) || 0))];
/** "4단계 항해사" */
export const stageText = (lv) => { const p = pirateOf(lv); return `${p.n}단계 ${p.name}`; };

/** 해적 그림 <img>(장식, alt 비움 — 이름은 옆 글자로) */
export function pirateImg(lv, cls = "") {
  const p = pirateOf(lv);
  const img = document.createElement("img");
  img.className = `isl-pirate ${cls}`.trim();
  img.src = new URL(`../img/pirates/${p.n}.webp`, import.meta.url).href;
  img.alt = ""; img.decoding = "async"; img.width = 256; img.height = 256; img.setAttribute("aria-hidden", "true");
  return img;
}
