// 섬피스 바다모험 순수 로직 시험(먼저 포털의 supabase/functions/_shared 를 이 저장소 supabase/functions/_shared 로 복사):
//   node --import ./supabase/functions/islands-student/test-hooks.mjs --experimental-strip-types --test supabase/functions/islands-student/logic.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "./rules.js";
import * as P from "../_shared/quiz.js";   // 쌤허브 공통 문제 만들기(포털 _shared 사본)
import { rowToTile, tileArg, tilesFromRows, tileToRow, viewFor } from "./logic.ts";

const here = (f: string) => new URL(f, import.meta.url);

test("화면 쪽 규칙 파일과 서버 사본이 같다", () => {
  for (const f of ["rules.js"]) {
    assert.equal(readFileSync(here(`./${f}`), "utf8"), readFileSync(here(`../../../site/js/${f}`), "utf8"), `${f} 사본이 다릅니다: cp site/js/${f} supabase/functions/islands-student/${f}`);
  }
});

test("문제(공통 모듈): 옛 섬피스 꾸러미도 읽고, 모든 차시에서 정답(정수·소수·분수·두 칸)을 학생 입력 모양으로 내면 맞고, 학생에게는 정답을 보내지 않는다", () => {
  const rnd = R.rng(11);
  assert.deepEqual(P.normPack({ ops: ["add", "sub"], levels: [1, 2] }), { v: 2, kinds: ["add.le9", "add.make10", "add.1d.carry", "sub.le9", "sub.from10", "sub.teen.borrow"] });
  const all = Object.keys(P.LESSON).filter((id) => P.LESSON[id].lesson.kinds.length);
  assert.ok(all.length > 10);
  for (const id of all) for (let i = 0; i < 200; i++) {
    const q = P.makeQuestion({ v: 2, lessons: [id] }, rnd);
    // 학생이 낼 모양(입력칸 값)으로 정답을 만들어 채점: 정수·소수 글자, 분수 { w, n, d }(대분수 꼴), 두 칸 [앞, 뒤]
    const txt = P.answerText(q);
    const fr = q.f === "frac" ? txt.match(/^(?:(\d+) )?(\d+)\/(\d+)$/) : null;
    const input = q.f === "frac" ? (fr ? { w: fr[1] || "", n: fr[2], d: fr[3] } : { w: txt, n: "", d: "" })
      : q.f === "two" ? q.a.map(String) : String(q.a);
    assert.ok(typeof q.t === "string" && q.k && txt && P.isRight(q, P.cleanAnswer(input)), `${id} ${q.t} → ${txt}`);
    const pub = P.publicQuestion(q, 3);
    assert.ok(!("a" in pub) && pub.n === 3 && pub.s === q.s && pub.f === q.f && (q.f !== "choice" || (Array.isArray(pub.c) && pub.c.includes(q.a))), `${id} 학생에게 정답을 보내지 않음(객관식은 보기 c 를 보냄)`);
  }
});

test("문제: 꾸러미 검사·채점", () => {
  assert.equal(P.normPack({ ops: [], levels: [1] }), null);
  assert.equal(P.normPack({ ops: ["mul"], levels: [1] }), null);
  assert.equal(P.normPack({ v: 2, lessons: [] }), null);
  assert.equal(P.isRight({ t: "7 + 8", a: 15 }, "15"), true);
  assert.equal(P.isRight({ t: "7 + 8", a: 15 }, " 15 "), true);
  assert.equal(P.isRight({ t: "7 + 8", a: 15 }, "14"), false);
  assert.equal(P.isRight({ t: "7 + 8", a: 15 }, "1e1"), false);
  assert.equal(P.isRight({ t: "7 + 8", a: 15 }, ""), false);
});

test("판: 같은 씨앗이면 같은 판, 팀 수만큼 모항, 모항 둘레는 바다, 섬끼리 붙지 않음", () => {
  for (const [teams, solo] of [[2, false], [4, false], [8, false], [6, true], [25, true], [36, true]] as const) {
    const m = R.generateMap({ teams, solo, seed: 42 });
    assert.deepEqual(m, R.generateMap({ teams, solo, seed: 42 }));
    const g = R.grid(m.R);
    assert.equal(m.k.length, g.cells.length);
    assert.equal(m.homes.length, teams);
    assert.equal(new Set(m.homes).size, teams);
    for (const x of m.homes) {
      assert.equal(m.k[x], R.HOME);
      for (const y of g.nb[x]) assert.ok(m.k[y] === R.SEA || m.k[y] === R.HOME, "모항 둘레는 바다");
    }
    m.islands.forEach((isl: { tiles: number[]; size: number }, id: number) => {
      assert.equal(isl.tiles.length, isl.size);
      for (const t of isl.tiles) {
        assert.equal(m.i[t], id);
        for (const y of g.nb[t]) assert.ok(m.i[y] === -1 || m.i[y] === id, "다른 섬과 맞닿지 않음");
      }
    });
    assert.ok(JSON.stringify(m).length < 60000, "DB 크기 제한 안");
  }
});

