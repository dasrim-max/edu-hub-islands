// 섬피스 바다모험 "선생님 PC로 보기": 전자칠판이 없는 교실. 선생님 PC 에 QR 을 띄우고, 태블릿으로 찍으면
// 그 태블릿이 차례 경기를 하고(모둠이 돌려 가며), 이 화면은 지도·차례·남은 시간·순위를 그대로 보여 줘요(보기만).
// 연결은 relay.js(실시간 방송, 서버에 저장 없음). 받은 값은 믿지 않고 모양을 확인한 뒤 그려요(글자는 textContent).
import { h, fill, clock, teamName } from "./common.js";
import { cellCount } from "./rules.js";
import { createBoard, teamClass } from "./board.js";
import { validGame, teamOf, roundOf, standings } from "./turn-core.js";
import { newCode, openRelay } from "./relay.js";
import { qrSvg } from "/shared/invite.js";
import { openModal } from "/shared/dialog.js";

const ZOOM = 1.3;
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
  let base = null, state = null, recvAt = 0, timer = null, relay = null, gotAny = false;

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
    fill(box, svg, h("p", { class: big ? "isl-watch__code" : "isl-hint", text: `참여 코드 ${code.slice(0, 4)} ${code.slice(4)}` }));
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
      h("ol", { class: "isl-rank" }, rows));
    tickTime();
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
  openRelay(code, {
    map: (p) => { if (p && Number.isInteger(p.seed) && p.map && p.cfg) { base = p; connected(); render(); } },
    state: (p) => {
      if (!p || !p.g || !Number.isInteger(p.seed)) return;
      connected();
      if (p.phase === "setup") { state = null; waiting(true); return; }   // 태블릿이 설정 화면
      state = p; recvAt = Date.now();
      if (!base || base.seed !== p.seed) relay?.send("hello", {});   // 지도를 아직 못 받았으면 다시 달라고
      else render();
    },
    time: (p) => { if (state && p && Number.isFinite(p.left)) { state.g.left = p.left; state.phase = p.phase; recvAt = Date.now(); tickTime(); } },
  }, (s) => {
    if (s === "live") { statusEl.textContent = gotAny ? "태블릿과 연결됨" : "태블릿을 기다려요"; relay?.send("hello", {}); }
    else if (s === "off") statusEl.textContent = "연결이 끊겼어요. 새로고침해 주세요";
  }).then((r) => { relay = r; if (r.live) r.send("hello", {}); })
    .catch(() => { statusEl.textContent = "연결할 수 없어요. 인터넷을 확인해 주세요"; });
  timer = setInterval(tickTime, 250);

  function destroy() { clearInterval(timer); relay?.close(); }
  return { destroy };
}
