// 교사 첫 화면(세 칸): 왼쪽 경기 설정, 가운데 만든 경기(이름·시작 단추)와 지난 경기, 오른쪽 바다 그림.
// 교사마다 열린 경기는 하나만(학생이 "앱 전체"로 들어오면 그 경기로 가요).
import { h, fill, MODES, MINUTES, MIN_MINUTES, MAX_MINUTES, okMinutes, modeOf, when, friendly, fillNames, teamName, QUIZ_GRADES } from "./common.js";
import { normPack, packLabel } from "/shared/quiz.js";
import { mountQuizPicker } from "/shared/quiz-picker.js";
import { ask, openModal, emptyBox, errorBox, loadingBox } from "/shared/dialog.js";
import { local } from "/shared/local.js";
import { PIRATES, stageText } from "./pirates.js";

const store = local("islands");

export async function mountList({ root, api, onOpen, preset = null }) {
  // 세 칸: 왼쪽 = 경기 설정, 가운데 = 만든 경기(이름·시작 단추)와 지난 경기, 오른쪽 = 바다 그림
  const setEl = h("section", { class: "isl-home__set", "aria-label": "경기 설정" });
  const midEl = h("section", { class: "isl-home__mid", "aria-live": "polite" }, loadingBox("경기를 불러오는 중이에요"));
  const hero = h("div", { class: "isl-turn__hero isl-home__art", "aria-hidden": "true" },
    h("img", { class: "isl-turn__heroimg", src: new URL("../img/hero-map.webp", import.meta.url).href, alt: "", decoding: "async" }));
  root.replaceChildren(h("div", { class: "isl-home3" }, setEl, midEl, hero));
  let matches = [];

  // ── 왼쪽: 설정(지난번 고른 값을 이 기기에 기억) ──
  const saved = preset || store.get("last", null) || {};
  let mode = MODES.some((x) => x.id === saved.mode) ? saved.mode : "random";
  let groups = Math.min(8, Math.max(2, Number(saved.groups) || 4));
  let minutes = okMinutes(Number(saved.minutes)) ? Number(saved.minutes) : 10;
  let ownTime = !MINUTES.includes(minutes);   // 경기 시간 직접 입력
  let pack = normPack(saved.pack);   // 문제 범위(쌤허브 공통 문제 만들기). 고른 것이 없으면 null → 경기 만들기 단추를 막아요
  const savedPr = saved.practice || saved;   // "같은 설정으로 새 연습 방"이면 그 방의 설정
  let lv = Number.isInteger(savedPr.lv) && savedPr.lv >= 0 && savedPr.lv < PIRATES.length ? savedPr.lv : 0;   // 해적 도전: 선생님이 정한 단계(한 단계만일 때)
  let climb = savedPr.climb !== false;                                 // 해적 도전: 1단계부터 차례로 깨기
  let free = savedPr.free !== false;                                   // 해적 도전: 학생이 문제 범위를 바꿀 수 있는지
  const seg = (label, list, now, text, set) => h("div", { class: "isl-seg", role: "radiogroup", "aria-label": label }, list.map((v) =>
    h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: `isl-h-${label}`, value: v, checked: v === now, onchange: () => set(v) }), h("span", { text: text(v) }))));
  // 경기 시간: 3·5·10·15·20분 단추, 또는 마지막 칸에 직접 넣기(1~60분). 칸에 쓰면 단추 선택이 풀려요
  const ownInput = h("input", { class: "isl-home__min", type: "number", inputmode: "numeric", min: MIN_MINUTES, max: MAX_MINUTES, step: 1,
    value: ownTime ? minutes : "", placeholder: "직접", "aria-label": `경기 시간 직접 넣기(${MIN_MINUTES}~${MAX_MINUTES}분)`,
    oninput: () => setOwn(ownInput.value !== "") });
  const ownWrap = h("label", { class: "isl-home__own" }, ownInput, h("span", { text: "분" }));
  const timeSeg = h("div", { class: "isl-seg isl-home__time", role: "radiogroup", "aria-label": "경기 시간" },
    MINUTES.map((v) => h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-h-time", value: v, checked: !ownTime && v === minutes,
      onchange: () => { minutes = v; ownInput.value = ""; setOwn(false); } }), h("span", { text: `${v}분` }))),
    ownWrap);
  function setOwn(on) {
    ownTime = on;
    ownWrap.classList.toggle("is-on", on);
    if (on) timeSeg.querySelectorAll("input[type=radio]").forEach((r) => { r.checked = false; });
    else if (!timeSeg.querySelector("input[type=radio]:checked")) timeSeg.querySelector(`input[value="${MINUTES.includes(minutes) ? minutes : 10}"]`).checked = true;
  }
  setOwn(ownTime);
  const timeBox = timeSeg;
  // 참여 방식: 맨 위 탭(개인별 · 모둠별 · 반별). 모둠별은 아래에서 랜덤 / 선생님이 정하기
  const TABS = [{ id: "solo", label: "개인별" }, { id: "group", label: "모둠별" }, { id: "class", label: "반별" }, { id: "practice", label: "해적 도전" }];
  const tabOf = (m) => (m === "random" || m === "pick" ? "group" : m);
  let groupWay = mode === "pick" ? "pick" : "random";
  const modeBox = h("div", { class: "isl-seg isl-home__tabs", role: "radiogroup", "aria-label": "참여 방식" }, TABS.map((x) =>
    h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-mode", value: x.id, checked: x.id === tabOf(mode),
      onchange: () => { mode = x.id === "group" ? groupWay : x.id; sync(); } }), h("span", { text: x.label }))));
  const wayBox = h("div", { class: "isl-seg", role: "radiogroup", "aria-label": "모둠 나누기" }, [["random", "랜덤으로 나누기"], ["pick", "선생님이 정하기"]].map(([id, label]) =>
    h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-way", value: id, checked: id === groupWay,
      onchange: () => { groupWay = id; mode = id; sync(); } }), h("span", { text: label }))));
  const modeHint = h("p", { class: "isl-hint isl-home__hint" });
  const hintsBox = h("div", { class: "isl-home__hints" }, modeHint);   // 설명이 없는 탭(해적 도전)은 이 줄과 아래 구분선을 숨겨요
  const hintsSep = h("hr", { class: "isl-home__sep", "aria-hidden": "true" });
  const groupRow = h("fieldset", { class: "isl-field" }, h("legend", { text: "모둠 수 · 모둠 나누기" }), h("div", { class: "isl-home__grow" }, seg("모둠 수", [2, 3, 4, 5, 6, 7, 8], groups, (n) => `${n}`, (n) => { groups = n; }), wayBox));
  // 해적 도전: 도전 방식(차례로 깨기 / 한 단계만 + 단계 고르기) + 학생이 범위를 바꿀 수 있는지(모둠 줄과 같은 자리 — 탭을 바꿔도 패널 크기 그대로)
  const stageSel = h("select", { class: "ss-select isl-home__stage", "aria-label": "도전할 단계", disabled: climb, onchange: () => { lv = Number(stageSel.value); } },
    PIRATES.map((p, i) => h("option", { value: String(i), selected: i === lv, text: stageText(i) })));
  const climbBox = h("div", { class: "isl-seg", role: "radiogroup", "aria-label": "도전 방식" }, [[true, "1단계부터 차례로 깨기"], [false, "한 단계만"]].map(([v, label]) =>
    h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-climb", value: String(v), checked: v === climb, onchange: () => { climb = v; stageSel.disabled = climb; } }), h("span", { text: label }))));
  const freeBox = h("div", { class: "isl-seg", role: "radiogroup", "aria-label": "학생이 문제 범위 바꾸기" }, [[true, "학생이 범위 바꾸기 허용"], [false, "선생님 범위만"]].map(([v, label]) =>
    h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-free", value: String(v), checked: v === free, onchange: () => { free = v; } }), h("span", { text: label }))));
  const practiceRow = h("fieldset", { class: "isl-field" }, h("legend", { text: "해적 단계 · 문제 범위 바꾸기" }),
    h("div", { class: "isl-home__grow" }, climbBox, stageSel, freeBox));
  const quizLegend = h("legend");
  const timeLegend = h("legend");
  const quizBox = h("div", { class: "isl-home__quiz" });
  const err = h("div", { class: "isl-formerr" });
  const okBtn = h("button", { class: "ss-btn ss-btn--main isl-home__make", type: "button", text: "경기 만들기", onclick: () => create() });
  const classHint = h("p", { class: "isl-hint", text: "반별 경기는 쌤허브에 소속 학교를 등록한 선생님만 열 수 있어요. 만든 뒤 학년 코드를 같은 학교 선생님께 알려 주세요." });
  hintsBox.append(classHint);
  const picker = mountQuizPicker({ root: quizBox, grades: QUIZ_GRADES, oneGrade: true, value: pack, onChange: (p) => { pack = p; okBtn.disabled = !p; } });
  okBtn.disabled = !pack;
  function sync() {
    const pr = mode === "practice";
    groupRow.hidden = mode === "solo" || mode === "class" || pr; practiceRow.hidden = !pr;
    classHint.hidden = mode !== "class"; modeHint.textContent = modeOf(mode).hint;
    hintsBox.hidden = hintsSep.hidden = !modeOf(mode).hint && classHint.hidden;
    quizLegend.textContent = pr ? "문제 범위(학생 기본값) · 학년·단원·차시" : "문제 범위 · 학년·단원·차시";
    timeLegend.textContent = pr ? "한 판 시간" : "경기 시간";
    okBtn.textContent = pr ? "해적 도전 방 만들기" : "경기 만들기";
  }
  sync();
  // 항목 사이 연한 회색 줄: 패널 높이가 화면에 맞춰 늘어나면 줄이 빈 곳 가운데에 오도록 따로 둬요
  const sep = () => h("hr", { class: "isl-home__sep", "aria-hidden": "true" });
  fill(setEl,
    h("p", { class: "isl-desc", text: "정답을 모아 안개 바다를 걷고 섬을 차지해요. 정하고 경기 만들기를 누르면 가운데에 경기가 생겨요." }),
    modeBox,
    // 탭 아래 설정은 한 구역(패널)으로 묶어 보여요
    h("div", { class: "isl-form isl-home__panel" },
      hintsBox,
      hintsSep, groupRow, practiceRow, sep(),
      h("fieldset", { class: "isl-field isl-home__qfield" }, quizLegend, quizBox),
      sep(),
      // 경기 시간과 만들기 단추는 한 줄(태블릿 한 화면에 들어가게)
      h("div", { class: "isl-home__last" },
        h("fieldset", { class: "isl-field" }, timeLegend, timeBox),
        okBtn),
      err));

  // ── 가운데: 만든 경기 + 지난 경기 ──
  const codeBtn = () => h("button", { class: "ss-btn ss-btn--sm", type: "button", text: "학년 코드로 들어가기", onclick: () => joinByCode() });
  async function load() {
    try { matches = await api.listMatches(); }
    catch (e) { fill(midEl, errorBox(e.message || "불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.", load)); return; }
    const open = matches.filter((m) => m.status !== "ended");
    const done = matches.filter((m) => m.status === "ended");
    fill(midEl,
      h("h2", { class: "isl-sub", text: "만든 경기" }),
      open.length ? h("ul", { class: "isl-home__open" }, open.map(bigCard))
        : h("div", { class: "isl-home__none" }, emptyBox("아직 만든 경기가 없어요", "왼쪽에서 정하고 경기 만들기를 누르면 여기에 경기 이름과 시작 단추가 생겨요.")),
      h("p", { class: "isl-row isl-home__join" }, h("span", { class: "isl-hint", text: "다른 반이 연 반별 경기에 함께하려면" }), codeBtn()),
      done.length ? h("h2", { class: "isl-sub", text: "지난 경기" }) : null,
      done.length ? h("ul", { class: "isl-cards isl-home__done" }, done.map(card)) : null);
  }
  const title = (m, mine) => `${modeOf(m.mode).label}${m.groups ? ` · ${m.groups}모둠` : ""}${m.mode === "class" && !mine ? " · 함께하는 반" : ""}`;
  /** "1단계부터 차례로 · 학생이 범위 바꿀 수 있음" */
  const practiceText = (m) => `${m.practice?.climb === false ? `${stageText(m.practice?.lv)}만` : "1단계부터 차례로"} · ${m.practice?.free === false ? "선생님 범위만" : "학생이 범위 바꿀 수 있음"}`;
  /** 만든(열린) 경기: 이름 크게 + 시작 단추 */
  function bigCard(m) {
    const mine = !m.teacher_id || m.teacher_id === api.uid;
    const running = m.status === "running";
    const pr = m.mode === "practice";
    return h("li", { class: "isl-box isl-home__game" },
      h("span", { class: `ss-badge ${running || pr ? "ss-badge--live" : "ss-badge--on"}`, text: pr ? "해적 도전 방 열림" : running ? "진행 중" : "학생 기다리는 중" }),
      h("p", { class: "isl-home__name", text: title(m, mine) }),
      m.mode === "class" && m.code ? h("p", { class: "isl-home__code" }, h("span", { class: "isl-hint", text: "학년 코드" }), h("b", { text: m.code })) : null,
      m.groups && m.names?.length ? h("p", { class: "isl-card__meta", text: Array.from({ length: m.groups }, (_, t) => teamName(m.names, t)).join(" · ") }) : null,
      pr ? h("p", { class: "isl-card__meta", text: practiceText(m) }) : null,
      h("p", { class: "isl-card__meta", text: `${pr ? "한 판 " : ""}${m.minutes}분 · ${packLabel(m.pack)} · ${pr ? "도전한 학생" : "참가"} ${m.players}명` }),
      h("button", { class: "ss-btn ss-btn--main isl-home__go", type: "button", text: pr ? "학생 초대 · 결과 보기" : running ? "진행 화면 보기" : "학생 초대하고 시작", onclick: () => onOpen(m.id) }),
      mine ? h("button", { class: "ss-btn ss-btn--sm ss-btn--ghost", type: "button", text: "지우기", onclick: () => remove(m) }) : null);
  }
  function card(m) {
    const mine = !m.teacher_id || m.teacher_id === api.uid;
    return h("li", { class: "isl-card" },
      h("button", { class: "isl-card__main", type: "button", onclick: () => onOpen(m.id) },
        h("span", { class: "isl-card__title", text: title(m, mine) }),
        h("span", { class: "isl-card__meta", text: `${when(m.created_at)} · ${m.minutes}분 · ${packLabel(m.pack)}` }),
        h("span", { class: "isl-card__meta", text: `${m.mode === "practice" ? "도전한 학생" : "참가"} ${m.players}명 · 맞힌 정답 ${m.correct}개` })),
      mine ? h("span", { class: "isl-card__acts" },
        h("button", { class: "ss-btn ss-btn--sm ss-btn--danger", type: "button", text: "지우기", "aria-label": `${when(m.created_at)} 경기 지우기`, onclick: () => remove(m) })) : null);
  }

  async function remove(m) {
    if (!(await ask({ title: "경기를 지울까요?", text: "이 경기의 지도와 학생 기록이 모두 지워져요. 되돌릴 수 없어요.", ok: "지우기", danger: true }))) return;
    try { await api.deleteMatch(m.id); load(); }
    catch (e) { fill(midEl, errorBox(e.message || friendly(e), load)); }
  }

  /** 경기 만들기: 열린 경기는 하나만. 만든 경기는 가운데에(시작은 거기서) */
  async function create() {
    fill(err);
    const p = normPack(picker.get(), { oneGrade: true });   // 한 학년(한 교과서)만 — 선생님 결정 2026-12-18
    if (!p) { fill(err, errorBox(picker.get() ? "문제 범위는 한 학년(한 교과서)에서만 골라 주세요." : "문제 범위에서 차시를 하나 이상 골라 주세요.")); return; }
    if (ownTime) {
      const n = Number(ownInput.value);
      if (!okMinutes(n)) { fill(err, errorBox(`경기 시간은 ${MIN_MINUTES}분에서 ${MAX_MINUTES}분 사이로 넣어 주세요.`)); ownInput.focus(); return; }
      minutes = n;
    }
    const joined = matches.find((m) => m.status !== "ended" && m.teacher_id && m.teacher_id !== api.uid);
    if (joined) {   // 다른 선생님 반별 경기에 들어가 있으면: 대기 중이면 빠지고, 진행 중이면 끝난 뒤에
      if (joined.status !== "lobby") { await ask({ title: "반별 경기에 함께하는 중이에요", text: "그 경기가 끝난 뒤에 새 경기를 만들 수 있어요.", ok: "확인" }); return; }
      if (!(await ask({ title: "반별 경기에 들어가 있어요", text: "그 경기에서 우리 반을 빼고 새 경기를 만들까요?", ok: "빠지고 새로 만들기" }))) return;
      try { await api.leaveClass(joined.id); } catch (e) { fill(err, errorBox(e.message || friendly(e))); return; }
    }
    const openOne = matches.find((m) => m.status !== "ended" && (!m.teacher_id || m.teacher_id === api.uid));
    if (openOne) {
      const wasPr = openOne.mode === "practice";
      if (!(await ask({ title: wasPr ? "열린 연습 방이 있어요" : "열린 경기가 있어요", text: wasPr ? "경기·연습 방은 한 번에 하나만 열 수 있어요. 연습 방을 닫고(학생 결과는 남아요) 새로 만들까요?" : "경기는 한 번에 하나만 열 수 있어요. 열린 경기를 끝내고 새 경기를 만들까요?", ok: wasPr ? "닫고 새로 만들기" : "끝내고 새로 만들기" }))) return;
      try { await api.endMatch(openOne.id); } catch (e) { fill(err, errorBox(e.message || friendly(e))); return; }
    }
    okBtn.disabled = true;
    try {
      const noNames = mode === "solo" || mode === "class" || mode === "practice";
      await api.createMatch({ mode, groups, pack: p, minutes, names: noNames ? [] : fillNames([], groups), practice: mode === "practice" ? { lv, climb, free } : null });   // 모둠 이름은 자동, 대기 화면에서 바꿔요
      store.set("last", { mode, groups, pack: p, minutes, lv, climb, free });
      await load();
      midEl.querySelector(".isl-home__go")?.focus();
    } catch (e) { fill(err, errorBox(e.message || friendly(e))); }
    okBtn.disabled = !pack;
  }

  /** 반별 경기: 다른 선생님이 알려 준 학년 코드로 우리 반 들어가기 */
  function joinByCode() {
    const input = h("input", { class: "ss-input isl-code-in", type: "text", maxlength: 8, autocomplete: "off", "aria-label": "학년 코드", placeholder: "예) K7M2QX" });
    const err = h("div", { class: "isl-formerr" });
    const ok = h("button", { class: "ss-btn ss-btn--main", type: "button", text: "들어가기" });
    async function go() {
      const code = input.value.replace(/\s/g, "").toUpperCase();
      if (!/^[A-Z0-9]{6}$/.test(code)) { fill(err, errorBox("코드 6글자를 넣어 주세요.")); return; }
      ok.disabled = true;
      try { const id = await api.joinClass(code); modal.close(true); onOpen(id); }
      catch (e) { ok.disabled = false; fill(err, errorBox(e.message || friendly(e))); }
    }
    ok.addEventListener("click", go);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    const modal = openModal({ title: "학년 코드로 들어가기",
      body: [h("p", { class: "isl-hint", text: "반별 경기를 연 선생님이 알려 준 코드 6글자를 넣으면 우리 반이 그 경기에 들어가요. 같은 학교 선생님만 들어갈 수 있어요." }), input, err],
      foot: [h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => modal.close(false) }), ok] });
    setTimeout(() => input.focus(), 50);
  }

  await load();
}
