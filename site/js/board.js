// 섬피스 바다모험 판 그리기(SVG, 밝은 만화 바다). 육각 칸을 비스듬히 눌러 입체처럼 보이게 하고, 섬은 높이만큼 솟게 그린다.
//   const b = createBoard({ host, onPick });   b.draw({ map, st, team, view, picked, mode, labels });   b.destroy()
//   st    : 칸 상태 목록(rules.js 의 { o, l, g, p, rt, sn })
//   team  : 학생 화면이면 우리 팀 번호(안개·도전 칸을 우리 팀 눈으로), 교사 화면이면 null(안개 없이 전체)
//   labels: 항구 이름표 [{ team, text, me }] (교사 화면: "1모둠", "7번" · 학생 화면 내 항구: "나 · 파란고래", me 면 금색 테두리)
//   ship: 내 배가 있는 칸(학생 화면), shipTag: 배 위 이름표("★ 나")
// 그림(나무·깃발 등)은 img/art.svg 의 symbol, 색은 css/islands-art.css. 글자는 모두 textContent 로 넣는다.
import { HOME, LAND, SEA, VORTEX, LIGHT_TIMES, actionFor, baseCost, grid, teamView, widenReach } from "./rules.js";

const NS = "http://www.w3.org/2000/svg";
const ART = new URL("../img/art.svg", import.meta.url).href;
const S = 36, K = 0.62, W = Math.sqrt(3) * S;
const ANG = [-30, 30, 90, 150, 210, 270].map((d) => (d * Math.PI) / 180);
const TEAM_COLORS = 8;
const EDGE = 6;   // 판 밖을 덮는 구름 고리 수

const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) e.setAttribute(k, String(v));
  kids.forEach((x) => x != null && e.append(x));
  return e;
};
const f = (n) => n.toFixed(1);
const hexPts = (cx, cy, sc = 1) => ANG.map((a) => `${f(cx + S * sc * Math.cos(a))},${f(cy + S * sc * Math.sin(a) * K)}`).join(" ");
const vtx = (cx, cy, j) => [cx + S * Math.cos(ANG[j]), cy + S * Math.sin(ANG[j]) * K];
const quad = (a, b, d) => [a, b, [b[0], b[1] + d], [a[0], a[1] + d]].map((p) => `${f(p[0])},${f(p[1])}`).join(" ");
const PIC = new URL("../img/map/", import.meta.url).href;
/**
 * 그림 파일(img/map/*.webp, 양피지 바다 모험 화풍)로 그리는 꾸밈: 이름 → [파일, 너비, 가로/세로, 바닥 위치]. 없는 이름은 art.svg 의 symbol.
 * 바닥 위치는 칸 가운데(top)에서 그림 아래끝까지의 거리.
 */
const PICS = {
  home: ["prop-home", 50, 334 / 360, 10], tree: ["prop-roundtree", 40, 360 / 332, 6], roundtree: ["prop-roundtree", 38, 360 / 332, 6],
  pine: ["prop-pine", 38, 321 / 360, 6], fruit: ["prop-fruit", 34, 335 / 360, 6], palm: ["prop-palm", 30, 291 / 360, 6], flowers: ["prop-flowers", 42, 360 / 226, 8],
  shore: ["prop-rock", 30, 360 / 257, 6], hill: ["prop-bush", 46, 360 / 247, 8], mount: ["prop-rock", 50, 360 / 257, 8],
  fogA: ["prop-cloud", 60, 360 / 239, 12], fogB: ["prop-cloud", 48, 360 / 239, 10], stormA: ["prop-storm", 46, 360 / 316, 6], stormB: ["prop-storm", 38, 360 / 316, 4],
  waveA: ["prop-wave", 32, 360 / 172, 6], waveB: ["prop-wave", 24, 360 / 172, 4], glint: ["prop-sparkle", 22, 360 / 343, 4],
  fish: ["prop-fish", 28, 360 / 226, 6], vortex: ["prop-vortex", 54, 360 / 246, 12], box: ["prop-bottle", 26, 305 / 360, 6],
};
const sym = (id, cx, top, extra = {}) => el("use", { href: `${ART}#${id}`, x: f(cx - 40), y: f(top - 60), width: 80, height: 80, ...extra });
function use(id, cx, top, extra = {}) {
  const p = PICS[id];
  if (!p) return sym(id, cx, top, extra);
  const [file, w, ar, g] = p, h = w / ar;
  const img = el("image", { href: `${PIC}${file}.webp`, x: f(cx - w / 2), y: f(top + g - h), width: f(w), height: f(h), ...extra,
    class: `isl-pic isl-pic--${id}${extra.class ? ` ${extra.class}` : ""}` });
  return id === "home" ? el("g", {}, img, sym("homeflag", cx, top)) : img;   // 항구 깃발은 모둠 색이라 코드로
}
/** 섬 꾸밈(칸마다 늘 같은 그림): 산 > 언덕 숲 > 낮은 땅의 나무 여러 가지 */
const LOW_SOLO = ["palm", "tree", "pine", "roundtree", "fruit"];
const LOW_MANY = ["shore", "tree", "pine", "roundtree", "flowers", "palm", "shore", "fruit"];
const HIGH = ["hill", "pine", "roundtree", "hill"];
const pickOf = (list, map, i) => list[((i * 2654435761 + map.seed * 97) >>> 0) % list.length];
function decoOf(map, i, h, isl) {
  if (h >= 3) return "mount";
  if (h === 2) return pickOf(HIGH, map, i);
  return pickOf(isl?.size === 1 ? LOW_SOLO : LOW_MANY, map, i);
}
/**
 * 판 그림의 그라데이션·그림자(양피지 바다 모험 디자인, 2026-12-17). 색은 islands-art.css 의 .isl-gs-* (stop-color)·.isl-fx-* 에만.
 * 칸 윗면은 fill: url(#isl-g-…) 로 이 정의를 써요(같은 쪽에 판이 여럿이어도 정의가 같아 괜찮아요).
 */
