// 섬피스 바다모험 판 규칙(순수 함수: 화면·서버가 함께 씀). 서버 쪽 사본: supabase/functions/islands-student/rules.js
// 판은 육각 칸으로 된 바다(중심에서 반지름 R 안). 칸 번호(idx)는 grid(R).cells 의 순서.
//
// 정답 하나가 하는 일(학생이 누른 칸에 따라):
//   안개 걷기(fog)   아직 모르는 칸(보이는 곳과 맞닿음)  정답 2개 → 그 칸과 둘레가 보임
//   항로 긋기(route) 바다 칸(우리 땅·항로와 맞닿음)      정답 1개(소용돌이 4개) → 우리 항로. 항로는 빼앗기지 않음
//   깃발(flag)       빈 섬 칸(우리 땅·항로와 맞닿음)     작은 섬 3 · 바닷가 4 · 언덕 8 · 산꼭대기 12 → 우리 칸
//   빼앗기(capture)  다른 팀 칸(우리 땅·항로와 맞닿음)   그 칸의 깃발 높이만큼 → 우리 칸(깃발 높이는 처음 값, 잠깐 보호)
//   깃발 올리기(light) 우리 칸                            깃발 높이 +1 (최대 = 처음 값 × 3)
// 점수: 우리 칸 높이의 합(작은 섬·바닷가 1, 언덕 2, 산꼭대기 3). 2칸 이상 섬을 모두 가지면 그 섬 점수 2배(섬 주인).
// 항구(모항, 코드 이름 home)는 빼앗을 수 없다. 틀려도 아무것도 줄지 않는다.

export const SEA = 0, LAND = 1, VORTEX = 2, HOME = 3;
export const FOG_COST = 2, ROUTE_COST = 1, VORTEX_COST = 4;
export const GUARD_MS = 30_000;          // 새로 얻은 칸은 30초 동안 빼앗기지 않음
export const LIGHT_TIMES = 3;            // 최대 깃발 높이 = 처음 값 × 3 (코드 이름 light·l 은 그대로)
export const HOME_VIEW = 2;              // 항구 둘레 처음부터 보이는 거리
export const MAX_TEAMS = 36;

const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
/** 판 가운데에서 본 방향(항구를 고리 둘레에 고르게 세울 때) */
const angle = ({ q, r }) => Math.atan2(r * Math.sqrt(3) / 2, q + r / 2);

/** 반지름 R 육각 판의 칸 목록·이웃 */
export function grid(R) {
  const cells = [], at = new Map();
  for (let r = -R; r <= R; r++) {
    for (let q = Math.max(-R, -r - R); q <= Math.min(R, -r + R); q++) { at.set(q + "," + r, cells.length); cells.push({ q, r }); }
  }
  const nb = cells.map(({ q, r }) => DIRS.map(([dq, dr]) => at.get((q + dq) + "," + (r + dr))).filter((i) => i !== undefined));
  const dist = (a, b) => { const A = cells[a], B = cells[b]; return (Math.abs(A.q - B.q) + Math.abs(A.r - B.r) + Math.abs(A.q + A.r - B.q - B.r)) / 2; };
  const ring0 = (i) => (Math.abs(cells[i].q) + Math.abs(cells[i].r) + Math.abs(cells[i].q + cells[i].r)) / 2;
  return { R, cells, at, nb, dist, ring0 };
}

/** 팀 수에 맞는 판 크기 */
export function radiusFor(teams, solo) {
  const need = teams * (solo ? 8 : 12) + 19;
  let R = 4;
  while (3 * R * (R + 1) + 1 < need && R < 10) R++;
  return R;
}

/** 지도 크기 고르기(차례 경기): more = 기본 반지름에서 더하거나 뺄 칸(-1 작게 … +2 아주 넓게), 4~10 사이 */
export const mapRadius = (teams, solo, more = 0) => Math.max(4, Math.min(10, radiusFor(teams, solo) + (Number.isInteger(more) ? more : 0)));
/** 반지름 R 인 지도의 칸 수 */
export const cellCount = (R) => 3 * R * (R + 1) + 1;

