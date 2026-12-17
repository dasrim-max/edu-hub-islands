// 학생 화면: 한 화면에 하나만. 기다리는 중 → 바다 지도 + 문제 → 경기 끝(순위).
//   지도에서 갈 곳(점선 칸)을 누르고 문제를 풀면, 맞힌 정답이 그 칸에 모여요. 틀려도 아무것도 줄지 않아요.
// 글자 20px 이상·터치 52px 이상은 CSS(.isl-stu)에서. 학생 이름은 me.label·labelFor 만(실명을 적는 칸 없음).
// 모둠경기는 모둠 점수만 보여 줘요(개인 점수·순위 없음).
import { h, fill, ACT_TEXT, clock, teamName } from "./common.js";
import { tileName } from "./rules.js";
import { createBoard, teamClass } from "./board.js";
import { tilesFromView } from "./api-student.js";
import { ITEMS } from "./turn-core.js";
import { startPolling } from "./poll.js";
import { errorBox, loadingBox } from "/shared/dialog.js";
import * as hubUtil from "/shared/util.js";

const POLL_MS = 2000;
const labelFor = (s, me) => (typeof hubUtil.labelFor === "function" && s ? hubUtil.labelFor(s, me) : "");

export function mountStudent({ root, api, me, onTitle = () => {} }) {
  root.classList.add("isl-stu", "isl-art");
  root.replaceChildren(loadingBox("바다로 나가는 중이에요"));

  let last = null;          // 마지막 서버 상태
  let map = null;           // 판 모양(처음 한 번)
  let offset = 0;           // 서버 시계 - 이 기기 시계
  let picked = -1;          // 고른 칸
  let typed = "";           // 누른 숫자
  let busy = false;         // 답 보내는 중
  let actions = null;       // 칸마다 할 수 있는 일
  let screen = "";          // lobby | game | ended | error
  let feedbackTimer = null;
  let tick = null;
  let aiming = false;       // 망원경: 볼 곳을 고르는 중
  let fxUntil = { step: 0, double: 0 };   // 쓰는 중인 아이템이 끝나는 때(이 기기 시계)

  // ── 게임 화면 부품(한 번 만들고 고쳐 씀) ──
  const chip = h("span", { class: "isl-stu__chip" });
  const scoreEl = h("span", { class: "isl-stu__score" });
  const timeEl = h("span", { class: "isl-stu__time", "aria-label": "남은 시간" });
  const bar = h("header", { class: "isl-stu__bar" }, chip, scoreEl, h("span", { class: "isl-stu__sp" }), timeEl);
  const mapHost = h("div", { class: "isl-stu__map" });
  const board = createBoard({ host: mapHost, onPick: pick, label: "우리 바다 지도. 점선 칸을 눌러 갈 곳을 골라요" });
  const targetTitle = h("p", { class: "isl-stu__target" });
  const targetTip = h("p", { class: "isl-stu__tip" });
  const meter = h("progress", { class: "isl-stu__meter", max: 1, value: 0 });
  const qEl = h("p", { class: "isl-stu__q", "aria-live": "polite" });
  const ansEl = h("output", { class: "isl-stu__ans", "aria-label": "내 답" });
  const feedback = h("p", { class: "isl-stu__fb", role: "status", "aria-live": "polite" });
  const keys = h("div", { class: "isl-stu__keys" },
    ...["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => keyBtn(k)),
    h("button", { class: "isl-key isl-key--del", type: "button", text: "지우기", onclick: () => { typed = typed.slice(0, -1); showTyped(); } }),
    keyBtn("0"),
    h("button", { class: "isl-key isl-key--ok", type: "button", text: "확인", onclick: () => submit() }));
  const bagEl = h("div", { class: "isl-stu__bag", role: "group", "aria-label": "아이템 가방" });   // 유리병 편지에서 얻은 아이템
  const panel = h("section", { class: "isl-stu__panel", "aria-label": "문제" }, bagEl, targetTitle, targetTip, meter, qEl, ansEl, keys, feedback);
  const game = h("div", { class: "isl-stu__game" }, bar, h("div", { class: "isl-stu__main" }, mapHost, panel));
  const note = h("p", { class: "isl-stu__note", role: "status", hidden: true, text: "인터넷이 잠깐 끊겼어요. 다시 연결하는 중이에요…" });

  function keyBtn(k) { return h("button", { class: "isl-key", type: "button", text: k, onclick: () => press(k) }); }
  function press(k) { if (typed.length < 3) { typed += k; showTyped(); } }
  function showTyped() { ansEl.textContent = typed || " "; }
  document.addEventListener("keydown", onKeyDown);
  function onKeyDown(e) {
    if (screen !== "game" || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); press(e.key); }
    else if (e.key === "Backspace") { e.preventDefault(); typed = typed.slice(0, -1); showTyped(); }
    else if (e.key === "Enter" && !e.target.closest?.(".isl-cell")) { e.preventDefault(); submit(); }
  }

  const now = () => Date.now() + offset;
  const tn = (t) => (last?.labels?.[t] ? String(last.labels[t]).slice(0, 40) : teamName(last?.names, t));   // "햇살 모둠" · 반별 경기는 "4학년 2반"
  const myTeam = () => last?.me?.team ?? 0;
  const st = () => (last?.tiles ? tilesFromView(last.tiles, myTeam(), Date.now()) : []);
  const teamText = () => (last?.mode === "solo" ? "★ 나" : tn(myTeam()));

  function apply(s) {
    note.hidden = true;
    last = s;
    if (s.map) map = s.map;
    if (typeof s.now === "number") offset = s.now - Date.now();
    if (s.fx) fxUntil = { step: s.fx.step > 0 ? Date.now() + s.fx.step * 1000 : 0, double: s.fx.double > 0 ? Date.now() + s.fx.double * 1000 : 0 };
    if (s.status === "lobby") return showLobby(s);
    if (s.status === "ended") return showEnded(s);
    if (s.status === "running") {
      if (!map) { api.forgetMap(); return; }
      return showGame(s);
    }
  }

  function showLobby(s) {
    screen = "lobby";
    onTitle("기다리는 중");
    const who = s.mode === "solo" ? `${me.label || "나"} 학생으로 들어왔어요` : s.mode === "class" ? `우리 반 ${tn(s.me?.team ?? 0)} 팀이에요. 다른 반과 겨뤄요` : `우리 모둠은 ${tn(s.me?.team ?? 0)}이에요`;
    fill(root, h("section", { class: "isl-stu__wait" },
      h("p", { class: "isl-stu__big", text: "곧 바다가 열려요" }),
      h("p", { class: "isl-stu__team" }, s.mode === "solo" ? null : h("span", { class: `isl-stu__dot ${teamClass(s.me?.team ?? 0)}`, "aria-hidden": "true" }), h("span", { text: who })),
      h("p", { class: "isl-stu__tip", text: "선생님이 시작하면 지도와 문제가 나와요. 점선 칸을 눌러 갈 곳을 고르고 문제를 풀어요." }),
      h("p", { class: "isl-stu__tip", text: `지금 ${s.players ?? 0}명이 들어왔어요` })), note);
  }

  function showGame(s) {
    if (screen !== "game") {
      screen = "game";
      onTitle("바다 개척 중");
      fill(root, game, note);
      fill(chip, h("span", { class: `isl-stu__dot ${teamClass(myTeam())}`, "aria-hidden": "true" }), h("span", { text: teamText() }));
      if (!tick) tick = setInterval(updateClock, 1000);
      showTyped();
    }
    const mine = (s.ranking || []).find((r) => r.team === myTeam());
    scoreEl.textContent = mine ? `${mine.rank}위 · ${mine.score}점` : "";
    qEl.textContent = s.question ? `${s.question.t} = ?` : "";
    updateClock();
    redraw();
    drawBag();
  }

  const fxLeft = (k) => Math.max(0, Math.ceil((fxUntil[k] - Date.now()) / 1000));
  /** 가방: 가진 아이템 단추(누르면 쓰기, 망원경은 볼 곳 고르기). 우리 팀(개인·모둠·반)이 함께 쓰는 가방이에요 */
  function drawBag() {
    if (screen !== "game") return;
    const bag = last?.bag || {};
    const on = { scope: aiming, step: fxLeft("step") > 0, double: fxLeft("double") > 0 };
    const list = ITEMS.filter((x) => bag[x.id] > 0 || on[x.id]);
    const key = JSON.stringify([list.map((x) => [x.id, bag[x.id] || 0, on[x.id] ? (x.id === "scope" ? 1 : fxLeft(x.id)) : 0]), busy]);
    if (bagEl.dataset.key === key) return;
    bagEl.dataset.key = key;
    if (!list.length) { fill(bagEl, h("span", { class: "isl-stu__baghint", text: "바다의 유리병 편지에 항로를 그으면 아이템을 얻어요" })); return; }
    fill(bagEl, ...list.map((x) => h("button", {
      class: `isl-stu__item${on[x.id] ? " is-on" : ""}`, type: "button", title: x.tip,
      text: on[x.id] ? (x.id === "scope" ? "망원경 · 볼 곳을 눌러요" : `${x.name} · ${fxLeft(x.id)}초`) : `${x.name} ${bag[x.id]}`,
      disabled: busy || (on[x.id] && x.id !== "scope"),
      onclick: () => {
        if (x.id === "scope") { aiming = !aiming; say(aiming ? "지도에서 보고 싶은 먼 곳을 눌러요." : ""); drawBag(); showTarget(); return; }
        useItem(x.id);
      } })));
  }
  async function useItem(id, tile) {
    if (busy) return;
    busy = true; drawBag();
    try {
      const s = await api.item(id, tile);
      const r = s.result || {};
      apply(s);
      if (r.late) say("경기가 끝났어요.");
      else if (!r.used) say(r.why || "아이템을 쓰지 못했어요.");
      else say({ scope: "망원경으로 둘레를 살펴봤어요!", step: "1분 동안 한 칸 더 멀리 갈 수 있어요!", double: "30초 동안 정답이 두 개씩 쌓여요!" }[r.used], "win");
    } catch (e) {
      say(e.message || "아이템을 쓰지 못했어요. 다시 해 주세요.");
    } finally {
      busy = false; drawBag(); showTarget();
    }
  }

  function redraw() {
    if (!map || !last?.tiles) return;
    const r = board.draw({ map, st: st(), team: myTeam(), picked, now: Date.now(), boxes: last.boxes || [], extend: fxLeft("step") > 0, teams: last.homes?.length ?? map.homes.length, nameOf: (t) => (last?.mode === "solo" ? "다른 친구" : tn(t)), mult: Number(last?.mult) > 0 ? Number(last.mult) : 1 });
    actions = r.actions;
    showTarget();
  }

  function showTarget() {
    const act = picked >= 0 ? actions?.[picked] : null;
    const can = !!act && act.kind !== "none";
    keys.querySelectorAll("button").forEach((b) => { b.disabled = busy || !can || !last?.question; });
    if (aiming) { targetTitle.textContent = "망원경: 보고 싶은 먼 곳을 눌러요"; targetTip.textContent = "누른 곳과 그 둘레의 안개가 걷혀요"; meter.hidden = true; return; }
    if (!act) {
      targetTitle.textContent = "지도에서 갈 곳을 눌러요";
      targetTip.textContent = "점선 칸이 지금 도전할 수 있는 칸이에요";
      meter.hidden = true;
      return;
    }
    if (!can) {
      targetTitle.textContent = picked >= 0 ? tileName(map, picked) : "";
      targetTip.textContent = act.why || "";
      meter.hidden = true;
      return;
    }
    const txt = ACT_TEXT[act.kind];
    const where = act.kind === "fog" ? "" : act.kind === "route" ? (map.k[picked] === 2 ? "소용돌이 · " : "") : `${tileName(map, picked)} · `;
    targetTitle.textContent = `${where}${txt.title}`;
    targetTip.textContent = act.kind === "light" ? `깃발 높이 ${act.have} / ${act.cost} · ${txt.tip}` : `정답 ${act.have} / ${act.cost} · ${txt.tip}`;
    meter.hidden = false;
    meter.max = act.cost;
    meter.value = act.have;
  }

  function pick(i) {
    if (screen !== "game") return;
    if (aiming) { aiming = false; useItem("scope", i); return; }   // 망원경으로 볼 곳
    picked = picked === i ? -1 : i;
    redraw();
  }

  function updateClock() {
    if (!last?.ends_at) { timeEl.textContent = ""; return; }
    const left = new Date(last.ends_at).getTime() - now();
    timeEl.textContent = clock(left);
    timeEl.classList.toggle("is-low", left < 30_000);
    if (screen === "game") {   // 쓰는 중인 아이템: 남은 초, 끝나면 지도도 원래대로
      const stepOn = fxLeft("step") > 0;
      if (stepOn !== !!bagEl.dataset.step) { bagEl.dataset.step = stepOn ? "1" : ""; redraw(); }
      drawBag();
    }
    if (left <= 0 && screen === "game") poll?.now();
  }

  function say(text, tone = "") {
    feedback.textContent = text;
    feedback.className = `isl-stu__fb${tone ? ` isl-stu__fb--${tone}` : ""}`;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { feedback.textContent = ""; feedback.className = "isl-stu__fb"; }, 2600);
  }

  async function submit() {
    if (busy || screen !== "game") return;
    const act = picked >= 0 ? actions?.[picked] : null;
    if (!act || act.kind === "none") { say("먼저 지도에서 점선 칸을 눌러요."); return; }
    if (!typed) { say("숫자를 눌러 답을 써요."); return; }
    busy = true;
    showTarget();
    const sent = typed;
    try {
      const s = await api.answer(last.question.n, sent, picked);
      typed = "";
      showTyped();
      const r = s.result || {};
      const kind = r.kind;
      apply(s);
      const itemName = (id) => ITEMS.find((x) => x.id === id)?.name || "";
      if (r.late) say("경기가 끝났어요.");
      else if (r.found) { say(`유리병 편지를 열었어요! ${itemName(r.found)} 아이템을 얻었어요`, "win"); picked = -1; redraw(); }
      else if (r.stale) say("문제가 바뀌었어요. 새 문제를 풀어요.");
      else if (!r.right) say(`아까워요. 정답은 ${r.answer}`, "miss");
      else if (r.applied === false) say(r.why || "그 칸은 지금 할 수 없어요. 다른 칸을 골라요.");
      else if (r.done) {
        const msg = { fog: "안개가 걷혔어요!", route: "항로를 그었어요!", flag: "깃발을 꽂았어요!", capture: "빼앗았어요!", light: "깃발이 높이 올라갔어요!" }[kind] || "정답이에요!";
        say(msg, "win");
        picked = -1; redraw();   // 다 끝난 칸(깃발을 다 올린 칸 포함)은 내려놓고 다른 칸을 골라요
      } else say(r.twice ? "정답 2배! 두 개가 쌓였어요" : "정답이에요!", "ok");
    } catch (e) {
      say(e.message || "답을 보내지 못했어요. 다시 해 주세요.");
    } finally {
      busy = false;
      showTarget();
    }
  }

  function showEnded(s) {
    const first = screen !== "ended";
    screen = "ended";
    onTitle("경기 끝");
    clearInterval(tick); tick = null;
    if (!first) return;
    poll?.stop();
    if (s.joined === false || !s.ranking) {
      fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: "경기가 끝났어요" }),
        h("p", { class: "isl-stu__tip", text: "다음 경기를 기다려요." })));
      return;
    }
    const mine = s.ranking.find((r) => r.team === myTeam());
    const name = (r) => (s.mode === "solo" ? (r.team === myTeam() ? "★ 나" : labelFor(r.student, me) || "이름 없음") : `${tn(r.team)}${r.team === myTeam() ? " (우리)" : ""}`);
    const top = s.ranking.slice(0, 10);
    const list = h("ol", { class: "isl-stu__rank" }, top.map((r) => h("li", { class: `isl-stu__row${r.team === myTeam() ? " is-me" : ""}` },
      h("span", { class: "isl-stu__no", text: `${r.rank}` }), h("span", { class: `isl-stu__dot ${teamClass(r.team)}`, "aria-hidden": "true" }),
      h("span", { class: "isl-stu__nm", text: name(r) }), h("span", { class: "isl-stu__pt", text: `${r.score}점` }))));
    const result = h("section", { class: "isl-stu__panel isl-stu__panel--end" },
      h("p", { class: "isl-stu__big", text: "경기가 끝났어요" }),
      mine ? h("p", { class: "isl-stu__target", text: `${s.mode === "solo" ? "나는" : `${tn(myTeam())}은`} ${mine.rank}위 · ${mine.score}점` }) : null,
      list);
    if (map && s.tiles) {
      fill(root, h("div", { class: "isl-stu__game" }, h("div", { class: "isl-stu__main" }, mapHost, result)));
      picked = -1;
      board.draw({ map, st: st(), team: myTeam(), picked: -1, now: Date.now(), teams: s.homes?.length ?? map.homes.length });
    } else fill(root, result);
  }

  // ── 몇 초마다 다시 읽기 ──
  let poll = null;
  async function load() {
    if (busy) return;
    const s = await api.state();
    apply(s);
  }
  poll = startPolling(load, POLL_MS, {
    onError: (e) => {
      if (!last) fill(root, errorBox(e.message || "불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.", () => poll.now()));
      else note.hidden = false;
    },
  });
  return { stop: () => { poll?.stop(); clearInterval(tick); document.removeEventListener("keydown", onKeyDown); } };
}