const GRADS = [
  ["radialGradient", "grass", { cx: "45%", cy: "35%", r: "70%" }, 3],
  ["radialGradient", "hill", { cx: "45%", cy: "35%", r: "70%" }, 3],
  ["radialGradient", "rock", { cx: "45%", cy: "35%", r: "70%" }, 2],
  ["linearGradient", "sand", { x1: 0, y1: 0, x2: 0, y2: 1 }, 2],
  ["linearGradient", "cliffA", { x1: 0, y1: 0, x2: 0, y2: 1 }, 4],
  ["linearGradient", "cliffB", { x1: 0, y1: 0, x2: 0, y2: 1 }, 4],
  ["radialGradient", "sea", { cx: "40%", cy: "30%", r: "80%" }, 3],
  ["radialGradient", "route", { cx: "40%", cy: "30%", r: "80%" }, 2],
  ["radialGradient", "fog", { cx: "45%", cy: "30%", r: "80%" }, 3],
  ["linearGradient", "fogA", { x1: 0, y1: 0, x2: 0, y2: 1 }, 2],
  ["linearGradient", "fogB", { x1: 0, y1: 0, x2: 0, y2: 1 }, 2],
];
const STOPS = { 2: [0, 1], 3: [0, 0.6, 1], 4: [0, 0.14, 0.15, 1] };   // 절벽(4): 위 14% 는 밝은 흙 띠
function artDefs() {
  const d = el("defs");
  GRADS.forEach(([tag, id, at, n]) => d.append(el(tag, { id: `isl-g-${id}`, ...at },
    ...STOPS[n].map((o, k) => el("stop", { offset: o, class: `isl-gs-${id}-${k}` })))));
  // 바닥 무늬(위에서 본 그림)를 판 전체에 깔고 칸 모양으로 잘라 써요. 비스듬히 누른 판이라 세로를 K 만큼 줄여요
  [["grass", 120], ["sea", 160], ["route", 160], ["deep", 170], ["shallow", 150], ["sand", 110]].forEach(([id, n]) =>
    d.append(el("pattern", { id: `isl-p-${id}`, patternUnits: "userSpaceOnUse", width: n, height: f(n * K) },
      el("image", { href: `${PIC}tex-${id}.webp`, width: n, height: f(n * K), preserveAspectRatio: "none" }))));
  // 절벽 옆면: 옆에서 본 흙 층 띠(가로로 이어짐)
  d.append(el("pattern", { id: "isl-p-cliff", patternUnits: "userSpaceOnUse", width: 160, height: 44 },
    el("image", { href: `${PIC}tex-cliff.webp`, width: 160, height: 44, preserveAspectRatio: "none" })));
  d.append(el("filter", { id: "isl-f-shadow", x: "-20%", y: "-20%", width: "140%", height: "160%" },
    el("feDropShadow", { class: "isl-fx-shadow", dx: 0, dy: 5, stdDeviation: 4 })));
  d.append(el("filter", { id: "isl-f-glow", x: "-30%", y: "-30%", width: "160%", height: "160%" },
    el("feGaussianBlur", { stdDeviation: 4, result: "b" }), el("feMerge", {}, el("feMergeNode", { in: "b" }), el("feMergeNode", { in: "SourceGraphic" }))));
  return d;
}
/** 꼭짓점 목록을 가운데(cx, cy) 기준으로 k 배 */
const scalePts = (pts, cx, cy, k) => pts.map(([x, y]) => `${f(cx + (x - cx) * k)},${f(cy + (y - cy) * k)}`).join(" ");
const hexArr = (cx, cy, sc = 1) => ANG.map((a) => [cx + S * sc * Math.cos(a), cy + S * sc * Math.sin(a) * K]);
/** 섬 칸 꾸밈: 절벽 흙 층(줄), 풀 결·작은 꽃(칸마다 늘 같은 자리) */
function strata(a, b, d) {
  if (d < 20) return [];
  return [0.45, 0.72].map((k) => el("path", { class: "isl-strata", d: `M${f(a[0] + 1)},${f(a[1] + d * k)} L${f(b[0] - 1)},${f(b[1] + d * k)}` }));
}
function tufts(cx, cy, seed) {
  const out = [];
  [[-14, 5], [12, 8], [-4, -7], [16, -4], [-18, -3]].forEach(([dx, dy], j) => {
    const r = hash(seed * 31 + j) % 100;
    if (r < 35) return;
    const x = cx + dx, y = cy + dy * 0.9;
    if (r > 82) out.push(el("circle", { class: `isl-bloom isl-bloom--${j % 3}`, cx: f(x), cy: f(y), r: 1.8 }));
    else out.push(el("path", { class: "isl-tuft", d: `M${f(x - 3)},${f(y)} l1.5,-3.5 l1.5,3.5 l1.5,-4.5 l1.5,4.5` }));
  });
  return out;
}
const hash = (v) => { let x = (v | 0) ^ 0x9e3779b9; x = Math.imul(x ^ (x >>> 16), 0x85ebca6b); x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35); return (x ^ (x >>> 16)) >>> 0; };
/** 판 밖 땅(같은 지도면 늘 같게): 판 바로 둘레 한 고리는 바다, 그 너머에 섬 덩어리와 큰 대륙 하나. 돌려주는 값 = 높이(0 = 바다) */
const edgeCache = new Map();
function edgeLand(map, c) {
  const key = `${map.seed}:${map.R}`;
  let blobs = edgeCache.get(key);
  if (!blobs) {
    let s = hash(map.seed * 31 + map.R);
    const rnd = () => ((s = hash(s + 1)) / 4294967296);
    blobs = [];
    const far = map.R + 3.5, ang = rnd() * Math.PI * 2;   // 큰 대륙: 판 한쪽 멀리
    blobs.push({ q: Math.round(far * Math.cos(ang)), r: Math.round(far * Math.sin(ang)), rad: 3.2 });
    for (let k = 0; k < 14; k++) {   // 작은 섬들
      const a = rnd() * Math.PI * 2, dd = map.R + 2.5 + rnd() * 3;
      blobs.push({ q: Math.round(dd * Math.cos(a)), r: Math.round(dd * Math.sin(a)), rad: 0.6 + rnd() * 1.4 });
    }
    edgeCache.set(key, blobs);
  }
  if (c.ring <= map.R + 1) return 0;
  let best = 0;
  for (const b of blobs) {
    const dq = c.q - b.q, dr = c.r - b.r, dist = (Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr)) / 2;
    if (dist <= b.rad) best = Math.max(best, Math.min(3, 1 + Math.floor(b.rad - dist)));
  }
  return best;
}