/** 같은 씨앗이면 늘 같은 수(mulberry32) */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const NAMES = ["고래섬", "진주섬", "산호섬", "별섬", "달섬", "소라섬", "바람섬", "구름섬", "해님섬", "무지개섬", "거북섬", "갈매기섬",
  "조개섬", "돌고래섬", "해초섬", "파도섬", "모래섬", "보물섬", "등불섬", "솔방울섬", "꽃게섬", "물개섬", "은하섬", "노을섬",
  "새벽섬", "안개섬", "바위섬", "동백섬", "수박섬", "감귤섬", "오리섬", "펭귄섬", "해마섬", "불가사리섬", "문어섬", "참새섬"];

/**
 * 항구마다 가까운 섬 칸(거리 4 안) 수의 차이: 작을수록 공평한 판. teamsInPlay = 지금 쓰는 팀 번호들
 */
export function homeSpread(map, teamsInPlay) {
  const g = grid(map.R);
  const counts = teamsInPlay.map((t) => { const x = map.homes[t]; return x === undefined ? 0 : map.k.reduce((n, kind, i) => n + (kind === LAND && g.dist(i, x) <= 4 ? 1 : 0), 0); });
  return counts.length ? Math.max(...counts) - Math.min(...counts) : 0;
}
/** 여러 번 만들어 보고 항구마다 가까운 섬이 가장 고른 판을 고름(같은 seed 면 같은 판) */
export function fairMap(opts, teamsInPlay, tries = 24) {
  let best = null, bestScore = Infinity;
  for (let k = 0; k < tries; k++) {
    const m = generateMap({ ...opts, seed: (opts.seed + k * 7919) % 2 ** 31 });
    const sc = homeSpread(m, teamsInPlay);
    if (sc < bestScore) { best = m; bestScore = sc; }
    if (sc <= 1) break;
  }
  return best;
}

/**
 * 새 판 만들기. teams = 팀(항구) 수. 돌려주는 값은 DB(islands_matches.map)에 그대로 저장한다.
 * { v:1, R, seed, k:[칸 종류], h:[높이 0~3], i:[섬 번호 또는 -1], islands:[{ name, size, tiles }], homes:[칸 번호] }
 */
