// 섬피스 바다모험 차례 경기(기기 한 대) 규칙(순수 함수: 화면이 쓰고 시험이 확인). 서버를 쓰지 않아요.
// 전자칠판·TV 한 대를 모둠이 돌아가며 써요: 모둠 차례가 오면 정해진 시간(차례 시간) 동안 문제를 연달아 풀고,
// 맞힌 정답은 고른 칸에 쌓여요(판 규칙은 rules.js 그대로). 모둠마다 정한 바퀴만큼 돌면 끝.
// 보호 시간(GUARD_MS) 같은 시간은 "경기 시계"(차례가 진행된 시간만 더한 값)로 재요. 쉬는 동안에는 시계가 멈춰요.
import { generateMap, mapRadius, cellCount, emptyTile, actionFor, hit, scores, ranking, rng, grid, teamView, widenReach, placeBoxes, SEA } from "./rules.js";
import { makeQuestion, normPack, DEFAULT_PACK } from "/shared/quiz.js";   // 쌤허브 공통 문제 만들기(시험 때는 test-hooks.mjs 가 _shared 사본으로 이어 줌)
import { cleanName } from "/shared/teams.js";

export const TURN_GROUPS = [2, 3, 4, 5, 6];
export const TURN_SECS = [30, 45, 60, 90];   // 그 밖의 시간(예: 20초·2분)은 직접 넣기 칸에서
/** 선생님이 직접 넣는 차례 시간(초): 10~180 */
export const MIN_SEC = 10, MAX_SEC = 180;
export const okSec = (n) => Number.isInteger(n) && n >= MIN_SEC && n <= MAX_SEC;
export const TURN_ROUNDS = [3, 4, 5, 6, 8, 0];   // 0 = 제한 없음(선생님이 그만하기를 누를 때까지)
/** 지도 크기: 기본(모둠 수에 맞춘 크기)에서 고리를 빼거나 더해요 */
export const MAP_SIZES = [
  { id: "s", more: -1, label: "작게" },
  { id: "m", more: 0, label: "보통" },
  { id: "l", more: 1, label: "넓게" },
  { id: "xl", more: 2, label: "아주 넓게" },
];
const sizeOf = (id) => MAP_SIZES.find((x) => x.id === id) || MAP_SIZES[1];
/** 이 설정으로 만들 지도의 칸 수 */
export const mapCells = (cfg) => cellCount(mapRadius(cfg.groups, false, sizeOf(cfg.size).more));
export const QUEUE = 4;
export { placeBoxes };   // 유리병 편지 자리는 정식판과 같은 규칙(rules.js)

/** 아이템: 바다의 유리병 편지에 항로를 그으면 하나 얻어요(모둠 가방, 자기 차례에 써요) */
export const ITEMS = [
  { id: "scope", name: "망원경", tip: "멀리 있는 곳을 눌러 그 둘레 안개를 걷어요" },
  { id: "step", name: "한 칸 더", tip: "한 번: 한 칸 더 먼 곳 하나를 차지해요" },
  { id: "double", name: "정답 2배", tip: "한 번: 다음 정답 하나가 두 개로 쌓여요" },
];
/** 아이템을 눌렀을 때 문구(한 칸 더·정답 2배는 한 번 쓰면 꺼져요) */
export const ITEM_READY = { scope: "망원경으로 둘레를 살펴봤어요!", step: "한 칸 더 먼 곳 하나를 차지할 수 있어요!", double: "다음 정답 하나가 두 개로 쌓여요!" };
const emptyBag = () => ({ scope: 0, step: 0, double: 0 });
const newCur = () => ({ right: 0, wrong: 0, gained: 0 });
const noArmed = () => ({ step: false, double: false });
/** 모둠이 눌러 둔(아직 안 쓴) 한 번짜리 아이템 { step, double } */
export const armedOf = (g, team = teamOf(g)) => g.armed?.[team] || noArmed();

/** 예전에 저장한 경기(유리병·가방 없음)도 이어서 하게 채워요 */
function upgrade(g) {
  if (!Array.isArray(g.boxes)) g.boxes = [];
  if (!Array.isArray(g.bag) || g.bag.length !== g.correct.length) g.bag = g.correct.map(() => emptyBag());
  g.cur = { ...newCur(), ...(g.cur || {}) };
  if (!Array.isArray(g.armed) || g.armed.length !== g.correct.length) g.armed = g.correct.map(() => noArmed());
  return g;
}

