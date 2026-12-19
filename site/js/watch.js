// 섬피스 바다모험 "선생님 PC로 보기": 전자칠판이 없는 교실. 선생님 PC 에 QR 을 띄우고, 태블릿으로 찍으면
// 그 태블릿이 차례 경기를 하고(모둠이 돌려 가며), 이 화면은 지도·차례·남은 시간·순위를 그대로 보여 줘요(보기만).
// 연결은 공통 /shared/relay.js(실시간 방송, 서버에 저장 없음). 받은 값은 믿지 않고 모양을 확인한 뒤 그려요(글자는 textContent).
import { h, fill, clock, teamName, ptsStats } from "./common.js";
import { cellCount } from "./rules.js";
import { createBoard, teamClass } from "./board.js";
import { validGame, teamOf, roundOf, standings } from "./turn-core.js";
import { TURN_CH, newCode, openRelay } from "./codes.js";
import { qrSvg } from "/shared/invite.js";
import { openModal } from "/shared/dialog.js";
import { plainText, questionText } from "/shared/quiz.js";
import { renderQuestion } from "/shared/quiz-answer.js";

const ZOOM = 1.3;
/** 받은 글자: 문자열만, 길이 제한 */
const str = (x, max = 80) => (typeof x === "string" ? x.slice(0, max) : "");
const PHASE_TEXT = { ready: "차례 준비 중", play: "문제 푸는 중", paused: "잠깐 멈춤", end: "경기 끝", setup: "태블릿에서 설정 중" };

/** 받은 경기 값이 그릴 수 있는 모양인지(다른 기기에서 온 값이라 꼼꼼히) */
function okGame(g) {
  try {
    const R = g?.map?.R;
    return Number.isInteger(R) && R >= 4 && R <= 12 && Array.isArray(g.map.k) && g.map.k.length === cellCount(R)
      && Array.isArray(g.map.h) && g.map.h.length === g.map.k.length && Array.isArray(g.map.i) && Array.isArray(g.map.islands)
      && Array.isArray(g.map.homes) && validGame(g);
  } catch { return false; }
}

