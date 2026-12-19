// 학생 화면: 한 화면에 하나만. 기다리는 중 → 바다 지도 + 문제 → 경기 끝(순위).
//   지도에서 갈 곳(점선 칸)을 누르고 문제를 풀면, 맞힌 정답이 그 칸에 모여요. 틀려도 아무것도 줄지 않아요.
// 글자 20px 이상·터치 52px 이상은 CSS(.isl-stu)에서. 학생 이름은 me.label·labelFor 만(실명을 적는 칸 없음).
// 모둠경기는 모둠 점수만 보여 줘요(개인 점수·순위 없음).
import { h, fill, stat, ACT_TEXT, clock, teamName } from "./common.js";
import { tileName, SEA, VORTEX } from "./rules.js";
import { createBoard, teamClass } from "./board.js";
import { tilesFromView } from "./api-student.js";
import { ITEMS, ITEM_READY } from "./items.js";
import { pirateImg } from "./pirates.js";
import { startPolling } from "/shared/poll.js";
import { errorBox, loadingBox } from "/shared/dialog.js";
import * as hubUtil from "/shared/util.js";
import { plainText, questionText } from "/shared/quiz-text.js";   // 학생 화면은 문제 만들기 파일 없이 문구만
import { renderQuestion, mountAnswer } from "/shared/quiz-answer.js";

const POLL_MS = 2000;
const labelFor = (s, me) => (typeof hubUtil.labelFor === "function" && s ? hubUtil.labelFor(s, me) : "");

/**
 * pollMs     다시 읽는 간격(개인 연습은 이 기기 안에서 돌아 1초)
 * onPractice 서버가 "개인 연습 방"이라고 하면(mode practice) 연습 화면으로 넘겨요
 * endActions 해적 도전 끝 화면 아래에 붙일 것(결과 남기기·다음 단계) — (상태) => 요소
 * rivalIcon  해적 도전: 위 줄 상대(해적) 그림 — () => 요소
 */