/** 지금 모둠이 보는 판(한 칸 더를 쓰면 도전할 수 있는 칸이 넓어져요) */
export function viewOf(g, team = teamOf(g)) {
  const v = teamView(g.map, g.st, team);
  return armedOf(g, team).step ? widenReach(v) : v;
}   // 한꺼번에 보이는 문제 수(첫 문제를 푸는 동안 모둠원이 다음 문제를 미리 풀어요)

const pickOf = (list, v, d) => (list.includes(Number(v)) ? Number(v) : d);

/** 설정 검사: { groups, pack, sec, rounds, names, size } (names = 모둠 이름, 빈 칸이면 "1모둠"처럼) */
export function normTurnCfg(c = {}) {
  const groups = pickOf(TURN_GROUPS, c.groups, 4);
  return {
    groups,
    names: Array.from({ length: groups }, (_, i) => cleanName(Array.isArray(c.names) ? c.names[i] : "")),
    pack: normPack(c.pack) || DEFAULT_PACK,
    sec: okSec(Number(c.sec)) ? Number(c.sec) : 60,   // 기본 1분(2026-12-18 선생님 결정: 3학년 이상 이야기·분수 문제도 한 차례에 2~3개)
    rounds: pickOf(TURN_ROUNDS, c.rounds, 4),
    size: sizeOf(c.size).id,
  };
}

/** 경기 전체 걸리는 시간(분, 바뀌는 시간 포함 대략) */
export const estimateMin = (cfg) => (cfg.rounds ? Math.max(1, Math.round((cfg.groups * cfg.rounds * (cfg.sec + 12)) / 60)) : 0);   // 제한 없음이면 0

/** 새 경기. 이 값을 그대로 이 기기에 저장해 두었다가 이어서 할 수 있어요 */
export function newGame(cfgIn, seed = Math.floor(Math.random() * 2 ** 31)) {
  const cfg = normTurnCfg(cfgIn);
  const map = generateMap({ teams: cfg.groups, solo: false, seed, grow: sizeOf(cfg.size).more });
  return {
    v: 1, cfg, seed, map,
    st: map.k.map(() => emptyTile()),
    turn: 0,                 // 지금 차례 번호(0부터). 모둠 = turn % groups
    left: cfg.sec * 1000,    // 이번 차례 남은 시간
    ms: 0,                   // 경기 시계(차례가 진행된 시간의 합)
    correct: Array(cfg.groups).fill(0),
    wrong: Array(cfg.groups).fill(0),
    boxes: placeBoxes(map, cfg.groups, seed),   // 아직 안 연 유리병 편지 칸
    bag: Array.from({ length: cfg.groups }, emptyBag),   // 모둠 가방 { scope, step, double }
    armed: Array.from({ length: cfg.groups }, noArmed),   // 눌러 둔 한 번짜리 아이템(쓰면 꺼져요)
    last: null,              // 지난 차례 요약 { team, right, wrong, gained }
    cur: newCur(),           // 이번 차례 { right, wrong, gained }
  };
}

export const totalTurns = (g) => (g.cfg.rounds ? g.cfg.groups * g.cfg.rounds : Infinity);
export const teamOf = (g) => g.turn % g.cfg.groups;
export const roundOf = (g) => Math.floor(g.turn / g.cfg.groups) + 1;
export const isOver = (g) => g.turn >= totalTurns(g);

/** 저장해 둔 값이 이 판 규칙으로 이어 할 수 있는 모양인지 */
export function validGame(g) {
  return !!g && g.v === 1 && g.map && Array.isArray(g.st) && g.st.length === g.map.k.length
    && Number.isInteger(g.turn) && g.turn >= 0 && Array.isArray(g.correct) && g.correct.length === normTurnCfg(g.cfg).groups && !!upgrade(g);
}

/** 문제 줄(QUEUE 개) 채우기 */
export function fillQueue(queue, pack, rnd = Math.random) {
  const q = queue.slice();
  while (q.length < QUEUE) q.push(makeQuestion(pack, rnd));
  return q;
}

/**
 * 지금 모둠이 칸 idx 를 골라 둔 채 답을 냈을 때. right = 맞혔는지.
 * → { right, applied, kind, done, gained, why, found(유리병 편지에서 얻은 아이템 id), twice(정답 2배를 씀), far(한 칸 더를 씀) }  (g 를 직접 고쳐요)
 */