/** 시험용 작은 판: 모항 0번 팀, 바다, 작은 섬, 넓은 섬 */
function setup() {
  const map = R.generateMap({ teams: 2, seed: 5 });
  const st = map.k.map(() => R.emptyTile());
  return { map, st, g: R.grid(map.R) };
}

test("규칙: 처음에는 모항 둘레 2칸이 보이고, 맞닿은 바다에 항로를 그을 수 있다", () => {
  const { map, st, g } = setup();
  const home = map.homes[0];
  const v = R.teamView(map, st, 0);
  for (let i = 0; i < g.cells.length; i++) if (g.dist(i, home) <= 2) assert.equal(v.known[i], 1);
  const sea = g.nb[home].find((y: number) => map.k[y] === R.SEA)!;
  const act = R.actionFor(map, st, 0, sea, 0);
  assert.equal(act.kind, "route");
  assert.equal(act.cost, 1);
  const out = R.hit(map, st[sea], 0, act, sea, 0);
  assert.equal(out.done, true);
  assert.deepEqual(out.tile.rt, [0]);
  assert.equal(R.actionFor(map, [...st.slice(0, sea), out.tile, ...st.slice(sea + 1)], 0, sea, 0).kind, "none");
  assert.equal(R.actionFor(map, st, 0, home, 0).kind, "none");
  assert.equal(R.actionFor(map, st, 1, home, 0).kind, "none", "남의 모항은 빼앗을 수 없음");
});

test("규칙: 안개 걷기는 보이는 곳과 맞닿은 칸만, 정답 2개", () => {
  const { map, st, g } = setup();
  const v = R.teamView(map, st, 0);
  const edge = [...Array(g.cells.length).keys()].find((i) => !v.known[i] && g.nb[i].some((y: number) => v.known[y]))!;
  const far = [...Array(g.cells.length).keys()].find((i) => !v.known[i] && !g.nb[i].some((y: number) => v.known[y]));
  const a = R.actionFor(map, st, 0, edge, 0);
  assert.equal(a.kind, "fog");
  if (far !== undefined) assert.equal(R.actionFor(map, st, 0, far, 0).kind, "none");
  const one = R.hit(map, st[edge], 0, a, edge, 0);
  assert.equal(one.done, false);
  assert.equal(one.tile.p[0], 1);
  const two = R.hit(map, one.tile, 0, a, edge, 0);
  assert.equal(two.done, true);
  assert.deepEqual(two.tile.sn, [0]);
  st[edge] = two.tile;
  const v2 = R.teamView(map, st, 0);
  for (const y of g.nb[edge]) assert.equal(v2.known[y], 1, "걷은 칸의 둘레가 보임");
});

test("규칙: 깃발·깃발 높이·빼앗기·보호, 점수와 섬 주인", () => {
  const { map, st, g } = setup();
  // 넓은 섬 하나를 골라 그 섬 바닷가 칸 옆 바다를 두 팀 모두 항로로 둔다
  const big = map.islands.find((x: { size: number }) => x.size >= 2) ?? map.islands[0];
  const t0 = big.tiles.find((t: number) => map.h[t] === 1) ?? big.tiles[0];
  const sea = g.nb[t0].find((y: number) => map.k[y] === R.SEA || map.k[y] === R.VORTEX)!;
  st[sea] = { ...R.emptyTile(), rt: [0, 1], sn: [0, 1] };
  const cost = R.baseCost(map, t0);
  assert.equal(cost, big.size === 1 ? 3 : 4);
  let act = R.actionFor(map, st, 0, t0, 0);
  assert.equal(act.kind, "flag");
  let tile = st[t0];
  for (let i = 0; i < cost; i++) tile = R.hit(map, tile, 0, act, t0, 1000).tile;
  assert.equal(tile.o, 0);
  assert.equal(tile.l, cost);
  st[t0] = tile;
  // 우리 칸: 깃발 올리기
  act = R.actionFor(map, st, 0, t0, 1000);
  assert.equal(act.kind, "light");
  st[t0] = R.hit(map, st[t0], 0, act, t0, 1000).tile;
  assert.equal(st[t0].l, cost + 1);
  // 다른 팀: 보호 중에는 못 하고, 끝나면 깃발 높이만큼
  assert.equal(R.actionFor(map, st, 1, t0, 1000).kind, "none");
  const later = 1000 + R.GUARD_MS + 1;
  act = R.actionFor(map, st, 1, t0, later);
  assert.equal(act.kind, "capture");
  assert.equal(act.cost, cost + 1);
  tile = st[t0];
  for (let i = 0; i < cost + 1; i++) tile = R.hit(map, tile, 1, act, t0, later).tile;
  assert.equal(tile.o, 1);
  assert.equal(tile.l, cost, "빼앗은 칸의 깃발 높이는 처음 값");
  assert.deepEqual(tile.p, {}, "모은 정답은 처음부터");
  st[t0] = tile;
  // 점수: 칸 높이 합, 섬을 모두 가지면 2배
  const sc = R.scores(map, st, 2);
  assert.equal(sc[1].score, big.size >= 2 ? map.h[t0] : map.h[t0] * 1);
  big.tiles.forEach((t: number) => { st[t] = { ...R.emptyTile(), o: 1, l: 3 }; });
  const full = R.scores(map, st, 2)[1];
  const sum = big.tiles.reduce((s: number, t: number) => s + map.h[t], 0);
  assert.equal(full.score, big.size >= 2 ? sum * 2 : sum);
  assert.equal(full.owners, big.size >= 2 ? 1 : 0);
});

