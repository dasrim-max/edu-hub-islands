// 교사 경기 화면 하나: 대기(학생 초대·모둠 보기) → 진행 중(교실 TV: 전체 지도 + 순위 + 남은 시간) → 끝(순위·시상대).
// 학생 이름은 nameOf(이 컴퓨터의 실명 표, 없으면 "7번 · 파란고래"). 모둠경기는 모둠 점수만 순위에 보여요.
import { h, fill, modeOf, clock, friendly, teamName, fillNames, NAME_MAX, when } from "./common.js";
import { packLabel } from "/shared/quiz.js";
import { fairMap, scores, ranking, MAX_TEAMS, placeBoxes, boxesLeft, practiceProgress, starsOf } from "./rules.js";
import { pirateImg, stageText } from "./pirates.js";
import { createBoard, teamClass, seenByAny } from "./board.js";
import { howtoButton } from "./howto.js";
import { tilesFromRows } from "./api-teacher.js";
import { startPolling } from "/shared/poll.js";
import { ask, openModal, emptyBox, errorBox, loadingBox } from "/shared/dialog.js";

const POLL_MS = 2000;
const SOLO_SPARE = 4;   // 개인 경기: 늦게 오는 학생 몫의 항구

export async function mountMatch({ root, api, matchId, nameOf = null, onBack, onInvite, onNew, onTitle = () => {} }) {
  // 별명으로 입장한 학생(번호 없음, 1시간 뒤 지워짐)은 별명만
  const who = (s) => (s ? String(nameOf ? nameOf(s) : s.number == null ? s.nickname || "별명 학생" : `${s.number}번 · ${s.nickname || ""}`) : "이름 없음");
  let match = null, poll = null, tick = null, board = null, view = "";
  let classes = [];   // 반별 경기: 들어온 반 [{ team, label, teacher_id }]
  const isClass = () => match?.mode === "class";
  const isHost = () => !match?.teacher_id || match.teacher_id === api.uid;   // 반별 경기를 연 선생님(시작·일찍 끝내기)
  const tn = (t) => (isClass() ? classes.find((c) => c.team === t)?.label || `학급 ${t + 1}` : teamName(match?.names, t));   // "햇살 모둠" · "4학년 2반"

  root.replaceChildren(loadingBox("경기를 불러오는 중이에요"));
  async function reload() {
    try { match = await api.getMatch(matchId); }
    catch (e) { fill(root, errorBox(e.message || "불러오지 못했어요.", reload)); return; }
    if (!match) { fill(root, emptyBox("경기를 찾지 못했어요", "지워졌을 수 있어요."), h("button", { class: "ss-btn", type: "button", text: "경기 목록", onclick: onBack })); return; }
    poll?.stop(); clearInterval(tick); tick = null;
    if (isClass()) classes = await api.loadClasses(match.id).catch(() => classes);
    const over = match.status === "running" && Date.parse(match.ends_at) <= Date.now();
    if (match.mode === "practice") practiceRoom();
    else if (match.status === "lobby") lobby();
    else if (match.status === "running" && !(over && !isHost())) running();   // 함께하는 반: 시간이 다 되면 끝 화면(끝내기는 연 선생님 화면이)
    else ended();
  }

  const headTools = (...right) => h("div", { class: "isl-head__tools" },
    h("button", { class: "ss-btn ss-btn--ghost isl-menu-btn", type: "button", text: "← 경기 목록", onclick: () => { poll?.stop(); clearInterval(tick); onBack(); } }),
    h("span", { class: "isl-head__sp" }), ...right);
  const inviteBtn = () => h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "학생 초대", onclick: () => onInvite(match) });
  const summary = () => `${modeOf(match.mode).label}${match.groups ? ` · ${match.groups}모둠` : ""} · ${match.minutes}분 · ${packLabel(match.pack)}`;

  // ── 대기 ──
  function lobby() {
    if (isClass()) { classLobby(); return; }
    view = "lobby";
    onTitle("학생 기다리는 중");
    const startBtn = h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "경기 시작" });
    const list = h("div", { class: "isl-lobby", "aria-live": "polite" }, loadingBox("들어온 학생을 불러오는 중이에요"));
    const err = h("div", { class: "isl-formerr" });
    let players = [];
    fill(root,
      h("header", { class: "isl-head" }, headTools(howtoButton(), inviteBtn(), startBtn),
        h("h1", { class: "isl-title", text: "학생을 기다리는 중이에요" }),
        h("p", { class: "isl-desc", text: `${summary()}. 학생 초대를 눌러 QR·참여 코드를 보여 주고, 모두 들어오면 경기 시작을 눌러요.` })),
      err,
      match.mode !== "solo" ? h("div", { class: "isl-row" },
        h("button", { class: "ss-btn", type: "button", text: "모둠 이름 정하기", onclick: () => editNames() }),
        match.mode === "pick" ? h("button", { class: "ss-btn", type: "button", text: "학생 명단에서 모둠 미리 정하기", onclick: () => pickGroups() }) : null,
        h("span", { class: "isl-hint", text: match.mode === "pick" ? "정하지 않은 학생은 들어올 때 사람이 적은 모둠으로 가요." : "아이들이 정한 모둠 이름을 넣어도 돼요." })) : null,
      list);

    startBtn.addEventListener("click", async () => {
      fill(err);
      if (match.mode === "solo" && !players.length) { fill(err, errorBox("아직 들어온 학생이 없어요. 학생 초대를 눌러 먼저 들어오게 해 주세요.")); return; }
      startBtn.disabled = true;
      const teams = match.mode === "solo" ? Math.min(MAX_TEAMS, Math.max(...players.map((p) => p.team)) + 1 + SOLO_SPARE) : match.groups;
      const seed = Math.floor(Math.random() * 2 ** 31);
      // 항구: 들어온 학생(모둠)끼리 고르게 벌려 놓고, 항구마다 가까운 섬이 비슷한 판을 골라요
      const inPlay = match.mode === "solo" ? [...new Set(players.map((p) => p.team))] : [...Array(teams).keys()];
      try { await api.start(match.id, fairMap({ teams, solo: match.mode === "solo", seed, used: match.mode === "solo" ? inPlay : null }, inPlay)); await reload(); }
      catch (e) { startBtn.disabled = false; fill(err, errorBox(e.message || friendly(e))); }
    });

    async function load() {
      players = await api.loadPlayers(match.id);
      if (!players.length) { fill(list, emptyBox("아직 들어온 학생이 없어요", "학생 초대를 눌러 QR·참여 코드를 보여 주세요.")); return; }
      if (match.mode === "solo") {
        fill(list, h("section", { class: "isl-box" }, h("h2", { class: "isl-sub", text: `들어온 학생 ${players.length}명` }),
          h("ul", { class: "isl-chips" }, players.map((p) => h("li", { class: "isl-chip", text: who(p.student) })))));
        return;
      }
      const cols = Array.from({ length: match.groups }, (_, g) => players.filter((p) => p.team === g));
      fill(list, h("div", { class: "isl-groups" }, cols.map((ps, g) => h("section", { class: "isl-group" },
        h("h2", { class: `isl-group__head ${teamClass(g)}` }, h("span", { class: "isl-dot", "aria-hidden": "true" }), h("span", { text: `${tn(g)} · ${ps.length}명` })),
        ps.length ? h("ul", { class: "isl-members" }, ps.map((p) => member(p))) : h("p", { class: "isl-hint", text: "아직 없어요" })))));
    }
    function member(p) {
      if (match.mode !== "pick") return h("li", { class: "isl-member", text: who(p.student) });
      const sel = h("select", { class: "ss-input isl-member__sel", "aria-label": `${who(p.student)} 모둠` },
        Array.from({ length: match.groups }, (_, g) => h("option", { value: g, selected: g === p.team, text: tn(g) })));
      sel.addEventListener("change", async () => {
        try { await api.setTeam(match.id, p.student_id, Number(sel.value)); poll?.now(); }
        catch (e) { fill(err, errorBox(e.message || friendly(e))); }
      });
      return h("li", { class: "isl-member" }, h("span", { text: who(p.student) }), sel);
    }
    poll = startPolling(load, POLL_MS, { onError: (e) => { if (!players.length) fill(list, errorBox(e.message || "불러오지 못했어요.", () => poll.now())); } });
  }

  /** 반별 경기 대기: 학년 코드, 들어온 반과 반마다 학생 수, 우리 반 학생. 시작은 연 선생님만 */
  function classLobby() {
    view = "lobby";
    const host = isHost();
    onTitle(host ? "반을 기다리는 중" : "반별 경기 대기 중");
    const startBtn = host ? h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "경기 시작" }) : null;
    const leaveBtn = host ? null : h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "우리 반 빼기" });
    const err = h("div", { class: "isl-formerr" });
    const box = h("div", { class: "isl-lobby", "aria-live": "polite" }, loadingBox("들어온 반을 불러오는 중이에요"));
    fill(root,
      h("header", { class: "isl-head" }, headTools(howtoButton(), inviteBtn(), leaveBtn, startBtn),
        h("h1", { class: "isl-title", text: host ? "다른 반을 기다리는 중이에요" : "반별 경기에 들어왔어요" }),
        h("p", { class: "isl-desc", text: `${summary()}. ${host ? "학년 코드를 같은 학교 선생님께 알려 주세요. 반이 모두 들어오면 경기 시작을 눌러요." : "연 선생님이 경기 시작을 누르면 함께 시작해요. 학생 초대를 눌러 우리 반 학생을 먼저 들어오게 해요."}` })),
      h("section", { class: "isl-box isl-classcode" },
        h("span", { class: "isl-hint", text: "학년 코드" }), h("b", { class: "isl-classcode__v", text: match.code || "" }),
        h("span", { class: "isl-hint", text: "다른 반 선생님: 섬피스 바다모험 첫 화면 → 반별 → 학년 코드로 들어가기" })),
      err, box);
    startBtn?.addEventListener("click", async () => {
      fill(err);
      if (classes.length < 2) { fill(err, errorBox("반이 두 개 이상 들어와야 시작할 수 있어요. 학년 코드를 다른 반 선생님께 알려 주세요.")); return; }
      startBtn.disabled = true;
      try { await api.start(match.id, fairMap({ teams: classes.length, solo: false, seed: Math.floor(Math.random() * 2 ** 31) }, [...classes.keys()])); await reload(); }
      catch (e) { startBtn.disabled = false; fill(err, errorBox(e.message || friendly(e))); }
    });
    leaveBtn?.addEventListener("click", async () => {
      if (!(await ask({ title: "이 경기에서 우리 반을 뺄까요?", text: "들어와 있던 우리 반 학생도 함께 빠져요.", ok: "우리 반 빼기", danger: true }))) return;
      try { poll?.stop(); await api.leaveClass(match.id); onBack(); }
      catch (e) { fill(err, errorBox(e.message || friendly(e))); }
    });
    async function load() {
      const [m, cls, totals, players] = await Promise.all([api.getMatch(match.id), api.loadClasses(match.id), api.teamTotals(match.id), api.loadPlayers(match.id)]);
      if (!m || m.status !== "lobby") { if (m) match = m; reload(); return; }   // 연 선생님이 시작했거나 경기가 없어짐
      classes = cls;
      const myTeam = classes.find((c) => c.teacher_id === api.uid)?.team;
      const count = (t) => totals.find((x) => x.team === t)?.players || 0;
      fill(box,
        h("div", { class: "isl-groups" }, classes.map((c) => h("section", { class: "isl-group" },
          h("h2", { class: `isl-group__head ${teamClass(c.team)}` }, h("span", { class: "isl-dot", "aria-hidden": "true" }),
            h("span", { text: `${c.label}${c.team === myTeam ? " (우리 반)" : ""} · ${count(c.team)}명` })),
          c.team === myTeam
            ? (players.length ? h("ul", { class: "isl-members" }, players.map((p) => h("li", { class: "isl-member", text: who(p.student) })))
              : h("p", { class: "isl-hint", text: "학생 초대를 눌러 우리 반 학생을 들어오게 해요" }))
            : h("p", { class: "isl-hint", text: count(c.team) ? "학생이 들어오고 있어요" : "아직 들어온 학생이 없어요" })))),
        classes.length < 2 ? h("p", { class: "isl-hint", text: "다른 반이 들어오기를 기다리고 있어요." }) : null);
    }
    poll = startPolling(load, POLL_MS, { onError: (e) => fill(err, errorBox(e.message || "불러오지 못했어요. 다시 연결하는 중이에요.")), onOk: () => fill(err) });
  }

  /** 모둠 이름(별칭): 학생들 희망을 받아 넣거나 자동으로. 비우면 자동 이름 */
  function editNames() {
    let names = Array.from({ length: match.groups }, (_, i) => match.names?.[i] || "");
    const box = h("div", { class: "isl-names" });
    const draw = () => fill(box, names.map((x, i) => h("label", { class: "isl-name" },
      h("span", { class: `isl-dot ${teamClass(i)}`, "aria-hidden": "true" }),
      h("input", { class: "ss-input", type: "text", maxlength: NAME_MAX, value: x, placeholder: `${i + 1}모둠`, "aria-label": `${i + 1}번째 모둠 이름`, oninput: (e) => { names[i] = e.target.value; } }),
      h("span", { class: "isl-name__suf", text: "모둠" }))));
    draw();
    const err = h("div", { class: "isl-formerr" });
    const save = h("button", { class: "ss-btn ss-btn--main", type: "button", text: "저장" });
    save.addEventListener("click", async () => {
      save.disabled = true;
      const next = fillNames(names, match.groups);
      try { await api.setNames(match.id, next); match.names = next; m.close(true); poll?.now(); }
      catch (e) { save.disabled = false; fill(err, errorBox(e.message || friendly(e))); }
    });
    const m = openModal({ title: "모둠 이름 정하기", body: [h("p", { class: "isl-hint", text: `${NAME_MAX}글자까지. 예) 햇살 → 햇살 모둠. 비우면 자동 이름이 들어가요.` }), box,
      h("div", { class: "isl-row" }, h("button", { class: "ss-btn ss-btn--sm", type: "button", text: "자동으로 정하기", onclick: () => { names = fillNames([], match.groups); draw(); } })), err],
      foot: [h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => m.close(false) }), save] });
  }

  /** 교사 선택 모둠: 반을 고르고 학생마다 모둠을 정해 둔다(match.assign). 이미 들어온 학생은 그 자리에서 옮겨져요 */
  async function pickGroups() {
    let students = [];
    try { students = await api.listStudents(); }
    catch (e) { openModal({ title: "모둠 정하기", body: [errorBox(e.message || "학생 명단을 불러오지 못했어요.")] }); return; }
    students = students.filter((s) => s.number != null && s.grade != null && s.class_no != null);   // 별명으로 입장한 학생(명단 밖)은 모둠 정하기에서 빼요
    if (!students.length) { openModal({ title: "모둠 정하기", body: [emptyBox("학생 명단이 없어요", "쌤허브 학생 명단에 우리 반을 먼저 넣어 주세요.")] }); return; }
    const classes = [...new Map(students.map((s) => [`${s.grade}-${s.class_no}`, s])).keys()];
    const assign = { ...(match.assign || {}) };
    const counts = new Map(classes.map((c) => [c, students.filter((s) => `${s.grade}-${s.class_no}` === c && assign[s.id] !== undefined).length]));
    let cls = classes.slice().sort((a, b) => counts.get(b) - counts.get(a))[0];
    const classSel = h("select", { class: "ss-input", "aria-label": "반" }, classes.map((c) => { const [g, n] = c.split("-"); return h("option", { value: c, selected: c === cls, text: `${g}학년 ${n}반` }); }));
    const rows = h("div", { class: "isl-assign" });
    const shuffleBtn = h("button", { class: "ss-btn", type: "button", text: "고르게 섞기" });
    function draw() {
      const list = students.filter((s) => `${s.grade}-${s.class_no}` === cls);
      fill(rows, h("ul", { class: "isl-assign__list" }, list.map((s) => {
        const sel = h("select", { class: "ss-input", "aria-label": `${who(s)} 모둠` }, h("option", { value: "", text: "정하지 않음" }),
          Array.from({ length: match.groups }, (_, g) => h("option", { value: g, selected: assign[s.id] === g, text: tn(g) })));
        sel.addEventListener("change", () => { if (sel.value === "") delete assign[s.id]; else assign[s.id] = Number(sel.value); });
        return h("li", { class: "isl-assign__row" }, h("span", { text: who(s) }), sel);
      })));
    }
    classSel.addEventListener("change", () => { cls = classSel.value; draw(); });
    shuffleBtn.addEventListener("click", () => {
      const list = students.filter((s) => `${s.grade}-${s.class_no}` === cls).map((s) => s.id).sort(() => Math.random() - 0.5);
      list.forEach((id, i) => { assign[id] = i % match.groups; });
      draw();
    });
    draw();
    const err = h("div", { class: "isl-formerr" });
    const save = h("button", { class: "ss-btn ss-btn--main", type: "button", text: "저장" });
    save.addEventListener("click", async () => {
      save.disabled = true;
      try {
        await api.setAssign(match.id, assign);
        match.assign = assign;
        // 이미 들어온 학생은 정한 모둠으로 옮겨요
        const players = await api.loadPlayers(match.id);
        await Promise.all(players.filter((p) => assign[p.student_id] !== undefined && assign[p.student_id] !== p.team).map((p) => api.setTeam(match.id, p.student_id, assign[p.student_id])));
        m.close(true);
        poll?.now();
      } catch (e) { save.disabled = false; fill(err, errorBox(e.message || friendly(e))); }
    });
    const m = openModal({ title: "모둠 정하기", wide: true, body: [h("div", { class: "isl-row" }, classSel, shuffleBtn), rows, err],
      foot: [h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => m.close(false) }), save] });
  }

  // ── 진행 중(교실 TV) ──
  function running() {
    view = "running";
    onTitle("진행 중");
    const timeEl = h("span", { class: "isl-time", "aria-label": "남은 시간" });
    const endBtn = h("button", { class: "ss-btn ss-btn--danger isl-menu-btn", type: "button", text: "경기 끝내기", hidden: !isHost() });
    const mapHost = h("div", { class: "isl-tv__map isl-art" });
    const side = h("aside", { class: "isl-tv__side", "aria-live": "polite" });
    const err = h("div", { class: "isl-formerr" });
    fill(root, h("header", { class: "isl-head" }, headTools(inviteBtn(), timeEl, endBtn)), err, h("div", { class: "isl-tv isl-tv--fit" }, mapHost, side));
    board = createBoard({ host: mapHost, label: "모든 팀의 바다 지도" });
    const endsAt = new Date(match.ends_at).getTime();
    let ending = false;
    async function finish() {
      if (ending) return;
      ending = true;
      try { await api.endMatch(match.id); } catch (e) { ending = false; fill(err, errorBox(e.message || friendly(e))); return; }
      reload();
    }
    endBtn.addEventListener("click", async () => {
      if (await ask({ title: "경기를 끝낼까요?", text: "지금 점수로 순위가 정해지고, 학생 화면도 끝나요.", ok: "경기 끝내기", danger: true })) finish();
    });
    const updateClock = () => {
      const left = endsAt - Date.now();
      timeEl.textContent = `남은 시간 ${clock(left)}`;
      timeEl.classList.toggle("is-low", left < 30_000);
      if (left <= 0) { if (isHost()) finish(); else reload(); }
    };
    updateClock();
    tick = setInterval(updateClock, 1000);
    async function load() {
      const [{ tiles, teams }, players, extra] = await Promise.all([api.loadBoard(match.id), api.loadPlayers(match.id),
        isClass() ? Promise.all([api.teamTotals(match.id), api.getMatch(match.id)]) : null]);
      if (extra?.[1] && extra[1].status === "ended") { match = extra[1]; reload(); return; }   // 연 선생님이 일찍 끝냄
      drawBoard(mapHost, side, tiles, teams, players, false, extra?.[0] ?? null);
    }
    poll = startPolling(load, POLL_MS, { onError: (e) => fill(err, errorBox(e.message || "불러오지 못했어요. 다시 연결하는 중이에요.")), onOk: () => fill(err) });
  }

  /** 지도 + 순위. final 이면 시상대 */
  function drawBoard(mapHost, side, tileRows, teams, players, final, totals = null) {
    const st = tilesFromRows(tileRows, match.map.k.length);
    const correct = [];
    if (totals) totals.forEach((x) => { correct[x.team] = x.correct; });   // 반별 경기: 다른 반은 합계만
    else players.forEach((p) => { correct[p.team] = (correct[p.team] || 0) + p.correct; });
    const rank = ranking(scores(match.map, st, teams.length), correct);
    const nameOfTeam = (t) => (match.mode === "solo" ? who(teams[t]?.student) : tn(t));
    const shortOf = (t) => (match.mode === "solo" ? (teams[t]?.student ? (teams[t].student.number == null ? String(teams[t].student.nickname || t + 1).slice(0, 6) : `${teams[t].student.number}번`) : `${t + 1}`) : tn(t));
    const joined = new Set(players.map((p) => p.team));
    const labels = teams.filter((t) => match.mode !== "solo" || joined.has(t.idx)).map((t) => ({ team: t.idx, text: shortOf(t.idx) }));
    // 진행 중에는 모둠들이 찾아낸 곳만(섬 위치가 TV 로 미리 보이지 않게), 끝나면 바다 전체
    const finders = teams.map((t) => t.idx).filter((t) => match.mode !== "solo" || joined.has(t));
    const seen = final ? null : seenByAny(match.map, st, finders);
    const boxes = final ? [] : boxesLeft(placeBoxes(match.map, teams.length), st);   // 아직 아무도 열지 않은 유리병 편지
    board.draw({ map: match.map, st, team: null, labels, teams: teams.length, reveal: final ? null : finders, boxes });
    const shownRank = rank.filter((r) => match.mode !== "solo" || joined.has(r.team));
    const total = totals ? totals.reduce((s, x) => s + x.correct, 0) : players.reduce((s, p) => s + p.correct, 0);
    const joinedCount = totals ? totals.reduce((s, x) => s + x.players, 0) : players.length;
    const headOf = (t) => totals?.find((x) => x.team === t)?.players || 0;
    const rows = shownRank.map((r, i) => h("li", { class: `isl-rank__row${final && i < 3 ? " is-top" : ""}` },
      h("span", { class: "isl-rank__no", text: `${i + 1}` }), h("span", { class: `isl-dot ${teamClass(r.team)}`, "aria-hidden": "true" }),
      h("span", { class: "isl-rank__nm" }, h("span", { text: nameOfTeam(r.team) }),
        match.mode !== "solo" && !isClass() && final ? h("small", { class: "isl-rank__who", text: players.filter((p) => p.team === r.team).map((p) => who(p.student)).join(", ") }) : null),
      h("span", { class: "isl-rank__pt", text: `${r.score}점` }),
      h("span", { class: "isl-rank__sub", text: `땅 ${r.tiles}칸 · 정답 ${correct[r.team] || 0}${totals ? ` · 참가 ${headOf(r.team)}명` : ""}` })));
    fill(side,
      h("h2", { class: "isl-sub", text: final ? "최종 순위" : "지금 순위" }),
      rows.length ? h("ol", { class: "isl-rank" }, rows) : emptyBox("아직 점수가 없어요", ""),
      islesBox(st, shortOf, seen),
      totals ? myClassBox(players) : null,
      h("p", { class: "isl-hint", text: `참가 ${joinedCount}명 · 맞힌 정답 ${total}개${totals ? " · 반 인원에 맞춰 칸마다 필요한 정답 수가 조금씩 달라요" : ""}` }),
      h("p", { class: "isl-hint", text: "점수 = 우리 땅 높이의 합(작은 섬·바닷가 1, 언덕 2, 산꼭대기 3). 섬을 모두 가지면 그 섬 점수 2배. 항로는 빼앗기지 않고, 다른 모둠이 지나간 바다도 함께 지나갈 수 있어요." }));
  }

  /** 반별 경기: 우리 반 학생만(이 컴퓨터의 실명 표로) 정답 많은 순 5명 */
  function myClassBox(players) {
    if (!players.length) return null;
    const top = players.slice().sort((a, b) => b.correct - a.correct).slice(0, 5);
    return h("section", { class: "isl-isles" }, h("h2", { class: "isl-sub", text: `우리 반 · ${players.length}명` }),
      h("ol", { class: "isl-myclass" }, top.map((p) => h("li", { class: "isl-myclass__row" },
        h("span", { text: who(p.student) }), h("span", { class: "isl-myclass__n", text: `정답 ${p.correct}` })))));
  }

  /** 섬별 현황: 섬마다 칸 동그라미(차지한 모둠 색, 빈 칸은 흐리게) + 누가 몇 칸 + 다투는 칸 수. 큰 섬부터 */
  function islesBox(st, shortOf, seen) {
    const big = match.map.islands.filter((isl) => isl.size >= 2);
    const found = big.filter((isl) => !seen || isl.tiles.some((i) => seen[i]));   // 찾아낸 섬만
    const list = found.sort((a, b) => b.size - a.size).slice(0, 8).map((isl) => ({ isl }));
    const hidden = big.length - found.length;
    const more = hidden ? h("p", { class: "isl-hint", text: `아직 찾지 못한 섬 ${hidden}개` }) : null;
    if (!list.length) return h("section", { class: "isl-isles" }, h("h2", { class: "isl-sub", text: "섬별 현황" }), more);
    const rows = list.map(({ isl }) => {
      const cnt = new Map();
      let fight = 0;
      const cells = isl.tiles.filter((i) => !seen || seen[i]).map((i) => {
        const t = st[i], o = t?.o ?? -1;
        if (o >= 0) cnt.set(o, (cnt.get(o) || 0) + 1);
        const hot = Object.entries(t?.p || {}).some(([k, v]) => Number(k) !== o && v > 0);
        if (hot) fight += 1;
        return h("span", { class: `isl-isle__c${o >= 0 ? ` ${teamClass(o)}` : " is-free"}${hot ? " is-hot" : ""}`, "aria-hidden": "true" });
      });
      const whole = cnt.size === 1 && [...cnt.values()][0] === isl.size;
      const who = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => `${shortOf(t).replace(/ 모둠$/, "")} ${n}`).join(" · ");
      return h("li", { class: "isl-isle" },
        h("span", { class: "isl-isle__nm", text: !seen || isl.tiles.every((i) => seen[i]) ? `${isl.name} (${isl.size}칸)` : `${isl.name} (찾는 중)` }),
        h("span", { class: "isl-isle__cells" }, ...cells),
        h("span", { class: "isl-isle__who", text: [whole ? "섬 전체 차지 · 점수 2배" : who || "아직 주인 없음", fight ? `다투는 칸 ${fight}` : ""].filter(Boolean).join(" · ") }));
    });
    return h("section", { class: "isl-isles" }, h("h2", { class: "isl-sub", text: "섬별 현황" }), h("ul", { class: "isl-isles__list" }, rows), more);
  }

  // ── 해적 도전 방(개인 연습): 학생이 저마다 해적과 겨룬 결과(판마다 하나) ──
  function practiceRoom() {
    const open = match.status !== "ended";
    view = "practice";
    onTitle(open ? "해적 도전 방" : "닫힌 해적 도전 방");
    const set = match.practice || {};
    const climb = set.climb !== false;
    const desc = `${packLabel(match.pack)}${set.free === false ? "(선생님 범위만)" : "(학생이 범위 바꿀 수 있음)"} · ${climb ? "1단계부터 차례로 깨기" : `${stageText(set.lv)}만`} · 한 판 ${match.minutes}분${open ? "" : " · 닫힌 방"}`;
    const closeBtn = h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "해적 도전 방 닫기", onclick: () => closeRoom() });
    const list = h("div", { class: "isl-prac", "aria-live": "polite" }, loadingBox("연습 결과를 불러오는 중이에요"));
    const err = h("div", { class: "isl-formerr" });
    fill(root,
      h("header", { class: "isl-head" }, headTools(...(open ? [inviteBtn(), closeBtn] : [h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "같은 설정으로 새 해적 도전 방", onclick: () => onNew(match) })])),
        h("h1", { class: "isl-title", text: "해적 도전" }),
        h("p", { class: "isl-desc", text: open ? `${desc}. 학생 초대를 눌러 QR·참여 코드를 보여 주면 학생이 저마다 해적에 도전해요.` : desc })),
      err, list);
    let runs = [], key = "";
    const pct = (a, b) => (a + b ? `${Math.round((a * 100) / (a + b))}%` : "-");
    function draw() {
      const k = runs.map((r) => r.id).join(",");
      if (k === key && runs.length) return;
      key = k;
      if (!runs.length) { fill(list, emptyBox("아직 도전한 학생이 없어요", open ? "학생 초대를 눌러 QR을 보여 주세요. 학생이 한 판을 끝내면 여기에 결과가 모여요." : "이 방에는 결과가 없어요.")); return; }
      const by = new Map();
      for (const r of runs) {   // 새것부터 → 첫 줄이 마지막 연습
        const id = r.student_id || `gone-${r.id}`;
        if (!by.has(id)) by.set(id, { student: r.student, list: [] });
        by.get(id).list.push(r);
      }
      const rows = [...by.values()].sort((a, b) => (a.student?.number ?? 999) - (b.student?.number ?? 999));
      const lessonText = (p) => packLabel(p);
      fill(list, h("div", { class: "ss-table-wrap" }, h("table", { class: "ss-table isl-prac__table" },
        h("thead", {}, h("tr", {}, ...["학생", "한 판", "이긴 판", "정답", "정답률", "올라간 단계", "마지막 범위", "마지막 연습"].map((t) => h("th", { scope: "col", text: t })))),
        h("tbody", {}, rows.map((g) => {
          const last = g.list[0];
          const c = g.list.reduce((a, r) => a + r.correct, 0), w = g.list.reduce((a, r) => a + r.wrong, 0);
          const top = practiceProgress(g.list, { climb }).top;   // 이긴 가장 높은 단계(-1 = 아직 없음)
          return h("tr", {},
            h("td", {}, h("button", { class: "isl-prac__who", type: "button", text: who(g.student), onclick: () => detail(g) })),
            h("td", { class: "isl-prac__n", text: `${g.list.length}` }),
            h("td", { class: "isl-prac__n", text: `${g.list.filter((r) => r.won).length}` }),
            h("td", { class: "isl-prac__n", text: `${c}` }),
            h("td", { class: "isl-prac__n", text: pct(c, w) }),
            h("td", {}, top < 0 ? h("span", { class: "isl-hint", text: "아직 못 깼어요" })
              : h("span", { class: "isl-prac__stage" }, pirateImg(top, "isl-pirate--xs"), h("span", { text: `${stageText(top)} 깸` }))),
            h("td", { text: lessonText(last.pack) }),
            h("td", { text: when(last.created_at) }));
        })))),
        h("p", { class: "isl-hint", text: "학생 이름을 누르면 판마다 기록을 봐요." }));
    }
    function detail(g) {
      // 단계별 별(10단계): 깬 단계는 해적 그림 + 별, 못 깬 단계는 흐리게
      const prog = practiceProgress(g.list, { climb });
      const strip = h("ol", { class: "isl-prac__strip", "aria-label": "단계별 별" }, prog.stars.map((n, i) =>
        h("li", { class: `isl-prac__stg${n ? " is-done" : ""}` }, pirateImg(i, "isl-pirate--sm"),
          h("span", { class: "isl-prac__stgno", text: `${i + 1}` }), h("span", { class: "isl-prac__stgst", text: n ? "★".repeat(n) : "-" }))));
      const modal = openModal({ title: `${who(g.student)} · 해적 도전 기록`, wide: true,
        body: [strip, h("p", { class: "isl-hint", text: prog.top < 0 ? "아직 깬 단계가 없어요." : `${stageText(prog.top)}까지 깼어요 · ${g.list.length}판 중 ${prog.wins}번 이김` }), h("div", { class: "ss-table-wrap" }, h("table", { class: "ss-table isl-prac__table" },
          h("thead", {}, h("tr", {}, ...["언제", "단계", "범위", "정답", "틀림", "점수", "결과"].map((t) => h("th", { scope: "col", text: t })))),
          h("tbody", {}, g.list.map((r) => h("tr", {},
            h("td", { text: when(r.created_at) }), h("td", { text: stageText(r.lv) }), h("td", { text: packLabel(r.pack) }),
            h("td", { class: "isl-prac__n", text: `${r.correct}` }), h("td", { class: "isl-prac__n", text: `${r.wrong}` }),
            h("td", { class: "isl-prac__n", text: `${r.score} : ${r.bot}` }), h("td", { text: r.won ? `이김 ${"★".repeat(starsOf(r.score, r.bot))}` : r.score === r.bot ? "비김" : "짐" }))))))],
        foot: [h("button", { class: "ss-btn", type: "button", text: "닫기", onclick: () => modal.close() })] });
    }
    async function load() { runs = await api.loadRuns(match.id); draw(); }
    async function closeRoom() {
      if (!(await ask({ title: "해적 도전 방을 닫을까요?", text: "닫으면 학생이 더 도전할 수 없어요. 지금까지 결과는 남아요.", ok: "닫기" }))) return;
      try { poll?.stop(); await api.endMatch(match.id); await reload(); }
      catch (e) { fill(err, errorBox(e.message || friendly(e))); }
    }
    if (open) poll = startPolling(load, 5000, { onError: (e) => { if (!runs.length) fill(list, errorBox(e.message || "불러오지 못했어요.", () => poll.now())); } });
    else load().catch((e) => fill(list, errorBox(e.message || "불러오지 못했어요.", () => practiceRoom())));
  }

  // ── 끝 ──
  async function ended() {
    view = "ended";
    onTitle("경기 끝");
    const mapHost = h("div", { class: "isl-tv__map isl-art" });
    const side = h("aside", { class: "isl-tv__side" }, loadingBox("순위를 계산하는 중이에요"));
    fill(root, h("header", { class: "isl-head" }, headTools(h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "같은 설정으로 새 경기", onclick: () => onNew(match) })),
      h("h1", { class: "isl-title", text: "경기가 끝났어요" }), h("p", { class: "isl-desc", text: summary() })),
      h("div", { class: "isl-tv isl-tv--fit" }, mapHost, side));
    if (!match.map) { fill(side, emptyBox("시작하지 않은 경기예요", "학생이 들어오기 전에 끝났어요.")); mapHost.remove(); return; }
    board = createBoard({ host: mapHost, label: "경기가 끝난 바다 지도" });
    try {
      const [{ tiles, teams }, players, totals] = await Promise.all([api.loadBoard(match.id), api.loadPlayers(match.id), isClass() ? api.teamTotals(match.id) : null]);
      drawBoard(mapHost, side, tiles, teams, players, true, totals);
    } catch (e) { fill(side, errorBox(e.message || "불러오지 못했어요.", () => ended())); }
  }

  await reload();
  return { stop: () => { poll?.stop(); clearInterval(tick); }, get view() { return view; } };
}
