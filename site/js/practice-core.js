// 섬피스 바다모험 해적 도전(개인 연습): 학생 기기 안에서만 도는 판(서버 없음). 한 판이 끝나면 결과만 서버(practice_save)에 남겨요.
// 학생 화면(student.js)이 쓰는 학생 api(state·answer·item·forgetMap)와 같은 모양이라, 화면은 정식판 개인 경기와 같아요.
// 나 = 팀 0, 해적(컴퓨터) = 팀 1. 해적은 단계마다 정한 빠르기·정확도로 땅을 넓혀요(판 규칙은 rules.js 그대로).
import { ITEM_HOLD_SECS, ITEM_IDS, actionFor, answerText, boxesLeft, emptyTile, generateMap, hit, placeBoxes, publicQuestion, ranking, scopeCells, scores, teamView, widenReach } from "./rules.js";
import { isRight, makeQuestion, normPack, DEFAULT_PACK } from "/shared/quiz.js";

/** 해적 단계(lv 0~9 = 1~10단계): ms = 해적이 한 문제를 푸는 데 걸리는 시간, acc = 맞힐 확률. 단계가 오를수록 빠르고 정확해요 */
export const BOT = [
  { ms: 11000, acc: 0.55 }, { ms: 9500, acc: 0.6 }, { ms: 8200, acc: 0.65 },    // 선원
  { ms: 7100, acc: 0.7 }, { ms: 6200, acc: 0.74 }, { ms: 5400, acc: 0.78 },     // 간부
  { ms: 4700, acc: 0.83 }, { ms: 4100, acc: 0.87 }, { ms: 3600, acc: 0.91 },    // 지휘관
  { ms: 3200, acc: 0.95 },                                                       // 전설
];
const PRI = { capture: 3, flag: 4, route: 2, fog: 1 };   // 컴퓨터가 칸을 고르는 순서: 깃발·빼앗기 > 항로 > 안개

/**
 * @param {{ pack: object, lv: number, minutes: number, rival?: string, rnd?: () => number, clock?: () => number }} o
 *   rival = 컴퓨터 이름(화면에 보임), clock = 시계(시험용)
 */
