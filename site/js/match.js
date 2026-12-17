// 교사 경기 화면 하나: 대기(학생 초대·모둠 보기) → 진행 중(교실 TV: 전체 지도 + 순위 + 남은 시간) → 끝(순위·시상대).
// 학생 이름은 nameOf(이 컴퓨터의 실명 표, 없으면 "7번 · 파란고래"). 모둠경기는 모둠 점수만 순위에 보여요.
import { h, fill, modeOf, clock, friendly, teamName, fillNames, NAME_MAX } from "./common.js";
import { packLabel } from "./problems.js";
import { generateMap, scores, ranking, MAX_TEAMS } from "./rules.js";
import { createBoard, teamClass, seenByAny } from "./board.js";
import { tilesFromRows } from "./api-teacher.js";
import { startPolling } from "./poll.js";
import { ask, openModal, emptyBox, errorBox, loadingBox } from "/shared/dialog.js";

const POLL_MS = 2000;
const SOLO_SPARE = 4;   // 개인 경기: 늦게 오는 학생 몫의 항구

export async function mountMatch({ root, api, matchId, nameOf = null, onBack, onInvite, onNew, onTitle = () => {} }) {
  const who = (s) => (s ? String(nameOf ? nameOf(s) : `${s.number}번 · ${s.nickname || ""}`) : "이름 없음");
  let match = null, poll = null, tick = null, board = null, view = "";
  const tn = (t) => teamName(match?.names, t);   // "햇살 모둠"

  root.replaceChildren(loadingBox("경기를 불러오는 중이에요"));
  async function reload() {
    try { match = await api.getMatch(matchId); }
    catch (e) { fill(root, errorBox(e.message || "불러오지 못했어요.", reload)); return; }
    if (!match) { fill(root, emptyBox("경기를 찾지 못했어요", "지워졌을 수 있어요."), h("button", { class: "ss-btn", type: "button", text: "경기 목록", onclick: onBack })); return; }
    poll?.stop(); clearInterval(tick); tick = null;
    if (match.status === "lobby") lobby();
    else if (match.status === "running") running();
    else ended();
  }

  const headTools = (...right) => h("div", { class: "isl-head__tools" },
    h("button", { class: "ss-btn ss-btn--ghost isl-menu-btn", type: "button", text: "← 경기 목록", onclick: () => { poll?.stop(); clearInterval(tick); onBack(); } }),
    h("span", { class: "isl-head__sp" }), ...right);
  const inviteBtn = () => h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "학생 초대", onclick: () => onInvite(match) });
  const summary = () => `${modeOf(match.mode).label}${match.groups ? ` · ${match.groups}모둠` : ""} · ${match.minutes}분 · ${packLabel(match.pack)}`;

  // ── 대기 ──
  function lobby() {
    view = "lobby";
    onTitle("학생 기다리는 중");
    const startBtn = h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "경기 시작" });
    const list = h("div", { class: "isl-lobby", "aria-live": "polite" }, loadingBox("들어온 학생을 불러오는 중이에요"));
    const err = h("div", { class: "isl-formerr" });
    let players = [];
    fill(root,
      h("header", { class: "isl-head" }, headTools(inviteBtn(), startBtn),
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
      try { await api.start(match.id, generateMap({ teams, solo: match.mode === "solo", seed })); await reload(); }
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
    const endBtn = h("button", { class: "ss-btn ss-btn--danger isl-menu-btn", type: "button", text: "경기 끝내기" });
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
      if (left <= 0) finish();
    };
    updateClock();
    tick = setInterval(updateClock, 1000);
    async function load() {
      const [{ tiles, teams }, players] = await Promise.all([api.loadBoard(match.id), api.loadPlayers(match.id)]);
      drawBoard(mapHost, side, tiles, teams, players, false);
    }
    poll = startPolling(load, POLL_MS, { onError: (e) => fill(err, errorBox(e.message || "불러오지 못했어요. 다시 연결하는 중이에요.")), onOk: () => fill(err) });
  }

  /** 지도 + 순위. final 이면 시상대 */
  function drawBoard(mapHost, side, tileRows, teams, players, final) {
    const st = tilesFromRows(tileRows, match.map.k.length);
    const correct = [];
    players.forEach((p) => { correct[p.team] = (correct[p.team] || 0) + p.correct; });
    const rank = ranking(scores(match.map, st, teams.length), correct);
    const nameOfTeam = (t) => (match.mode === "solo" ? who(teams[t]?.student) : tn(t));
    const shortOf = (t) => (match.mode === "solo" ? (teams[t]?.student ? `${teams[t].student.number}번` : `${t + 1}`) : tn(t));
    const joined = new Set(players.map((p) => p.team));
    const labels = teams.filter((t) => match.mode !== "solo" || joined.has(t.idx)).map((t) => ({ team: t.idx, text: shortOf(t.idx) }));
    // 진행 중에는 모둠들이 찾아낸 곳만(섬 위치가 TV 로 미리 보이지 않게), 끝나면 바다 전체
    const finders = teams.map((t) => t.idx).filter((t) => match.mode !== "solo" || joined.has(t));
    const seen = final ? null : seenByAny(match.map, st, finders);
    board.draw({ map: match.map, st, team: null, labels, teams: teams.length, reveal: final ? null : finders });
    const shownRank = rank.filter((r) => match.mode !== "solo" || joined.has(r.team));
    const total = players.reduce((s, p) => s + p.correct, 0);
    const rows = shownRank.map((r, i) => h("li", { class: `isl-rank__row${final && i < 3 ? " is-top" : ""}` },
      h("span", { class: "isl-rank__no", text: `${i + 1}` }), h("span", { class: `isl-dot ${teamClass(r.team)}`, "aria-hidden": "true" }),
      h("span", { class: "isl-rank__nm" }, h("span", { text: nameOfTeam(r.team) }),
        match.mode !== "solo" && final ? h("small", { class: "isl-rank__who", text: players.filter((p) => p.team === r.team).map((p) => who(p.student)).join(", ") }) : null),
      h("span", { class: "isl-rank__pt", text: `${r.score}점` }),
      h("span", { class: "isl-rank__sub", text: `땅 ${r.tiles}칸 · 정답 ${correct[r.team] || 0}` })));
    fill(side,
      h("h2", { class: "isl-sub", text: final ? "최종 순위" : "지금 순위" }),
      rows.length ? h("ol", { class: "isl-rank" }, rows) : emptyBox("아직 점수가 없어요", ""),
      islesBox(st, shortOf, seen),
      h("p", { class: "isl-hint", text: `참가 ${players.length}명 · 맞힌 정답 ${total}개` }),
      h("p", { class: "isl-hint", text: "점수 = 우리 땅 높이의 합(작은 섬·바닷가 1, 언덕 2, 산꼭대기 3). 섬을 모두 가지면 그 섬 점수 2배." }));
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
      const [{ tiles, teams }, players] = await Promise.all([api.loadBoard(match.id), api.loadPlayers(match.id)]);
      drawBoard(mapHost, side, tiles, teams, players, true);
    } catch (e) { fill(side, errorBox(e.message || "불러오지 못했어요.", () => ended())); }
  }

  await reload();
  return { stop: () => { poll?.stop(); clearInterval(tick); }, get view() { return view; } };
}
