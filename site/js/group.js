// 섬피스 바다모험 체험판 "모둠 태블릿 경기"(2026-12-19): 로그인 없이, 선생님 PC 가 판을 맡고 모둠마다 태블릿 한 대(1~6대).
//   PC(mountGroupHost): QR·연결 코드 → 모둠 태블릿 연결 기다리기 → 경기(지도·순위·남은 시간) → 끝(순위·가입 안내)
//   태블릿(mountGroupJoin): QR(?link=G…)로 들어와 우리 모둠 고르기 → 기다리기 → 정식판 모둠경기와 같은 학생 화면(student.js)
// 연결은 실시간 방송(공통 /shared/relay.js, 채널 isl-grp-코드)으로 전달만 해요. 서버(DB)에 저장하지 않고, PC 창을 닫으면 끝나요.
// 학생 정보는 없어요(모둠 이름만). 받은 값은 모양을 확인한 뒤 쓰고, 글자는 textContent 로만 넣어요.
// 사용량을 지키려고: 태블릿 6대·한 판 30분까지, PC 가 보내는 판은 0.4초에 한 번까지(+3초마다 한 번).
import { h, fill, clock, teamName } from "./common.js";
import { cellCount, ITEM_IDS } from "./rules.js";
import { createBoard, teamClass } from "./board.js";
import { createGroupGame, okSnap, teamState, GROUP_MAX } from "./group-core.js";
import { mountStudent } from "./student.js";
import { GROUP_CH, newGroupCode, openRelay } from "./codes.js";
import { qrSvg } from "/shared/invite.js";
import { ask, emptyBox } from "/shared/dialog.js";

const LOGIN_URL = `/login.html?next=${encodeURIComponent("/islands/?launch=hub")}`;
const SEND_GAP = 400, BEAT = 3000;
const str = (x, max = 40) => (typeof x === "string" ? x.slice(0, max) : "");
const okTab = (x) => typeof x === "string" && /^[a-z0-9]{6,16}$/.test(x);

/** 받은 판 모양이 그릴 수 있는 모양인지 */
function okMap(m) {
  try {
    return Number.isInteger(m?.R) && m.R >= 3 && m.R <= 12 && Array.isArray(m.k) && m.k.length === cellCount(m.R)
      && Array.isArray(m.h) && m.h.length === m.k.length && Array.isArray(m.i) && Array.isArray(m.islands) && Array.isArray(m.homes);
  } catch { return false; }
}

function joinCard(lead) {
  return h("aside", { class: "isl-box isl-turn__join", "aria-label": "쌤허브 가입 안내" },
    h("p", { class: "isl-sub", text: `${lead} 쌤허브에 가입해 보세요` }),
    h("ul", { class: "isl-turn__perks" },
      ["학생마다 자기 태블릿으로 동시에: 개인 경기·모둠경기·해적 도전", "QR 한 번으로 우리 반 입장, 학생 실명은 선생님 컴퓨터에만", "경기 기록 저장"].map((t) => h("li", { text: t }))),
    h("div", { class: "isl-row" }, h("a", { class: "ss-btn ss-btn--main", href: LOGIN_URL, text: "쌤허브 가입·로그인" })));
}

// ───────────────────────── 선생님 PC ─────────────────────────
/**
 * @param {{ root: HTMLElement, cfg: { pack: object, groups: number, names: string[], minutes: number, grow: number }, onBack: () => void, onTitle?: (t: string) => void }} o
 */