export function generateMap({ teams, solo = false, seed = 1, grow: more = 0, used = null }) {
  teams = Math.max(1, Math.min(MAX_TEAMS, teams | 0));
  const R = mapRadius(teams, solo, more), g = grid(R), n = g.cells.length, rnd = rng(seed);
  const k = new Array(n).fill(SEA), h = new Array(n).fill(0), isl = new Array(n).fill(-1);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // 1) 항구(코드 이름 home): 모든 팀이 가장자리 한 칸 안쪽 고리(R-1)에 고르게 둘러서요. 고리에 다 못 서면(개인 경기 큰 반) 두 칸 안쪽 고리에 이어서
  const homes = [];
  let left = teams;
  for (let rr = R - 1; rr >= 2 && left > 0; rr -= 2) {
    const ring = [...Array(n).keys()].filter((i) => g.ring0(i) === rr).sort((x, y) => angle(g.cells[x]) - angle(g.cells[y]));
    const take = Math.min(left, Math.floor(ring.length / 2));   // 고리 칸 수의 절반까지: 항구끼리 붙지 않게
    const step = ring.length / take, off = Math.floor(rnd() * ring.length);
    for (let t = 0; t < take; t++) homes.push(ring[(off + Math.round(t * step)) % ring.length]);
    left -= take;
  }
  // 개인 경기: 지금 들어온 학생(used = 팀 번호들)의 항구를 먼저 고르게 벌려 놓고, 늦게 오는 학생 몫(남는 항구)은 그 사이에(2026-12-19, 한쪽에 몰리지 않게)
  if (Array.isArray(used) && used.length && used.length < homes.length) {
    const T = homes.length, u = [...new Set(used.filter((t) => Number.isInteger(t) && t >= 0 && t < T))].sort((a, b) => a - b);
    const pick = new Set(u.map((_, j) => Math.round((j * T) / u.length) % T));
    const slots = [...pick], rest = homes.map((_, i) => i).filter((i) => !pick.has(i));
    const old = homes.slice(), next = new Array(T);
    u.forEach((t, j) => { next[t] = old[slots[j]]; });
    for (let t = 0; t < T; t++) if (next[t] === undefined) next[t] = old[rest.shift()];
    homes.splice(0, T, ...next);
  }
  const harbor = new Set();   // 항구 바로 둘레는 늘 바다(항로가 나갈 길)
  homes.forEach((x) => { k[x] = HOME; g.nb[x].forEach((y) => harbor.add(y)); });

  // 섬 칸 둘레는 한 칸 바다를 두어 섬끼리 붙지 않게
  const free = (i, id) => k[i] === SEA && !harbor.has(i) && g.nb[i].every((y) => k[y] !== HOME && (isl[y] === -1 || isl[y] === id));
  const islands = [];
  const names = shuffle(NAMES.slice());
  function grow(start, size, peakAtStart = false) {
    const id = islands.length, tiles = [start];
    k[start] = LAND; isl[start] = id;
    while (tiles.length < size) {
      const edge = shuffle(tiles.flatMap((t) => g.nb[t]).filter((y) => free(y, id)));
      if (!edge.length) break;
      k[edge[0]] = LAND; isl[edge[0]] = id; tiles.push(edge[0]);
    }
    // 높이: 1칸 = 낮음, 2~3칸 = 이웃이 가장 많은 칸이 언덕, 4칸 이상 = 가운데 산꼭대기와 그 둘레 언덕
    const inner = (t) => g.nb[t].filter((y) => isl[y] === id).length;
    tiles.forEach((t) => { h[t] = 1; });
    if (tiles.length >= 2) {
      const top = peakAtStart ? start : tiles.slice().sort((a, b) => inner(b) - inner(a))[0];
      if (tiles.length >= 4) { h[top] = 3; g.nb[top].forEach((y) => { if (isl[y] === id) h[y] = 2; }); }
      else h[top] = 2;
    }
    islands.push({ name: names[id] || `섬 ${id + 1}`, size: tiles.length, tiles });
  }

  // 2) 판 가운데에 가장 큰 섬(가운데 산꼭대기): 모두가 노리는 섬. 다른 섬은 이보다 작게
  const center = g.at.get("0,0");
  const bigSize = R >= 6 ? 9 : R >= 5 ? 8 : 7;
  if (free(center, -2)) grow(center, bigSize, true);
  // 3) 항구마다 가까운 작은 섬 하나(거리 2~3)는 꼭: 처음 깃발을 금방 꽂게
  for (const x of homes) {
    const near = shuffle([...Array(n).keys()].filter((i) => { const d = g.dist(i, x); return d >= 2 && d <= 3 && free(i, -2); }));
    if (near.length) grow(near[0], 1);
  }
  // 4) 나머지 섬: 땅이 판의 약 28%가 될 때까지(작은 섬 50% · 중간 섬 30% · 넓은 섬 20%, 넓은 섬도 가운데 섬보다 작게)
  const landGoal = Math.round(n * 0.28);
  for (let tries = 0; tries < n * 4 && k.filter((x) => x === LAND).length < landGoal; tries++) {
    const i = Math.floor(rnd() * n);
    if (!free(i, -2)) continue;
    const roll = rnd();
    grow(i, roll < 0.5 ? 1 : roll < 0.8 ? 2 + Math.floor(rnd() * 2) : 4 + Math.floor(rnd() * Math.min(3, bigSize - 5)));
  }
  // 5) 소용돌이: 항구에서 3칸 이상 떨어진 바다 약 6%
  for (let i = 0; i < n; i++) {
    if (k[i] === SEA && !harbor.has(i) && homes.every((x) => g.dist(i, x) >= 3) && rnd() < 0.06) k[i] = VORTEX;
  }
  return { v: 1, R, seed, k, h, i: isl, islands, homes };
}