test("규칙: 순위는 점수 → 맞힌 수 → 팀 번호", () => {
  const list = [{ team: 0, score: 3 }, { team: 1, score: 5 }, { team: 2, score: 3 }];
  assert.deepEqual(R.ranking(list, [4, 0, 9]).map((x: { team: number }) => x.team), [1, 2, 0]);
});

test("DB 줄 ↔ 칸 상태, 학생에게는 우리 팀 것만", () => {
  const row = { idx: 3, o: 1, l: 5, g: "2026-12-17T00:00:30.000Z", p: { "0": 2, "1": 3 }, rt: [0], sn: [1], ver: 2 };
  const t = rowToTile(row);
  assert.equal(t.g, Date.parse("2026-12-17T00:00:30.000Z"));
  assert.deepEqual(tileToRow(t), { o: 1, l: 5, g: "2026-12-17T00:00:30.000Z", p: { "0": 2, "1": 3 }, rt: [0], sn: [1] });
  const st = tilesFromRows([row], 5);
  assert.equal(st.length, 5);
  assert.equal(st[0].o, -1);
  const now = Date.parse("2026-12-17T00:00:10.000Z");
  assert.deepEqual(viewFor(st, 0, now)[3], [1, 5, 2, 1, 0, 20, { "1": 3 }]);   // 일곱째 = 다른 모둠이 모은 정답
  assert.deepEqual(viewFor(st, 1, now)[3], [1, 5, 3, 0, 1, 20, { "0": 2 }]);
  assert.equal(viewFor(st, 0, now)[0].length, 6);   // 다른 모둠 정답이 없으면 여섯 값 그대로
  assert.equal(tileArg(3, 5), 3);
  assert.equal(tileArg(5, 5), null);
  assert.equal(tileArg("3", 5), null);
  assert.equal(tileArg(-1, 5), null);
});

// ── 한 대로 차례 경기(site/js/turn-core.js, 서버 없음) ──
import * as T from "../../../site/js/turn-core.js";

test("차례 경기: 설정 검사·차례 순서·시계·끝", () => {
  assert.deepEqual(T.normTurnCfg({ groups: 9, sec: 7, rounds: 7, pack: null }), { groups: 4, names: ["", "", "", ""], pack: { ...P.DEFAULT_PACK, kinds: [...P.DEFAULT_PACK.kinds] }, sec: 60, rounds: 4, size: "m" });
  assert.equal(T.normTurnCfg({ sec: 75 }).sec, 75);   // 직접 넣은 차례 시간(10~180초)
  assert.equal(T.normTurnCfg({ sec: 200 }).sec, 60);
  assert.equal(T.normTurnCfg({ sec: 12.5 }).sec, 60);
  assert.deepEqual(T.normTurnCfg({ groups: 2, names: ["  햇살 모둠", "아주아주긴이름이에요", "남는 이름"] }).names, ["햇살", "아주아주긴이"]);
  const g = T.newGame({ groups: 2, sec: 20, rounds: 3 }, 42);
  assert.ok(T.validGame(g));
  assert.equal(g.map.homes.length, 2);
  assert.equal(T.teamOf(g), 0); assert.equal(T.roundOf(g), 1);
  assert.equal(T.advance(g, 5000), false); assert.equal(g.left, 15000); assert.equal(g.ms, 5000);
  assert.equal(T.advance(g, 99999), true); assert.equal(g.ms, 20000);   // 남은 시간보다 더 가지 않음
  const seen = [];
  do { seen.push([T.teamOf(g), T.roundOf(g)]); } while (T.nextTurn(g));
  assert.deepEqual(seen, [[0, 1], [1, 1], [0, 2], [1, 2], [0, 3], [1, 3]]);
  assert.ok(T.isOver(g));
  assert.equal(g.left, 20000);
  assert.equal(T.estimateMin({ groups: 4, rounds: 4, sec: 30 }), 11);
});

