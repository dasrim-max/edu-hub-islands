// 가짜 서버(브라우저 저장소 localStorage): 교사 api-teacher.js·학생 api-student.js 와 같은 모양. 배포하지 않아요(site/ 밖).
// 같은 브라우저에서 교사 화면 탭과 학생 화면 탭이 같은 데이터를 봐요. 규칙·문제는 실제와 같은 site/js/rules.js·쌤허브 공통 /shared/quiz.js 를 써요.
// 서버 함수(supabase/functions/islands-student/index.ts)와 DB 함수(islands_start·islands_join)가 하는 일을 흉내 내요.
import { practiceProgress, wrongWait } from "../site/js/rules.js";
import { ITEM_HOLD_SECS, ITEM_IDS, actionFor, boxesLeft, classMult, emptyTile, hit, placeBoxes, ranking, scopeCells, scores, teamView, widenReach } from "../site/js/rules.js";
import { answerText, isRight, makeQuestion, normPack, publicQuestion } from "/shared/quiz.js";

const KEY = "isl-demo-v1";
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2));
const NICK = ["파란고래", "노란여우", "초록거북", "빨간참새", "보라나비", "하늘토끼", "주황펭귄", "분홍돌고래", "은빛물개", "금빛해마", "하얀갈매기", "까만문어"];
export const STUDENTS = NICK.map((nickname, i) => ({ id: `stu-${i + 1}`, grade: 2, class_no: 3, number: i + 1, nickname }));
const stuOf = (id) => STUDENTS.find((s) => s.id === id) || null;
export const nameOf = (s) => (s ? `${s.number}번 · ${s.nickname}` : "이름 없음");

const seed = () => ({ matches: [], players: [], teams: [], tiles: [], classes: [] });
export const ME = "teacher-me";   // 이 화면의 선생님(반별 경기: 다른 반은 가짜 선생님)
let db = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); } })();
const sync = () => { try { db = JSON.parse(localStorage.getItem(KEY)) || db; } catch { /* 첫 사용 */ } };
const classesOf = (id) => (db.classes ||= []).filter((c) => c.match_id === id).sort((a, b) => a.team - b.team);
const save = () => localStorage.setItem(KEY, JSON.stringify(db));
export const reset = () => { localStorage.removeItem(KEY); db = seed(); save(); };
const delay = () => new Promise((r) => setTimeout(r, 40));
const fail = (message, code = "P0001") => { const e = new Error(message); e.code = code; throw e; };
const matchOf = (id) => db.matches.find((m) => m.id === id);
const tilesOf = (id) => db.tiles.filter((t) => t.match_id === id).sort((a, b) => a.idx - b.idx);
const stOf = (id) => tilesOf(id).map((r) => ({ o: r.o, l: r.l, g: r.g ? Date.parse(r.g) : 0, p: { ...r.p }, rt: [...r.rt], sn: [...r.sn] }));
const writeTile = (mid, idx, t) => { const r = db.tiles.find((x) => x.match_id === mid && x.idx === idx); Object.assign(r, { o: t.o, l: t.l, g: t.g ? new Date(t.g).toISOString() : null, p: t.p, rt: t.rt, sn: t.sn }); };
const withStu = (p) => ({ ...p, student: stuOf(p.student_id) });
const timeUp = (m) => m.status === "running" && Date.parse(m.ends_at) <= Date.now();

