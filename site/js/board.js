// 섬피스 바다모험 판 그리기(SVG, 밝은 만화 바다). 육각 칸을 비스듬히 눌러 입체처럼 보이게 하고, 섬은 높이만큼 솟게 그린다.
//   const b = createBoard({ host, onPick });   b.draw({ map, st, team, view, picked, mode, labels });   b.destroy()
//   st    : 칸 상태 목록(rules.js 의 { o, l, g, p, rt, sn })
//   team  : 학생 화면이면 우리 팀 번호(안개·도전 칸을 우리 팀 눈으로), 교사 화면이면 null(안개 없이 전체)
//   labels: 항구 이름표 [{ team, text }] (교사 화면: "1모둠", "7번")
// 그림(나무·깃발 등)은 img/art.svg 의 symbol, 색은 css/islands-art.css. 글자는 모두 textContent 로 넣는다.
import { HOME, LAND, SEA, VORTEX, actionFor, grid, teamView } from "./rules.js";

const NS = "http://www.w3.org/2000/svg";
const ART = new URL("../img/art.svg", import.meta.url).href;
const S = 36, K = 0.62, W = Math.sqrt(3) * S;
const ANG = [-30, 30, 90, 150, 210, 270].map((d) => (d * Math.PI) / 180);
const TEAM_COLORS = 8;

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
const use = (id, cx, top, extra = {}) => el("use", { href: `${ART}#${id}`, x: f(cx - 40), y: f(top - 60), width: 80, height: 80, ...extra });
export const teamClass = (t) => `isl-t${((t % TEAM_COLORS) + TEAM_COLORS) % TEAM_COLORS}`;