test("차례 경기: 문제 4개 줄, 정답은 고른 칸에 쌓이고 오답·칸 없음은 땅을 주지 않음", () => {
  const g = T.newGame({ groups: 2, sec: 30, rounds: 3 }, 7);
  const q = T.fillQueue([], g.cfg.pack, R.rng(1));
  assert.equal(q.length, T.QUEUE);
  assert.ok(q.every((x) => typeof x.t === "string" && Number.isInteger(x.a)));
  assert.deepEqual(T.fillQueue(q.slice(1), g.cfg.pack).slice(0, 3), q.slice(1));   // 앞 문제는 그대로, 뒤에만 더함
  assert.deepEqual(T.answer(g, -1, true), { right: true, applied: false, kind: "none", why: "먼저 지도에서 갈 곳을 골라요." });
  assert.equal(g.correct[0], 1);
  assert.equal(T.answer(g, -1, false).right, false);
  assert.equal(g.wrong[0], 1);
  // 모항 옆 바다(항로 1개)
  const grid = R.grid(g.map.R);
  const sea = grid.nb[g.map.homes[0]].find((i) => g.map.k[i] === R.SEA);
  const r = T.answer(g, sea, true);
  assert.equal(r.kind, "route"); assert.ok(r.done);
  assert.ok(g.st[sea].rt.includes(0));
  T.nextTurn(g);
  assert.deepEqual(g.last, { team: 0, right: 2, wrong: 1, gained: 0 });
  assert.equal(T.teamOf(g), 1);
  const s = T.standings(g);
  assert.equal(s.length, 2); assert.equal(s[0].rank, 1);
});

test("차례 경기: 보호 시간은 경기 시계로(쉬는 동안 멈춤)", () => {
  const g = T.newGame({ groups: 2, sec: 30, rounds: 3 }, 11);
  // 0모둠 섬 칸을 직접 주고, 1모둠이 맞닿은 상태를 만들어 빼앗기 검사
  const land = g.map.k.findIndex((k, i) => k === R.LAND);
  g.st[land] = { o: 0, l: 1, g: g.ms + R.GUARD_MS, p: {}, rt: [], sn: [] };
  for (const y of R.grid(g.map.R).nb[land]) if (g.map.k[y] === R.SEA) g.st[y].rt.push(1);
  T.nextTurn(g);   // 1모둠 차례
  assert.equal(R.actionFor(g.map, g.st, 1, land, g.ms).kind, "none");   // 아직 보호 중(시계가 안 갔음)
  T.advance(g, R.GUARD_MS);
  assert.equal(R.actionFor(g.map, g.st, 1, land, g.ms).kind, "capture");
});

import * as N from "../_shared/teams.js";   // 공통 모둠 이름(/shared/teams.js 의 서버 사본)
test("모둠 이름: 다듬기·빈칸과 겹침은 자동 이름·화면 이름", () => {
  assert.equal(N.cleanName("  햇살   모둠 "), "햇살");
  assert.equal(N.cleanName("일곱글자넘는이름"), "일곱글자넘는");
  const names = N.fillNames(["햇살", "햇살", "", "바람모둠"], 4, R.rng(3));
  assert.equal(names.length, 4); assert.equal(names[0], "햇살"); assert.equal(names[3], "바람");
  assert.equal(new Set(names).size, 4);
  assert.ok(names.every((x) => x && x.length <= N.NAME_MAX));
  assert.equal(N.teamName(["햇살"], 0), "햇살 모둠");
  assert.equal(N.teamName([], 2), "3모둠");
  assert.equal(N.teamName(["7"], 0), "7모둠");
});

test("판: 가장 큰 섬은 가운데(산꼭대기), 모둠 항구는 가장자리 고리, 항구끼리 붙지 않음", () => {
  for (const [teams, solo] of [[2, false], [4, false], [6, false], [8, false], [30, true], [36, true]]) {
    for (let seed = 1; seed <= 6; seed++) {
      const m = R.generateMap({ teams, solo, seed }), g = R.grid(m.R), c = g.at.get("0,0");
      const big = Math.max(...m.islands.map((x) => x.size));
      assert.ok(m.i[c] >= 0 && m.islands[m.i[c]].size === big, `가운데 섬 ${teams} ${seed}`);
      assert.equal(m.islands.filter((x) => x.size === big).length, 1);
      assert.equal(m.h[c], 3);
      assert.equal(m.homes.length, teams);
      if (!solo) assert.ok(m.homes.every((x) => g.ring0(x) === m.R - 1), `모둠 항구는 가장자리 ${teams} ${seed}`);
      assert.ok(m.homes.every((x) => g.nb[x].every((y) => !m.homes.includes(y))));
    }
  }
});