/** 파도 무늬: 바다 칸 셋에 하나쯤(칸마다 늘 같게) */
/** 깃발 높이(지키는 힘): 처음 값 → 2배 → 3배(가득)에서 깃대가 높아져요 */
function flagOf(map, i, t) {
  const b = baseCost(map, i);
  return t.l >= b * LIGHT_TIMES ? "flag3" : t.l >= b * 2 ? "flag2" : "flag";
}
/** 열린 바다 꾸밈(칸마다 늘 같게): 파도 세 가지·반짝임·물고기 그림자. 단조롭지 않게 열에 일곱 칸쯤 */
function seaDeco(map, i, route) {
  const r = hash(i * 40503 + map.seed * 13) % 20;
  if (route) return r < 6 ? ["waveA", "waveB", "waveC"][r % 3] : null;   // 항로 칸은 조금만(항로 점이 잘 보이게)
  if (r < 10) return ["waveA", "waveB", "waveC"][r % 3];
  if (r < 13) return "glint";
  if (r < 15) return "fish";
  return null;
}

/** 이 칸에 다른 모둠이 모은 정답 [[팀, 수]] (많은 순) */
const rivalsOf = (t, team) => Object.entries(t?.p || {}).map(([k, v]) => [Number(k), v]).filter(([k, v]) => k !== team && v > 0).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
/**
 * 교사 화면(진행 중): 모둠이 실제로 연 곳만 1. 처음에는 각 모둠 항구만 보이고 나머지는 구름(TV 로 섬 위치가 미리 보이지 않게).
 * 모둠이 안개를 걷은 칸·항로·차지한 땅과 그 바로 옆(학생 화면에도 보이는 섬)이 하나씩 나타나요.
 * 항구 둘레 처음부터 보이는 곳(HOME_VIEW)은 교사 화면에서는 가려요.
 */