export function mountGroupHost({ root, cfg, onBack, onTitle = () => {} }) {
  const code = newGroupCode();
  const url = `${location.origin}${location.pathname}?link=${code}`;
  const slots = Array.from({ length: Math.min(GROUP_MAX, cfg.groups) }, (_, i) => teamName(cfg.names, i));
  const taken = slots.map(() => null);   // 모둠 자리마다 태블릿 번호
  let relay = null, live = false, phase = "lobby", game = null, tabs = [], board = null;
  let sendTimer = null, lastSent = 0, beat = null, tick = null, closed = false;

  root.classList.add("isl-turn");
  root.classList.remove("isl-art");
  const statusEl = h("span", { class: "isl-hint", text: "연결 준비 중…" });

  // ── 방송 ──
  const send = (ev, p) => relay?.send(ev, p);
  const sendLobby = () => send("lob", { names: slots, taken });
  function sendMap() { if (game) send("map", { seed: game.seed, map: game.map }); }
  function sendSnap() {
    clearTimeout(sendTimer); sendTimer = null;
    if (!game) return;
    lastSent = Date.now();
    send("snap", { ...game.snapshot(), tabs });
    if (phase === "game") drawGame();
  }
  /** 바뀌면 곧(0.4초에 한 번까지) 보내요 */
  function soon() {
    if (sendTimer) return;
    sendTimer = setTimeout(sendSnap, Math.max(0, SEND_GAP - (Date.now() - lastSent)));
  }
  const on = {
    j: (p) => {
      if (!okTab(p?.tab)) return;
      if (game && tabs.includes(p.tab)) { sendMap(); soon(); } else sendLobby();
    },
    pick: (p) => {
      if (phase !== "lobby" || !okTab(p?.tab) || !Number.isInteger(p.slot) || p.slot < 0 || p.slot >= slots.length) return;
      if (taken[p.slot] && taken[p.slot] !== p.tab) { sendLobby(); return; }   // 다른 태블릿이 먼저 골랐어요
      for (let i = 0; i < taken.length; i++) if (taken[i] === p.tab) taken[i] = null;
      taken[p.slot] = p.tab;
      sendLobby(); drawLobby();
    },
    ans: (p) => {
      const team = game && phase === "game" && okTab(p?.tab) ? tabs.indexOf(p.tab) : -1;
      if (team < 0 || !Number.isInteger(p.rid) || !Number.isInteger(p.n)) return;
      game.answer(team, p.rid, p.n, typeof p.a === "string" || typeof p.a === "number" || Array.isArray(p.a) || (p.a && typeof p.a === "object") ? p.a : "", Number.isInteger(p.tile) ? p.tile : null);
      soon();
    },
    item: (p) => {
      const team = game && phase === "game" && okTab(p?.tab) ? tabs.indexOf(p.tab) : -1;
      if (team < 0 || !Number.isInteger(p.rid) || !ITEM_IDS.includes(p.id)) return;
      game.item(team, p.rid, p.id, Number.isInteger(p.tile) ? p.tile : null);
      soon();
    },
  };
  openRelay({ channel: GROUP_CH, code, on, onStatus: (s) => {
    live = s === "live";
    statusEl.textContent = live ? "● 연결 준비됨" : s === "off" ? "연결이 끊겼어요. 다시 연결하는 중…" : "연결 준비 중…";
    if (live) { if (game) { sendMap(); sendSnap(); } else sendLobby(); }
  } }).then((r) => { relay = r; if (closed) r.close(); else if (r.live) sendLobby(); })
    .catch(() => { statusEl.textContent = "연결할 수 없어요. 인터넷 연결을 확인해 주세요."; });
  beat = setInterval(() => { if (phase === "lobby") sendLobby(); else if (game) sendSnap(); }, BEAT);
  const bye = () => send("bye", {});
  window.addEventListener("pagehide", bye);

  function destroy() {
    closed = true;
    bye();
    clearInterval(beat); clearInterval(tick); clearTimeout(sendTimer);
    window.removeEventListener("pagehide", bye);
    board?.destroy?.(); board = null;
    setTimeout(() => relay?.close(), 300);
  }
  function back() { destroy(); onBack?.(); }

  // ── 기다리기(QR·모둠 자리) ──
  const qrBox = h("div", { class: "isl-grp__qrimg" });
  qrSvg(url, "모둠 태블릿으로 찍는 QR").then((svg) => fill(qrBox, svg)).catch(() => fill(qrBox, h("p", { class: "isl-hint", text: "QR을 만들지 못했어요. 아래 연결 코드를 넣어 주세요." })));
  function drawLobby() {
    phase = "lobby";
    onTitle("모둠 태블릿 기다리기");
    const n = taken.filter(Boolean).length;
    const startBtn = h("button", { class: "ss-btn ss-btn--main isl-menu-btn isl-grp__go", type: "button", text: n ? `경기 시작 (${n}모둠)` : "경기 시작", disabled: !n, onclick: () => start() });
    fill(root,
      h("header", { class: "isl-head" }, h("div", { class: "isl-head__tools" },
        h("button", { class: "ss-btn ss-btn--ghost isl-menu-btn", type: "button", text: "← 설정", onclick: back }),
        h("span", { class: "isl-head__sp" }), statusEl, startBtn)),
      h("div", { class: "isl-grp" },
        h("section", { class: "isl-box isl-grp__qr" },
          h("p", { class: "isl-sub", text: "모둠 태블릿으로 찍어요" }), qrBox,
          h("p", { class: "isl-hint", text: "연결 코드" }), h("p", { class: "isl-grp__code", text: `${code.slice(0, 4)} ${code.slice(4)}` }),
          h("p", { class: "isl-hint", text: "설치한 앱이면 [선생님 PC 연결]에 코드를 넣어요" })),
        h("section", { class: "isl-grp__side" },
          h("h1", { class: "isl-title", text: `모둠 태블릿을 기다려요 (${n}/${slots.length})` }),
          h("p", { class: "isl-desc", text: "태블릿에서 우리 모둠을 누르면 여기에 연결됨이 떠요. 연결된 모둠만으로도 시작할 수 있어요." }),
          h("ul", { class: "isl-grp__slots" }, slots.map((nm, i) => h("li", { class: `isl-grp__slot${taken[i] ? " is-on" : ""}` },
            h("span", { class: `isl-stu__dot ${teamClass(i)}`, "aria-hidden": "true" }),
            h("b", { text: nm }), h("small", { text: taken[i] ? "✓ 연결됨" : "기다리는 중…" }),
            taken[i] ? h("button", { class: "ss-btn ss-btn--sm", type: "button", text: "빼기", "aria-label": `${nm} 태블릿 빼기`, onclick: () => { taken[i] = null; sendLobby(); drawLobby(); } }) : null))),
          h("p", { class: "isl-hint", text: `체험판은 태블릿 ${GROUP_MAX}대·한 판 ${cfg.minutes}분이에요. 경기는 이 PC 창이 열려 있는 동안만 이어져요(창을 닫으면 끝). 서버에 저장하지 않아요.` }))));
  }

  // ── 경기 ──
  function start(again = false) {
    if (!again) {
      const active = slots.map((_, i) => i).filter((i) => taken[i]);
      if (!active.length) return;
      tabs = active.map((i) => taken[i]);
      cfg = { ...cfg, active: active.map((i) => slots[i]) };
    }
    game = createGroupGame({ pack: cfg.pack, names: cfg.active, minutes: cfg.minutes, size: cfg.grow });
    phase = "game";
    board?.destroy?.(); board = null;
    sendMap(); sendSnap();
    clearInterval(tick);
    tick = setInterval(() => {
      if (!game) return;
      timeEl.textContent = clock(Math.max(0, game.endAt - Date.now()));
      timeEl.classList.toggle("is-low", game.endAt - Date.now() < 30_000);
      if (game.over && phase === "game") finish();
    }, 1000);
  }
  const timeEl = h("span", { class: "isl-turn__time", "aria-label": "남은 시간" });
  const mapHost = h("div", { class: "isl-tv__map isl-art" });
  const side = h("aside", { class: "isl-tv__side", "aria-live": "polite" });
  function drawGame() {
    if (!board || !root.contains(mapHost)) {
      fill(root,
        h("header", { class: "isl-head" }, h("div", { class: "isl-head__tools" },
          h("span", { class: "isl-hint", text: "체험판 · 모둠 태블릿 경기" }), h("span", { class: "isl-head__sp" }), statusEl, timeEl,
          phase === "game" ? h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "경기 끝내기", onclick: async () => {
            if (await ask({ title: "경기를 끝낼까요?", text: "지금 점수로 순위가 정해지고, 태블릿 화면도 끝나요.", ok: "경기 끝내기", danger: true })) { game.end(); finish(); }
          } }) : null)),
        h("div", { class: "isl-tv isl-tv--fit" }, mapHost, side));
      board = createBoard({ host: mapHost, label: "모든 모둠의 바다 지도" });
    }
    const st = game.st;
    const teams = game.teams, tn = (t) => game.names[t];
    const final = phase === "end";
    const finders = Array.from({ length: teams }, (_, t) => t);
    board.draw({ map: game.map, st, team: null, labels: finders.map((t) => ({ team: t, text: tn(t) })), teams, reveal: final ? null : finders,
      boxes: [], nameOf: tn });
    const rank = game.ranking();
    fill(side,
      h("h2", { class: "isl-sub", text: final ? "최종 순위" : "지금 순위" }),
      rank.length ? h("ol", { class: "isl-rank" }, rank.map((r, i) => h("li", { class: `isl-rank__row${final && i < 3 ? " is-top" : ""}` },
        h("span", { class: "isl-rank__no", text: `${r.rank}` }), h("span", { class: `isl-dot ${teamClass(r.team)}`, "aria-hidden": "true" }),
        h("span", { class: "isl-rank__nm", text: tn(r.team) }), h("span", { class: "isl-rank__pt", text: `${r.score}점` }),
        h("span", { class: "isl-rank__sub", text: `땅 ${r.tiles}칸 · 정답 ${r.correct}` })))) : emptyBox("아직 점수가 없어요", ""),
      final ? joinCard("재미있었다면, 우리 반 학생 모두가 각자 태블릿으로 겨루도록") : null,
      final ? h("div", { class: "isl-row" },
        h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "같은 모둠으로 한 판 더", onclick: () => { board?.destroy?.(); board = null; start(true); } }),
        h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "설정으로", onclick: back })) : null,
      final ? null : h("p", { class: "isl-hint", text: "점수 = 우리 땅 높이의 합. 섬을 모두 가지면 그 섬 점수 2배. 모둠 태블릿마다 문제를 풀어 땅을 넓혀요." }));
  }
  function finish() {
    if (phase !== "game") return;
    phase = "end";
    clearInterval(tick);
    timeEl.textContent = "0:00";
    onTitle("경기 끝");
    board?.destroy?.(); board = null;   // 머리줄(끝내기 단추 없이)부터 다시
    sendSnap();
    setTimeout(sendSnap, 1500);   // 끝 소식은 한 번 더
    drawGame();
  }

  drawLobby();
  return { stop: destroy };
}