test("차례 경기 지도 크기: 작게 < 보통 < 넓게 < 아주 넓게, 기본값은 보통, 이상한 값도 보통", () => {
  const cells = T.MAP_SIZES.map((s) => T.mapCells(T.normTurnCfg({ groups: 4, size: s.id })));
  for (let i = 1; i < cells.length; i++) assert.ok(cells[i] > cells[i - 1], `${cells}`);
  assert.equal(T.normTurnCfg({}).size, "m");
  assert.equal(T.normTurnCfg({ size: "huge" }).size, "m");
  for (const s of T.MAP_SIZES) {
    const g = T.newGame({ groups: 6, size: s.id }, 7);
    assert.equal(g.map.k.length, T.mapCells(g.cfg));
    assert.equal(g.map.homes.length, 6);
    assert.ok(T.validGame(g));
  }
  // 저장해 둔 예전 경기(크기 없음)도 이어서 할 수 있어요
  const old = T.newGame({ groups: 3 }, 3); delete old.cfg.size;
  assert.ok(T.validGame(old));
  // 서버 쪽 기본 지도는 그대로(grow 없음 = 예전과 같은 지도)
  assert.deepEqual(R.generateMap({ teams: 4, seed: 5 }), R.generateMap({ teams: 4, seed: 5, grow: 0 }));
});

test("차례 경기 유리병 편지·아이템: 병 자리, 항로로 열기, 망원경·한 칸 더·정답 2배", () => {
  const g = T.newGame({ groups: 4 }, 21);
  const G = R.grid(g.map.R);
  assert.ok(g.boxes.length >= 6 && g.boxes.length <= 10, `${g.boxes.length}`);
  for (const b of g.boxes) {
    assert.equal(g.map.k[b], R.SEA);
    assert.ok(g.map.homes.slice(0, 4).every((h) => G.dist(b, h) >= 2));
  }
  assert.deepEqual(T.newGame({ groups: 4 }, 21).boxes, g.boxes);   // 같은 씨앗이면 같은 자리
  // 상자 칸에 항로를 다 그으면 아이템 하나
  const box = g.boxes[0];
  g.st[box] = { ...g.st[box], sn: [0] };
  G.nb[box].forEach((y) => { g.st[y] = { ...g.st[y], rt: [0] }; });   // 둘레에 우리 항로(맞닿게)
  const r = T.answer(g, box, true, () => 0);
  assert.equal(r.done, true); assert.equal(r.found, "scope");
  assert.ok(!g.boxes.includes(box)); assert.equal(g.bag[0].scope, 1);
  // 망원경: 고른 칸과 둘레가 보여요
  const far = [...g.map.k.keys()].find((i) => G.dist(i, g.map.homes[0]) >= 6);
  assert.equal(T.viewOf(g).known[far], 0);
  assert.equal(T.useItem(g, "scope", far).ok, true);
  assert.equal(T.viewOf(g).known[far], 1); assert.equal(g.bag[0].scope, 0);
  assert.equal(T.useItem(g, "scope", far).ok, false);
  // 한 칸 더: 도전할 수 있는 칸이 넓어져요
  g.bag[0].step = 1;
  const before = T.viewOf(g).reach.reduce((a, b) => a + b, 0);
  assert.equal(T.useItem(g, "step").ok, true);
  assert.ok(T.viewOf(g).reach.reduce((a, b) => a + b, 0) > before);
  assert.equal(T.useItem(g, "step").ok, false);   // 가방에 없음
  // 정답 2배: 섬 칸에 한 번에 두 개
  g.bag[0].double = 1; T.useItem(g, "double");
  const v = T.viewOf(g);
  const isl = [...g.map.k.keys()].find((i) => g.map.k[i] === R.LAND && v.reach[i] && v.known[i] && g.st[i].o < 0 && R.baseCost(g.map, i) >= 4);
  assert.ok(isl !== undefined);
  const r2 = T.answer(g, isl, true); assert.equal(r2.twice, true); assert.equal(g.st[isl].p[0], 2);
  assert.equal(T.armedOf(g).double, false);   // 한 번 쓰면 꺼져요
  const r3 = T.answer(g, isl, true); assert.equal(r3.twice, false); assert.equal(g.st[isl].p[0], 3);
  // 한 칸 더(한 번): 먼 바다 칸 하나에 항로를 다 그으면 꺼져요. 안 쓴 채 차례가 끝나도 남아요
  assert.equal(T.armedOf(g).step, true);
  T.nextTurn(g); for (let i = 1; i < 4; i++) T.nextTurn(g);   // 한 바퀴 돌아 다시 0모둠
  assert.equal(T.armedOf(g, 0).step, true);
  const base = R.teamView(g.map, g.st, 0), wide = T.viewOf(g);
  const sea = [...g.map.k.keys()].find((i) => g.map.k[i] === R.SEA && wide.reach[i] && !base.reach[i] && wide.known[i] && !g.st[i].rt.includes(0));
  assert.ok(sea !== undefined);
  const r4 = T.answer(g, sea, true); assert.equal(r4.done, true); assert.equal(r4.far, true);
  assert.equal(T.armedOf(g, 0).step, false);
  // 예전 저장(가방 없음)도 이어 하기
  const old = T.newGame({ groups: 2 }, 5); delete old.bag; delete old.boxes;
  assert.ok(T.validGame(old)); assert.equal(old.bag.length, 2);
});