// ── 칸 상태 ──
// 칸마다: { o: 주인 팀(-1 없음), l: 깃발 높이(지키는 힘), g: 보호 끝(ms), p: { 팀: 모은 정답 }, rt: [항로 팀], sn: [안개 걷은 팀] }
export const emptyTile = () => ({ o: -1, l: 0, g: 0, p: {}, rt: [], sn: [] });

/** 섬 칸의 처음 값(깃발에 드는 정답 = 빼앗긴 뒤 처음 깃발 높이) */
export function baseCost(map, idx) {
  const hh = map.h[idx];
  if (hh >= 3) return 12;
  if (hh === 2) return 8;
  return map.islands[map.i[idx]]?.size === 1 ? 3 : 4;
}
export const lightCap = (map, idx) => baseCost(map, idx) * LIGHT_TIMES;

/** 팀이 보는 판: known(보이는 칸), reach(맞닿아 도전할 수 있는 칸) */
export function teamView(map, st, team) {
  const g = grid(map.R), n = g.cells.length;
  const known = new Uint8Array(n), base = new Uint8Array(n), reach = new Uint8Array(n);
  const home = map.homes[team];
  for (let i = 0; i < n; i++) {
    const t = st[i];
    const mine = i === home || t.o === team || t.rt.includes(team);
    if (mine) base[i] = 1;
    if (mine || t.sn.includes(team)) { known[i] = 1; g.nb[i].forEach((y) => { known[y] = 1; }); }
    if (home !== undefined && g.dist(i, home) <= HOME_VIEW) known[i] = 1;
  }
  for (let i = 0; i < n; i++) if (base[i]) g.nb[i].forEach((y) => { reach[y] = 1; });
  return { known, reach, base, g };
}

/** 아이템 "한 칸 더"(차례 경기): 도전할 수 있는 칸을 한 고리 더 넓힌 view */
export function widenReach(view) {
  const reach = view.reach.slice();
  view.reach.forEach((v, i) => { if (v) view.g.nb[i].forEach((y) => { reach[y] = 1; }); });
  return { ...view, reach };
}

/**
 * 팀이 이 칸을 누르면 할 수 있는 일. view 는 teamView 결과(여러 번 부를 때 한 번만 만들려고).
 * → { kind: "fog"|"route"|"flag"|"capture"|"light", cost, have } 또는 { kind: "none", why }
 */
export function actionFor(map, st, team, idx, now, view = teamView(map, st, team), mult = 1) {
  const act = actionBase(map, st, team, idx, now, view);
  if (mult === 1 || !(mult > 0) || act.kind === "none" || act.kind === "light") return act;
  return { ...act, cost: Math.max(1, Math.round(act.cost * mult)) };   // 반별 경기: 반 인원에 맞춘 정답 수
}
/**
 * 반별 경기 정답 수 맞추기: 우리 반 참가 수 ÷ 참가한 반들의 평균 참가 수(0.5~2). 참가한 학생이 없으면 1.
 * counts[팀] = 그 반에서 들어온 학생 수. 많은 반은 칸마다 정답이 조금 더, 적은 반은 조금 덜 든다.
 */