// ───────────────────────── 모둠 태블릿 ─────────────────────────
/** @param {{ root: HTMLElement, code: string, onTitle?: (t: string) => void }} o */
export function mountGroupJoin({ root, code, onTitle = () => {} }) {
  let tab = "";
  try { tab = sessionStorage.getItem("isl-grp-tab") || ""; } catch { /* 저장이 막혀도 계속 */ }
  if (!okTab(tab)) {
    tab = Array.from(crypto.getRandomValues(new Uint8Array(10)), (x) => "abcdefghijklmnopqrstuvwxyz0123456789"[x % 36]).join("");
    try { sessionStorage.setItem("isl-grp-tab", tab); } catch { /* 계속 */ }
  }
  let relay = null, map = null, seed = null, last = null, lastAt = 0, view = null, viewSeed = null, haveMap = false, rid = 0, lobby = null, gone = false;
  const waiters = new Map();   // 답 번호 → 결과를 기다리는 곳
  root.classList.add("isl-stu");
  const statusEl = h("p", { class: "isl-stu__tip", role: "status", text: "선생님 PC에 연결하는 중이에요…" });
  fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: "선생님 PC에 연결하는 중" }), statusEl));
  const send = (ev, p) => relay?.send(ev, { ...p, tab });
  const team = () => (last ? last.tabs.indexOf(tab) : -1);

  // ── 우리 모둠 고르기 ──
  function drawPick() {
    if (view || !lobby) return;
    onTitle("우리 모둠 고르기");
    const mine = lobby.taken.indexOf(tab);
    root.classList.remove("isl-art");
    fill(root, h("section", { class: "isl-grp-pick" },
      h("h1", { class: "isl-stu__big", text: mine >= 0 ? `${lobby.names[mine]}으로 들어왔어요` : "우리 모둠을 눌러요" }),
      h("p", { class: "isl-stu__tip", text: mine >= 0 ? "선생님이 시작하면 지도와 문제가 나와요. 다른 모둠을 누르면 바꿀 수 있어요." : "이 태블릿 한 대로 모둠이 함께 풀어요." }),
      h("div", { class: "isl-grp-pick__list" }, lobby.names.map((nm, i) => {
        const other = lobby.taken[i] && lobby.taken[i] !== tab;
        return h("button", { class: `isl-grp-pick__b${i === mine ? " is-mine" : ""}`, type: "button", disabled: other,
          onclick: () => { send("pick", { slot: i }); } },
          h("span", { class: `isl-stu__dot ${teamClass(i)}`, "aria-hidden": "true" }), h("span", { text: nm }),
          h("em", { text: i === mine ? "우리 모둠" : other ? "다른 태블릿" : "고르기" }));
      }))));
  }

  // ── 학생 화면(student.js)에 넘길 연결 ──
  const api = {
    async state() {
      if (!last || team() < 0) throw new Error("선생님 PC를 기다리는 중이에요…");
      if (Date.now() - lastAt > 12_000) throw new Error("선생님 PC와 연결이 끊겼어요. 다시 연결하는 중이에요…");
      const s = teamState(map, last, team(), { withMap: !haveMap });
      haveMap = true;
      return s;
    },
    answer(n, a, tile) { return ask2("ans", { n, a, tile }); },
    item(id, tile) { return ask2("item", { id, tile }); },
    forgetMap() { haveMap = false; },
  };
  function ask2(ev, body) {
    const id = ++rid;
    send(ev, { ...body, rid: id });
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { waiters.delete(id); reject(new Error("선생님 PC에 답이 닿지 않았어요. 다시 해 주세요.")); }, 6000);
      waiters.set(id, (result) => { clearTimeout(timer); resolve(teamState(map, last, team(), { result })); });
    });
  }

  function onSnap(p) {
    if (!map || p?.seed !== seed || !okSnap(p, map) || !Array.isArray(p.tabs)) return;
    last = { ...p, names: p.names.map((x) => str(x, 20) || "모둠") };
    lastAt = Date.now();
    const t = team();
    if (t < 0) {   // 이번 경기에 들어가지 않은 태블릿
      if (!view) fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: "이번 경기에는 들어가지 않았어요" }),
        h("p", { class: "isl-stu__tip", text: "선생님이 다음 경기를 열면 다시 우리 모둠을 골라요." })));
      return;
    }
    const res = last.tm[t]?.res;
    if (res && waiters.has(res.rid)) { const w = waiters.get(res.rid); waiters.delete(res.rid); w(res.result || {}); }
    if (viewSeed !== seed) {   // 새 경기(한 판 더 포함): 학생 화면을 새로
      view?.stop(); haveMap = false; viewSeed = seed;
      view = mountStudent({ root, api, me: { label: null }, onTitle, pollMs: 1000 });
    }
  }
  const on = {
    lob: (p) => {
      if (!p || !Array.isArray(p.names) || !Array.isArray(p.taken) || p.names.length < 1 || p.names.length > GROUP_MAX) return;
      lobby = { names: p.names.map((x) => str(x, 20) || "모둠"), taken: p.taken.map((x) => (okTab(x) ? x : null)) };
      lastAt = Date.now();
      if (view && last?.status === "ended") { view.stop(); view = null; viewSeed = null; }   // 경기 끝 → 선생님이 새로 기다리기
      if (!view) drawPick();
    },
    map: (p) => {
      if (!p || !Number.isInteger(p.seed) || !okMap(p.map)) return;
      map = p.map; seed = p.seed;
    },
    snap: onSnap,
    bye: () => {
      gone = true;
      view?.stop(); view = null;
      onTitle("경기가 닫혔어요");
      fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: "선생님 PC가 경기를 닫았어요" }),
        h("p", { class: "isl-stu__tip", text: "선생님이 새로 QR을 띄우면 다시 찍어요." })));
    },
  };
  openRelay({ channel: GROUP_CH, code, on, onStatus: (s) => {
    if (s === "live") { send("j", {}); if (!lobby && !last) statusEl.textContent = "선생님 PC를 찾는 중이에요…"; }
    else if (!view) statusEl.textContent = "연결이 끊겼어요. 다시 연결하는 중이에요…";
  } }).then((r) => { relay = r; if (r.live) send("j", {}); })
    .catch(() => { statusEl.textContent = "연결할 수 없어요. 인터넷 연결을 확인해 주세요."; });
  // 선생님 PC 소식이 한동안 없으면 다시 알려요
  setInterval(() => { if (!gone && Date.now() - lastAt > 6000) send("j", {}); }, 4000);
  return { stop: () => { view?.stop(); relay?.close(); } };
}