export function createPractice({ pack, lv = 0, minutes = 5, rival = "해적", rnd = Math.random, clock = Date.now, seed = Math.floor(rnd() * 2 ** 31) }) {
  const p = normPack(pack) || DEFAULT_PACK;
  const bot = BOT[lv] || BOT[0];
  const map = generateMap({ teams: 2, solo: true, seed });
  const st = map.k.map(() => emptyTile());
  const startAt = clock(), endAt = startAt + minutes * 60_000;
  const boxes = placeBoxes(map, 2);
  const correct = [0, 0], wrong = [0, 0];
  let bag = Object.fromEntries(ITEM_IDS.map((k) => [k, 0]));
  let fx = {};                 // { step: 끝나는 시각, double: 끝나는 시각 }
  let q = makeQuestion(p, rnd), qn = 1;
  let botAt = startAt;         // 컴퓨터가 마지막으로 푼 시각
  let haveMap = false;
  const timeUp = () => clock() >= endAt;
  const fxOn = (k) => !!fx[k] && fx[k] > clock();

  /** 칸 하나에 정답 하나(서버 answer 와 같은 규칙: 한 칸 더·정답 2배·유리병 편지까지) */
  function applyHit(team, tile, now) {
    const mine = team === 0;
    const baseView = teamView(map, st, team);
    const step = mine && fxOn("step");
    const view = step ? widenReach(baseView) : baseView;
    const far = step && !baseView.reach[tile];
    const act = actionFor(map, st, team, tile, now, view);
    if (act.kind === "none") return { applied: false, why: act.why };
    let out = hit(map, st[tile], team, act, tile, now), twice = false;
    if (mine && fxOn("double") && !out.done) {
      const st2 = st.slice(); st2[tile] = out.tile;
      const again = actionFor(map, st2, team, tile, now, view);
      if (again.kind === act.kind) { out = hit(map, out.tile, team, again, tile, now); twice = true; delete fx.double; }
    }
    const opened = act.kind === "route" && out.done && boxes.includes(tile) && !st[tile].rt.length;
    st[tile] = out.tile;
    const r = { applied: true, kind: act.kind, done: out.done, gained: out.gained, twice };
    if (far && out.done && act.kind !== "fog") { delete fx.step; r.far = true; }
    if (opened && mine) { const f = ITEM_IDS[Math.floor(rnd() * ITEM_IDS.length)]; bag = { ...bag, [f]: bag[f] + 1 }; r.found = f; }
    return r;
  }

  /** 컴퓨터: 지난번부터 흐른 시간만큼 문제를 풀어요(화면이 다시 읽을 때 한꺼번에) */
  function botCatchUp() {
    const until = Math.min(clock(), endAt);
    while (botAt + bot.ms <= until) {
      botAt += bot.ms;
      const right = rnd() < bot.acc;
      if (!right) { wrong[1] += 1; continue; }
      correct[1] += 1;
      const view = teamView(map, st, 1);
      const acts = st.map((_, i) => ({ i, a: actionFor(map, st, 1, i, botAt, view) })).filter((x) => x.a.kind !== "none" && x.a.kind !== "light");
      if (!acts.length) continue;
      acts.sort((a, b) => PRI[b.a.kind] - PRI[a.a.kind] + (rnd() - 0.5) * 2.5);
      applyHit(1, acts[0].i, botAt);
    }
  }

  function state(extra = {}) {
    botCatchUp();
    const now = clock();
    const status = timeUp() ? "ended" : "running";
    const list = ranking(scores(map, st, 2), correct).map((x, i) => ({ rank: i + 1, ...x, correct: correct[x.team] }));
    const out = {
      ok: true, status, mode: "practice", groups: null, names: [], labels: ["나", rival], mult: 1, now, ends_at: new Date(endAt).toISOString(), minutes,
      me: { team: 0, label: null, correct: correct[0], wrong: wrong[0], streak: 0 },
      question: status === "running" ? publicQuestion(q, qn) : null, map: haveMap ? undefined : map,
      boxes: boxesLeft(boxes, st), bag: { ...bag }, fx: { step: fxOn("step") ? 1 : 0, double: fxOn("double") ? 1 : 0 },
      tiles: st.map((t) => {
        const row = [t.o, t.l, t.p[0] ?? 0, t.rt.includes(0) ? 1 : 0, t.sn.includes(0) ? 1 : 0, t.g > now ? Math.ceil((t.g - now) / 1000) : 0];
        if (t.p[1] > 0) row.push({ 1: t.p[1] });
        return row;
      }),
      homes: map.homes.slice(0, 2), ranking: list, ...extra,
    };
    if (out.map) haveMap = true;
    return out;
  }

  return {
    // ── 학생 화면(student.js)이 부르는 것: api-student.js 와 같은 모양 ──
    async state() { return state(); },
    async answer(n, answer, tile) {
      botCatchUp();
      if (timeUp()) return state({ result: { late: true } });
      if (n !== qn) return state({ result: { stale: true } });
      const right = isRight(q, answer);
      const result = { right, answer: right ? undefined : answerText(q) };
      if (right) correct[0] += 1; else wrong[0] += 1;
      if (right && Number.isInteger(tile)) Object.assign(result, applyHit(0, tile, clock()));
      q = makeQuestion(p, rnd); qn += 1;
      return state({ result });
    },
    async item(id, tile) {
      botCatchUp();
      if (timeUp()) return state({ result: { late: true } });
      if (!(bag[id] > 0)) return state({ result: { used: null, why: "가방에 없어요." } });
      if (id !== "scope" && fxOn(id)) return state({ result: { used: null, why: "벌써 눌러 두었어요. 쓰고 나면 다시 누를 수 있어요." } });
      if (id === "scope" && !Number.isInteger(tile)) return state({ result: { used: null, why: "망원경으로 볼 곳을 눌러요." } });
      bag = { ...bag, [id]: bag[id] - 1 };
      if (id === "scope") { for (const i of scopeCells(map, tile)) if (!st[i].sn.includes(0)) st[i] = { ...st[i], sn: [...st[i].sn, 0] }; }
      else fx = { ...fx, [id]: clock() + ITEM_HOLD_SECS * 1000 };
      return state({ result: { used: id } });
    },
    forgetMap() { haveMap = false; },
    // ── 연습 화면이 쓰는 것 ──
    /** 한 판 결과(서버 practice_save 로 보냄) */
    result() {
      botCatchUp();
      const sc = scores(map, st, 2);
      const secs = Math.round((Math.min(clock(), endAt) - startAt) / 1000);
      return { pack: p, lv, secs, correct: correct[0], wrong: wrong[0], score: sc[0].score, bot: sc[1].score };
    },
    get over() { return timeUp(); },
  };
}