export function classMult(counts, team) {
  const list = (counts || []).filter((n) => n > 0);
  const mine = counts?.[team] || 0;
  if (!mine || !list.length) return 1;
  const avg = list.reduce((a, b) => a + b, 0) / list.length;
  return Math.min(2, Math.max(0.5, Math.round((mine / avg) * 100) / 100));
}
function actionBase(map, st, team, idx, now, view) {
  const t = st[idx], kind = map.k[idx];
  if (t === undefined || kind === undefined) return { kind: "none", why: "판 밖이에요." };
  const have = t.p[team] || 0;
  if (!view.known[idx]) {
    return view.g.nb[idx].some((y) => view.known[y]) ? { kind: "fog", cost: FOG_COST, have } : { kind: "none", why: "너무 멀어요. 가까운 안개부터 걷어요." };
  }
  if (kind === HOME) return { kind: "none", why: map.homes[team] === idx ? "우리 항구예요." : "항구는 빼앗을 수 없어요." };
  if (kind === SEA || kind === VORTEX) {
    if (t.rt.includes(team)) return { kind: "none", why: "이미 우리 항로예요." };
    if (!view.reach[idx]) return { kind: "none", why: "우리 항로나 섬과 맞닿은 칸만 갈 수 있어요." };
    return { kind: "route", cost: kind === VORTEX ? VORTEX_COST : ROUTE_COST, have };
  }
  // 섬 칸
  if (t.o === team) {
    const cap = lightCap(map, idx);
    return t.l >= cap ? { kind: "none", why: "깃발이 높이 올라갔어요. 깃발을 높이 올리면 다른 모둠이 섬을 차지하기 힘들어요." } : { kind: "light", cost: cap, have: t.l };
  }
  if (!view.reach[idx]) return { kind: "none", why: "우리 항로나 섬과 맞닿은 칸만 갈 수 있어요." };
  if (t.o < 0) return { kind: "flag", cost: baseCost(map, idx), have };
  if (t.g > now) return { kind: "none", why: `지금은 보호 중이에요(${Math.ceil((t.g - now) / 1000)}초).`, guard: true };
  return { kind: "capture", cost: Math.max(1, t.l), have };
}

/**
 * 정답 하나를 칸에 더한다(칸 상태 하나만 바꿈 → 서버가 칸 한 줄만 고침).
 * → { tile: 새 칸 상태, done: 다 채웠는지, gained: 칸을 새로 얻었는지 }
 */
export function hit(map, tile, team, act, idx, now) {
  const t = { o: tile.o, l: tile.l, g: tile.g, p: { ...tile.p }, rt: tile.rt.slice(), sn: tile.sn.slice() };
  if (act.kind === "light") {
    t.l = Math.min(lightCap(map, idx), t.l + 1);
    return { tile: t, done: t.l >= lightCap(map, idx), gained: false };
  }
  const have = (t.p[team] || 0) + 1;
  if (have < act.cost) { t.p[team] = have; return { tile: t, done: false, gained: false }; }
  delete t.p[team];
  if (act.kind === "fog") { if (!t.sn.includes(team)) t.sn.push(team); return { tile: t, done: true, gained: false }; }
  if (act.kind === "route") { if (!t.rt.includes(team)) t.rt.push(team); return { tile: t, done: true, gained: false }; }
  // 깃발·빼앗기: 우리 칸이 되고, 모두의 모은 정답은 처음부터
  t.o = team; t.l = baseCost(map, idx); t.g = now + GUARD_MS; t.p = {};
  return { tile: t, done: true, gained: true };
}