export function createBoard({ host, onPick, label = "섬 개척 바다" }) {
  const svg = el("svg", { class: "isl-board", role: "group", "aria-label": label, preserveAspectRatio: "xMidYMid meet" });
  host.replaceChildren(svg);
  let lastKey = "", geo = null, lastTeams = null;

  function geometry(R) {
    if (geo && geo.R === R) return geo;
    const g = grid(R);
    const pos = g.cells.map(({ q, r }) => ({ x: W * (q + r / 2), y: S * 1.5 * r * K }));
    const order = g.cells.map((_, i) => i).sort((a, b) => g.cells[a].r - g.cells[b].r || g.cells[a].q - g.cells[b].q);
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
   * opts: { map, st, team (null = 교사), picked, labels, now, focusAll }
   * 돌려주는 값: { actions: 칸마다 할 수 있는 일(학생 화면) }
   */
  function draw({ map, st, team = null, picked = -1, labels = [], now = Date.now(), focusAll = false, teams = map.homes.length }) {
    const { g, pos, order } = geometry(map.R);
    const n = g.cells.length;
    const student = team !== null && team !== undefined;
    const view = student ? teamView(map, st, team) : null;
    const acts = student ? st.map((_, i) => actionFor(map, st, team, i, now, view)) : null;
    const key = JSON.stringify([map.seed, map.R, team, picked, labels, teams, st.map((t) => [t.o, t.l, t.g > now, t.p[team] || 0, t.rt.length, t.rt.includes(team), t.sn.includes(team)]), acts?.map((a) => a.kind)]);
    if (key === lastKey) return { actions: acts };
    lastKey = key;
    lastTeams = teams;

    const frag = document.createDocumentFragment();
    const shown = [];
    const labelOf = new Map(labels.map((x) => [map.homes[x.team], x]));
    for (const i of order) {
      const t = st[i];
      const homeOf = map.homes.indexOf(i);
      const kind = map.k[i] === HOME && homeOf >= teams ? SEA : map.k[i];   // 아무도 쓰지 않는 항구(개인 경기 남는 자리)은 바다로
      const known = !student || view.known[i] === 1;
      const act = acts?.[i];
      const frontier = student && !known && act.kind === "fog";
      if (student && !known && !frontier) {
        // 먼 안개: 판 둘레를 채우는 구름만(누를 수 없음)
        const { x, y } = pos[i], top = y - 10;
        frag.append(el("g", { "aria-hidden": "true" },
          el("polygon", { class: "isl-side-a--fog", points: quad(vtx(x, top, 1), vtx(x, top, 2), 18) }),
          el("polygon", { class: "isl-side-b--fog", points: quad(vtx(x, top, 2), vtx(x, top, 3), 18) }),
          el("polygon", { class: "isl-top isl-top--fog", points: hexPts(x, top) }),
          use((i * 7) % 3 === 0 ? "fogA" : "fogB", x, top)));
        continue;
      }
      shown.push(i);
      const land = kind === LAND || kind === HOME, h = map.h[i] || 0;
      const fog = student && !known;
      const e = fog ? 10 : kind === HOME ? 16 : kind === LAND ? [0, 16, 28, 42][h] : 0;
      const { x, y } = pos[i], top = y - e, d = e + 8;
      const tone = fog ? "fog" : land ? "land" : "sea";
      const owner = kind === HOME ? homeOf : t.o;
      const gEl = el("g", { class: `isl-cell ${owner >= 0 && !fog ? teamClass(owner) : ""}`, "data-i": i, tabindex: student && act.kind !== "none" ? 0 : -1, role: "button", "aria-label": cellLabel(map, i, t, act, fog) });
      gEl.append(
        el("polygon", { class: `isl-side-a--${tone}`, points: quad(vtx(x, top, 1), vtx(x, top, 2), d) }),
        el("polygon", { class: `isl-side-b--${tone}`, points: quad(vtx(x, top, 2), vtx(x, top, 3), d) }),
        el("polygon", { class: `isl-top isl-top--${fog ? "fog" : land ? "land" : student && t.rt.includes(team) ? "route" : !student && t.rt.length ? "route" : "sea"}${land && !fog && owner >= 0 ? " is-owned" : ""}`, points: hexPts(x, top) }));
      if (fog) gEl.append(use((i * 7) % 3 === 0 ? "fogA" : "fogB", x, top));
      else if (land) {
        gEl.append(el("polygon", { class: `isl-inner--${kind === HOME ? 1 : h}`, points: hexPts(x, top, 0.74) }));
        if (kind === HOME) gEl.append(use("home", x, top));
        else {
          const isl = map.islands[map.i[i]];
          gEl.append(use(h >= 3 ? "mount" : h === 2 ? "hill" : isl?.size === 1 ? (i % 2 ? "palm" : "tree") : "shore", x, top));
          if (t.o >= 0) gEl.append(use("flag", x - (h >= 2 ? 14 : 0), top + 2));
          if (t.g > now) gEl.append(use("shield", x + 14, top + 6, { class: "isl-guard" }));
        }
      } else {
        if (kind === VORTEX) gEl.append(use("vortex", x, top));
        if ((student && t.rt.includes(team)) || (!student && t.rt.length)) gEl.append(use("route", x, top));
      }
      if (student && act.kind !== "none" && i !== picked) gEl.append(el("polygon", { class: "isl-reach", points: hexPts(x, top, 0.84) }));
      if (i === picked) gEl.append(el("polygon", { class: "isl-picked", points: hexPts(x, top, 0.9) }));
      // 우리가 모은 정답(학생 화면): 작은 숫자
      if (student && i !== picked && (act.kind === "flag" || act.kind === "capture" || act.kind === "fog") && act.have > 0) {
        gEl.append(el("g", { class: "isl-prog", "aria-hidden": "true" }, el("circle", { cx: f(x + 18), cy: f(top - 14), r: 13 }),
          txt(`${act.have}`, x + 18, top - 9, 14)));
      }
      const lab = labelOf.get(i);
      if (lab) gEl.append(tag(lab.text, x, top + 22, lab.team));
      frag.append(gEl);
    }
    svg.replaceChildren(frag);
    if (picked >= 0 && acts) svg.append(bubble(pos[picked].x, pos[picked].y - elev(map, picked, student && !view.known[picked]), acts[picked]));
    fit(focusAll || !student ? [...Array(n).keys()] : shown, pos);
    return { actions: acts };
  }

  const elev = (map, i, fog) => (fog ? 10 : map.k[i] === HOME && map.homes.indexOf(i) < (lastTeams ?? map.homes.length) ? 16 : map.k[i] === LAND ? [0, 16, 28, 42][map.h[i]] : 0);

  function txt(s, x, y, size) {
    const t = el("text", { x: f(x), y: f(y), "text-anchor": "middle", "font-size": size });
    t.textContent = s;
    return t;
  }
  function tag(text, x, y, team) {
    const w = Math.max(44, text.length * 15 + 16);
    return el("g", { class: `isl-tag ${teamClass(team)}`, "aria-hidden": "true" },
      el("rect", { x: f(x - w / 2), y: f(y - 14), width: f(w), height: 26, rx: 13 }), txt(text, x, y + 5, 15));
  }
  function bubble(x, top, act) {
    const s = act.kind === "none" ? "" : act.kind === "light" ? `불빛 ${act.have} / ${act.cost}` : `${act.have} / ${act.cost}`;
    if (!s) return el("g");
    const w = Math.max(70, s.length * 13 + 26);
    return el("g", { class: "isl-bubble", "aria-hidden": "true" },
      el("rect", { x: f(x - w / 2), y: f(top - 66), width: f(w), height: 36, rx: 18 }),
      el("polygon", { points: `${f(x - 8)},${f(top - 31)} ${f(x + 8)},${f(top - 31)} ${f(x)},${f(top - 21)}` }),
      txt(s, x, top - 42, 19));
  }

  function fit(ids, pos) {
    if (!ids.length) return;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of ids) { const p = pos[i]; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const padX = W * 0.8, padTop = S * 2.2, padBot = S * 1.1;
    svg.setAttribute("viewBox", `${f(x0 - padX)} ${f(y0 - padTop)} ${f(x1 - x0 + padX * 2)} ${f(y1 - y0 + padTop + padBot)}`);
  }

  return { draw, destroy: () => svg.remove() };
}

function cellLabel(map, i, t, act, fog) {
  if (fog) return "안개";
  const k = map.k[i];
  const name = k === HOME ? "항구" : k === SEA ? "바다" : k === VORTEX ? "소용돌이" : map.islands[map.i[i]]?.name || "섬";
  return act && act.kind !== "none" ? `${name} 도전` : name;
}