test("차례 경기 바퀴 제한 없음: 끝나지 않고 계속 돌아요(선생님이 그만하기)", () => {
  const g = T.newGame({ groups: 3, rounds: 0 }, 4);
  assert.equal(g.cfg.rounds, 0);
  assert.equal(T.estimateMin(g.cfg), 0);
  for (let i = 0; i < 50; i++) assert.equal(T.nextTurn(g), true);
  assert.equal(T.isOver(g), false);
  assert.equal(T.roundOf(g), 17);
  assert.ok(T.validGame(JSON.parse(JSON.stringify(g))));
});

test("반별 경기: 반 인원에 맞춘 정답 수(classMult · actionFor mult)", () => {
  assert.equal(R.classMult([20, 20], 0), 1);
  assert.equal(R.classMult([22, 20], 0), 1.05);
  assert.equal(R.classMult([22, 20], 1), 0.95);
  assert.equal(R.classMult([0, 20], 0), 1, "아직 아무도 없는 반은 1");
  assert.equal(R.classMult([40, 5], 0), 1.78);
  assert.equal(R.classMult([60, 1, 1], 0), 2, "많아도 2배까지");
  assert.equal(R.classMult([1, 60], 0), 0.5, "적어도 절반까지");
  const map = R.generateMap({ teams: 2, seed: 5 });
  const st = map.k.map(() => R.emptyTile());
  const g = R.grid(map.R);
  const fog = map.k.findIndex((_, i) => R.actionFor(map, st, 0, i, 0).kind === "fog");
  const base = R.actionFor(map, st, 0, fog, 0);
  assert.equal(R.actionFor(map, st, 0, fog, 0, undefined, 1).cost, base.cost);
  assert.equal(R.actionFor(map, st, 0, fog, 0, R.teamView(map, st, 0), 2).cost, base.cost * 2);
  assert.ok(R.actionFor(map, st, 0, fog, 0, R.teamView(map, st, 0), 0.1).cost >= 1, "최소 1");
  assert.ok(g.cells.length > 0);
});

test("미스터리 상자: 판마다 같은 자리, 항구와 떨어지고 서로 붙지 않음, 처음 항로가 그어지면 열림", () => {
  const map = R.generateMap({ teams: 4, seed: 11 });
  const a = R.placeBoxes(map, 4), b = R.placeBoxes(map, 4);
  assert.deepEqual(a, b, "같은 판 = 같은 상자 자리(서버·교사 화면·학생 화면이 따로 계산해도 같음)");
  assert.equal(a.length, 10);
  const g = R.grid(map.R);
  for (const x of a) {
    assert.equal(map.k[x], R.SEA);
    for (const h of map.homes.slice(0, 4)) assert.ok(g.dist(x, h) >= 2);
    for (const y of a) if (y !== x) assert.ok(g.dist(x, y) >= 2);
  }
  const st = map.k.map(() => R.emptyTile());
  assert.equal(R.boxesLeft(a, st).length, 10);
  st[a[0]].rt = [2];
  assert.deepEqual(R.boxesLeft(a, st), a.slice(1), "항로가 있는 상자 칸 = 열린 상자");
  assert.deepEqual(R.scopeCells(map, a[0]).sort(), [a[0], ...g.nb[a[0]]].sort());
  assert.deepEqual(R.ITEM_IDS, ["scope", "step", "double"]);
});

