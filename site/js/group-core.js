// 섬피스 바다모험 체험판 "모둠 태블릿 경기"(2026-12-19): 선생님 PC 가 판을 맡고(서버 없음), 모둠 태블릿(1~6대)은 답만 보내요.
// PC: createGroupGame 으로 판을 돌리고 snapshot() 을 태블릿에 방송(group-link.js). 태블릿: teamState 로 우리 모둠 화면 상태를 만들어
// 학생 화면(student.js)에 그대로 넘겨요(정식판 모둠경기와 같은 화면). 판 규칙은 rules.js 그대로.
import { ITEM_HOLD_SECS, ITEM_IDS, actionFor, boxesLeft, emptyTile, generateMap, hit, placeBoxes, ranking, scopeCells, scores, teamView, widenReach } from "./rules.js";
import { answerText, isRight, makeQuestion, normPack, publicQuestion, DEFAULT_PACK } from "/shared/quiz.js";

/** 체험판 모둠 태블릿 경기 한도(사용량을 지키려고): 모둠(태블릿) 6개까지, 한 판 30분까지 */
export const GROUP_MAX = 6, GROUP_MAX_MIN = 30;
export const GROUP_MINUTES = [5, 10, 15, 20, 30];

/**
 * @param {{ pack: object, names: string[], minutes: number, rnd?: () => number, clock?: () => number, seed?: number, size?: number }} o
 *   names = 모둠 이름(연결된 태블릿 차례), size = 지도 넓히기(차례 경기 지도 크기와 같은 값)
 */
export function createGroupGame({ pack, names, minutes = 10, rnd = Math.random, clock = Date.now, seed = Math.floor(rnd() * 2 ** 31), size = 0 }) {
  const p = normPack(pack) || DEFAULT_PACK;
  const teams = Math.max(1, Math.min(GROUP_MAX, names.length));
  const map = generateMap({ teams, solo: false, seed, grow: size });
  const st = map.k.map(() => emptyTile());
  const startAt = clock(), endAt = startAt + Math.min(GROUP_MAX_MIN, Math.max(1, minutes)) * 60_000;
  const boxes = placeBoxes(map, teams);
  const T = Array.from({ length: teams }, () => ({ q: makeQuestion(p, rnd), qn: 1, correct: 0, wrong: 0, streak: 0, bag: Object.fromEntries(ITEM_IDS.map((k) => [k, 0])), fx: {}, res: null }));
  let stopped = 0;
  const now = () => (stopped || clock());
  const timeUp = () => !!stopped || now() >= endAt;
  const fxOn = (t, k) => !!T[t].fx[k] && T[t].fx[k] > now();

  /** 칸 하나에 정답 하나(서버 answer 와 같은 규칙: 한 칸 더·정답 2배·유리병 편지까지) */
  function applyHit(team, tile, at) {
    const baseView = teamView(map, st, team);
    const step = fxOn(team, "step");
    const view = step ? widenReach(baseView) : baseView;
    const far = step && !baseView.reach[tile];
    const act = actionFor(map, st, team, tile, at, view);
    if (act.kind === "none") return { applied: false, why: act.why };
    let out = hit(map, st[tile], team, act, tile, at), twice = false;
    if (fxOn(team, "double") && !out.done) {
      const st2 = st.slice(); st2[tile] = out.tile;
      const again = actionFor(map, st2, team, tile, at, view);
      if (again.kind === act.kind) { out = hit(map, out.tile, team, again, tile, at); twice = true; delete T[team].fx.double; }
    }
    const opened = act.kind === "route" && out.done && boxes.includes(tile) && !st[tile].rt.length;
    st[tile] = out.tile;
    const r = { applied: true, kind: act.kind, done: out.done, gained: out.gained, twice };
    if (far && out.done && act.kind !== "fog") { delete T[team].fx.step; r.far = true; }
    if (opened) { const f = ITEM_IDS[Math.floor(rnd() * ITEM_IDS.length)]; T[team].bag = { ...T[team].bag, [f]: T[team].bag[f] + 1 }; r.found = f; }
    return r;
  }

  return {
    map, seed, teams, names: names.slice(0, teams), minutes, endAt,
    get over() { return timeUp(); },
    /** 선생님이 일찍 끝내기 */
    end() { if (!stopped) stopped = Math.min(clock(), endAt); },
    /** 모둠 team 의 답(rid = 태블릿이 붙인 번호, 결과를 찾으려고) */
    answer(team, rid, n, answer, tile) {
      const t = T[team];
      if (!t) return;
      let result;
      if (timeUp()) result = { late: true };
      else if (n !== t.qn) result = { stale: true };
      else {
        const right = isRight(t.q, answer);
        result = { right, answer: right ? undefined : answerText(t.q) };
        if (right) { t.correct += 1; t.streak += 1; } else { t.wrong += 1; t.streak = 0; }
        if (right && Number.isInteger(tile) && tile >= 0 && tile < st.length) Object.assign(result, applyHit(team, tile, now()));
        t.q = makeQuestion(p, rnd); t.qn += 1;
      }
      t.res = { rid, result };
    },
    item(team, rid, id, tile) {
      const t = T[team];
      if (!t) return;
      let result;
      if (timeUp()) result = { late: true };
      else if (!ITEM_IDS.includes(id) || !(t.bag[id] > 0)) result = { used: null, why: "가방에 없어요." };
      else if (id !== "scope" && fxOn(team, id)) result = { used: null, why: "벌써 눌러 두었어요. 쓰고 나면 다시 누를 수 있어요." };
      else if (id === "scope" && !(Number.isInteger(tile) && tile >= 0 && tile < st.length)) result = { used: null, why: "망원경으로 볼 곳을 눌러요." };
      else {
        t.bag = { ...t.bag, [id]: t.bag[id] - 1 };
        if (id === "scope") { for (const i of scopeCells(map, tile)) if (!st[i].sn.includes(team)) st[i] = { ...st[i], sn: [...st[i].sn, team] }; }
        else t.fx = { ...t.fx, [id]: now() + ITEM_HOLD_SECS * 1000 };
        result = { used: id };
      }
      t.res = { rid, result };
    },
    /** 순위(PC 화면) */
    ranking() { return ranking(scores(map, st, teams), T.map((t) => t.correct)).map((x, i) => ({ rank: i + 1, ...x, correct: T[x.team].correct })); },
    st,
    correct: () => T.map((t) => t.correct),
    /** 태블릿에 보낼 판 전부(우리 모둠 화면은 태블릿이 teamState 로 만들어요). 시간은 보내는 순간 기준(ms) */
    snapshot() {
      const at = now();
      return {
        seed, status: timeUp() ? "ended" : "running", now: at, left: Math.max(0, endAt - at), minutes, names: names.slice(0, teams),
        st: st.map((x) => [x.o, x.l, x.g > at ? x.g - at : 0, x.p, x.rt, x.sn]),
        tm: T.map((t, i) => ({ q: timeUp() ? null : publicQuestion(t.q, t.qn), c: t.correct, w: t.wrong, s: t.streak, bag: t.bag,
          fx: { step: fxOn(i, "step") ? 1 : 0, double: fxOn(i, "double") ? 1 : 0 }, res: t.res })),
      };
    },
  };
}