export function mountWatch({ root, onBack, onTitle = () => {} }) {
  const code = newCode();
  const url = `${location.origin}${location.pathname}?link=${code}`;
  let base = null, state = null, panel = null, recvAt = 0, timer = null, relay = null, gotAny = false;

  root.classList.add("isl-turn");
  onTitle("선생님 PC로 보기");
  const statusEl = h("span", { class: "isl-hint", text: "연결하는 중…" });
  const top = h("div", { class: "isl-head__tools" },
    h("button", { class: "ss-btn ss-btn--ghost isl-menu-btn", type: "button", text: "← 돌아가기", onclick: () => { destroy(); onBack?.(); } }),
    h("span", { class: "isl-head__sp" }), statusEl,
    h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "QR 보기", onclick: () => showQr(true) }));
  const mapHost = h("div", { class: "isl-tv__map isl-art" });
  const board = createBoard({ host: mapHost, label: "태블릿에서 진행 중인 바다 지도" });
  const side = h("section", { class: "isl-turn__side", "aria-live": "polite" });
  const qrBox = h("div", { class: "isl-watch__qr" });
  fill(root, h("header", { class: "isl-head" }, top), h("div", { class: "isl-tv isl-turn__tv" }, mapHost, side));

  async function drawQr(box, big) {
    const svg = await qrSvg(url, "태블릿으로 찍는 QR").catch(() => null);
    fill(box, svg, h("p", { class: big ? "isl-watch__code" : "isl-hint", text: `연결 코드 ${code.slice(0, 4)} ${code.slice(4)}` }));
  }
  function waiting(setupNow = false) {
    mapHost.classList.add("is-wait");   // 경기 전: 지도 자리에 바다 그림
    fill(side,
      h("p", { class: "isl-turn__big", text: setupNow ? "태블릿에서 경기를 준비하고 있어요" : "태블릿으로 QR을 찍어요" }),
      h("p", { class: "isl-stu__tip", text: "태블릿에서 경기를 시작하면 이 화면에 지도·차례·순위가 그대로 보여요. 모둠이 태블릿을 돌려 가며 풀어요." }),
      qrBox,
      h("p", { class: "isl-hint", text: "서버에 저장하지 않고 두 기기 사이에 전달만 해요. 이 창을 닫으면 연결이 끝나요." }));
    drawQr(qrBox, true);
  }
  function showQr() {
    const box = h("div", { class: "isl-watch__qr" });
    openModal({ title: "태블릿으로 찍는 QR", body: [box, h("p", { class: "isl-hint", text: "태블릿을 바꾸거나 다시 연결할 때 찍어요." })] });
    drawQr(box, true);
  }

  function game() { return base && state && state.seed === base.seed ? { v: 1, cfg: base.cfg, map: base.map, ...state.g } : null; }
  function render() {
    const g = game();
    if (!g || !okGame(g)) return;
    mapHost.classList.remove("is-wait");
    const phase = state.phase in PHASE_TEXT ? state.phase : "ready";
    const team = phase === "end" ? null : teamOf(g);
    const tn = (t) => teamName(g.cfg.names, t);
    try {
      board.draw({ map: g.map, st: g.st, team, picked: team === null ? -1 : (Number.isInteger(state.picked) ? state.picked : -1),
        labels: Array.from({ length: g.cfg.groups }, (_, t) => ({ team: t, text: tn(t) })), now: g.ms, teams: g.cfg.groups,
        zoom: ZOOM, nameOf: tn, boxes: g.boxes, extend: team !== null && !!g.cur?.extend });
    } catch { return; }
    const rows = standings(g).map((r) => h("li", { class: "isl-rank__row" },
      h("span", { class: "isl-rank__no", text: `${r.rank}` }), h("span", { class: `isl-dot ${teamClass(r.team)}`, "aria-hidden": "true" }),
      h("span", { class: "isl-rank__nm", text: tn(r.team) }), h("span", { class: "isl-rank__pt", text: `${r.score}점` }),
      h("span", { class: "isl-rank__sub", text: `땅 ${r.tiles}칸 · 정답 ${g.correct[r.team] || 0}` })));
    const round = g.cfg.rounds ? `${roundOf(g)} / ${g.cfg.rounds}바퀴` : `${roundOf(g)}바퀴째`;
    fill(side,
      team === null ? h("p", { class: "isl-turn__big", text: "경기가 끝났어요" })
        : h("div", { class: "isl-turn__teamrow" },
          h("p", { class: "isl-turn__team" }, h("span", { class: `isl-stu__dot ${teamClass(team)}`, "aria-hidden": "true" }), h("span", { text: `${tn(team)} 차례` })),
          h("span", { class: "isl-turn__time", "data-watch-time": "", "aria-label": "남은 시간" })),
      h("p", { class: "isl-turn__pts", text: `${PHASE_TEXT[phase]} · ${round}` }),
      panelBox,
      h("ol", { class: "isl-rank" }, rows));
    drawPanel();
    tickTime();
  }
  /** 태블릿 패널 그대로(보기만: 숫자 단추 없이). 문제 푸는 중·멈춤일 때만 */
  const panelBox = h("div", { class: "isl-turn__play isl-watch__panel" });
  function drawPanel() {
    const p = panel;
    const on = state && (state.phase === "play" || state.phase === "paused") && p && p.seed === state.seed;
    panelBox.hidden = !on;
    if (!on) { fill(panelBox); return; }
    const bag = Array.isArray(p.bag) ? p.bag.slice(0, 6) : [];
    const qs = Array.isArray(p.qs) ? p.qs.slice(0, 6) : [];
    const m = Array.isArray(p.meter) && p.meter.every(Number.isFinite) ? p.meter : null;
    const tone = ["win", "ok"].includes(p.tone) ? p.tone : "";
    fill(panelBox,
      str(p.pts) ? h("p", { class: "isl-turn__pts" }, ...ptsStats(str(p.pts))) : null,
      bag.length ? h("div", { class: "isl-turn__bag" }, ...bag.map((b) => h("span", {
        class: `ss-btn ss-btn--sm isl-turn__item${Array.isArray(b) && b[1] === true ? " is-on" : ""}`, text: str(Array.isArray(b) ? b[0] : "", 40) }))) : null,
      h("p", { class: "isl-stu__target", text: str(p.title) }),
      h("p", { class: "isl-stu__tip", text: str(p.tip, 120) }),
      str(p.rival) ? h("p", { class: "isl-stu__tip isl-turn__rival", text: str(p.rival, 120) }) : null,
      m ? h("progress", { class: "isl-stu__meter", max: Math.max(1, m[1]), value: Math.max(0, m[0]) }) : null,
      h("ol", { class: "isl-turn__qs", "aria-label": "문제" }, ...qs.map((t, i) => h("li", { class: `isl-turn__q${i === 0 ? " is-now" : ""}` },
        h("span", { class: "isl-turn__qn", text: i === 0 ? "지금" : `${i + 1}` }), ((s) => renderQuestion(h("span", { class: `isl-turn__qt${plainText(s).length > 18 ? " is-long" : ""}` }), { s }))(questionText({ t: str(t, 120) }))))),
      h("output", { class: "isl-stu__ans", "aria-label": "답", text: str(p.typed, 30) || " " }),
      h("p", { class: `isl-stu__fb${tone ? ` isl-stu__fb--${tone}` : ""}`, text: str(p.fb, 120) }));
  }
  function tickTime() {
    const el = side.querySelector("[data-watch-time]");
    if (!el || !state) return;
    const left = Math.max(0, (Number(state.g.left) || 0) - (state.phase === "play" ? Date.now() - recvAt : 0));
    el.textContent = clock(left);
    el.classList.toggle("is-low", left <= 10_000);
  }

  function connected() {
    if (gotAny) return;
    gotAny = true;
    statusEl.textContent = "태블릿과 연결됨";
  }
  waiting();
  openRelay({ channel: TURN_CH, code, on: {
    map: (p) => { if (p && Number.isInteger(p.seed) && p.map && p.cfg) { base = p; connected(); render(); } },
    state: (p) => {
      if (!p || !p.g || !Number.isInteger(p.seed)) return;
      connected();
      if (p.phase === "setup") { state = null; waiting(true); return; }   // 태블릿이 설정 화면
      state = p; recvAt = Date.now();
      if (!base || base.seed !== p.seed) relay?.send("hello", {});   // 지도를 아직 못 받았으면 다시 달라고
      else render();
    },
    panel: (p) => { if (p && typeof p === "object") { panel = p; drawPanel(); } },
    time: (p) => { if (state && p && Number.isFinite(p.left)) { state.g.left = p.left; state.phase = p.phase; recvAt = Date.now(); tickTime(); } },
  }, onStatus: (s) => {
    if (s === "live") { statusEl.textContent = gotAny ? "태블릿과 연결됨" : "태블릿을 기다려요"; relay?.send("hello", {}); }
    else if (s === "off") statusEl.textContent = "연결이 끊겼어요. 새로고침해 주세요";
  } }).then((r) => { relay = r; if (r.live) r.send("hello", {}); })
    .catch(() => { statusEl.textContent = "연결할 수 없어요. 인터넷을 확인해 주세요"; });
  timer = setInterval(tickTime, 250);

  function destroy() { clearInterval(timer); relay?.close(); }
  return { destroy };
}