export const teacher = {
  uid: ME,
  async listMatches() {
    sync(); await delay();
    return db.matches.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).map((m) => {
      if (m.mode === "practice") { const rs = (db.runs ||= []).filter((r) => r.match_id === m.id); return { ...m, players: new Set(rs.map((r) => r.student_id)).size, correct: rs.reduce((s, r) => s + r.correct, 0) }; }
      const ps = db.players.filter((p) => p.match_id === m.id);
      return { ...m, players: ps.length, correct: ps.reduce((s, p) => s + p.correct, 0) };
    });
  },
  async getMatch(id) { sync(); await delay(); return matchOf(id) || null; },
  async createMatch({ mode, groups, pack, minutes, names = [], practice = null }) {
    sync();
    if (db.matches.some((m) => m.status !== "ended")) fail("이미 열린 경기가 있어요.", "23505");
    const cls = mode === "class", pr = mode === "practice";
    const m = { id: uid(), teacher_id: ME, code: cls ? "K7M2QX" : null, mode, groups: mode === "solo" || cls || pr ? null : groups, names: mode === "solo" || cls || pr ? [] : names, pack, minutes, status: "lobby", assign: {}, map: null, created_at: new Date().toISOString(), started_at: null, ends_at: null, ended_at: null,
      practice: pr ? { lv: practice?.lv ?? 0, climb: practice?.climb !== false, free: practice?.free !== false } : null };
    db.matches.push(m);
    if (cls) (db.classes ||= []).push({ match_id: m.id, team: 0, label: "2학년 3반", teacher_id: ME });
    save(); return m;
  },
  async deleteMatch(id) { sync(); for (const k of ["players", "teams", "tiles"]) db[k] = db[k].filter((x) => x.match_id !== id); db.matches = db.matches.filter((m) => m.id !== id); save(); },
  async endMatch(id) { sync(); const m = matchOf(id); if (m && m.status !== "ended") { m.status = "ended"; m.ended_at = new Date().toISOString(); save(); } },
  async loadRuns(id) { sync(); await delay(); return (db.runs ||= []).filter((r) => r.match_id === id).sort((a, b) => b.created_at.localeCompare(a.created_at)).map((r) => ({ ...r, student: stuOf(r.student_id) })); },
  async start(id, map) {
    sync();
    const m = matchOf(id);
    if (m.status !== "lobby") fail("이미 시작한 경기예요.");
    const ps = db.players.filter((p) => p.match_id === id);
    if (m.mode === "solo" && !ps.length) fail("아직 들어온 학생이 없어요.");
    if (m.mode === "class" && classesOf(id).length < 2) fail("반이 두 개 이상 들어와야 시작할 수 있어요");
    const teams = m.mode === "solo" ? Math.max(...ps.map((p) => p.team)) + 1 : m.mode === "class" ? classesOf(id).length : m.groups;
    map.k.forEach((_, idx) => db.tiles.push({ match_id: id, idx, ...emptyTile(), g: null, ver: 0 }));
    for (let t = 0; t < teams; t++) db.teams.push({ match_id: id, idx: t, home: map.homes[t], student_id: m.mode === "solo" ? ps.find((p) => p.team === t)?.student_id ?? null : null });
    Object.assign(m, { map, status: "running", started_at: new Date().toISOString(), ends_at: new Date(Date.now() + m.minutes * 60000).toISOString() });
    save(); return m;
  },
  async setNames(id, names) { sync(); matchOf(id).names = names; save(); },
  async setAssign(id, assign) { sync(); matchOf(id).assign = assign; save(); },
  async setTeam(id, sid, team) { sync(); db.players.find((p) => p.match_id === id && p.student_id === sid).team = team; save(); },
  async loadPlayers(id) { sync(); await delay(); return db.players.filter((p) => p.match_id === id && (matchOf(id)?.mode !== "class" || p.team === 0)).map(withStu); },   // 반별: 우리 반만
  async loadClasses(id) { sync(); await delay(); return classesOf(id); },
  async teamTotals(id) { sync(); await delay(); return classesOf(id).map((c) => { const ps = db.players.filter((p) => p.match_id === id && p.team === c.team); return { team: c.team, players: ps.length, correct: ps.reduce((a, p) => a + p.correct, 0) }; }); },
  async joinClass() { fail("시안에서는 다른 선생님 반으로 들어가기를 해 볼 수 없어요(__demo.fakeClasses 로 다른 반을 넣어요)"); },
  async leaveClass(id) { sync(); db.classes = (db.classes || []).filter((c) => !(c.match_id === id && c.teacher_id === ME)); save(); },
  async loadBoard(id) { sync(); await delay(); return { tiles: tilesOf(id), teams: db.teams.filter((t) => t.match_id === id).sort((a, b) => a.idx - b.idx).map((t) => ({ ...t, student: stuOf(t.student_id) })) }; },
  async listStudents() { await delay(); return STUDENTS; },
};

