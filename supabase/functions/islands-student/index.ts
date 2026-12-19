// 섬피스 바다모험 학생 쪽. 학생은 DB 를 직접 쓰지 못하고 이 함수만 거친다(세션·참여 자격은 공통 입구 studentRequest 가 확인).
//   content_id = 경기 id                         : 그 경기
//   content_id = APP_ENTRY_ID(앱 전체 링크·앱 바구니) : "matches" 로 지금 열린 경기 → 고른 경기 id 를 match_id 로 state·answer
// action
//   matches  이 선생님의 지금 열린(대기·진행 중) 경기
//   state    참가(처음이면 팀을 정함) + 지금 판·문제·순위. have_map: true 면 판 모양은 다시 보내지 않는다
//   answer   지금 문제에 답하기 { qn, answer, tile } → 맞으면 고른 칸에 정답 하나를 더한다. 돌려주는 값은 state + result
//   item     아이템 쓰기 { id: scope|step|double, tile(망원경으로 볼 칸) } → state + result { used }
//   practice       해적 도전 방(mode practice): 설정(문제 범위·단계·차례로 깨기·범위 바꾸기 허용·한 판 시간) + 내 기록(단계별 별·열린 단계)
//   practice_save  해적 도전 한 판 결과 { pack, lv(단계 0~9), secs, correct, wrong, score, bot } (판은 학생 기기에서만 돌고, 결과만 남김)
// 미스터리 상자: 판에서 정한 바다 칸(rules.placeBoxes). 그 칸에 처음 항로를 다 그은 팀이 아이템 하나를 가방에(팀 = 개인·모둠·반).
//   한 칸 더(step)·정답 2배(double)는 한 번짜리(팀 모두 중 먼저 쓴 한 명이 쓰면 꺼짐), 망원경(scope)은 누른 칸과 둘레의 안개를 걷어요.
// 채점은 서버에서만 한다(정답은 학생에게 보내지 않음). 같은 칸을 여럿이 동시에 채우면 ver 로 차례를 지킨다.
// 학생 id 로만 기록한다(실명·별명을 복사해 두지 않음). 개인 경기 순위에만 번호·별명을 붙여 보낸다(학생 화면은 labelFor 로 보여 줌).
// 반별 경기(class): 학생 팀 = 초대한 선생님 반(islands_classes). 팀 이름은 반 이름(labels), 칸마다 정답 수는 반 인원에 맞춤(mult, rules.classMult).
import { json } from "../_shared/common.ts";
import { studentRequest } from "../_shared/student-app.ts";
import { ITEM_HOLD_SECS, ITEM_IDS, actionFor, boxesLeft, classMult, hit, placeBoxes, ranking, scopeCells, scores, teamView, widenReach, PIRATE_STAGES, practiceProgress, answerTiming } from "./rules.js";
import { appSettings } from "../_shared/app-settings-db.ts";   // 관리자 화면 "앱 설정"(apps.settings, 범위·기본값은 포털이 맞춰 줌)
import { answerText, cleanAnswer, isRight, makeQuestion, normPack, publicQuestion } from "../_shared/quiz.js";   // 쌤허브 공통 문제 만들기(배포 때 포털 _shared 를 받아 옴)
import { APP_ENTRY_ID, SLUG, isUuid, tileArg, tilesFromRows, tileToRow, viewFor, type TileRow } from "./logic.ts";

const ACTIONS = ["matches", "state", "answer", "item", "practice", "practice_save"];
const M_COLS = "id, teacher_id, mode, groups, names, pack, minutes, status, started_at, ends_at, ended_at, practice";
const PRACTICE_GAP_MS = 20_000;   // 개인 연습 결과는 한 학생이 20초에 한 번까지
const STUDENT = "student:students(id, grade, class_no, number, nickname)";
const SEEN_EVERY_MS = 30_000;
const GROUP = (t: number) => `${t + 1}모둠`;

// deno-lint-ignore no-explicit-any
type Any = any;

