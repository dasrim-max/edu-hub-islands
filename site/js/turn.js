// 섬피스 바다모험 차례 경기(기기 한 대): 전자칠판·TV 한 대로 모둠이 돌아가며 해요. 서버를 쓰지 않고 이 기기에만 저장해요.
//   준비(설정) → 모둠 차례 준비(시작 단추) → 차례(시간 동안 문제 풀기) → … → 경기 끝(순위)
// 문제는 한꺼번에 4개가 보여요: 한 학생이 첫 문제를 누르는 동안 다른 모둠원이 다음 문제를 미리 풀어 둬요.
// guest = 쌤허브 로그인 없이 연 체험판(끝나면 가입 안내). 교사(로그인)는 경기 목록의 "한 대로 차례 경기"로 들어와요.
// 이 화면은 교실 큰 화면용이라 글자·단추를 크게 해요(학생 화면 기준 20px·52px 이상).
import { h, fill, ptsStats, iconUrl, ACT_TEXT, clock, teamName, fillNames, NAME_MAX, APP_NAME, QUIZ_GRADES, TRIAL_GROUP, SLUG } from "./common.js";
import { answerText, isRight, normPack, packLabel, plainText, questionText } from "/shared/quiz.js";
import { renderQuestion, mountAnswer } from "/shared/quiz-answer.js";
import { mountQuizPicker } from "/shared/quiz-picker.js";
import { tileName, VORTEX, LAND } from "./rules.js";
import { createBoard, teamClass } from "./board.js";
import { TURN_GROUPS, TURN_SECS, MIN_SEC, MAX_SEC, okSec, TURN_ROUNDS, MAP_SIZES, mapCells, ITEMS, ITEM_READY, armedOf, useItem, normTurnCfg, estimateMin, newGame, validGame, fillQueue,
  teamOf, roundOf, isOver, answer, advance, nextTurn, standings } from "./turn-core.js";
import { ask, errorBox, openModal } from "/shared/dialog.js";
import { TURN_CH, openRelay, isCode } from "./codes.js";
import { mountWatch } from "./watch.js";
import { howtoButton } from "./howto.js";
import { mountGroupHost } from "./group.js";
import { GROUP_MINUTES } from "./group-core.js";
import { isTouch, installButton, askLinkCode } from "/shared/install.js";
import { local } from "/shared/local.js";
import { reserveTrial, showQuotaScreen } from "/shared/quota.js";

const store = local("islands");
const SAVE_KEY = "turn-game", CFG_KEY = "turn-last";
const LOGIN_URL = `/login.html?next=${encodeURIComponent("/islands/?launch=hub")}`;
const HUB_URL = "/islands/?launch=hub";
const LINK_TEXT = "선생님 PC에서 체험판을 열고 [태블릿으로 하기(QR)]를 누르면 QR 아래에 연결 코드가 보여요. QR을 찍어도 되고, 코드를 넣어도 돼요.";
const ZOOM = 1.3;   // 차례 경기 지도는 조금 더 높은 곳에서 봐요(보이는 둘레가 약 30% 넓게): 탐험할 안개가 넓게 보이게