/** islands_join 흉내 */
function join(m, sid) {
  let p = db.players.find((x) => x.match_id === m.id && x.student_id === sid);
  if (p) return p;
  if (m.status === "ended") fail("ended");
  const ps = db.players.filter((x) => x.match_id === m.id);
  let team;
  if (m.mode === "solo") {
    team = ps.length ? Math.max(...ps.map((x) => x.team)) + 1 : 0;
    if (m.status === "running") {
      if (team >= m.map.homes.length) fail("full");
      db.teams.push({ match_id: m.id, idx: team, home: m.map.homes[team], student_id: sid });
    }
  } else if (m.mode === "class") {
    const n = classesOf(m.id).length || 1;
    team = (Number(String(sid).replace(/\D/g, "")) || 0) % n;   // 시안: 학생을 반마다 나눠요(1번 학생이 우리 반)
    if (sid === "stu-1") team = 0;
  } else {
    const a = m.mode === "pick" ? m.assign?.[sid] : undefined;
    team = Number.isInteger(a) && a < m.groups ? a : [...Array(m.groups).keys()].sort((x, y) => ps.filter((q) => q.team === x).length - ps.filter((q) => q.team === y).length || x - y)[0];
  }
  p = { match_id: m.id, student_id: sid, team, q: null, qn: 0, correct: 0, wrong: 0, streak: 0, best: 0, joined_at: new Date().toISOString(), seen_at: new Date().toISOString() };
  db.players.push(p); save();
  return p;
}

const teamRow = (m, team) => db.teams.find((t) => t.match_id === m.id && t.idx === team);
const fxOn = (row, k) => !!row?.fx?.[k] && row.fx[k] > Date.now();
/** 칸 하나에 정답 하나(서버 answer 의 칸 고치기: 한 칸 더·정답 2배·유리병 편지까지) */
function applyHit(m, team, tile) {
  const st = stOf(m.id), row = teamRow(m, team), now = Date.now();
  const baseView = teamView(m.map, st, team);
  const view = fxOn(row, "step") ? widenReach(baseView) : baseView;
  const far = fxOn(row, "step") && !baseView.reach[tile];
  const act = actionFor(m.map, st, team, tile, now, view);
  if (act.kind === "none") return { applied: false, why: act.why };
  let out = hit(m.map, st[tile], team, act, tile, now), twice = false;
  if (fxOn(row, "double") && !out.done) {
    const st2 = st.slice(); st2[tile] = out.tile;
    const again = actionFor(m.map, st2, team, tile, now, view);
    if (again.kind === act.kind) { out = hit(m.map, out.tile, team, again, tile, now); twice = true; delete row.fx.double; }   // 한 번 쓰면 꺼져요
  }
  const boxes = placeBoxes(m.map, db.teams.filter((t) => t.match_id === m.id).length);
  const opened = act.kind === "route" && out.done && boxes.includes(tile) && !st[tile].rt.length;
  writeTile(m.id, tile, out.tile);
  const r = { applied: true, kind: act.kind, done: out.done, gained: out.gained, twice };
  if (far && out.done && act.kind !== "fog") { delete row.fx.step; r.far = true; }
  if (opened && row) { const f = ITEM_IDS[Math.floor(Math.random() * ITEM_IDS.length)]; row.bag = { ...(row.bag || {}), [f]: ((row.bag || {})[f] || 0) + 1 }; r.found = f; }
  return r;
}