/** 받은 판(snapshot)이 그릴 수 있는 모양인지(다른 기기에서 온 값이라 꼼꼼히) */
export function okSnap(s, map) {
  try {
    return s && Number.isInteger(s.seed) && ["running", "ended"].includes(s.status) && Number.isFinite(s.now) && Number.isFinite(s.left)
      && Array.isArray(s.names) && s.names.length >= 1 && s.names.length <= GROUP_MAX && Array.isArray(s.tm) && s.tm.length === s.names.length
      && Array.isArray(s.st) && map && s.st.length === map.k.length && s.st.every((x) => Array.isArray(x) && x.length === 6);
  } catch { return false; }
}

/** 받은 칸 줄 → 칸 상태(보호 끝은 이 기기 시계 기준) */
export function tilesOfSnap(s, localNow = Date.now()) {
  return s.st.map(([o, l, g, p, rt, sn]) => ({ o: Number(o), l: Number(l) || 0, g: g > 0 ? localNow + Number(g) : 0,
    p: p && typeof p === "object" ? p : {}, rt: Array.isArray(rt) ? rt : [], sn: Array.isArray(sn) ? sn : [] }));
}

/**
 * 태블릿: 받은 판 → 우리 모둠(team) 학생 화면 상태(api-student.js 의 state 와 같은 모양, mode "random" = 모둠경기)
 * @param {object} map 판 모양, @param {object} s 받은 판, @param {number} team, @param {{ withMap?: boolean, result?: object }} o
 */
export function teamState(map, s, team, { withMap = false, result } = {}) {
  const teams = s.names.length;
  const at = s.now;
  const st = tilesOfSnap(s, at);
  const t = s.tm[team] || {};
  const correct = s.tm.map((x) => Number(x?.c) || 0);
  const list = ranking(scores(map, st, teams), correct).map((x, i) => ({ rank: i + 1, ...x, correct: correct[x.team], label: s.names[x.team] }));
  const out = {
    ok: true, status: s.status, mode: "random", groups: teams, names: s.names, now: at, ends_at: new Date(at + s.left).toISOString(), minutes: s.minutes,
    me: { team, label: s.names[team], correct: Number(t.c) || 0, wrong: Number(t.w) || 0, streak: Number(t.s) || 0 },
    question: s.status === "running" ? t.q || null : null, map: withMap ? map : undefined,
    boxes: boxesLeft(placeBoxes(map, teams), st), bag: { ...(t.bag || {}) }, fx: { ...(t.fx || {}) },
    // 학생에게 보내는 칸 줄(logic.ts viewFor 와 같은 모양): [주인, 깃발 높이, 우리 정답, 우리 항로, 우리 안개, 보호 남은 초, 다른 모둠 정답]
    tiles: st.map((x) => {
      const row = [x.o, x.l, x.p[team] ?? x.p[String(team)] ?? 0, x.rt.includes(team) ? 1 : 0, x.sn.includes(team) ? 1 : 0, x.g > at ? Math.ceil((x.g - at) / 1000) : 0];
      const rv = Object.fromEntries(Object.entries(x.p).filter(([k, v]) => Number(k) !== team && v > 0));
      if (Object.keys(rv).length) row.push(rv);
      return row;
    }),
    homes: map.homes.slice(0, teams), ranking: list,
  };
  if (result) out.result = result;
  return out;
}