test("해적 도전: 해적은 단계가 높을수록 더 많이 풀고, 시간이 다 되면 끝나고, 결과는 서버로 보낼 모양", async () => {
  const { createPractice, BOT } = await import("../../../site/js/practice-core.js");
  const run = async (lv: number) => {
    let t = 1_000_000;
    const g = createPractice({ pack: { v: 2, kinds: ["add.le9"] }, lv, minutes: 3, rnd: R.rng(5), clock: () => t });
    let s = await g.state();
    const map = s.map;
    assert.equal(s.mode, "practice"); assert.equal(s.status, "running"); assert.ok(s.map); assert.equal(s.homes.length, 2);
    assert.equal(s.question.a, undefined, "정답은 화면에 보내지 않아요");
    // 학생: 6초마다 정답, 할 수 있는 칸 중 첫 칸
    while (t < 1_000_000 + 3 * 60_000) {
      t += 6000;
      s = await g.state();
      if (s.status !== "running") break;
      const st = s.tiles.map((x: number[]) => ({ o: x[0], l: x[1], g: 0, p: x[2] ? { 0: x[2] } : {}, rt: x[3] ? [0] : [], sn: x[4] ? [0] : [] }));
      const view = R.teamView(map, st, 0);
      const i = st.findIndex((_: unknown, k: number) => R.actionFor(map, st, 0, k, t, view).kind !== "none");
      // 정답 맞히기: 문제를 다시 만들 수 없으니, 엔진 안의 문제 번호로 아무 답(틀림)도 시험
      await g.answer(s.question.n, "0", i);
    }
    t += 10_000;
    s = await g.state();
    assert.equal(s.status, "ended");
    const r = g.result();
    assert.equal(r.lv, lv); assert.equal(r.secs, 180); assert.ok(r.correct + r.wrong > 20);
    return r;
  };
  const easy = await run(0), hard = await run(9);
  assert.ok(hard.bot > easy.bot, `10단계(${hard.bot})가 1단계(${easy.bot})보다 점수가 높아요`);
  assert.equal(BOT.length, R.PIRATE_STAGES);
  for (let i = 1; i < BOT.length; i++) assert.ok(BOT[i].ms < BOT[i - 1].ms && BOT[i].acc > BOT[i - 1].acc, "단계가 오를수록 빠르고 정확해요");
});

test("해적 도전: 별과 열린 단계(차례로 깨기 · 한 단계만)", () => {
  assert.equal(R.starsOf(3, 3), 0); assert.equal(R.starsOf(2, 5), 0);
  assert.equal(R.starsOf(4, 3), 1); assert.equal(R.starsOf(5, 3), 2); assert.equal(R.starsOf(6, 3), 3); assert.equal(R.starsOf(1, 0), 1);
  const rows = [{ lv: 0, won: true, score: 9, bot: 3, correct: 10 }, { lv: 1, won: true, score: 5, bot: 4, correct: 7 }, { lv: 2, won: false, score: 2, bot: 6, correct: 4 }];
  const p = R.practiceProgress(rows);
  assert.deepEqual(p.stars.slice(0, 4), [3, 1, 0, 0]); assert.equal(p.top, 1); assert.equal(p.open, 2); assert.equal(p.runs, 3); assert.equal(p.wins, 2); assert.equal(p.best, 10);
  assert.equal(R.practiceProgress([]).open, 0, "처음에는 1단계만");
  assert.equal(R.practiceProgress(rows, { climb: false, lv: 6 }).open, 6, "한 단계만이면 선생님이 정한 단계");
  const all = R.practiceProgress(Array.from({ length: 10 }, (_, i) => ({ lv: i, won: true, score: 5, bot: 1, correct: 5 })));
  assert.equal(all.open, 9, "10단계를 깨도 열린 단계는 10단계까지");
});

test("체험판 모둠 태블릿 경기: PC 판 → 태블릿 화면 상태, 일찍 끝내기", async () => {
  const { createGroupGame, okSnap, teamState, GROUP_MAX } = await import("../../../site/js/group-core.js");
  let t = 5_000_000;
  const g = createGroupGame({ pack: { v: 2, kinds: ["add.le9"] }, names: ["햇살 모둠", "구름 모둠", "바람 모둠"], minutes: 99, rnd: R.rng(3), clock: () => t });
  assert.equal(g.teams, 3); assert.equal(g.endAt - 5_000_000, 30 * 60_000, "한 판은 30분까지");
  let snap = JSON.parse(JSON.stringify(g.snapshot()));   // 방송은 JSON 으로 오가요
  assert.ok(okSnap(snap, g.map)); assert.equal(snap.status, "running"); assert.equal(snap.tm.length, 3);
  assert.equal(snap.tm[0].q.a, undefined, "정답은 태블릿에 보내지 않아요");
  const s0 = teamState(g.map, snap, 1, { withMap: true });
  assert.equal(s0.mode, "random"); assert.equal(s0.me.team, 1); assert.equal(s0.me.label, "구름 모둠"); assert.ok(s0.map); assert.equal(s0.tiles.length, g.map.k.length);
  // 모둠 1: 자기 항구 둘레 안개 칸에 틀린 답 → 결과가 판에 실려 와요(rid)
  const view = R.teamView(g.map, g.st, 1);
  const tile = g.st.findIndex((_: unknown, k: number) => R.actionFor(g.map, g.st, 1, k, t, view).kind === "fog");
  g.answer(1, 7, snap.tm[1].q.n, "-1", tile);
  snap = JSON.parse(JSON.stringify(g.snapshot()));
  assert.equal(snap.tm[1].res.rid, 7); assert.equal(snap.tm[1].res.result.right, false); assert.equal(snap.tm[1].w, 1);
  g.answer(1, 8, 999, "1", tile);
  assert.equal(g.snapshot().tm[1].res.result.stale, true, "지난 문제 번호면 다시 풀게");
  g.answer(9, 1, 1, "1", tile);   // 없는 모둠은 무시
  assert.ok(!okSnap({ ...snap, st: snap.st.slice(1) }, g.map), "모양이 틀린 판은 버려요");
  assert.ok(!okSnap({ ...snap, names: Array(GROUP_MAX + 1).fill("x"), tm: Array(GROUP_MAX + 1).fill({}) }, g.map));
  t += 60_000;
  g.end();
  assert.equal(g.over, true); assert.equal(g.snapshot().status, "ended", "선생님이 끝내면 바로 끝");
  assert.equal(g.snapshot().tm[0].q, null);
});