export function answer(g, idx, right, rnd = Math.random) {
  upgrade(g);
  const team = teamOf(g);
  if (!right) { g.wrong[team] += 1; g.cur.wrong += 1; return { right: false, applied: false }; }
  g.correct[team] += 1; g.cur.right += 1;
  const view = viewOf(g, team), armed = armedOf(g, team);
  const far = armed.step && idx >= 0 && !teamView(g.map, g.st, team).reach[idx];   // 한 칸 더로만 갈 수 있는 칸
  let act = idx >= 0 ? actionFor(g.map, g.st, team, idx, g.ms, view) : { kind: "none", why: "먼저 지도에서 갈 곳을 골라요." };
  if (act.kind === "none") return { right: true, applied: false, kind: "none", why: act.why };
  const kind = act.kind;
  let r = hit(g.map, g.st[idx], team, act, idx, g.ms);
  g.st[idx] = r.tile;
  let twice = false;
  if (armed.double && !r.done) {   // 정답 2배(한 번): 같은 칸에 한 번 더, 그리고 꺼져요
    act = actionFor(g.map, g.st, team, idx, g.ms, viewOf(g, team));
    if (act.kind === kind) { r = hit(g.map, g.st[idx], team, act, idx, g.ms); g.st[idx] = r.tile; twice = true; armed.double = false; }
  }
  const usedFar = far && r.done && kind !== "fog";   // 한 칸 더(한 번): 먼 칸 하나를 다 채우면 꺼져요
  if (usedFar) armed.step = false;
  if (r.gained) g.cur.gained += 1;
  let found = null;
  if (r.done && kind === "route" && g.boxes.includes(idx)) {   // 유리병 편지 열기
    g.boxes = g.boxes.filter((x) => x !== idx);
    found = ITEMS[Math.floor(rnd() * ITEMS.length)].id;
    g.bag[team][found] += 1;
  }
  return { right: true, applied: true, kind, done: r.done, gained: r.gained, found, twice, far: usedFar };
}

/**
 * 아이템 쓰기(지금 차례 모둠). target = 망원경으로 볼 칸.
 * → { ok, why }  망원경: 그 칸과 둘레 두 고리의 안개를 걷어요. 한 칸 더·정답 2배: 한 번 쓰면 꺼져요(안 쓴 채 차례가 끝나도 다음 차례에 남아요)
 */
export function useItem(g, id, target = -1) {
  upgrade(g);
  const team = teamOf(g), bag = g.bag[team];
  if (!ITEMS.some((x) => x.id === id)) return { ok: false, why: "없는 아이템이에요." };
  if (!(bag[id] > 0)) return { ok: false, why: "가방에 없어요." };
  if (id === "scope") {
    if (!(target >= 0 && target < g.st.length)) return { ok: false, why: "망원경으로 볼 곳을 눌러요." };
    const gr = grid(g.map.R);
    const ring = new Set([target, ...gr.nb[target]]);   // 이 칸들을 "걷은 안개"로 → 한 고리 더 둘레까지 보여요
    ring.forEach((i) => { const t = g.st[i]; if (!t.sn.includes(team)) g.st[i] = { ...t, sn: [...t.sn, team] }; });
  } else {
    const armed = g.armed[team];
    if (armed[id]) return { ok: false, why: "벌써 눌러 두었어요. 쓰고 나면 다시 누를 수 있어요." };
    armed[id] = true;
  }
  bag[id] -= 1;
  return { ok: true };
}

/** 차례 시계: 진행된 ms 만큼 경기 시계를 앞으로, 남은 시간은 줄여요. 남은 시간이 0 이면 true */
export function advance(g, ms) {
  const d = Math.max(0, Math.min(ms, g.left));
  g.left -= d; g.ms += d;
  return g.left <= 0;
}

/** 다음 모둠 차례로 */
export function nextTurn(g) {
  g.last = { team: teamOf(g), right: g.cur.right, wrong: g.cur.wrong, gained: g.cur.gained };
  g.cur = newCur();
  g.turn += 1;
  g.left = g.cfg.sec * 1000;
  return !isOver(g);
}

/** 순위: [{ team, score, tiles, owners, rank }] */
export function standings(g) {
  return ranking(scores(g.map, g.st, g.cfg.groups), g.correct).map((r, i) => ({ ...r, rank: i + 1 }));
}