export function seenByAny(map, st, teams) {
  const g = grid(map.R);
  const out = new Uint8Array(st.length);
  for (const team of teams) {
    const home = map.homes[team];
    if (home !== undefined) out[home] = 1;
    for (let i = 0; i < st.length; i++) {
      const t = st[i];
      if (i === home) continue;
      if (t.o === team || t.rt.includes(team) || t.sn.includes(team)) { out[i] = 1; g.nb[i].forEach((y) => { out[y] = 1; }); }
    }
  }
  return out;
}
export const teamClass = (t) => `isl-t${((t % TEAM_COLORS) + TEAM_COLORS) % TEAM_COLORS}`;

export function createBoard({ host, onPick, label = "섬 개척 바다" }) {
  const svg = el("svg", { class: "isl-board", role: "group", "aria-label": label, preserveAspectRatio: "xMidYMid meet" });
  host.replaceChildren(svg);
  const defs = artDefs();
  let lastKey = "", geo = null, lastTeams = null;

  function geometry(R) {
    if (geo && geo.R === R) return geo;
    const g = grid(R);
    const pos = g.cells.map(({ q, r }) => ({ x: W * (q + r / 2), y: S * 1.5 * r * K }));
    // 판 밖: 폭풍우 너머로 섬·대륙이 어렴풋이 보이는 꾸밈 칸(누를 수 없음). 판보다 EDGE 고리 더 큰 격자에서 판에 없는 칸
    const big = grid(R + EDGE);
    const cells = [...g.cells.map((c, i) => ({ ...c, i })),
      ...big.cells.filter((c) => !g.at.has(c.q + "," + c.r)).map((c) => ({ ...c, i: -1, x: W * (c.q + c.r / 2), y: S * 1.5 * c.r * K }))];
    const order = cells.sort((a, b) => a.r - b.r || a.q - b.q).map((c) => (c.i >= 0 ? c.i : { x: c.x, y: c.y, q: c.q, r: c.r, ring: (Math.abs(c.q) + Math.abs(c.r) + Math.abs(c.q + c.r)) / 2 }));
    geo = { R, g, pos, order };
    return geo;
  }

  function onKey(e) {
    const c = e.target.closest?.(".isl-cell");
    if (c && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onPick?.(Number(c.dataset.i)); }
  }
  svg.addEventListener("click", (e) => { const c = e.target.closest?.(".isl-cell"); if (c) onPick?.(Number(c.dataset.i)); });
  svg.addEventListener("keydown", onKey);

  /**
   * opts: { map, st, team (null = 교사), picked, labels, now, focusAll, nameOf(팀 → "햇살 모둠"), boxes(유리병 편지 칸, 차례 경기), extend(한 칸 더), zoom(1 = 보이는 곳에 맞춤, 1.3 = 30% 더 멀리서) }
   * 돌려주는 값: { actions: 칸마다 할 수 있는 일(학생 화면) }
   */
  function draw({ map, st, team = null, picked = -1, labels = [], now = Date.now(), focusAll = false, teams = map.homes.length, zoom = 1, nameOf = (t) => `${t + 1}모둠`, boxes = [], extend = false, reveal = null, mult = 1, ship = -1, shipTag = "" }) {
    const { g, pos, order } = geometry(map.R);
    const n = g.cells.length;
    const student = team !== null && team !== undefined;
    const view = student ? (extend ? widenReach(teamView(map, st, team)) : teamView(map, st, team)) : null;
    const seen = !student && reveal ? seenByAny(map, st, reveal) : null;   // 교사: 찾아낸 곳만
    const boxSet = new Set(boxes);
    const acts = student ? st.map((_, i) => actionFor(map, st, team, i, now, view, mult)) : null;   // mult: 반별 경기 정답 수 맞추기
    const key = JSON.stringify([map.seed, map.R, zoom, mult, boxes, extend, team, picked, labels, ship, shipTag, teams, st.map((t) => [t.o, t.l, t.g > now, t.p, t.rt.length, t.rt.includes(team), t.sn.includes(team)]), acts?.map((a) => a.kind), seen ? seen.join("") : ""]);
    if (key === lastKey) return { actions: acts };
    lastKey = key;
    lastTeams = teams;

    const frag = document.createDocumentFragment();
    const shown = [], tagLayer = [], shipLayer = [];
    const labelOf = new Map(labels.map((x) => [map.homes[x.team], x]));
    for (const i of order) {
      // 판 밖: 폭풍우 너머 섬·대륙. 교사 화면 진행 중(seen)에는 섬처럼 보여 헷갈리니 폭풍 바다만
      if (typeof i === "object") { frag.append(edgeCell(i, seen ? 0 : edgeLand(map, i))); continue; }
      const t = st[i];
      const homeOf = map.homes.indexOf(i);
      const kind = map.k[i] === HOME && homeOf >= teams ? SEA : map.k[i];   // 아무도 쓰지 않는 항구(개인 경기 남는 자리)은 바다로
      const known = student ? view.known[i] === 1 : !seen || seen[i] === 1;
      const act = acts?.[i];
      const frontier = student && !known && act.kind === "fog";
      if (student && !known && !frontier) {
        // 먼 안개(아직 갈 수 없는 곳): 조금 흐린 구름(누르면 "너무 멀어요", 망원경으로는 볼 수 있음)
        const { x, y } = pos[i], top = y - 10;
        frag.append(el("g", { class: "isl-cell isl-cell--far", "data-i": i, "aria-hidden": "true" },
          el("polygon", { class: "isl-side-a--fog", points: quad(vtx(x, top, 1), vtx(x, top, 2), 18) }),
          el("polygon", { class: "isl-side-b--fog", points: quad(vtx(x, top, 2), vtx(x, top, 3), 18) }),
          el("polygon", { class: "isl-top isl-top--fog", points: hexPts(x, top) }),
          use((i * 7) % 3 === 0 ? "fogA" : "fogB", x, top)));
        continue;
      }
      shown.push(i);
      const land = kind === LAND || kind === HOME, h = map.h[i] || 0;
      const fog = !known;
      const e = fog ? 10 : kind === HOME ? 16 : kind === LAND ? [0, 16, 28, 42][h] : 0;
      const { x, y } = pos[i], top = y - e, d = e + 8;
      const tone = fog ? "fog" : land ? "land" : "sea";
      const owner = kind === HOME ? homeOf : t.o;
      const gEl = el("g", { class: `isl-cell${land && !fog ? " isl-cell--land" : ""} ${owner >= 0 && !fog ? teamClass(owner) : ""}`, "data-i": i, tabindex: student && act.kind !== "none" ? 0 : -1, role: "button", "aria-label": cellLabel(map, i, t, act, fog) });
      if (land && !fog) {   // 얕은 바다: 섬 밑동 둘레의 밝은 물빛 + 흰 포말
        const base = hexArr(x, top + d);
        gEl.append(el("polygon", { class: "isl-shallow", points: scalePts(base, x, top + d, 1.28) }),
          el("polygon", { class: "isl-shore", points: scalePts(base, x, top + d, 1.12) }));
      }
      gEl.append(
        el("polygon", { class: `isl-side-a--${tone}`, points: quad(vtx(x, top, 1), vtx(x, top, 2), d) }),
        ...(land && !fog ? strata(vtx(x, top, 1), vtx(x, top, 2), d) : []),
        el("polygon", { class: `isl-side-b--${tone}`, points: quad(vtx(x, top, 2), vtx(x, top, 3), d) }),
        ...(land && !fog ? strata(vtx(x, top, 2), vtx(x, top, 3), d) : []),
        el("polygon", { class: `isl-top isl-top--${fog ? "fog" : land ? "land" : student && t.rt.includes(team) ? "route" : !student && t.rt.length ? "route" : "sea"}${land && !fog && owner >= 0 ? " is-owned" : ""}`, points: hexPts(x, top) }));
      if (fog) gEl.append(use((i * 7) % 3 === 0 ? "fogA" : "fogB", x, top));
      else if (land) {
        gEl.append(el("polygon", { class: `isl-inner--${kind === HOME ? 1 : h}`, points: hexPts(x, top, 0.86) }));   // 풀밭은 넓게, 모래는 가장자리 해변만
        if (kind === HOME || h <= 2) gEl.append(...tufts(x, top, i));
        if (kind === LAND && owner >= 0) gEl.append(el("polygon", { class: "isl-own", points: hexPts(x, top, 0.94) }));   // 차지한 땅: 모둠 색 반투명
        if (kind === HOME) gEl.append(use("home", x, top));
        else {
          const isl = map.islands[map.i[i]];
          gEl.append(use(decoOf(map, i, h, isl), x, top));
          if (t.o >= 0) gEl.append(use(flagOf(map, i, t), x - (h >= 2 ? 14 : 0), top + 2));   // 깃발 높이 = 지키는 힘
          if (t.g > now) gEl.append(use("shield", x + 14, top + 6, { class: "isl-guard" }));
        }
      } else {
        if (kind === VORTEX) gEl.append(use("vortex", x, top));
        else if (!boxSet.has(i)) { const d = seaDeco(map, i, t.rt.length > 0); if (d) gEl.append(use(d, x, top)); }   // 바다 곳곳 파도·반짝임·물고기
        if (boxSet.has(i)) gEl.append(use("box", x, top));   // 유리병 편지: 항로를 그으면 아이템
        if ((student && t.rt.includes(team)) || (!student && t.rt.length)) gEl.append(use("route", x, top));
      }
      if (student && act.kind !== "none" && i !== picked) gEl.append(el("polygon", { class: "isl-reach", points: hexPts(x, top, 0.84) }));
      if (i === picked) gEl.append(el("polygon", { class: "isl-picked", points: hexPts(x, top, 0.9) }));
      // 모은 정답: 우리 모둠(진한 동그라미, 오른쪽) + 같은 섬 칸을 노리는 다른 모둠(그 모둠 색, 왼쪽으로)
      if (i !== picked) {
        if (student && (act.kind === "flag" || act.kind === "capture" || act.kind === "fog") && act.have > 0) gEl.append(prog(act.have, x + 18, top - 14));
        if (land && !fog && kind === LAND) rivalsOf(t, team).slice(0, 3).forEach(([rt, n], j) => gEl.append(prog(n, x - 18 - j * 26, top - 14, rt)));
      }
      const lab = labelOf.get(i);
      if (lab) tagLayer.push(tag(lab.text, x, top + S * K * 0.72, lab.team, lab.me));
      if (i === ship && student) shipLayer.push(boat(x + S * 0.5, top - 6, team, shipTag));   // 내 배: 내가 마지막으로 간 칸(처음엔 항구), 돛대 위에 "★ 나"
      // 이름표(항구 땅 앞쪽 리본)와 배는 맨 위 층(다른 칸에 가려지지 않게)
      frag.append(gEl);
    }
    frag.append(...shipLayer, ...tagLayer);
    svg.replaceChildren(defs, frag);
    if (picked >= 0 && acts) {
      const rv = map.k[picked] === LAND && view.known[picked] ? rivalsOf(st[picked], team) : [];
      svg.append(bubble(pos[picked].x, pos[picked].y - elev(map, picked, student && !view.known[picked]), acts[picked], rv, nameOf, teams));
    }
    fit(focusAll || !student ? [...Array(n).keys()] : shown, pos, zoom);
    return { actions: acts };
  }

  const elev = (map, i, fog) => (fog ? 10 : map.k[i] === HOME && map.homes.indexOf(i) < (lastTeams ?? map.homes.length) ? 16 : map.k[i] === LAND ? [0, 16, 28, 42][map.h[i]] : 0);

  function txt(s, x, y, size) {
    const t = el("text", { x: f(x), y: f(y), "text-anchor": "middle", "font-size": size });
    t.textContent = s;
    return t;
  }
  /** 모둠 이름표(리본 띠): (x, y) 가 띠 가운데. 항구 땅 앞쪽 가장자리에 붙는다 */
  function tag(text, x, y, team, me = false) {
    const w = Math.max(44, text.length * 13 + 16), hh = 22, t = y - hh / 2, b = y + hh / 2;
    const tail = (s) => { const o = x + s * (w / 2 - 5), e = x + s * (w / 2 + 10), m = x + s * (w / 2 + 4);
      return `${f(o)},${f(t + 5)} ${f(e)},${f(t + 5)} ${f(m)},${f(y + 2.5)} ${f(e)},${f(b + 5)} ${f(o)},${f(b + 5)}`; };
    return el("g", { class: `isl-tag${me ? " isl-tag--me" : ""} ${teamClass(team)}`, "aria-hidden": "true" },
      el("polygon", { class: "isl-tag__tail", points: tail(-1) }), el("polygon", { class: "isl-tag__tail", points: tail(1) }),
      el("rect", { x: f(x - w / 2), y: f(t), width: f(w), height: hh, rx: 4 }), txt(text, x, y + 5, 13.5));
  }
  /** 내 배(학생 화면): 내 색 돛을 단 작은 배, (x, y) 가 배 바닥 가운데. 살짝 흔들림(움직임 줄이기 설정이면 멈춤) */
  function boat(x, y, team, label = "") {
    const P = (pts) => pts.map(([a, b]) => `${f(x + a)},${f(y + b)}`).join(" ");
    return el("g", { class: `isl-boat ${teamClass(team)}`, "aria-hidden": "true" },
      el("g", { class: "isl-boat__rock" },
        el("ellipse", { class: "isl-boat__wake", cx: f(x), cy: f(y + 3), rx: 22, ry: 5 }),
        el("polygon", { class: "isl-boat__hull", points: P([[-20, -8], [20, -8], [13, 3], [-13, 3]]) }),
        el("rect", { class: "isl-boat__mast", x: f(x - 1.5), y: f(y - 40), width: 3, height: 33 }),
        el("polygon", { class: "isl-boat__sail", points: P([[1.5, -39], [1.5, -12], [19, -14]]) }),
        el("polygon", { class: "isl-boat__sail isl-boat__sail--b", points: P([[-1.5, -35], [-1.5, -12], [-15, -13]]) }),
        el("polygon", { class: "isl-boat__flag", points: P([[1.5, -40], [12, -44], [1.5, -48]]) })),
      ...(label ? [tag(label, x, y - 62, team, true)] : []));
  }
  function prog(n, x, y, rival = null) {
    return el("g", { class: `isl-prog${rival === null ? "" : ` isl-prog--rival ${teamClass(rival)}`}`, "aria-hidden": "true" },
      el("circle", { cx: f(x), cy: f(y), r: 13 }), txt(`${n}`, x, y + 5, 14));
  }
  function bubble(x, top, act, rivals = [], nameOf = (t) => `${t + 1}모둠`, teams = 4) {
    const g = el("g", { class: "isl-bubble", "aria-hidden": "true" });
    if (act.kind === "none" && !rivals.length) return g;
    const mine = act.kind === "none" ? "" : act.kind === "light" ? `깃발 높이 ${act.have} / ${act.cost}` : `${rivals.length ? "우리 " : ""}${act.have} / ${act.cost}`;
    if (!rivals.length) {   // 혼자 노리는 칸: 말풍선 하나
      const w = Math.max(70, mine.length * 13 + 26) + 44;   // 양쪽에 작은 깃발 자리
      const flag = (fx) => el("path", { class: "isl-bubble__flag", d: `M${f(fx)} ${f(top - 57)} v19 M${f(fx)} ${f(top - 57)} l11 4 -11 4z` });
      g.append(el("rect", { x: f(x - w / 2), y: f(top - 66), width: f(w), height: 36, rx: 18 }), flag(x - w / 2 + 12), flag(x + w / 2 - 22),
        el("polygon", { points: `${f(x - 8)},${f(top - 31)} ${f(x + 8)},${f(top - 31)} ${f(x)},${f(top - 21)}` }),
        txt(mine, x, top - 42, 19));
      return g;
    }
    // 같이 노리는 모둠이 있으면: 우리 + 다른 모둠 이름표를 바둑판처럼(4모둠 = 2×2, 6모둠 = 3×2). 이름표는 모둠 이름만("구름 2")
    const chips = [...(mine ? [{ text: mine, team: null }] : []),
      ...rivals.slice(0, 5).map(([t, n]) => ({ text: `${nameOf(t).replace(/ 모둠$/, "")} ${n}`, team: t }))];
    const cols = Math.min(chips.length, Math.max(1, Math.min(3, Math.ceil(teams / 2))));
    const rows = Math.ceil(chips.length / cols);
    const cw = Math.max(64, ...chips.map((c) => c.text.length * 13 + 24)), ch = 32, gap = 6;
    const bottom = top - 31;
    const y0 = bottom - rows * ch - (rows - 1) * gap;
    g.append(el("polygon", { points: `${f(x - 8)},${f(bottom - 1)} ${f(x + 8)},${f(bottom - 1)} ${f(x)},${f(top - 21)}` }));
    chips.forEach((c, k) => {
      const r = Math.floor(k / cols), inRow = Math.min(cols, chips.length - r * cols);
      const rw = inRow * cw + (inRow - 1) * gap;   // 마지막 줄이 덜 차면 가운데로
      const cx = x - rw / 2 + (k % cols) * (cw + gap) + cw / 2, cy = y0 + r * (ch + gap);
      const box = el("rect", { x: f(cx - cw / 2), y: f(cy), width: f(cw), height: ch, rx: 16 });
      g.append(c.team === null ? el("g", {}, box, txt(c.text, cx, cy + 22, 17)) : el("g", { class: `isl-tag ${teamClass(c.team)}` }, box, txt(c.text, cx, cy + 22, 16)));
    });
    return g;
  }

  /** 판 밖 칸 하나: 땅이면 섬처럼, 아니면 바다. 위에 흐린 폭풍 구름(폭풍우 때문에 갈 수 없는 곳) */
  function edgeCell(c, h) {
    const e = h ? [0, 16, 28, 42][h] : 0, top = c.y - e, d = e + 8, tone = h ? "land" : "sea";
    const n = hash(c.q * 7919 + c.r * 104729);
    const gEl = el("g", { class: `isl-edge${h ? " isl-edge--land" : ""}`, "aria-hidden": "true" },
      el("polygon", { class: `isl-side-a--${tone}`, points: quad(vtx(c.x, top, 1), vtx(c.x, top, 2), d) }),
      el("polygon", { class: `isl-side-b--${tone}`, points: quad(vtx(c.x, top, 2), vtx(c.x, top, 3), d) }),
      el("polygon", { class: `isl-top isl-top--${tone}`, points: hexPts(c.x, top) }));
    if (h) {
      gEl.append(el("polygon", { class: `isl-inner--${h}`, points: hexPts(c.x, top, 0.86) }), ...(h <= 2 ? tufts(c.x, top, n) : []),
        use(h >= 3 ? "mount" : h === 2 ? HIGH[n % HIGH.length] : LOW_MANY[n % LOW_MANY.length], c.x, top));
    } else if (n % 3 === 0) gEl.append(use(n % 2 ? "waveA" : "waveB", c.x, top));
    gEl.append(el("polygon", { class: "isl-storm", points: hexPts(c.x, top, 1.02) }));   // 폭풍 그늘
    if (n % 8 === 0) gEl.append(use(n % 5 === 0 ? "stormB" : "stormA", c.x, top));        // 먹구름·빗줄기
    return gEl;
  }

  function fit(ids, pos, zoom = 1) {
    if (!ids.length) return;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of ids) { const p = pos[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const padX = W * 0.8, padTop = S * 2.2, padBot = S * 1.1;
    let vx = x0 - padX, vy = y0 - padTop, vw = x1 - x0 + padX * 2, vh = y1 - y0 + padTop + padBot;
    if (zoom > 1) {   // 가운데는 그대로, 더 멀리서 보기
      const z = Math.min(zoom, 3);
      vx -= (vw * (z - 1)) / 2; vy -= (vh * (z - 1)) / 2; vw *= z; vh *= z;
    }
    svg.setAttribute("viewBox", `${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}`);
  }

  return { draw, destroy: () => svg.remove() };
}

function cellLabel(map, i, t, act, fog) {
  if (fog) return "안개";
  const k = map.k[i];
  const name = k === HOME ? "항구" : k === SEA ? "바다" : k === VORTEX ? "소용돌이" : map.islands[map.i[i]]?.name || "섬";
  return act && act.kind !== "none" ? `${name} 도전` : name;
}