function stateFor(m, p, haveMap, extra = {}) {
  const status = timeUp(m) ? "ended" : m.status;
  const labels = m.mode === "class" ? classesOf(m.id).map((c) => c.label) : undefined;
  const base = { ok: true, status, mode: m.mode, groups: m.groups, names: m.names ?? [], labels, mult: m.mode === "class" ? classMult(classesOf(m.id).map((c) => db.players.filter((x) => x.match_id === m.id && x.team === c.team).length), p.team) : 1, now: Date.now(), ends_at: m.ends_at, minutes: m.minutes, ...extra };
  const me = { team: p.team, label: m.mode === "solo" ? null : `${p.team + 1}모둠`, correct: p.correct, wrong: p.wrong, streak: p.streak };
  if (status === "lobby") return { ...base, me, players: db.players.filter((x) => x.match_id === m.id).length };
  const st = stOf(m.id), teams = db.teams.filter((t) => t.match_id === m.id).sort((a, b) => a.idx - b.idx);
  const correct = [];
  db.players.filter((x) => x.match_id === m.id).forEach((x) => { correct[x.team] = (correct[x.team] || 0) + x.correct; });
  const list = ranking(scores(m.map, st, teams.length), correct).map((x, i) => ({ rank: i + 1, ...x, correct: correct[x.team] || 0,
    label: m.mode === "solo" ? null : `${x.team + 1}모둠`, student: m.mode === "solo" ? stuOf(teams[x.team]?.student_id) : null }));
  const now = Date.now();
  const row = teamRow(m, p.team), left = (k) => (fxOn(row, k) ? 1 : 0);
  return { ...base, me, question: status === "running" && p.q ? publicQuestion(p.q, p.qn) : null, hold: status === "running" && (p.q?.hold || 0) > Date.now() ? p.q.hold : 0, map: haveMap ? undefined : m.map,
    boxes: boxesLeft(placeBoxes(m.map, teams.length), st), bag: Object.fromEntries(ITEM_IDS.map((k) => [k, row?.bag?.[k] || 0])), fx: { step: left("step"), double: left("double") },
    tiles: st.map((t) => {
      const row = [t.o, t.l, t.p[p.team] ?? 0, t.rt.includes(p.team) ? 1 : 0, t.sn.includes(p.team) ? 1 : 0, t.g > now ? Math.ceil((t.g - now) / 1000) : 0];
      const rv = Object.fromEntries(Object.entries(t.p).filter(([k, v]) => k !== String(p.team) && v > 0));
      if (Object.keys(rv).length) row.push(rv);
      return row;
    }),
    homes: teams.map((t) => t.home), ranking: list };
}

function ensureQ(m, p) { if (!timeUp(m) && m.status === "running" && !p.q) { p.q = makeQuestion(normPack(m.pack)); p.qn += 1; save(); } }

