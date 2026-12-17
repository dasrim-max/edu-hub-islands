// 섬피스 바다모험 학생 쪽. 학생은 DB 를 직접 쓰지 못하고 이 함수만 거친다(세션·참여 자격은 공통 입구 studentRequest 가 확인).
//   content_id = 경기 id                         : 그 경기
//   content_id = APP_ENTRY_ID(앱 전체 링크·앱 바구니) : "matches" 로 지금 열린 경기 → 고른 경기 id 를 match_id 로 state·answer
// action
//   matches  이 선생님의 지금 열린(대기·진행 중) 경기
//   state    참가(처음이면 팀을 정함) + 지금 판·문제·순위. have_map: true 면 판 모양은 다시 보내지 않는다
//   answer   지금 문제에 답하기 { qn, answer, tile } → 맞으면 고른 칸에 정답 하나를 더한다. 돌려주는 값은 state + result
// 채점은 서버에서만 한다(정답은 학생에게 보내지 않음). 같은 칸을 여럿이 동시에 채우면 ver 로 차례를 지킨다.
// 학생 id 로만 기록한다(실명·별명을 복사해 두지 않음). 개인 경기 순위에만 번호·별명을 붙여 보낸다(학생 화면은 labelFor 로 보여 줌).
// 반별 경기(class): 학생 팀 = 초대한 선생님 반(islands_classes). 팀 이름은 반 이름(labels), 칸마다 정답 수는 반 인원에 맞춤(mult, rules.classMult).
import { json } from "../_shared/common.ts";
import { studentRequest } from "../_shared/student-app.ts";
import { actionFor, classMult, hit, ranking, scores, teamView } from "./rules.js";
import { isRight, makeQuestion, normPack } from "./problems.js";
import { APP_ENTRY_ID, SLUG, isUuid, tileArg, tilesFromRows, tileToRow, viewFor, type TileRow } from "./logic.ts";

const ACTIONS = ["matches", "state", "answer"];
const M_COLS = "id, teacher_id, mode, groups, names, pack, minutes, status, started_at, ends_at, ended_at";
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
      admin.from("islands_teams").select(`idx, home, ${STUDENT}`).eq("match_id", match.id).order("idx"),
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
    return { ...base, me: meInfo, mult: isClass ? classMult(counts, team) : 1, question: st === "running" && player.q ? { n: player.qn, t: player.q.t } : null,
      map: b.have_map ? undefined : mp, tiles: viewFor(tiles, team, now()), homes: (teams ?? []).map((t: Any) => t.home), ranking: list };
  }

  // 판 모양(규칙 계산에 필요). 한 번 읽으면 이 요청 안에서 다시 쓰기
  let map: Any = null;
  async function mapNow() {
    if (!map) { const { data } = await admin.from("islands_matches").select("map").eq("id", match!.id).single(); map = data?.map ?? null; }
    return map;
  }

  // 진행 중인데 문제가 없으면(처음 들어옴) 하나 만든다
  async function ensureQuestion() {
    if (status() !== "running" || player.q) return;
    const q = makeQuestion(normPack(match!.pack));
    const { data } = await admin.from("islands_players").update({ q, qn: player.qn + 1 })
      .eq("match_id", match!.id).eq("student_id", me).eq("qn", player.qn).select("*").maybeSingle();
    if (data) player = data;
    else { const { data: fresh } = await admin.from("islands_players").select("*").eq("match_id", match!.id).eq("student_id", me).single(); player = fresh; }
  }

  if (action === "state") {
    await ensureQuestion();
    return json(req, await state());
  }

  // ── answer ──
  if (status() !== "running") return json(req, await state({ result: { late: true } }));
  await ensureQuestion();
  if (!Number.isInteger(b.qn) || b.qn !== player.qn || !player.q) return json(req, await state({ result: { stale: true } }));
  const answerText = String(b.answer ?? "").slice(0, 6);
  const right = isRight(player.q, answerText);
  const next = makeQuestion(normPack(match.pack));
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
  const result: Record<string, unknown> = { right, answer: right ? undefined : wasQ.a };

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
      const view = teamView(m, st, team);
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
        const out = hit(m, st[tile], team, act, tile, t);
        const ver = vers.get(tile) ?? 0;
        const { data: ok } = await admin.from("islands_tiles").update({ ...tileToRow(out.tile), ver: ver + 1, updated_at: new Date().toISOString() })
          .eq("match_id", match.id).eq("idx", tile).eq("ver", ver).select("idx").maybeSingle();
        if (ok) { Object.assign(result, { applied: true, kind: act.kind, done: out.done, gained: out.gained }); break; }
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