/** 유리병 편지 자리: 바다 칸 중 항구에서 두 칸 이상 떨어진 곳에 (모둠 수 × 2 + 2)개. 차례 경기·정식판이 같이 써요 */
export function placeBoxes(map, groups, seed = map.seed) {
  const g = grid(map.R), rnd = rng((seed ^ 0x5bd1e995) >>> 0);
  const homes = map.homes.slice(0, groups);
  const cand = [...map.k.keys()].filter((i) => map.k[i] === SEA && homes.every((h) => g.dist(i, h) >= 2));
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
  const out = [];
  for (const i of cand) {   // 병끼리 붙지 않게
    if (out.length >= groups * 2 + 2) break;
    if (out.every((x) => g.dist(x, i) >= 2)) out.push(i);
  }
  return out.sort((a, b) => a - b);
}
/** 아이템 이름(코드): 망원경 scope · 한 칸 더 step · 정답 2배 double */
export const ITEM_IDS = ["scope", "step", "double"];
/**
 * 한 칸 더·정답 2배는 한 번짜리: 누르면 "준비됨", 한 번 쓰면 꺼져요(시간으로 주지 않아요).
 *   정답 2배 = 다음 정답 하나가 두 개로 쌓임(칸이 정답 하나로 끝나면 다음 정답까지 남아요)
 *   한 칸 더 = 한 고리 더 먼 칸 하나를 다 채우면 꺼짐
 * 정식판은 눌러 둔 채 ITEM_HOLD_SECS 초가 지나면 저절로 꺼져요(DB 가 받는 가장 긴 시간)
 */
export const ITEM_HOLD_SECS = 600;
/** 정식판: 아직 아무도 항로를 긋지 않은 병 = 열리지 않은 유리병 편지 */
export const boxesLeft = (boxes, st) => boxes.filter((i) => st[i] && !st[i].rt.length);
/** 망원경: 누른 칸과 그 둘레(한 고리)를 이 팀이 "걷은 안개"로 → 칸 번호 목록 */
export const scopeCells = (map, target) => { const g = grid(map.R); return [target, ...g.nb[target]]; };

/** 팀 점수: [{ team, score, tiles, owners: 섬 주인이 된 섬 수 }] (팀 번호 순서) */
export function scores(map, st, teams) {
  const out = Array.from({ length: teams }, (_, team) => ({ team, score: 0, tiles: 0, owners: 0 }));
  st.forEach((t, i) => { if (t.o >= 0 && t.o < teams && map.k[i] === LAND) { out[t.o].score += map.h[i]; out[t.o].tiles += 1; } });
  map.islands.forEach((isl) => {
    if (isl.size < 2) return;
    const o = st[isl.tiles[0]]?.o;
    if (o >= 0 && o < teams && isl.tiles.every((x) => st[x]?.o === o)) {
      out[o].score += isl.tiles.reduce((s, x) => s + map.h[x], 0);
      out[o].owners += 1;
    }
  });
  return out;
}

/** 순위: 점수 → 맞힌 정답 수 → 팀 번호. correct[team] = 그 팀이 맞힌 수 */
export function ranking(list, correct = []) {
  return list.slice().sort((a, b) => b.score - a.score || (correct[b.team] || 0) - (correct[a.team] || 0) || a.team - b.team);
}

/** 칸 이름: "고래섬 언덕", "바다", "안개" 등(학생 화면 문구) */
export function tileName(map, idx) {
  const kind = map.k[idx];
  if (kind === HOME) return "항구";
  if (kind === VORTEX) return "소용돌이";
  if (kind === SEA) return "바다";
  const isl = map.islands[map.i[idx]];
  if (!isl) return "섬";
  if (isl.size === 1) return isl.name;
  return `${isl.name} ${map.h[idx] >= 3 ? "산꼭대기" : map.h[idx] === 2 ? "언덕" : "바닷가"}`;
}

// 정답 글자·학생에게 보낼 문제·답 다듬기(answerText·publicQuestion·cleanAnswer)는 공통 /shared/quiz.js(서버 _shared/quiz.js)로 옮김(2026-12-19)