/** 학생 api(가짜). studentId 로 그 학생 흉내 */
export function createStudentApi({ studentId, matchId }) {
  let haveMap = false;
  const ctx = () => {
    sync();
    const m = matchOf(matchId) || db.matches.find((x) => x.status !== "ended") || db.matches[db.matches.length - 1];
    if (!m) fail("선생님이 아직 경기를 만들지 않았어요.");
    return m;
  };
  const done = (r) => { if (r.map) haveMap = true; return r; };
  return {
    async state() {
      await delay();
      const m = ctx();
      if (m.mode === "practice") return { ok: true, mode: "practice", status: m.status === "ended" ? "ended" : "open" };
      let p;
      try { p = join(m, studentId); } catch (e) { if (e.message === "ended") return { ok: true, status: "ended", joined: false }; throw e; }
      ensureQ(m, p);
      return done(stateFor(m, p, haveMap));
    },
    async answer(qn, answer, tile) {
      await delay();
      const m = ctx();
      const p = join(m, studentId);
      if (m.status !== "running" || timeUp(m)) return done(stateFor(m, p, haveMap, { result: { late: true } }));
      if (qn !== p.qn) return done(stateFor(m, p, haveMap, { result: { stale: true } }));
      if (Date.now() < (p.q.hold || 0)) return done(stateFor(m, p, haveMap, { result: { wait: Math.ceil((p.q.hold - Date.now()) / 1000) } }));   // 서버와 같은 오답 쉬기
      const right = isRight(p.q, answer);
      const miss = right ? 0 : (p.q.miss || 0) + 1, waitSecs = wrongWait(miss);
      const result = { right, answer: right ? undefined : answerText(p.q), ...(waitSecs ? { wait: waitSecs } : {}) };
      Object.assign(p, { q: { ...makeQuestion(normPack(m.pack)), ...(miss ? { miss, hold: Date.now() + waitSecs * 1000 } : {}) }, qn: p.qn + 1, correct: p.correct + (right ? 1 : 0), wrong: p.wrong + (right ? 0 : 1), streak: right ? p.streak + 1 : 0 });
      if (right && Number.isInteger(tile)) Object.assign(result, applyHit(m, p.team, tile));
      save();
      return done(stateFor(m, p, haveMap, { result }));
    },
    async item(id, tile) {
      await delay();
      const m = ctx();
      const p = join(m, studentId);
      if (m.status !== "running" || timeUp(m)) return done(stateFor(m, p, haveMap, { result: { late: true } }));
      const row = teamRow(m, p.team);
      if (!((row?.bag?.[id] || 0) > 0)) return done(stateFor(m, p, haveMap, { result: { used: null, why: "가방에 없어요. 다른 친구가 먼저 썼을 수 있어요." } }));
      if (id !== "scope" && fxOn(row, id)) return done(stateFor(m, p, haveMap, { result: { used: null, why: "벌써 눌러 두었어요. 쓰고 나면 다시 누를 수 있어요." } }));
      if (id === "scope" && !Number.isInteger(tile)) return done(stateFor(m, p, haveMap, { result: { used: null, why: "망원경으로 볼 곳을 눌러요." } }));
      row.bag = { ...row.bag, [id]: row.bag[id] - 1 };
      if (id === "scope") { const st = stOf(m.id); for (const i of scopeCells(m.map, tile)) if (!st[i].sn.includes(p.team)) writeTile(m.id, i, { ...st[i], sn: [...st[i].sn, p.team] }); }
      else row.fx = { ...(row.fx || {}), [id]: Date.now() + ITEM_HOLD_SECS * 1000 };
      save();
      return done(stateFor(m, p, haveMap, { result: { used: id } }));
    },
    forgetMap() { haveMap = false; },
  };
}
/** 시안: 학생 팀 가방에 아이템 넣기 */
export function fakeBag(bag = { scope: 1, step: 1, double: 1 }) {
  sync();
  const m = db.matches.find((x) => x.status === "running");
  const p = m && db.players.find((x) => x.match_id === m.id && x.student_id === "stu-1");
  const row = p && teamRow(m, p.team);
  if (row) { row.bag = { ...bag }; save(); }
}

/** 시안용 가짜 학생: n 명이 들어온다 */
/** 시안: 열린 반별 경기에 다른 반 n 개를 넣어요 */
export function fakeClasses(n = 2) {
  sync();
  const m = db.matches.find((x) => x.status === "lobby" && x.mode === "class");
  if (!m) return;
  for (let i = 0; i < n; i++) { const t = classesOf(m.id).length; db.classes.push({ match_id: m.id, team: t, label: `2학년 ${[1, 2, 4, 5, 6, 7, 8][i] ?? t}반`, teacher_id: `teacher-${t}` }); }
  save();
}
export function fakeJoin(n = 6) {
  sync();
  const m = db.matches.find((x) => x.status !== "ended");
  if (!m) return;
  STUDENTS.slice(1, 1 + n).forEach((s) => { try { join(m, s.id); } catch { /* 자리 없음 */ } });
  save();
}

