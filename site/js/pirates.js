// 섬피스 바다모험 해적 도전 — 해적 그림 전용 파일(그림 색은 화면 틀이 아니라 그림 내용이라 이 파일에만 둔다, islands-art.css 와 같은 예외).
// 단계 1~10: 선원(1~3) · 간부(4~6) · 지휘관(7~9) · 전설(10). 지금 그림은 코드로 그린 임시 그림(2026-12-19 시안).
// 운영 교사가 만든 그림 파일이 오면 img/pirates/<단계>.webp 로 넣고 FILES 를 true 로 바꾸면 그 그림을 써요.
const FILES = false;

export const PIRATES = [
  { n: 1, name: "막내 선원", tier: "선원", hat: "band", hc: "#e5533d", beard: 0, patch: 0, shirt: "#e5533d" },
  { n: 2, name: "갑판 선원", tier: "선원", hat: "band", hc: "#2f7de1", beard: 0, patch: 0, shirt: "#2f7de1", freck: 1 },
  { n: 3, name: "돛잡이 선원", tier: "선원", hat: "band", hc: "#2aa876", beard: 1, patch: 0, shirt: "#2aa876" },
  { n: 4, name: "포수", tier: "간부", hat: "cap", hc: "#4a4f5c", beard: 0, patch: 0, mus: 1, shirt: "#8a5a2b" },
  { n: 5, name: "요리사 해적", tier: "간부", hat: "chef", hc: "#ffffff", beard: 0, patch: 0, mus: 1, shirt: "#f2b134" },
  { n: 6, name: "항해사", tier: "간부", hat: "tri", hc: "#3b5aa8", beard: 0, patch: 0, glass: 1, shirt: "#3b5aa8" },
  { n: 7, name: "갑판장", tier: "지휘관", hat: "tri", hc: "#6b3fa0", beard: 2, patch: 1, shirt: "#6b3fa0" },
  { n: 8, name: "부선장", tier: "지휘관", hat: "tri", hc: "#1f2a44", beard: 2, patch: 0, mus: 1, shirt: "#9c2b2b" },
  { n: 9, name: "선장", tier: "지휘관", hat: "cap2", hc: "#1f2a44", beard: 3, patch: 1, feather: "#e5533d", shirt: "#1f2a44" },
  { n: 10, name: "전설의 대선장", tier: "전설", hat: "cap2", hc: "#c9a227", beard: 3, patch: 1, feather: "#2f7de1", shirt: "#c9a227", gold: 1 },
];
function svgOf(p) {
  const skin = ["#f6c9a0", "#eab38a", "#d99a6c", "#c98b5d"][p.n % 4];
  const hat = {
    band: `<path d="M22 40 Q50 14 78 40 L78 46 L22 46Z" fill="${p.hc}"/><circle cx="34" cy="34" r="2.5" fill="#fff"/><circle cx="50" cy="28" r="2.5" fill="#fff"/><circle cx="66" cy="34" r="2.5" fill="#fff"/><path d="M76 42 l12 6 l-4 8 l-9-8z" fill="${p.hc}"/>`,
    cap: `<path d="M24 42 Q50 16 76 42Z" fill="${p.hc}"/><rect x="20" y="40" width="62" height="6" rx="3" fill="#2b2f38"/>`,
    chef: `<rect x="30" y="30" width="40" height="14" fill="#fff" stroke="#ddd"/><circle cx="36" cy="24" r="10" fill="#fff" stroke="#ddd"/><circle cx="50" cy="18" r="12" fill="#fff" stroke="#ddd"/><circle cx="64" cy="24" r="10" fill="#fff" stroke="#ddd"/>`,
    tri: `<path d="M10 42 Q50 4 90 42 Q50 30 10 42Z" fill="${p.hc}"/><path d="M18 40 Q50 26 82 40" stroke="#f2d16b" stroke-width="2.5" fill="none"/>`,
    cap2: `<path d="M6 42 Q50 0 94 42 Q50 30 6 42Z" fill="${p.hc}"/><path d="M14 40 Q50 24 86 40" stroke="${p.gold ? "#fff3b0" : "#f2d16b"}" stroke-width="3" fill="none"/><circle cx="50" cy="28" r="6" fill="#fff"/><path d="M47 27h6M48 30h4" stroke="#333" stroke-width="1.4"/>${p.feather ? `<path d="M70 26 q14 -22 22 -20 q-6 14 -20 24z" fill="${p.feather}"/>` : ""}`,
  }[p.hat];
  const beard = ["", `<path d="M34 70 q16 10 32 0" stroke="#6b4423" stroke-width="3" fill="none" stroke-dasharray="2 3"/>`,
    `<path d="M28 62 q22 34 44 0 q-6 14 -22 16 q-16 -2 -22 -16z" fill="#5a3a1e"/>`,
    `<path d="M24 58 q26 46 52 0 q-4 22 -26 26 q-22 -4 -26 -26z" fill="${p.gold ? "#e8e2d0" : "#3a2a1a"}"/>`][p.beard];
  return `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg">
    <circle cx="50" cy="54" r="48" fill="${p.gold ? "#fff3c4" : "#e9f2fb"}"/>
    <path d="M18 100 q32 -30 64 0z" fill="${p.shirt}"/><path d="M30 92 h40 M26 98 h48" stroke="#fff" stroke-width="3" opacity=".6"/>
    <circle cx="50" cy="56" r="24" fill="${skin}"/>
    ${p.freck ? `<g fill="#c77a4a"><circle cx="38" cy="62" r="1.3"/><circle cx="41" cy="64" r="1.3"/><circle cx="59" cy="64" r="1.3"/><circle cx="62" cy="62" r="1.3"/></g>` : ""}
    <circle cx="41" cy="54" r="3.2" fill="#222"/>${p.patch ? `<rect x="54" y="49" width="11" height="10" rx="4" fill="#111"/><path d="M28 46 L74 58" stroke="#111" stroke-width="2"/>` : `<circle cx="59" cy="54" r="3.2" fill="#222"/>`}
    ${p.glass ? `<circle cx="41" cy="54" r="7" fill="none" stroke="#333" stroke-width="2"/><circle cx="59" cy="54" r="7" fill="none" stroke="#333" stroke-width="2"/><path d="M48 54h4" stroke="#333" stroke-width="2"/>` : ""}
    ${beard}
    <path d="M42 68 q8 6 16 0" stroke="#7a2e1e" stroke-width="2.6" fill="none" stroke-linecap="round"/>
    ${p.mus ? `<path d="M38 64 q6 -5 12 0 q6 -5 12 0" stroke="#3a2a1a" stroke-width="4" fill="none" stroke-linecap="round"/>` : ""}
    ${hat}
  </svg>`;
}

/** lv 0~9 → { n, name, tier, ... } */
export const pirateOf = (lv) => PIRATES[Math.max(0, Math.min(PIRATES.length - 1, Number(lv) || 0))];
/** "4단계 포수" */
export const stageText = (lv) => { const p = pirateOf(lv); return `${p.n}단계 ${p.name}`; };

const cache = new Map();
/** 해적 그림 <img>(장식, alt 비움 — 이름은 옆 글자로) */
export function pirateImg(lv, cls = "") {
  const p = pirateOf(lv);
  let src = cache.get(p.n);
  if (!src) {
    src = FILES ? new URL(`../img/pirates/${p.n}.webp`, import.meta.url).href : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOf(p))}`;
    cache.set(p.n, src);
  }
  const img = document.createElement("img");
  img.className = `isl-pirate ${cls}`.trim();
  img.src = src; img.alt = ""; img.decoding = "async"; img.setAttribute("aria-hidden", "true");
  return img;
}