// ── 해적 도전(개인 연습, 2026-12-19): 단계 수와 별 — 화면(practice.js)과 서버(islands-student practice_save)가 함께 써요 ──
/** 해적 단계 수(lv 0~9 = 1~10단계). DB islands_practice_runs.lv 도 0~9 */
export const PIRATE_STAGES = 10;
/** 이긴 판의 별(점수 차이만큼 1~3개). 지거나 비기면 0 */
export function starsOf(score, bot) {
  if (!(score > bot)) return 0;
  const r = score / Math.max(bot, 1);
  return r >= 2 ? 3 : r >= 1.4 ? 2 : 1;
}
/** 내 기록(판마다 { lv, won, score, bot, correct }) → 단계별 별·열린 단계. climb = 1단계부터 차례로 깨기 */
export function practiceProgress(rows, { climb = true, lv = 0 } = {}) {
  const stars = Array(PIRATE_STAGES).fill(0);
  let wins = 0, best = 0;
  for (const r of rows) {
    if (r.won) wins += 1;
    best = Math.max(best, r.correct || 0);
    const i = Number(r.lv);
    if (r.won && i >= 0 && i < PIRATE_STAGES) stars[i] = Math.max(stars[i], starsOf(r.score, r.bot) || 1);
  }
  const top = stars.reduce((a, s, i) => (s ? i : a), -1);
  const open = climb ? Math.min(PIRATE_STAGES - 1, top + 1) : lv;   // 도전할 수 있는 가장 높은 단계(차례로 깨기) 또는 선생님이 정한 단계
  return { runs: rows.length, wins, best, stars, top, open };
}

/** 오답 쉬기 — "빨리 찍을수록 오래 쉬기"(아무 답이나 눌러 맞히지 못하게, 2026-12-19 운영 교사 결정)
 *  기준 시간 = 이 학생이 이번 경기에서 맞힌 문제를 푼 평균 시간(아직 없으면 숫자 답 8초, 고르기 10초)
 *  쉬는 시간 = 기준 시간 × 비율(숫자 0.5, 고르기 1.0) − 이번에 생각한 시간, 2~15초, 연달아 틀리면 1초씩 더(15초까지)
 *  문제 jsonb 에 at(문제를 풀기 시작한 시각, 서버 시계 ms)·avg(평균 초)·miss(연달아 틀린 수)·hold(쉬기 끝 시각)를 실어 이어 가요 */
export const WAIT_MIN = 2;
/** 기본값. 운영 교사가 관리자 화면 "앱 설정"에서 바꾼 값(서버 appSettings(admin, "islands"))이 있으면 그것을 씀 */
export const WAIT_DEFAULTS = { wrong_base_num: 8, wrong_base_choice: 10, wrong_rate_num: 0.5, wrong_rate_choice: 1, wrong_max: 15 };
const r1 = (v) => Math.round(v * 10) / 10;
/** @param {Record<string, number>} [cfg] 관리자 화면 값(빠진 키는 기본값) */
export function answerTiming(q, right, nowMs, cfg = WAIT_DEFAULTS) {
  const c = { ...WAIT_DEFAULTS, ...cfg };
  const at = Number(q?.at) || 0;
  const think = at ? Math.max(0, (nowMs - at) / 1000) : null;   // 옛 문제(at 없음)는 생각한 시간을 몰라요
  let avg = Number(q?.avg) || 0;
  if (right && think !== null && think >= 2 && think <= 120) avg = avg ? r1(avg * 0.7 + think * 0.3) : r1(think);   // 너무 빠른(찍어 맞힌)·너무 늦은 답은 평균에 넣지 않아요
  const miss = right ? 0 : (Number(q?.miss) || 0) + 1;
  let wait = 0;
  if (!right) {
    const kind = q?.f === "choice" ? "choice" : "num";
    const base = avg ? Math.max(avg, 4) : c[`wrong_base_${kind}`];
    const max = Math.max(WAIT_MIN, c.wrong_max);
    wait = Math.min(max, Math.max(WAIT_MIN, Math.round(base * c[`wrong_rate_${kind}`] - (think ?? 0))) + miss - 1);
  }
  return { wait, think, next: { at: nowMs + wait * 1000, ...(avg ? { avg } : {}), ...(miss ? { miss, hold: nowMs + wait * 1000 } : {}) } };
}