export function mountTurn({ root, guest = false, onBack = null, onTitle = () => {}, link = null, qr = false }) {
  let g = null;            // 경기 상태(turn-core)
  let queue = [];          // 보이는 문제들
  let picked = -1;         // 고른 칸
  let box = null, boxQ = null;   // 지금 문제의 답 입력칸(공통 mountAnswer: 정수·소수·분수·두 칸)
  let phase = "";          // setup | ready | play | paused | end
  let tickTimer = null, lastTick = 0, fbTimer = null, actions = null;
  const tn = (t) => teamName(g?.cfg.names, t);   // "햇살 모둠"

  root.classList.add("isl-turn");
  document.addEventListener("keydown", onKeyDown);

  // 선생님 PC로 보기(QR 로 들어온 태블릿): 경기 상태를 선생님 PC 로 보내요(전달만, 저장 없음)
  const code = isCode(link) ? link : null;
  let relay = null, lastSent = "", lastTime = 0;
  const linkEl = h("span", { class: "isl-hint isl-turn__link", text: code ? "선생님 PC 연결 중…" : "" });
  if (code) {
    openRelay({ channel: TURN_CH, code, on: { hello: () => pushAll() }, onStatus: (st) => {
      linkEl.textContent = st === "live" ? "● 선생님 PC와 연결됨" : st === "off" ? "선생님 PC 연결 끊김" : "선생님 PC 연결 중…";
      if (st === "live") pushAll();
    } }).then((r) => { relay = r; if (r.live) pushAll(); }).catch(() => { linkEl.textContent = "선생님 PC와 연결할 수 없어요(이 태블릿에서는 그대로 할 수 있어요)"; });
  }
  function pushAll() {
    if (!relay) return;
    if (g && phase !== "setup") relay.send("map", { seed: g.seed, map: g.map, cfg: g.cfg });
    lastSent = "";
    pushState();
  }
  function pushState() {
    if (!relay) return;
    const p = !g || phase === "setup" ? { seed: 0, phase: "setup", g: {} }
      : { seed: g.seed, phase, picked, g: { st: g.st, turn: g.turn, left: g.left, ms: g.ms, correct: g.correct, wrong: g.wrong, boxes: g.boxes, bag: g.bag, cur: g.cur, last: g.last } };
    const key = JSON.stringify([p.seed, p.phase, p.picked, p.g.st, p.g.turn, p.g.boxes, p.g.bag, p.g.cur]);
    if (key === lastSent) return;
    lastSent = key;
    relay.send("state", p);
  }
  /** 선생님 PC 에도 태블릿 패널(지금 문제·쓰는 답·노리는 칸·알림·가방)이 그대로 보이게: 화면 글자만 모아 보내요(잦으면 묶어서) */
  let panelTimer = null;
  function pushPanel() {
    if (!relay || panelTimer) return;
    panelTimer = setTimeout(() => {
      panelTimer = null;
      if (!relay || !g || (phase !== "play" && phase !== "paused")) return;
      const tone = (feedback.className.match(/isl-stu__fb--(\w+)/) || [])[1] || "";
      relay.send("panel", {
        seed: g.seed, pts: ptsEl.dataset.text || "", title: targetTitle.textContent, tip: targetTip.textContent,
        rival: rivalEl.hidden ? "" : rivalEl.textContent, meter: meter.hidden ? null : [meter.value, meter.max],
        bag: [...bagEl.querySelectorAll("button")].map((b) => [b.textContent, b.classList.contains("is-on")]),
        qs: queue.map((q) => q.s || questionText(q)), typed: typedText(), fb: feedback.textContent, tone,
      });
    }, 150);
  }
  function pushTime() {
    if (!relay || !g) return;
    const now = Date.now();
    if (now - lastTime < 2000) return;
    lastTime = now;
    relay.send("time", { left: g.left, phase });
  }

  // ── 설정 화면 ──
  function setup() {
    phase = "setup";
    stopClock();
    pushState();   // 선생님 PC: "태블릿에서 준비 중"
    onTitle(guest ? "체험판" : "한 대로 차례 경기");
    root.classList.remove("isl-art");
    const saved = normTurnCfg(store.get(CFG_KEY, {}) || {});
    let cfg = { ...saved };
    // 체험판: 한 대로 차례 경기 | 모둠 태블릿 경기(선생님 PC + 모둠 태블릿 1~6대, group.js). 탭을 바꿔도 설정 패널 크기는 그대로
    const canGroup = guest && TRIAL_GROUP;
    let way = canGroup && store.get("trial-way", "turn") === "group" ? "group" : "turn";
    let gmin = GROUP_MINUTES.includes(store.get("group-min", 10)) ? store.get("group-min", 10) : 10;
    const seg = (name, list, val, text, set) => h("div", { class: "isl-seg", role: "radiogroup", "aria-label": name }, list.map((n) =>
      h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: `isl-t-${name}`, value: n, checked: n === val, onchange: () => { set(n); est(); } }), h("span", { text: text(n) }))));
    // 모둠 이름: 학생들 희망을 받아 넣거나 자동으로. 비워 두면 시작할 때 자동 이름("햇살 모둠")
    let names = cfg.names.slice();
    const nameBox = h("div", { class: "isl-names" });
    function drawNames() {
      names = Array.from({ length: cfg.groups }, (_, i) => names[i] || "");
      fill(nameBox, names.map((x, i) => h("label", { class: "isl-name" },
        h("span", { class: `isl-dot ${teamClass(i)}`, "aria-hidden": "true" }),
        h("input", { class: "ss-input", type: "text", maxlength: NAME_MAX, value: x, placeholder: `${i + 1}모둠`, "aria-label": `${i + 1}번째 모둠 이름`,
          oninput: (e) => { names[i] = e.target.value; } }),
        h("span", { class: "isl-name__suf", text: "모둠" }))));
    }
    drawNames();
    const autoBtn = h("button", { class: "ss-btn ss-btn--sm", type: "button", text: "자동으로 정하기", onclick: () => { names = fillNames([], cfg.groups); drawNames(); } });
    // 문제 범위: 쌤허브 공통 "학년·단원·차시 고르기"를 창으로 열어요(체험판 설정이 한 화면에 들어가게 여기에는 한 줄 요약만).
    // 고른 것이 없으면 경기 시작 단추를 막아요
    let pack = normPack(cfg.pack);
    const sumEl = h("span", { class: "isl-turn__qsum" });
    const showSum = () => { sumEl.textContent = pack ? packLabel(pack) : "차시를 하나 이상 골라 주세요"; sumEl.classList.toggle("is-empty", !pack); };
    function pickQuiz() {
      let next = pack;
      const box = h("div", { class: "isl-turn__quiz" });
      mountQuizPicker({ root: box, grades: QUIZ_GRADES, oneGrade: true, value: pack, onChange: (p) => { next = p; okQ.disabled = !p; } });
      const okQ = h("button", { class: "ss-btn ss-btn--main", type: "button", text: "이 범위로", disabled: !next,
        onclick: () => { pack = next; showSum(); startBtn.disabled = !pack; m.close(); } });
      const m = openModal({ title: "문제 범위 고르기", body: [box], foot: [h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => m.close() }), okQ], wide: true });
    }
    const quizBox = h("div", { class: "isl-row isl-turn__qrow" }, sumEl,
      h("button", { class: "ss-btn ss-btn--sm", type: "button", text: "문제 범위 고르기", onclick: pickQuiz }));
    showSum();
    // 차례 시간: 20·30·45·60·90초 단추, 또는 마지막 칸에 직접 넣기(10~180초, 정식판 경기 시간과 같은 방식). 칸에 쓰면 단추 선택이 풀려요
    let ownSec = !TURN_SECS.includes(cfg.sec);
    const secInput = h("input", { class: "isl-home__min", type: "number", inputmode: "numeric", min: MIN_SEC, max: MAX_SEC, step: 1,
      value: ownSec ? cfg.sec : "", placeholder: "직접", "aria-label": `차례 시간 직접 넣기(${MIN_SEC}~${MAX_SEC}초)`,
      oninput: () => { const n = Number(secInput.value); if (okSec(n)) cfg.sec = n; setOwnSec(secInput.value !== ""); est(); } });
    const secWrap = h("label", { class: "isl-home__own" }, secInput, h("span", { text: "초" }));
    const secSeg = h("div", { class: "isl-seg", role: "radiogroup", "aria-label": "차례 시간" },
      TURN_SECS.map((n) => h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-t-sec", value: n, checked: !ownSec && n === cfg.sec,
        onchange: () => { cfg.sec = n; secInput.value = ""; setOwnSec(false); est(); } }), h("span", { text: `${n}초` }))),
      secWrap);
    function setOwnSec(on) {
      ownSec = on;
      secWrap.classList.toggle("is-on", on);
      if (on) secSeg.querySelectorAll("input[type=radio]").forEach((r) => { r.checked = false; });
      else if (!secSeg.querySelector("input[type=radio]:checked")) { if (!TURN_SECS.includes(cfg.sec)) cfg.sec = 60; secSeg.querySelector(`input[value="${cfg.sec}"]`).checked = true; }
    }
    setOwnSec(ownSec);
    const estEl = h("p", { class: "isl-hint" });
    const est = () => { estEl.textContent = cfg.rounds ? `모둠마다 ${cfg.rounds}번씩, 한 번에 ${cfg.sec}초 · 다 하면 약 ${estimateMin(cfg)}분` : `한 번에 ${cfg.sec}초씩 계속 돌아가요 · 선생님이 그만하기를 누르면 끝`; };
    est();
    const sizeEl = h("p", { class: "isl-hint" });
    const sizeHint = () => { sizeEl.textContent = `${cfg.groups}모둠이면 지도 ${mapCells(cfg)}칸 · 처음에는 항구 둘레만 보이고 나머지는 안개예요`; };
    sizeHint();
    const err = h("div", { class: "isl-formerr" });
    const startBtn = h("button", { class: "ss-btn ss-btn--main isl-turn__go", type: "button", text: "경기 시작", onclick: async () => {
      if (!pack) { fill(err, errorBox("문제 범위에서 차시를 하나 이상 골라 주세요.")); return; }
      if (!normPack(pack, { oneGrade: true })) { fill(err, errorBox("문제 범위는 한 학년(한 교과서)에서만 골라 주세요.")); return; }
      if (way === "group") {
        cfg = normTurnCfg({ ...cfg, pack, names: fillNames(names, cfg.groups) });
        store.set(CFG_KEY, cfg); store.set("group-min", gmin);
        // 쌤허브 앱 사용량 한도: 이번 달 체험판 몫에서 모둠 태블릿 수 × 경기 시간을 떼어 둬요(인터넷 문제로 확인 못 하면 그냥 열림)
        startBtn.disabled = true; fill(err);
        const q = await reserveTrial(SLUG, { devices: cfg.groups, minutes: gmin });
        startBtn.disabled = false;
        if (!q.ok && q.error === "too_many") { fill(err, errorBox(q.message || "지금은 체험판 경기를 더 열 수 없어요. 잠시 뒤 다시 해 주세요.")); return; }
        destroy();
        if (!q.ok) {
          showQuotaScreen(q, { root }).querySelector(".ss-quota__card")
            ?.append(h("button", { class: "ss-btn", type: "button", text: "처음으로", onclick: () => mountTurn({ root, guest, onBack, onTitle }) }));
          return;
        }
        mountGroupHost({ root, cfg: { pack, groups: cfg.groups, names: cfg.names, minutes: gmin, grow: MAP_SIZES.find((x) => x.id === cfg.size)?.more ?? 0 },
          onBack: () => mountTurn({ root, guest, onBack, onTitle }), onTitle });
        return;
      }
      if (ownSec && !okSec(Number(secInput.value))) { fill(err, errorBox(`차례 시간은 ${MIN_SEC}~${MAX_SEC}초 사이로 넣어 주세요.`)); secInput.focus(); return; }
      cfg = normTurnCfg({ ...cfg, pack, names: fillNames(names, cfg.groups) });
      store.set(CFG_KEY, cfg);
      start(newGame(cfg));
    } });
    startBtn.disabled = !pack;

    const resume = store.get(SAVE_KEY, null);
    const canResume = validGame(resume) && !isOver(resume);
    let resumeBox = null;
    // 모둠 태블릿 경기: 경기 시간(차례 시간·바퀴 자리에)
    const gminSeg = h("div", { class: "isl-seg", role: "radiogroup", "aria-label": "경기 시간" }, GROUP_MINUTES.map((n) =>
      h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-t-gmin", value: n, checked: n === gmin, onchange: () => { gmin = n; } }), h("span", { text: `${n}분` }))));
    const secField = h("fieldset", { class: "isl-field" }, h("legend", { text: "차례 시간 · 한 번에 푸는 시간" }), secSeg);
    const roundField = h("fieldset", { class: "isl-field" }, h("legend", { text: "바퀴 · 모둠마다 차례 횟수" }), seg("바퀴", TURN_ROUNDS, cfg.rounds, (n) => (n ? `${n}번` : "제한 없음"), (n) => { cfg.rounds = n; }));
    const gminField = h("fieldset", { class: "isl-field" }, h("legend", { text: "경기 시간 · 모든 모둠이 동시에" }), gminSeg);
    const descEl = h("p", { class: "isl-desc" });
    const DESC = {
      turn: "전자칠판이나 TV 한 대로 모둠이 돌아가며 해요. 차례가 오면 정해진 시간 동안 문제를 풀어 안개를 걷고, 항로를 긋고, 섬에 깃발을 꽂아요. 바다의 유리병 편지에 항로를 그으면 아이템(망원경·한 칸 더·정답 2배)을 얻어요. 로그인 없이 이 기기에서만 돌아가요.",
      group: "모둠마다 태블릿 한 대(1~6대)로 모든 모둠이 동시에 겨뤄요. 이 PC가 경기를 맡고, 태블릿은 QR로 들어와 우리 모둠을 골라요. 로그인 없이, 서버에 저장하지 않아요.",
    };
    function syncWay() {
      secField.hidden = roundField.hidden = way === "group";
      gminField.hidden = way !== "group";
      estEl.hidden = way === "group";
      descEl.textContent = DESC[way];
      startBtn.textContent = way === "group" ? "태블릿 연결하기 (QR)" : "경기 시작";
    }
    const wayTabs = canGroup ? h("div", { class: "isl-seg isl-turn__ways", role: "radiogroup", "aria-label": "경기 방식" }, [["turn", "한 대로 차례 경기"], ["group", "모둠 태블릿 경기"]].map(([id, label]) =>
      h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-t-way", value: id, checked: id === way,
        onchange: () => { way = id; store.set("trial-way", id); if (resumeBox) resumeBox.hidden = way !== "turn"; syncWay(); } }), h("span", { text: label })))) : null;
    const tools = h("div", { class: "isl-head__tools" },
      onBack ? h("button", { class: "ss-btn ss-btn--ghost isl-menu-btn", type: "button", text: "← 경기 목록", onclick: () => leave() }) : null,
      h("span", { class: "isl-head__sp" }),
      code ? null : howtoButton(),   // 게임 방법 영상(선생님 PC·전자칠판에서 함께 보기)
      code ? linkEl
        // 태블릿(설치한 앱 포함): 선생님 PC 화면의 연결 코드로 연결. PC: QR 띄우기
        : isTouch ? h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "선생님 PC 연결", onclick: () => askLinkCode({ text: LINK_TEXT, onCode: (c) => { location.href = `?link=${c}`; } }) })
        : h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "태블릿으로 하기(QR)", title: "전자칠판이 없을 때: 이 PC 에 QR 을 띄우고, 태블릿으로 찍어 모둠이 돌려 가며 풀어요", onclick: () => watch() }),
      isTouch ? installButton({ appName: "섬피스", className: "isl-menu-btn" }) : null,
      guest ? h("a", { class: "ss-btn isl-menu-btn", href: HUB_URL, text: "쌤허브 선생님 로그인" }) : null);
    // 왼쪽 = 설정(한 화면에), 오른쪽 = 바다 그림(왼쪽으로 갈수록 바탕에 스며들게). 체험판 가입 안내는 그림 위 카드로
    const hero = h("div", { class: "isl-turn__hero" },
      h("img", { class: "isl-turn__heroimg", src: new URL("../img/hero-map.webp", import.meta.url).href, alt: "", "aria-hidden": "true", decoding: "async" }),
      guest ? joinCard("우리 반 학생 모두가 각자 태블릿으로 겨루려면") : null);
    fill(root, h("div", { class: "isl-turn__setup" }, h("div", { class: "isl-turn__left" },
      h("header", { class: "isl-head" }, tools,
        // 체험판: 제목 자리에 경기 방식 탭(앱 이름은 왼쪽 위 이름표가 보여 줘요)
        wayTabs || h("h1", { class: "isl-title", text: guest ? `${APP_NAME} 체험판` : "한 대로 차례 경기" }),
        descEl),
      canResume ? resumeBox = h("div", { class: "isl-box isl-turn__resume" },
        h("p", { text: `하던 경기가 있어요 · ${resume.cfg.groups}모둠 · ${roundOf(resume)}바퀴째 ${teamName(resume.cfg.names, teamOf(resume))} 차례` }),
        h("div", { class: "isl-row" },
          h("button", { class: "ss-btn ss-btn--main", type: "button", text: "이어서 하기", onclick: () => start(resume) }),
          h("button", { class: "ss-btn", type: "button", text: "지우기", onclick: () => { store.remove(SAVE_KEY); setup(); } }))) : null,
      h("div", { class: "isl-form isl-turn__form isl-home__panel" },
        h("div", { class: "isl-turn__pair" },
          h("fieldset", { class: "isl-field" }, h("legend", { text: "모둠 수" }), seg("모둠 수", TURN_GROUPS, cfg.groups, (n) => `${n}모둠`, (n) => { cfg.groups = n; drawNames(); sizeHint(); })),
          h("fieldset", { class: "isl-field" }, h("legend", { text: "지도 크기 · 넓을수록 탐험할 곳이 많아요" }),
            seg("지도 크기", MAP_SIZES.map((x) => x.id), cfg.size, (id) => MAP_SIZES.find((x) => x.id === id).label, (id) => { cfg.size = id; sizeHint(); }), sizeEl)),
        h("fieldset", { class: "isl-field" }, h("legend", { text: `모둠 이름 · ${NAME_MAX}글자까지, 비우면 자동` }), nameBox,
          h("div", { class: "isl-row" }, autoBtn, h("span", { class: "isl-hint", text: "아이들이 정한 이름을 넣어도 돼요. 예) 햇살 → 햇살 모둠" }))),
        h("div", { class: "isl-turn__pair" }, secField, roundField, gminField),
        h("fieldset", { class: "isl-field" }, h("legend", { text: "문제 범위 · 학년·단원·차시" }), quizBox),
        err, h("div", { class: "isl-row" }, startBtn, estEl))), hero));
    syncWay();
    if (resumeBox) resumeBox.hidden = way !== "turn";
  }

  /** 이 PC 를 "선생님 PC로 보기" 화면으로(태블릿이 QR 로 들어와 경기를 해요) */
  function watch() {
    destroy();
    root.classList.remove("isl-art");
    mountWatch({ root, onTitle, onBack: () => mountTurn({ root, guest, onBack, onTitle }) });
  }

  /** 체험판: 쌤허브 가입 안내(조용히, 설정·끝 화면에만) */
  function joinCard(lead) {
    return h("aside", { class: "isl-box isl-turn__join", "aria-label": "쌤허브 가입 안내" },
      h("p", { class: "isl-sub", text: `${lead} 쌤허브에 가입해 보세요` }),
      h("ul", { class: "isl-turn__perks" },
        ["학생마다 자기 태블릿으로 동시에: 개인 경기·모둠경기", "QR 한 번으로 우리 반 입장, 학생 실명은 선생님 컴퓨터에만", "경기 기록 저장, 학교 대항 시즌(준비 중)"].map((t) => h("li", { text: t }))),
      h("div", { class: "isl-row" },
        h("a", { class: "ss-btn ss-btn--main", href: LOGIN_URL, text: "쌤허브 가입·로그인" }),
        h("span", { class: "isl-hint", text: "카카오·구글로 가입하고, 학교 메일로 교사 인증을 해요." })));
  }

  // ── 경기 화면 부품(한 번 만들고 고쳐 씀) ──
  const roundEl = h("span", { class: "isl-turn__round" });
  const pauseBtn = h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "잠깐 멈춤", onclick: () => togglePause() });
  const quitBtn = h("button", { class: "ss-btn ss-btn--ghost isl-menu-btn", type: "button", text: "그만하기", onclick: () => quit() });
  const top = h("div", { class: "isl-head__tools" }, quitBtn, h("span", { class: "isl-head__sp" }), roundEl, pauseBtn);
  const mapHost = h("div", { class: "isl-tv__map isl-art" });
  const board = createBoard({ host: mapHost, onPick: pick, label: "바다 지도. 점선 칸을 눌러 갈 곳을 골라요" });
  const side = h("section", { class: "isl-turn__side", "aria-live": "polite" });
  const wrap = h("div", { class: "isl-tv isl-turn__tv" }, mapHost, side);

  // 차례 중 패널
  const teamEl = h("p", { class: "isl-turn__team" });
  const timeEl = h("span", { class: "isl-turn__time", "aria-label": "남은 시간" });
  const ptsEl = h("p", { class: "isl-turn__pts" });
  const bagEl = h("div", { class: "isl-turn__bag", role: "group", "aria-label": "모둠 아이템 가방" });   // 유리병 편지에서 얻은 아이템
  let aiming = false;   // 망원경: 볼 곳을 고르는 중      // 지금 우리 모둠 점수
  const rivalEl = h("p", { class: "isl-stu__tip isl-turn__rival" });   // 같은 칸을 노리는 모둠
  const targetTitle = h("p", { class: "isl-stu__target" });
  const targetTip = h("p", { class: "isl-stu__tip" });
  const meter = h("progress", { class: "isl-stu__meter", max: 1, value: 0 });
  const qList = h("ol", { class: "isl-turn__qs", "aria-label": "문제" });
  const ansHost = h("div", { class: "isl-stu__anshost", onclick: () => setTimeout(pushPanel) });   // 공통 답 입력칸 + 화면 숫자판
  const feedback = h("p", { class: "isl-stu__fb", role: "status", "aria-live": "polite" });
  const playPanel = h("div", { class: "isl-turn__play" },
    h("div", { class: "isl-turn__teamrow" }, teamEl, timeEl), ptsEl, bagEl, targetTitle, targetTip, rivalEl, meter, qList, ansHost, feedback);

  function start(game) {
    g = game;
    quitBtn.hidden = false;
    picked = -1; queue = [];
    save();
    fill(root, h("header", { class: "isl-head" }, top), wrap);
    if (code) roundEl.before(linkEl);   // 경기 중에도 연결 상태가 보이게
    root.classList.remove("isl-art");
    if (isOver(g)) { end(); pushAll(); return; }
    ready();
    pushAll();   // 새 지도를 선생님 PC 로
  }

  // ── 모둠 차례 준비 ──
  function ready() {
    phase = "ready";
    stopClock();
    picked = -1; aiming = false;
    const team = teamOf(g);
    onTitle(`${tn(team)} 차례`);
    pauseBtn.hidden = true;
    fill(roundEl, h("img", { class: "isl-stat__ic", src: iconUrl("round"), alt: "", "aria-hidden": "true" }),
      h("span", { text: g.cfg.rounds ? `${roundOf(g)} / ${g.cfg.rounds}바퀴` : `${roundOf(g)}바퀴째` }));
    const last = g.last ? h("p", { class: "isl-turn__last", text: `${tn(g.last.team)}: 정답 ${g.last.right}개${g.last.gained ? ` · 새 땅 ${g.last.gained}칸` : ""}` }) : null;
    fill(side,
      last,
      h("p", { class: "isl-turn__big" }, h("span", { class: `isl-stu__dot ${teamClass(team)}`, "aria-hidden": "true" }), h("span", { text: `${tn(team)} 차례예요` })),
      h("p", { class: "isl-stu__tip", text: `앞으로 나와 지도에서 갈 곳을 먼저 골라도 돼요. 시작을 누르면 ${Math.ceil(g.left / 1000)}초 동안 문제가 나와요.` }),
      h("button", { class: "ss-btn ss-btn--main isl-turn__go", type: "button", text: "시작", onclick: () => play() }),
      bagEl,   // 아이템은 시작 전에도 쓸 수 있어요(시계가 가지 않을 때 모둠이 의논해서)
      rankList(false));
    redraw();
    drawBag();
  }

  // ── 차례 진행 ──
  function play() {
    phase = "play";
    pauseBtn.hidden = false; pauseBtn.textContent = "잠깐 멈춤";
    const team = teamOf(g);
    fill(teamEl, h("span", { class: `isl-stu__dot ${teamClass(team)}`, "aria-hidden": "true" }), h("span", { text: `${tn(team)} 차례` }));
    queue = fillQueue(queue, g.cfg.pack);
    fill(side, playPanel);
    ptsEl.after(bagEl);   // 준비 화면에 있던 가방을 경기 패널로
    say("");
    showQueue(); redraw(); startClock();
  }

  function togglePause() {
    if (phase === "play") { phase = "paused"; stopClock(); pauseBtn.textContent = "계속하기"; say("잠깐 멈췄어요. 계속하기를 누르면 이어서 해요."); showTarget(); }
    else if (phase === "paused") { phase = "play"; pauseBtn.textContent = "잠깐 멈춤"; say(""); startClock(); showTarget(); }
    pushState();
  }

  function startClock() {
    stopClock();
    lastTick = performance.now();
    tickTimer = setInterval(tick, 200);
    updateTime();
  }
  function stopClock() { clearInterval(tickTimer); tickTimer = null; }
  function tick() {
    const t = performance.now(), d = t - lastTick;
    lastTick = t;
    const over = advance(g, d);
    updateTime();
    pushTime();
    if (Math.floor(g.ms / 1000) !== Math.floor((g.ms - d) / 1000)) redraw();   // 보호 시간 끝남 등
    if (over) finishTurn();
  }
  function updateTime() {
    timeEl.textContent = clock(g.left);
    timeEl.classList.toggle("is-low", g.left <= 10_000);
  }

  function finishTurn() {
    stopClock();
    const more = nextTurn(g);
    save();
    if (more) ready(); else end();
  }

  // ── 문제 ──
  // 문장·빈칸 문제(5~6학년)는 길어서 글자를 줄이고 줄바꿈
  const qtEl = (q) => { const s = q.s || questionText(q); return renderQuestion(h("span", { class: `isl-turn__qt${plainText(s).length > 18 ? " is-long" : ""}` }), { ...q, s }); };
  function showQueue() {
    fill(qList, queue.map((q, i) => h("li", { class: `isl-turn__q${i === 0 ? " is-now" : ""}` },
      h("span", { class: "isl-turn__qn", text: i === 0 ? "지금" : `${i + 1}` }), qtEl(q))));
    showAnswerBox();
    pushPanel();
  }
  /** 지금 문제가 바뀌면 그 형식에 맞는 입력칸을 새로 만든다(숫자·⌫·Enter·Tab 글자판도 공통 입력칸이 받음) */
  function showAnswerBox() {
    const q = queue[0] || null;
    if (q === boxQ && box) return;
    boxQ = q;
    box?.destroy();
    box = q ? mountAnswer({ root: ansHost, q, onSubmit: (value) => submit(value) }) : null;
    const act = picked >= 0 ? actions?.[picked] : null;
    box?.setDisabled(!(act && act.kind !== "none" && phase === "play"));
  }
  /** 선생님 PC 에 보낼 "쓰는 답" 글자 */
  function typedText() {
    const v = box?.value();
    if (v == null) return "";
    if (Array.isArray(v)) return v.some(Boolean) ? `${v[0] || "□"}${boxQ?.u?.[0] || ""} ${v[1] || "□"}${boxQ?.u?.[1] || ""}` : "";
    if (typeof v === "object") return v.n || v.d ? `${v.w ? `${v.w} ` : ""}${v.n || "□"}/${v.d || "□"}` : v.w || "";
    return String(v);
  }

  function submit(value) {
    if (phase !== "play") return;
    const act = picked >= 0 ? actions?.[picked] : null;
    if (!act || act.kind === "none") { say("먼저 지도에서 점선 칸을 눌러요."); return; }
    const q = queue.shift();
    const r = answer(g, picked, isRight(q, value));
    queue = fillQueue(queue, g.cfg.pack);
    showQueue();
    const itemName = (id) => ITEMS.find((x) => x.id === id)?.name || "";
    if (r.found) say(`유리병 편지를 열었어요! ${itemName(r.found)} 아이템을 얻었어요`, "win");
    else if (!r.right) say(`아까워요. 정답은 ${answerText(q)}`, "miss");
    else if (!r.applied) say(r.why || "그 칸은 지금 할 수 없어요. 다른 칸을 골라요.");
    else if (r.done) {
      say({ fog: "안개가 걷혔어요!", route: "항로를 그었어요!", flag: "깃발을 꽂았어요!", capture: "빼앗았어요!", light: "깃발이 높이 올라갔어요!" }[r.kind] || "정답이에요!", "win");
      picked = -1;   // 깃발을 다 올린 칸도 내려놓아요
    } else say(r.twice ? "정답 2배! 두 개가 쌓였어요" : "정답이에요!", "ok");
    if (r.far && !r.found) say("한 칸 더! 먼 곳까지 갔어요", "win");
    save();
    redraw();
  }

  function say(text, tone = "") {
    feedback.textContent = text;
    feedback.className = `isl-stu__fb${tone ? ` isl-stu__fb--${tone}` : ""}`;
    clearTimeout(fbTimer);
    if (text) fbTimer = setTimeout(() => { feedback.textContent = ""; feedback.className = "isl-stu__fb"; pushPanel(); }, 2600);
    pushPanel();
  }

  // ── 지도 ──
  function pick(i) {
    if (phase !== "play" && phase !== "ready" && phase !== "paused") return;
    if (aiming && (phase === "play" || phase === "ready")) {   // 망원경으로 본 곳: 그 둘레 안개가 걷혀요
      aiming = false;
      const u = useItem(g, "scope", i);
      say(u.ok ? "망원경으로 둘레를 살펴봤어요!" : u.why, u.ok ? "win" : "");
      save(); redraw(); drawBag();
      return;
    }
    picked = picked === i ? -1 : i;
    redraw();
  }
  function labels() { return Array.from({ length: g.cfg.groups }, (_, t) => ({ team: t, text: tn(t) })); }
  function redraw() {
    if (!g) return;
    const team = phase === "end" ? null : teamOf(g);
    const r = board.draw({ map: g.map, st: g.st, team, picked: team === null ? -1 : picked, labels: labels(), now: g.ms, teams: g.cfg.groups, zoom: ZOOM, nameOf: tn,
      boxes: g.boxes, extend: team !== null && armedOf(g, team).step });
    actions = r.actions;
    pushState();
    if (team !== null) {
      const me = standings(g).find((x) => x.team === team);
      const ptsText = me ? `지금 ${me.score}점 · 땅 ${me.tiles}칸 · ${me.rank}위` : "";
      if (ptsEl.dataset.text !== ptsText) { ptsEl.dataset.text = ptsText; fill(ptsEl, ...(ptsText ? ptsStats(ptsText) : [])); }
    }
    if (phase === "play" || phase === "paused") { drawBag(); showTarget(); pushPanel(); }
  }
  /** 가방: 가진 아이템 단추(누르면 바로 쓰기, 망원경은 볼 곳 고르기). 없으면 얻는 방법 안내 */
  function drawBag() {
    const team = teamOf(g), bag = g.bag?.[team] || {};
    const armed = armedOf(g, team), on = { step: armed.step, double: armed.double, scope: aiming };
    const list = ITEMS.filter((x) => bag[x.id] > 0 || on[x.id]);
    if (!list.length) { fill(bagEl, h("span", { class: "isl-hint", text: "바다의 유리병 편지에 항로를 그으면 아이템을 얻어요" })); return; }
    fill(bagEl, ...list.map((x) => h("button", {
      class: `ss-btn ss-btn--sm isl-turn__item${on[x.id] ? " is-on" : ""}`, "data-item": x.id, type: "button", title: x.tip,
      text: on[x.id] ? (x.id === "scope" ? "망원경 · 볼 곳을 눌러요" : `${x.name} · 준비됨`) : `${x.name} ${bag[x.id]}`,
      disabled: (phase !== "play" && phase !== "ready") || (on[x.id] && x.id !== "scope"),
      onclick: () => {
        if (x.id === "scope") { aiming = !aiming; say(aiming ? "지도에서 보고 싶은 먼 곳을 눌러요." : ""); redraw(); drawBag(); return; }
        const u = useItem(g, x.id);
        say(u.ok ? ITEM_READY[x.id] : u.why, u.ok ? "win" : "");
        save(); redraw(); drawBag();
      } })));
    pushPanel();
  }
  function showTarget() {
    const act = picked >= 0 ? actions?.[picked] : null;
    const can = !!act && act.kind !== "none" && phase === "play";
    box?.setDisabled(!can);   // 칸을 고르기 전·멈춤 중에는 답을 못 넣어요
    if (aiming) { targetTitle.textContent = "망원경: 보고 싶은 먼 곳을 눌러요"; targetTip.textContent = "누른 곳과 그 둘레의 안개가 걷혀요"; meter.hidden = true; rivalEl.hidden = true; return; }
    const team = teamOf(g);
    const rv = picked >= 0 && act && g.map.k[picked] === LAND && act.kind !== "fog"
      ? Object.entries(g.st[picked].p).map(([k, v]) => [Number(k), v]).filter(([k, v]) => k !== team && v > 0).sort((a, b) => b[1] - a[1]) : [];
    rivalEl.textContent = rv.length ? `같이 노리는 모둠: ${rv.map(([t, n]) => `${tn(t).replace(/ 모둠$/, "")} ${n}`).join(" · ")}` : "";
    rivalEl.hidden = !rv.length;
    if (!act) { targetTitle.textContent = "지도에서 갈 곳을 눌러요"; targetTip.textContent = "점선 칸이 지금 도전할 수 있는 칸이에요"; meter.hidden = true; return; }
    if (act.kind === "none") { targetTitle.textContent = tileName(g.map, picked); targetTip.textContent = act.why || ""; meter.hidden = true; return; }
    const txt = ACT_TEXT[act.kind];
    const where = act.kind === "fog" ? "" : act.kind === "route" ? (g.map.k[picked] === VORTEX ? "소용돌이 · " : "") : `${tileName(g.map, picked)} · `;
    targetTitle.textContent = `${where}${txt.title}`;
    targetTip.textContent = act.kind === "light" ? `깃발 높이 ${act.have} / ${act.cost} · ${txt.tip}` : `정답 ${act.have} / ${act.cost} · ${txt.tip}`;
    meter.hidden = false; meter.max = act.cost; meter.value = act.have;
    pushPanel();
  }

  function rankList(final) {
    const rows = standings(g).map((r) => h("li", { class: `isl-rank__row${final && r.rank <= 3 ? " is-top" : ""}` },
      h("span", { class: "isl-rank__no", text: `${r.rank}` }), h("span", { class: `isl-dot ${teamClass(r.team)}`, "aria-hidden": "true" }),
      h("span", { class: "isl-rank__nm", text: tn(r.team) }),
      h("span", { class: "isl-rank__pt", text: `${r.score}점` }),
      h("span", { class: "isl-rank__sub", text: `땅 ${r.tiles}칸 · 정답 ${g.correct[r.team] || 0}` })));
    return h("ol", { class: "isl-rank" }, rows);
  }

  // ── 끝 ──
  function end() {
    phase = "end";
    stopClock();
    onTitle("경기 끝");
    pauseBtn.hidden = true;
    quitBtn.hidden = true;
    roundEl.textContent = "경기 끝";
    store.remove(SAVE_KEY);
    const win = standings(g)[0];
    fill(side,
      h("p", { class: "isl-turn__big", text: "경기가 끝났어요" }),
      win ? h("p", { class: "isl-stu__target", text: `1위 ${tn(win.team)} · ${win.score}점` }) : null,
      rankList(true),
      h("div", { class: "isl-row" },
        h("button", { class: "ss-btn ss-btn--main", type: "button", text: "같은 설정으로 다시", onclick: () => start(newGame(g.cfg)) }),
        h("button", { class: "ss-btn", type: "button", text: "설정 바꾸기", onclick: () => setup() })),
      guest ? joinCard("재미있었다면, 우리 반 학생 모두가 각자 태블릿으로 겨루도록") : null);
    redraw();
  }

  async function quit() {
    const was = phase;
    if (was === "play") togglePause();
    const ok = await ask({ title: "경기를 그만할까요?", text: "지금까지의 점수로 순위를 보여 줘요.", ok: "그만하기" });
    if (ok) end();
    else if (was === "play" && phase === "paused") togglePause();
  }

  function leave() { destroy(); onBack?.(); }

  function save() { if (g && !isOver(g)) store.set(SAVE_KEY, g); }

  function onKeyDown(e) {
    if (phase === "play") setTimeout(pushPanel);   // 글자판 입력은 공통 입력칸이 받고, 여기서는 선생님 PC 로 보내기만
  }

  function destroy() { stopClock(); clearTimeout(panelTimer); box?.destroy(); document.removeEventListener("keydown", onKeyDown); relay?.close(); }

  if (qr && !link) watch(); else setup();
  return { destroy };
}