Deno.serve(async (req: Request) => {
  const r = await studentRequest(req, SLUG, { entry: true });
  if ("res" in r) return r.res;
  const { admin, s, b, content_id } = r;
  const action = String(b.action ?? "");
  if (!ACTIONS.includes(action)) return json(req, { error: "bad_request" }, 400);
  const fail = (status: number, error: string, message: string) => json(req, { error, message }, status);

  // 반별 경기: 이 선생님 반이 들어간 다른 선생님의 경기도 이 선생님 경기처럼
  const { data: joinedRows } = await admin.from("islands_classes").select("match_id").eq("teacher_id", s.teacher_id);
  const joined = (joinedRows ?? []).map((x: Any) => String(x.match_id)).filter(isUuid);

  if (action === "matches") {
    const { data } = await admin.from("islands_matches").select("id, mode, groups, status, created_at")
      .or(`teacher_id.eq.${s.teacher_id}${joined.length ? `,id.in.(${joined.join(",")})` : ""}`)
      .neq("status", "ended").order("created_at", { ascending: false }).limit(5);
    return json(req, { ok: true, matches: data ?? [] });
  }

  const matchId = content_id === APP_ENTRY_ID ? b.match_id : content_id;
  if (!isUuid(matchId)) return json(req, { error: "bad_request" }, 400);
  // 이 학생의 선생님 경기만(다른 선생님 경기 번호를 넣어도 찾지 못한다). 반별 경기는 선생님 반이 들어간 경기도
  const { data: found } = await admin.from("islands_matches").select(M_COLS).eq("id", matchId).maybeSingle();
  if (!found || !(found.teacher_id === s.teacher_id || (found.mode === "class" && joined.includes(found.id)))) {
    return fail(404, "not_found", "경기를 찾지 못했어요. 선생님께 확인해 주세요.");
  }
  const match = found;
  const isClass = match.mode === "class";
  // 반별 경기: 반 이름(팀 번호 순서)
  let labels: string[] = [];
  if (isClass) {
    const { data: cls } = await admin.from("islands_classes").select("team, label").eq("match_id", match.id).order("team");
    (cls ?? []).forEach((c: Any) => { labels[c.team] = String(c.label); });
    labels = Array.from(labels, (x, i) => x ?? `학급 ${i + 1}`);
  }
  const teamLabel = (t: number) => (isClass ? labels[t] ?? `학급 ${t + 1}` : GROUP(t));
  const me = s.student_id;

  // 개인 연습 방: 판은 학생 기기에서 돌고, 서버는 설정을 주고 결과만 남긴다(islands_join·판·칸 없음)
  if (match.mode === "practice") return practice();
  if (action === "practice" || action === "practice_save") return fail(400, "bad_request", "개인 연습 방이 아니에요.");

  async function practice() {
    // 해적 도전: set = { lv: 선생님이 정한 단계 0~9, climb: 1단계부터 차례로 깨기, free: 학생이 문제 범위를 바꿀 수 있는지 }
    const set = match.practice && typeof match.practice === "object" ? match.practice : {};
    const lvSet = Number.isInteger(Number(set.lv)) && Number(set.lv) >= 0 && Number(set.lv) < PIRATE_STAGES ? Number(set.lv) : 0;
    const free = set.free !== false, climb = set.climb !== false;
    const mine = async () => {
      const { data } = await admin.from("islands_practice_runs").select("lv, correct, score, bot, won").eq("match_id", match.id).eq("student_id", me).limit(2000);
      return practiceProgress(data ?? [], { climb, lv: lvSet });
    };
    if (action === "practice_save") {
      if (match.status === "ended") return fail(409, "ended", "선생님이 연습 방을 닫았어요. 기록은 남지 않았어요.");
      const { data: lastRun } = await admin.from("islands_practice_runs").select("created_at").eq("match_id", match.id).eq("student_id", me)
        .order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (lastRun && Date.now() - new Date(lastRun.created_at).getTime() < PRACTICE_GAP_MS) return fail(429, "too_fast", "잠깐 뒤에 다시 해 주세요.");
      const int = (v: unknown, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.floor(Number(v)) || 0));
      const before = await mine();
      // 단계: 차례로 깨기면 열린 단계까지만, 아니면 선생님이 정한 단계
      const lv = climb ? int(b.lv, 0, PIRATE_STAGES - 1) : lvSet;
      if (climb && lv > before.open) return fail(400, "locked", "아직 열리지 않은 단계예요.");
      const pack = free ? (normPack(b.pack) ?? match.pack) : match.pack;
      const secs = int(b.secs, 0, Math.min(3700, match.minutes * 60 + 30));
      const correct = int(b.correct, 0, Math.min(2000, secs)), wrong = int(b.wrong, 0, Math.min(2000, secs));
      const score = int(b.score, 0, 9999), bot = int(b.bot, 0, 9999);
      if (JSON.stringify(pack).length > 4000) return fail(400, "bad_request", "문제 범위가 너무 길어요.");
      const { error } = await admin.from("islands_practice_runs").insert({ match_id: match.id, student_id: me, pack, lv, secs, correct, wrong, score, bot, won: score > bot });
      if (error) return fail(500, "server_error", "기록을 남기지 못했어요. 다시 해 주세요.");
      return json(req, { ok: true, saved: true, mine: await mine() });
    }
    return json(req, { ok: true, mode: "practice", status: match.status === "ended" ? "ended" : "open", pack: match.pack, lv: lvSet, free, climb, minutes: match.minutes, mine: await mine() });
  }

  // 참가: 처음이면 팀을 정한다(경기를 잠그고 한 번만)
  let player: Any;
  {
    const { data, error } = await admin.rpc("islands_join", isClass ? { p_match: match.id, p_student: me, p_teacher: s.teacher_id } : { p_match: match.id, p_student: me });
    if (error) {
      if (/not_class/.test(error.message)) return fail(404, "not_found", "우리 반이 이 경기에 들어 있지 않아요. 선생님께 확인해 주세요.");
      if (/full/.test(error.message)) return fail(409, "full", "항구 자리가 다 찼어요. 선생님께 말해 주세요.");
      if (/ended/.test(error.message)) return json(req, { ok: true, status: "ended", joined: false, mode: match.mode });
      return fail(500, "server_error", "경기에 들어가지 못했어요. 다시 해 주세요.");
    }
    player = data;
  }
  if (Date.now() - new Date(player.seen_at).getTime() > SEEN_EVERY_MS) {
    await admin.from("islands_players").update({ seen_at: new Date().toISOString() }).eq("match_id", match.id).eq("student_id", me);
  }

  const now = () => Date.now();
  const timeUp = () => match.status === "running" && match.ends_at && new Date(match.ends_at).getTime() <= now();
  const status = () => (match.status === "running" && timeUp() ? "ended" : match.status);

  /** 지금 상태(state·answer 가 함께 씀) */
  async function state(extra: Record<string, unknown> = {}) {
    const st = status();
    const base = { ok: true, status: st, mode: match.mode, groups: match.groups, names: match.mode === "solo" || isClass ? [] : (match.names ?? []), labels: isClass ? labels : undefined, now: now(), ends_at: match.ends_at, minutes: match.minutes, ...extra };
    const team = player.team as number;
    const meInfo = { team, label: match.mode === "solo" ? null : teamLabel(team), correct: player.correct, wrong: player.wrong, streak: player.streak };
    if (st === "lobby") {
      const { count } = await admin.from("islands_players").select("student_id", { count: "exact", head: true }).eq("match_id", match.id);
      return { ...base, me: meInfo, players: count ?? 0 };
    }
    const [mp, { data: rows }, { data: teams }, { data: pls }] = await Promise.all([
      mapNow(),
      admin.from("islands_tiles").select("idx, o, l, g, p, rt, sn, ver").eq("match_id", match.id).order("idx"),
      admin.from("islands_teams").select(`idx, home, bag, fx, ${STUDENT}`).eq("match_id", match.id).order("idx"),
      admin.from("islands_players").select("team, correct").eq("match_id", match.id),
    ]);
    const n = (rows ?? []).length;
    const tiles = tilesFromRows((rows ?? []) as TileRow[], n);
    const teamCount = (teams ?? []).length;
    const correct: number[] = [];
    (pls ?? []).forEach((p: Any) => { correct[p.team] = (correct[p.team] ?? 0) + p.correct; });
    const list = ranking(scores(mp, tiles, teamCount), correct).map((x: Any, i: number) => {
      const t = (teams ?? [])[x.team] as Any;
      return { rank: i + 1, team: x.team, score: x.score, tiles: x.tiles, owners: x.owners, correct: correct[x.team] ?? 0,
        label: match.mode === "solo" ? null : teamLabel(x.team), student: match.mode === "solo" ? (t?.student ?? null) : null };
    });
    const counts: number[] = [];
    (pls ?? []).forEach((p: Any) => { counts[p.team] = (counts[p.team] ?? 0) + 1; });
    const myRow = ((teams ?? []) as Any[]).find((t) => t.idx === team);
    return { ...base, me: meInfo, mult: isClass ? classMult(counts, team) : 1,
      boxes: boxesLeft(placeBoxes(mp, teamCount), tiles), bag: bagOf(myRow), fx: fxLeft(myRow), question: st === "running" && player.q ? publicQuestion(player.q, player.qn) : null,
      hold: st === "running" && Number(player.q?.hold) > now() ? Number(player.q.hold) : 0,   // 오답 쉬기가 끝나는 시각(서버 시계, 화면은 now 로 맞춤)
      map: b.have_map ? undefined : mp, tiles: viewFor(tiles, team, now()), homes: (teams ?? []).map((t: Any) => t.home), ranking: list };
  }

  // 판 모양(규칙 계산에 필요). 한 번 읽으면 이 요청 안에서 다시 쓰기
  let map: Any = null;
  async function mapNow() {
    if (!map) { const { data } = await admin.from("islands_matches").select("map").eq("id", match!.id).single(); map = data?.map ?? null; }
    return map;
  }

  /** 팀 가방 { scope, step, double } (없는 값은 0) */
  function bagOf(row: Any) {
    const b0 = row?.bag && typeof row.bag === "object" ? row.bag : {};
    return Object.fromEntries(ITEM_IDS.map((id: string) => [id, Math.max(0, Number(b0[id]) || 0)]));
  }
  /** 눌러 둔(아직 안 쓴) 한 번짜리 아이템 { step: 0|1, double: 0|1 } */
  function fxLeft(row: Any) {
    const f = row?.fx && typeof row.fx === "object" ? row.fx : {};
    const on = (k: string) => (f[k] && new Date(f[k]).getTime() > now() ? 1 : 0);
    return { step: on("step"), double: on("double") };
  }
  /** 한 번짜리 아이템 쓰기: 아직 켜져 있으면 끄고 true(팀원 둘이 동시에 쓰면 한 명만) */
  async function claim(id: "step" | "double") {
    for (let tries = 0; tries < 3; tries++) {
      const row = await myTeamRow();
      const f = row?.fx && typeof row.fx === "object" ? row.fx : {};
      if (!f[id] || new Date(f[id]).getTime() <= now()) return false;
      const next = { ...f };
      delete next[id];
      const { data: ok } = await admin.from("islands_teams").update({ fx: next })
        .eq("match_id", match!.id).eq("idx", player.team).eq(`fx->>${id}`, f[id]).select("idx").maybeSingle();
      if (ok) return true;
    }
    return false;
  }
  async function myTeamRow() {
    const { data } = await admin.from("islands_teams").select("idx, bag, fx").eq("match_id", match!.id).eq("idx", player.team).maybeSingle();
    return data;
  }
  /** 칸 하나를 ver 로 고치기(다른 학생이 먼저 고쳤으면 다시 읽어 change 를 다시, 최대 4번) → 고쳤으면 true */
  async function patchTile(idx: number, n: number, change: (t: Any) => Any | null) {
    for (let tries = 0; tries < 4; tries++) {
      const { data: row } = await admin.from("islands_tiles").select("idx, o, l, g, p, rt, sn, ver").eq("match_id", match!.id).eq("idx", idx).maybeSingle();
      if (!row) return false;
      const next = change(tilesFromRows([row as TileRow], n)[idx]);
      if (!next) return true;
      const { data: ok } = await admin.from("islands_tiles").update({ ...tileToRow(next), ver: row.ver + 1, updated_at: new Date().toISOString() })
        .eq("match_id", match!.id).eq("idx", idx).eq("ver", row.ver).select("idx").maybeSingle();
      if (ok) return true;
    }
    return false;
  }

  // 진행 중인데 문제가 없으면(처음 들어옴) 하나 만든다
  async function ensureQuestion() {
    if (status() !== "running" || player.q) return;
    const q = { ...makeQuestion(normPack(match!.pack)), at: now() };   // at: 생각한 시간을 재는 시작(오답 쉬기)
    const { data } = await admin.from("islands_players").update({ q, qn: player.qn + 1 })
      .eq("match_id", match!.id).eq("student_id", me).eq("qn", player.qn).select("*").maybeSingle();
    if (data) player = data;
    else { const { data: fresh } = await admin.from("islands_players").select("*").eq("match_id", match!.id).eq("student_id", me).single(); player = fresh; }
  }

  if (action === "state") {
    await ensureQuestion();
    return json(req, await state());
  }

  // ── item: 아이템 쓰기 ──
  if (action === "item") {
    if (status() !== "running") return json(req, await state({ result: { late: true } }));
    const id = String(b.id ?? "");
    if (!ITEM_IDS.includes(id)) return json(req, { error: "bad_request" }, 400);
    const m = await mapNow();
    const n = m?.k?.length ?? 0;
    const target = id === "scope" ? tileArg(b.tile, n) : null;
    if (id === "scope" && target === null) return json(req, await state({ result: { used: null, why: "망원경으로 볼 곳을 눌러요." } }));
    const { error } = await admin.rpc("islands_item_use", { p_match: match.id, p_team: player.team, p_item: id, p_secs: id === "scope" ? 0 : ITEM_HOLD_SECS });
    if (error) {
      const why = /empty/.test(error.message) ? "가방에 없어요. 다른 친구가 먼저 썼을 수 있어요."
        : /active/.test(error.message) ? "벌써 눌러 두었어요. 쓰고 나면 다시 누를 수 있어요." : "아이템을 쓰지 못했어요. 다시 해 주세요.";
      return json(req, await state({ result: { used: null, why } }));
    }
    if (id === "scope" && target !== null) {   // 누른 칸과 둘레: 우리 팀이 걷은 안개로
      const team = player.team as number;
      for (const i of scopeCells(m, target)) await patchTile(i, n, (t: Any) => (t.sn.includes(team) ? null : { ...t, sn: [...t.sn, team] }));
    }
    return json(req, await state({ result: { used: id } }));
  }

  // ── answer ──
  if (status() !== "running") return json(req, await state({ result: { late: true } }));
  await ensureQuestion();
  if (!Number.isInteger(b.qn) || b.qn !== player.qn || !player.q) return json(req, await state({ result: { stale: true } }));
  const hold = Number(player.q.hold) || 0;   // 오답 쉬기: 이 시각 전에는 답을 받지 않아요(문제 jsonb 안에 둠, 표 바꾸지 않음)
  if (now() < hold) return json(req, await state({ result: { wait: Math.ceil((hold - now()) / 1000) } }));
  const right = isRight(player.q, cleanAnswer(b.answer));   // 정수·소수 글자, 분수 { w, n, d }, 두 칸 [앞, 뒤]
  const cfg = right ? undefined : await appSettings(admin, "islands");   // 운영 교사가 관리자 화면에서 정한 오답 쉬기 값(틀렸을 때만 읽음, 60초 기억)
  const timing = answerTiming(player.q, right, now(), cfg);   // 빨리 찍을수록 오래 쉬기(rules.js)
  const waitSecs = timing.wait;
  const next = { ...makeQuestion(normPack(match.pack)), ...timing.next };
  const upd = {
    q: next, qn: player.qn + 1,
    correct: player.correct + (right ? 1 : 0), wrong: player.wrong + (right ? 0 : 1),
    streak: right ? player.streak + 1 : 0, best: Math.max(player.best, right ? player.streak + 1 : 0),
  };
  const { data: saved } = await admin.from("islands_players").update(upd).eq("match_id", match.id).eq("student_id", me).eq("qn", player.qn).select("*").maybeSingle();
  if (!saved) {   // 두 번 눌렀거나 다른 기기에서 먼저 냈다 → 지금 상태만
    const { data: fresh } = await admin.from("islands_players").select("*").eq("match_id", match.id).eq("student_id", me).single();
    player = fresh;
    return json(req, await state({ result: { stale: true } }));
  }
  const wasQ = player.q;
  player = saved;
  const result: Record<string, unknown> = { right, answer: right ? undefined : answerText(wasQ), ...(waitSecs ? { wait: waitSecs } : {}) };

  const tile = tileArg(b.tile, 400);
  if (right && tile !== null) {
    const m = await mapNow();
    const n = m?.k?.length ?? 0;
    if (tile < n) {
      // 칸 하나를 ver 로 고친다. 다른 학생이 먼저 고쳤으면 다시 읽어 다시 계산(최대 4번)
      const { data: rows } = await admin.from("islands_tiles").select("idx, o, l, g, p, rt, sn, ver").eq("match_id", match.id).order("idx");
      const st = tilesFromRows((rows ?? []) as TileRow[], n);
      const vers = new Map((rows ?? []).map((x: Any) => [x.idx, x.ver]));
      const team = player.team as number;
      const row = await myTeamRow();
      const fx = fxLeft(row);
      const baseView = teamView(m, st, team);
      const view = fx.step > 0 ? widenReach(baseView) : baseView;   // 한 칸 더(눌러 둠)
      const far = fx.step > 0 && !baseView.reach[tile];   // 한 칸 더로만 갈 수 있는 칸
      let doubled = false;   // 정답 2배를 이 답에 썼는지(다시 시도해도 한 번만 끔)
      const boxes = placeBoxes(m, (await admin.from("islands_teams").select("idx", { count: "exact", head: true }).eq("match_id", match.id)).count ?? m.homes.length);
      let mult = 1;
      if (isClass) {   // 반 인원에 맞춘 정답 수
        const { data: pls } = await admin.from("islands_players").select("team").eq("match_id", match.id);
        const counts: number[] = [];
        (pls ?? []).forEach((p: Any) => { counts[p.team] = (counts[p.team] ?? 0) + 1; });
        mult = classMult(counts, team);
      }
      for (let tries = 0; tries < 4; tries++) {
        const t = now();
        const act = actionFor(m, st, team, tile, t, view, mult);
        if (act.kind === "none") { Object.assign(result, { applied: false, why: act.why }); break; }
        let out = hit(m, st[tile], team, act, tile, t);
        let twice = false;
        if (fx.double > 0 && !out.done) {   // 정답 2배(한 번): 같은 칸에 한 번 더
          const st2 = st.slice(); st2[tile] = out.tile;
          const again = actionFor(m, st2, team, tile, t, view, mult);
          if (again.kind === act.kind && (doubled || (doubled = await claim("double")))) { out = hit(m, out.tile, team, again, tile, t); twice = true; }
        }
        const opened = act.kind === "route" && out.done && boxes.includes(tile) && !st[tile].rt.length;   // 이 칸에 처음 그은 항로 = 상자 열기
        const ver = vers.get(tile) ?? 0;
        const { data: ok } = await admin.from("islands_tiles").update({ ...tileToRow(out.tile), ver: ver + 1, updated_at: new Date().toISOString() })
          .eq("match_id", match.id).eq("idx", tile).eq("ver", ver).select("idx").maybeSingle();
        if (ok) {
          Object.assign(result, { applied: true, kind: act.kind, done: out.done, gained: out.gained, twice });
          if (far && out.done && act.kind !== "fog" && await claim("step")) result.far = true;   // 한 칸 더(한 번): 먼 칸 하나를 다 채우면 꺼져요
          if (opened) {
            const found = ITEM_IDS[Math.floor(Math.random() * ITEM_IDS.length)];
            const { error } = await admin.rpc("islands_bag_add", { p_match: match.id, p_team: team, p_item: found });
            if (!error) result.found = found;
          }
          break;
        }
        const { data: fresh } = await admin.from("islands_tiles").select("idx, o, l, g, p, rt, sn, ver").eq("match_id", match.id).eq("idx", tile).single();
        if (!fresh) break;
        st[tile] = tilesFromRows([fresh as TileRow], n)[tile];
        vers.set(tile, fresh.ver);
        if (tries === 3) Object.assign(result, { applied: false, why: "친구들과 동시에 눌렀어요. 한 번 더 풀어요." });
      }
    }
  }
  return json(req, await state({ result }));
});