test("시작 항구: 개인전에 들어온 학생들의 항구는 판에 고르게 흩어지고, 가까운 섬 양도 비슷하다", () => {
  const ang = (m: any, x: number) => { const c = R.grid(m.R).cells[x]; return Math.atan2(1.5 * c.r, Math.sqrt(3) * (c.q + c.r / 2)); };
  for (const [teams, n] of [[8, 4], [10, 6], [7, 3], [6, 2]]) {
    const used = [...Array(n).keys()];
    for (const seed of [1, 42, 777, 123456]) {
      const m = R.fairMap({ teams, solo: true, seed, used }, used);
      const a = used.map((t) => ang(m, m.homes[t])).sort((x, y) => x - y);
      const gaps = a.map((v, i) => ((i ? v - a[i - 1] : v - a[n - 1] + 2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI));
      assert.ok(Math.min(...gaps) > (2 * Math.PI / n) * 0.5, `${teams}칸 ${n}명 seed ${seed}: 항구가 한쪽에 몰리지 않는다`);
      assert.ok(R.homeSpread(m, used) <= 3, "항구 가까운 섬 칸 수 차이가 작다");
      assert.deepEqual(R.fairMap({ teams, solo: true, seed, used }, used), m, "같은 seed 면 같은 판");
    }
  }
});

test("오답 쉬기: 빨리 찍을수록 오래 쉬고, 생각하다 틀리면 짧게 쉰다", () => {
  const T = 1_000_000;
  const q = (o: Record<string, unknown>) => ({ t: "7 + 8", a: 15, at: T, ...o });
  const at = (s: number) => T + s * 1000;
  // 기본값(평균 없음): 숫자 8초 × 0.5 = 4 − 생각 1초 = 3초
  assert.equal(R.answerTiming(q({}), false, at(1)).wait, 3);
  // 평균 20초 숫자 문제: 1초 만에 찍으면 9초, 10초 생각하다 틀리면 2초(최소)
  assert.equal(R.answerTiming(q({ avg: 20 }), false, at(1)).wait, 9);
  assert.equal(R.answerTiming(q({ avg: 20 }), false, at(10)).wait, 2);
  // 고르기 문제를 1초 만에 찍으면 15초(최대)
  assert.equal(R.answerTiming(q({ avg: 20, f: "choice" }), false, at(1)).wait, 15);
  // 연달아 틀리면 1초씩 더, 15초까지
  assert.equal(R.answerTiming(q({ avg: 20, miss: 2 }), false, at(1)).wait, 11);
  assert.equal(R.answerTiming(q({ avg: 20, miss: 9 }), false, at(1)).wait, 15);
  // 다음 문제: 쉬기 끝(hold)부터 생각 시간을 잼, 맞히면 miss·hold 없음, 평균은 이어 감
  const w = R.answerTiming(q({ avg: 20 }), false, at(1));
  assert.deepEqual(w.next, { at: at(1) + 9000, avg: 20, miss: 1, hold: at(1) + 9000 });
  const ok = R.answerTiming(q({ avg: 20, miss: 3 }), true, at(10));
  assert.deepEqual(ok, { wait: 0, think: 10, next: { at: at(10), avg: 17 } });
  // 1초 만에 맞힌 것(찍어 맞힘)은 평균에 넣지 않음, at 없는 옛 문제도 깨지지 않음
  assert.equal(R.answerTiming(q({ avg: 20 }), true, at(1)).next.avg, 20);
  assert.equal(R.answerTiming({ t: "1 + 1", a: 2 }, false, T).wait, 4);
  // 관리자 화면 값: 숫자 비율 1.0·최대 20초 → 평균 20초 문제를 1초 만에 찍으면 19초
  assert.equal(R.answerTiming(q({ avg: 20 }), false, at(1), { ...R.WAIT_DEFAULTS, wrong_rate_num: 1, wrong_max: 20 }).wait, 19);
  // 비율 0 이면 늘 최소 2초, 포털 기본값과 같은 키·값
  assert.equal(R.answerTiming(q({ avg: 20 }), false, at(1), { ...R.WAIT_DEFAULTS, wrong_rate_num: 0 }).wait, 2);
});