/** 시안용 가짜 학생이 한 번씩 풀기(진행 중일 때). 칸을 고르는 규칙: 깃발·빼앗기 > 항로 > 안개 */
export function botTick() {
  sync();
  const m = db.matches.find((x) => x.status === "running" && !timeUp(x));
  if (!m) return;
  const bots = db.players.filter((p) => p.match_id === m.id && p.student_id !== "stu-1");
  for (const p of bots) {
    if (Math.random() < 0.35) continue;
    const st = stOf(m.id), view = teamView(m.map, st, p.team), now = Date.now();
    const acts = st.map((_, i) => ({ i, a: actionFor(m.map, st, p.team, i, now, view) })).filter((x) => x.a.kind !== "none" && x.a.kind !== "light");
    if (!acts.length) continue;
    const pri = { capture: 3, flag: 4, route: 2, fog: 1 };
    acts.sort((a, b) => pri[b.a.kind] - pri[a.a.kind] + (Math.random() - 0.5) * 2.5);
    const right = Math.random() < 0.8;
    p.correct += right ? 1 : 0; p.wrong += right ? 0 : 1;
    if (right) applyHit(m, p.team, acts[0].i);
  }
  save();
}

/** 시안: 해적 도전 방 서버 함수(practice·practice_save) 흉내 → me.call 로 씀 */
export function practiceCall(studentId, body) {
  sync();
  const m = matchOf(body.content_id) || db.matches.find((x) => x.mode === "practice" && x.status !== "ended");
  if (!m || m.mode !== "practice") fail("해적 도전 방이 아니에요.");
  db.runs ||= [];
  const set = m.practice || {}, climb = set.climb !== false, lvSet = set.lv ?? 0;
  const mine = () => practiceProgress(db.runs.filter((r) => r.match_id === m.id && r.student_id === studentId), { climb, lv: lvSet });
  if (body.action === "practice_save") {
    if (m.status === "ended") fail("선생님이 연습 방을 닫았어요. 기록은 남지 않았어요.");
    const lv = climb ? body.lv : lvSet;
    if (climb && lv > mine().open) fail("아직 열리지 않은 단계예요.");
    db.runs.push({ id: db.runs.length + 1, match_id: m.id, student_id: studentId, pack: set.free !== false ? body.pack : m.pack, lv, secs: body.secs, correct: body.correct, wrong: body.wrong, score: body.score, bot: body.bot, won: body.score > body.bot, created_at: new Date().toISOString() });
    save();
    return { ok: true, saved: true, mine: mine() };
  }
  return { ok: true, mode: "practice", status: m.status === "ended" ? "ended" : "open", pack: m.pack, lv: lvSet, climb, free: set.free !== false, minutes: m.minutes, mine: mine() };
}
/** 시안: 해적 도전 결과 넣기(학생마다 몇 단계씩 깸) */
export function fakeRuns(n = 4) {
  sync();
  const m = db.matches.find((x) => x.mode === "practice");
  if (!m) return;
  db.runs ||= [];
  STUDENTS.slice(1, 1 + n).forEach((s, i) => { for (let k = 0; k <= i % 4 + 1; k++) { const c = 8 + ((i * 5 + k * 3) % 12), bot = 4 + k * 2, score = k <= i % 4 ? bot + 1 + ((i + k) % 6) : bot - 2; db.runs.push({ id: db.runs.length + 1, match_id: m.id, student_id: s.id, pack: m.pack, lv: Math.min(k, 9), secs: m.minutes * 60, correct: c, wrong: (i + k) % 5, score, bot, won: score > bot, created_at: new Date(Date.now() - (i * 9 + 9 - k) * 60000).toISOString() }); } });
  save();
}