export function mountStudent({ root, api, me, onTitle = () => {}, pollMs = POLL_MS, onPractice = null, endActions = null, rivalIcon = null }) {
  root.classList.add("isl-stu", "isl-art");
  root.replaceChildren(loadingBox("바다로 나가는 중이에요"));

  let last = null;          // 마지막 서버 상태
  let map = null;           // 판 모양(처음 한 번)
  let offset = 0;           // 서버 시계 - 이 기기 시계
  let picked = -1;          // 고른 칸
  let shipAt = -1;          // 내 배: 내가 마지막으로 정답을 낸 칸(처음엔 우리 항구)
  let box = null;           // 답 입력칸(공통 mountAnswer: 정수·소수·분수·두 칸)
  let boxKey = "";          // 입력칸을 만든 문제(번호·형식)
  let busy = false;         // 답 보내는 중
  let actions = null;       // 칸마다 할 수 있는 일
  let screen = "";          // lobby | game | ended | error
  let feedbackTimer = null;
  let holdUntil = 0;        // 오답 쉬기가 끝나는 시각(서버 시계): 이때까지는 답을 넣지 못해요
  let tick = null;
  let aiming = false;       // 망원경: 볼 곳을 고르는 중
  let armed = { step: false, double: false };   // 우리 팀이 눌러 둔 한 번짜리 아이템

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
  const ansHost = h("div", { class: "isl-stu__anshost" });   // 공통 답 입력칸 + 화면 숫자판
  const feedback = h("p", { class: "isl-stu__fb", role: "status", "aria-live": "polite" });
  const bagEl = h("div", { class: "isl-stu__bag", role: "group", "aria-label": "아이템 가방" });   // 유리병 편지에서 얻은 아이템
  const panel = h("section", { class: "isl-stu__panel", "aria-label": "문제" }, bagEl, targetTitle, targetTip, meter, qEl, ansHost, feedback);
  const game = h("div", { class: "isl-stu__game" }, bar, h("div", { class: "isl-stu__main" }, mapHost, panel));
  const note = h("p", { class: "isl-stu__note", role: "status", hidden: true, text: "인터넷이 잠깐 끊겼어요. 다시 연결하는 중이에요…" });

  /** 문제가 바뀌면 그 형식(정수·소수·분수·두 칸)에 맞는 입력칸을 새로 만든다. 숫자·⌫·Enter 글자판도 공통 입력칸이 받는다 */
  function showAnswerBox(q) {
    const key = q ? `${q.n}|${q.f || "int"}` : "";
    if (key === boxKey) return;
    boxKey = key;
    box?.destroy();
    box = q ? mountAnswer({ root: ansHost, q, onSubmit: (value) => submit(value) }) : null;
    if (!q) ansHost.replaceChildren();
  }

  const now = () => Date.now() + offset;
  const tn = (t) => (last?.labels?.[t] ? String(last.labels[t]).slice(0, 40) : teamName(last?.names, t));   // "햇살 모둠" · 반별 경기는 "4학년 2반"
  const myTeam = () => last?.me?.team ?? 0;
  const st = () => (last?.tiles ? tilesFromView(last.tiles, myTeam(), Date.now()) : []);
  const solo = () => last?.mode === "solo" || last?.mode === "practice";   // 개인 경기·해적 도전(개인 연습)
  const teamText = () => (solo() ? (me?.label ? `★ 나 · ${me.label}` : "★ 나") : tn(myTeam()));   // 선생님 화면(TV)의 이름 띠와 이어 볼 수 있게 별명도

  function apply(s) {
    note.hidden = true;
    if (s.mode === "practice" && s.status === "open") { poll?.stop(); onPractice?.(s); return; }   // 개인 연습 방: 연습 화면이 맡아요
    last = s;
    if (s.map) { if (map && s.map.seed !== map.seed) shipAt = -1; map = s.map; }   // 새 판이면 배는 다시 항구에서
    if (typeof s.now === "number") offset = s.now - Date.now();
    if (s.fx) armed = { step: !!s.fx.step, double: !!s.fx.double };
    if (s.status === "lobby") return showLobby(s);
    if (s.status === "ended") return showEnded(s);
    if (s.status === "running") {
      if (!map) { api.forgetMap(); return; }
      return showGame(s);
    }
  }

  // 대기 화면 해적 그림: 학생 id 로 정해 두어 2초마다 다시 그려도 같은 그림
  const waitPirate = [...String(me?.id ?? "")].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7) % 10;
  function showLobby(s) {
    screen = "lobby";
    onTitle("기다리는 중");
    const who = s.mode === "solo" ? `${me.label || "나"} 학생으로 들어왔어요` : s.mode === "class" ? `우리 반 ${tn(s.me?.team ?? 0)} 팀이에요. 다른 반과 겨뤄요` : `우리 모둠은 ${tn(s.me?.team ?? 0)}이에요`;
    fill(root, h("section", { class: "isl-stu__wait isl-stu__wait--lobby" },
      pirateImg(waitPirate, "isl-stu__waitpirate"),   // 꾸밈: 해적 도전 그림 하나(학생마다 정해진 그림, 다시 그려도 바뀌지 않게)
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
    }
    const mine = (s.ranking || []).find((r) => r.team === myTeam());
    const scoreText = mine ? `${mine.rank}위 · ${mine.score}점` : "";
    const rival = s.mode === "practice" ? (s.ranking || []).find((r) => r.team !== myTeam()) : null;
    const barText = rival ? `${scoreText}|${rival.score}` : scoreText;
    if (scoreEl.dataset.text !== barText) {
      scoreEl.dataset.text = barText;
      if (rival) fill(scoreEl, stat("coin", `${mine?.score ?? 0}점`), h("span", { class: "isl-stu__vs", text: "vs" }),
        rivalIcon ? rivalIcon() : h("span", { class: `isl-stu__dot ${teamClass(rival.team)}`, "aria-hidden": "true" }), h("span", { text: `${tn(rival.team)} ${rival.score}점` }));
      else fill(scoreEl, ...(mine ? [stat("trophy", `${mine.rank}위`), stat("coin", `${mine.score}점`)] : []));
    }
    holdUntil = Number(s.hold) || 0;
    if (s.question) renderQuestion(qEl, s.question); else qEl.replaceChildren();   // 분수 [3/4] 는 쌓은 분수로
    qEl.classList.toggle("is-long", plainText(s.question ? (s.question.s || questionText(s.question)) : "").length > 18);
    showAnswerBox(s.question);
    updateClock();
    redraw();
    drawBag();
  }

  /** 가방: 가진 아이템 단추(누르면 쓰기, 망원경은 볼 곳 고르기). 우리 팀(개인·모둠·반)이 함께 쓰는 가방이에요 */
  function drawBag() {
    if (screen !== "game") return;
    const bag = last?.bag || {};
    const on = { scope: aiming, step: armed.step, double: armed.double };
    const list = ITEMS.filter((x) => bag[x.id] > 0 || on[x.id]);
    const key = JSON.stringify([list.map((x) => [x.id, bag[x.id] || 0, on[x.id] ? 1 : 0]), busy]);
    if (bagEl.dataset.key === key) return;
    bagEl.dataset.key = key;
    if (!list.length) { fill(bagEl, h("span", { class: "isl-stu__baghint", text: "바다의 유리병 편지에 항로를 그으면 아이템을 얻어요" })); return; }
    fill(bagEl, ...list.map((x) => h("button", {
      class: `isl-stu__item${on[x.id] ? " is-on" : ""}`, "data-item": x.id, type: "button", title: x.tip,
      text: on[x.id] ? (x.id === "scope" ? "망원경 · 볼 곳을 눌러요" : `${x.name} · 준비됨`) : `${x.name} ${bag[x.id]}`,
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
      else say(ITEM_READY[r.used], "win");
    } catch (e) {
      say(e.message || "아이템을 쓰지 못했어요. 다시 해 주세요.");
    } finally {
      busy = false; drawBag(); showTarget();
    }
  }

  function redraw() {
    if (!map || !last?.tiles) return;
    const home = map.homes[myTeam()] ?? -1;
    const r = board.draw({ map, st: st(), team: myTeam(), picked, now: Date.now(), ship: shipAt >= 0 ? shipAt : home, shipTag: "★ 나", labels: home >= 0 ? [{ team: myTeam(), text: solo() ? "내 항구" : tn(myTeam()), me: true }] : [], boxes: last.boxes || [], extend: armed.step, teams: last.homes?.length ?? map.homes.length, nameOf: (t) => (last?.mode === "solo" ? "다른 친구" : tn(t)), mult: Number(last?.mult) > 0 ? Number(last.mult) : 1 });
    actions = r.actions;
    showTarget();
  }

  function showTarget() {
    const act = picked >= 0 ? actions?.[picked] : null;
    const can = !!act && act.kind !== "none";
    const wait = Math.ceil((holdUntil - now()) / 1000);
    ansHost.classList.toggle("is-wait", wait > 0);   // 오답 쉬기: 입력칸 위에 "3초 쉬어요"(자리는 그대로)
    if (wait > 0) ansHost.dataset.wait = `${wait}초 쉬고 다시 풀어요`; else delete ansHost.dataset.wait;
    box?.setDisabled(busy || !can || !last?.question || wait > 0);   // 칸을 고르기 전·오답 쉬기 중에는 답을 못 넣어요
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
    if (left <= 0 && screen === "game") poll?.now();
    if (holdUntil && screen === "game" && !busy) { showTarget(); if (holdUntil <= now()) holdUntil = 0; }   // 오답 쉬기 초 세기
  }

  function say(text, tone = "") {
    feedback.textContent = text;
    feedback.className = `isl-stu__fb${tone ? ` isl-stu__fb--${tone}` : ""}`;
    clearTimeout(feedbackTimer);
    feedbackTimer = setTimeout(() => { feedback.textContent = ""; feedback.className = "isl-stu__fb"; }, 2600);
  }

  async function submit(value) {
    if (busy || screen !== "game") return;
    const act = picked >= 0 ? actions?.[picked] : null;
    if (!act || act.kind === "none") { say("먼저 지도에서 점선 칸을 눌러요."); return; }
    busy = true;
    showTarget();
    try {
      const s = await api.answer(last.question.n, value, picked);
      box?.clear();
      const r = s.result || {};
      const kind = r.kind;
      apply(s);
      const itemName = (id) => ITEMS.find((x) => x.id === id)?.name || "";
      if (r.right && r.done && r.applied !== false && !r.late && !r.stale && picked >= 0 && (map.k[picked] === SEA || map.k[picked] === VORTEX)) shipAt = picked;   // 바다·항로를 다 연 칸으로만 내 배가 간다(섬·안개 위에는 가지 않음)
      if (r.late) say("경기가 끝났어요.");
      else if (r.found) { say(`유리병 편지를 열었어요! ${itemName(r.found)} 아이템을 얻었어요`, "win"); picked = -1; redraw(); }
      else if (r.stale) say("문제가 바뀌었어요. 새 문제를 풀어요.");
      else if (r.wait && r.right === undefined) say("조금만 기다렸다가 풀어요.");
      else if (!r.right) say(`아까워요. 정답은 ${r.answer}${r.wait ? ` · ${r.wait}초 쉬어요` : ""}`, "miss");
      else if (r.applied === false) say(r.why || "그 칸은 지금 할 수 없어요. 다른 칸을 골라요.");
      else if (r.done) {
        const msg = { fog: "안개가 걷혔어요!", route: "항로를 그었어요!", flag: "깃발을 꽂았어요!", capture: "빼앗았어요!", light: "깃발이 높이 올라갔어요!" }[kind] || "정답이에요!";
        say(msg, "win");
        picked = -1; redraw();   // 다 끝난 칸(깃발을 다 올린 칸 포함)은 내려놓고 다른 칸을 골라요
      } else say(r.twice ? "정답 2배! 두 개가 쌓였어요" : "정답이에요!", "ok");
      if (r.far && !r.found) say("한 칸 더! 먼 곳까지 갔어요", "win");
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
      const pr = s.mode === "practice";   // 선생님이 닫은 해적 도전 방
      fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: pr ? "해적 도전 방이 닫혔어요" : "경기가 끝났어요" }),
        h("p", { class: "isl-stu__tip", text: pr ? "선생님이 새 해적 도전 방을 열면 다시 할 수 있어요." : "다음 경기를 기다려요." })));
      return;
    }
    const mine = s.ranking.find((r) => r.team === myTeam());
    if (s.mode === "practice") return practiceEnd(s, mine);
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

  /** 개인 연습 끝: 이김·짐 + 점수 + (연습 화면이 붙이는) 결과 남기기·다시 하기 */
  function practiceEnd(s, mine) {
    const rival = s.ranking.find((r) => r.team !== myTeam());
    const my = mine?.score ?? 0, bot = rival?.score ?? 0;
    const foe = tn(rival?.team ?? 1);
    const josa = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? "을" : "를"; };   // 받침 있으면 을
    const result = h("section", { class: "isl-stu__panel isl-stu__panel--end" },
      h("p", { class: "isl-stu__big", text: my > bot ? `${foe}${josa(foe)} 물리쳤어요!` : my === bot ? "비겼어요" : "아쉽게 졌어요" }),
      h("p", { class: "isl-stu__target", text: `나 ${my}점 : ${tn(rival?.team ?? 1)} ${bot}점` }),
      h("p", { class: "isl-stu__tip", text: `맞힌 문제 ${s.me?.correct ?? 0}개 · 틀린 문제 ${s.me?.wrong ?? 0}개` }),
      endActions?.(s) ?? null);
    if (map && s.tiles) {
      timeEl.textContent = "0:00";
      fill(root, h("div", { class: "isl-stu__game" }, bar, h("div", { class: "isl-stu__main" }, mapHost, result)));   // 위 줄(나 vs 컴퓨터 점수)은 그대로
      picked = -1;
      board.draw({ map, st: st(), team: myTeam(), picked: -1, now: Date.now(), teams: s.homes?.length ?? map.homes.length, nameOf: (t) => tn(t) });
    } else fill(root, result);
  }

  // ── 몇 초마다 다시 읽기 ──
  let poll = null;
  async function load() {
    if (busy) return;
    const s = await api.state();
    apply(s);
  }
  poll = startPolling(load, pollMs, {
    onError: (e) => {
      if (!last) fill(root, errorBox(e.message || "불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.", () => poll.now()));
      else note.hidden = false;
    },
  });
  return { stop: () => { poll?.stop(); clearInterval(tick); box?.destroy(); } };
}
