// 교사용 저장소: 교사는 자기 경기만 읽고 써요(권한은 DB 의 RLS 가 지켜요). 학생 기록·칸은 읽기만 하고, 쓰는 것은 학생용 서버 함수(islands-student)만 해요.
// 학생은 학생 id 로만 기록돼 있어서, 학생 정보는 students(id, grade, class_no, number, nickname) 만 붙여 읽어요(실명은 서버에 없어요).
import { friendly } from "./common.js";

const STUDENT = "student:students(id, grade, class_no, number, nickname)";
const M_COLS = "id, teacher_id, code, mode, groups, names, pack, minutes, status, assign, created_at, started_at, ends_at, ended_at, practice";

/** DB 칸 줄 → 규칙(rules.js)의 칸 상태 */
export function tilesFromRows(rows, n) {
  const st = Array.from({ length: n }, () => ({ o: -1, l: 0, g: 0, p: {}, rt: [], sn: [] }));
  for (const r of rows || []) {
    if (r.idx >= 0 && r.idx < n) st[r.idx] = { o: r.o ?? -1, l: r.l ?? 0, g: r.g ? new Date(r.g).getTime() : 0, p: { ...(r.p || {}) }, rt: [...(r.rt || [])], sn: [...(r.sn || [])] };
  }
  return st;
}

export function createTeacherApi(hub) {
  const sb = hub.sb;
  const take = ({ data, error }) => {
    if (error) { const e = new Error(friendly(error)); e.code = error.code; throw e; }
    return data;
  };
  return {
    uid: hub.user.id,
    async listMatches() {
      const [list, counts] = await Promise.all([
        sb.from("islands_matches").select(M_COLS).order("created_at", { ascending: false }).limit(30).then(take),
        sb.rpc("islands_match_counts").then(take),
      ]);
      const by = new Map((counts ?? []).map((c) => [c.match_id, c]));
      return (list ?? []).map((m) => ({ ...m, players: Number(by.get(m.id)?.players ?? 0), correct: Number(by.get(m.id)?.correct ?? 0) }));
    },
    async getMatch(id) {
      return take(await sb.from("islands_matches").select(`${M_COLS}, map`).eq("id", id).maybeSingle());
    },
    /** practice = 해적 도전 방 설정 { lv: 선생님이 정한 단계 0~9, climb: 1단계부터 차례로 깨기, free: 학생이 문제 범위 바꾸기 } (mode practice 만) */
    async createMatch({ mode, groups, pack, minutes, names = [], practice = null }) {
      const noGroups = mode === "solo" || mode === "class" || mode === "practice";
      return take(await sb.from("islands_matches").insert({ teacher_id: hub.user.id, mode, groups: noGroups ? null : groups, names: noGroups ? [] : names, pack, minutes,
        ...(mode === "practice" ? { practice: { lv: Number.isInteger(practice?.lv) && practice.lv >= 0 && practice.lv <= 9 ? practice.lv : 0, climb: practice?.climb !== false, free: practice?.free !== false } } : {}) }).select(M_COLS).single());
    },
    async deleteMatch(id) { take(await sb.from("islands_matches").delete().eq("id", id)); },
    /** 경기 끝내기: 시작 전(대기) 경기는 지도·기록이 없어 지우고, 진행 중 경기만 끝남으로 바꾼다(DB 제약: 끝난 경기는 지도·시작 시간이 있어야 함).
     *  개인 연습 방은 대기로 열려 있다가 닫으면 끝남(학생 결과는 남겨요) */
    async endMatch(id) {
      take(await sb.from("islands_matches").delete().eq("id", id).eq("status", "lobby").neq("mode", "practice"));
      take(await sb.from("islands_matches").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", id).or("status.eq.running,mode.eq.practice").neq("status", "ended"));
    },
    /** 개인 연습 결과(판마다, 새것부터) */
    async loadRuns(id) {
      return take(await sb.from("islands_practice_runs").select(`id, student_id, pack, lv, secs, correct, wrong, score, bot, won, created_at, ${STUDENT}`).eq("match_id", id).order("created_at", { ascending: false }).limit(1000)) ?? [];
    },
    /** 경기 시작: 화면이 만든 판(rules.generateMap)을 넘기면 DB 함수가 칸·팀을 만들고 시계를 건다 */
    async start(id, map) { return take(await sb.rpc("islands_start", { p_match: id, p_map: map })); },
    /** 모둠 이름(별칭) 고치기 */
    async setNames(id, names) { take(await sb.from("islands_matches").update({ names }).eq("id", id)); },
    async setAssign(id, assign) { take(await sb.from("islands_matches").update({ assign }).eq("id", id)); },
    async setTeam(matchId, studentId, team) { take(await sb.from("islands_players").update({ team }).eq("match_id", matchId).eq("student_id", studentId)); },
    /** 대기·진행 화면이 몇 초마다 읽는 것 */
    async loadPlayers(id) {
      return take(await sb.from("islands_players").select(`student_id, team, correct, wrong, best, joined_at, seen_at, ${STUDENT}`).eq("match_id", id).order("joined_at")) ?? [];
    },
    async loadBoard(id) {
      const [tiles, teams] = await Promise.all([
        sb.from("islands_tiles").select("idx, o, l, g, p, rt, sn").eq("match_id", id).order("idx").then(take),
        sb.from("islands_teams").select(`idx, home, ${STUDENT}`).eq("match_id", id).order("idx").then(take),
      ]);
      return { tiles: tiles ?? [], teams: teams ?? [] };
    },
    /** 반별 경기: 학년 코드로 내 반 들어가기 → 경기 id / 대기 중에 나가기 */
    async joinClass(code) { return take(await sb.rpc("islands_class_join", { p_code: String(code || "") })); },
    async leaveClass(id) { take(await sb.rpc("islands_class_leave", { p_match: id })); },
    /** 반별 경기: 들어온 반(팀 번호 순서)과 반마다 참가 수·정답 수(다른 반 학생 기록은 읽지 못해요) */
    async loadClasses(id) { return take(await sb.from("islands_classes").select("team, label, teacher_id").eq("match_id", id).order("team")) ?? []; },
    async teamTotals(id) { return (take(await sb.rpc("islands_team_totals", { p_match: id })) ?? []).map((r) => ({ team: r.team, players: Number(r.players), correct: Number(r.correct) })); },
    /** 교사 선택 모둠: 내 학생 명단(번호·별명만) */
    async listStudents() {
      return take(await sb.from("students").select("id, grade, class_no, number, nickname").order("grade").order("class_no").order("number")) ?? [];
    },
  };
}
