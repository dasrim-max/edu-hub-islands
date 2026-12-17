// 교사 첫 화면: 경기 목록 + 새 경기 만들기. 열린(대기·진행 중) 경기는 맨 위에 크게, 끝난 경기는 아래에.
// 교사마다 열린 경기는 하나만(학생이 "앱 전체"로 들어오면 그 경기로 가요).
import { h, fill, MODES, MINUTES, modeOf, when, friendly, fillNames, teamName } from "./common.js";
import { OPS, LEVELS, DEFAULT_PACK, normPack, packLabel } from "./problems.js";
import { ask, openModal, emptyBox, errorBox, loadingBox } from "/shared/dialog.js";
import { local } from "/shared/local.js";

const store = local("islands");

export async function mountList({ root, api, onOpen, openNew = false, preset = null, onTurn = null }) {
  const head = h("header", { class: "isl-head" },
    h("div", { class: "isl-head__tools" }, h("span", { class: "isl-head__sp" }),
      onTurn ? h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "한 대로 차례 경기", onclick: () => onTurn() }) : null,
      h("button", { class: "ss-btn ss-btn--main isl-menu-btn", type: "button", text: "+ 새 경기", onclick: () => create() })),
    h("h1", { class: "isl-title", text: "우리 반 경기" }),
    h("p", { class: "isl-desc", text: "정답을 모아 안개 바다를 걷고 섬을 차지해요. 경기 방식과 문제를 고르고, 학생을 초대한 뒤 시작해요." }));
  const listEl = h("div", { class: "isl-list", "aria-live": "polite" });
  // 체험판과 같은 모양: 왼쪽 = 경기 목록, 오른쪽 = 바다 그림 위에 "하는 방법" 카드
  const way = (title, text, btn) => h("li", { class: "isl-home__way" }, h("b", { text: title }), h("span", { text }), btn);
  const hero = h("div", { class: "isl-turn__hero" },
    h("img", { class: "isl-turn__heroimg", src: new URL("../img/hero.svg", import.meta.url).href, alt: "", "aria-hidden": "true", decoding: "async" }),
    h("aside", { class: "isl-box isl-turn__join isl-home__ways", "aria-label": "하는 방법" },
      h("p", { class: "isl-sub", text: "교실에 맞게 골라요" }),
      h("ul", { class: "isl-home__list" },
        way("학생 태블릿 각자", "학생마다 기기로 들어와 겨뤄요. 교사 화면에 바다 전체와 섬별 현황이 보여요.",
          h("button", { class: "ss-btn ss-btn--main ss-btn--sm", type: "button", text: "+ 새 경기", onclick: () => create() })),
        onTurn ? way("전자칠판 한 대", "모둠이 돌아가며 칠판에서 풀어요(차례 경기).",
          h("button", { class: "ss-btn ss-btn--sm", type: "button", text: "차례 경기", onclick: () => onTurn() })) : null,
        onTurn ? way("태블릿 한 대 + 선생님 PC", "차례 경기에서 태블릿으로 하기(QR): 태블릿을 돌려 가며 풀고, PC 화면에 그대로 보여요.", null) : null)));
  root.replaceChildren(h("div", { class: "isl-turn__setup" }, h("div", { class: "isl-turn__left" }, head, listEl), hero));
  let matches = [];

  async function load() {
    fill(listEl, loadingBox("경기를 불러오는 중이에요"));
    try { matches = await api.listMatches(); }
    catch (e) { fill(listEl, errorBox(e.message || "불러오지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요.", load)); return; }
    const open = matches.filter((m) => m.status !== "ended");
    const done = matches.filter((m) => m.status === "ended");
    if (!matches.length) {
      fill(listEl, h("div", { class: "isl-empty" }, emptyBox("아직 경기가 없어요", "+ 새 경기 를 눌러 첫 경기를 만들어 보세요."),
        h("button", { class: "ss-btn ss-btn--main", type: "button", text: "+ 새 경기", onclick: () => create() })));
      return;
    }
    fill(listEl,
      open.length ? h("section", { class: "isl-sec" }, h("h2", { class: "isl-sub", text: "지금 열린 경기" }), h("ul", { class: "isl-cards" }, open.map(card))) : null,
      done.length ? h("section", { class: "isl-sec" }, h("h2", { class: "isl-sub", text: "지난 경기" }), h("ul", { class: "isl-cards" }, done.map(card))) : null);
  }

  function card(m) {
    const badge = m.status === "running" ? h("span", { class: "ss-badge ss-badge--live", text: "진행 중" })
      : m.status === "lobby" ? h("span", { class: "ss-badge ss-badge--on", text: "학생 기다리는 중" }) : null;
    return h("li", { class: "isl-card" },
      h("button", { class: "isl-card__main", type: "button", onclick: () => onOpen(m.id) },
        h("span", { class: "isl-card__title", text: `${modeOf(m.mode).label}${m.groups ? ` · ${m.groups}모둠` : ""}` }),
        m.groups && m.names?.length ? h("span", { class: "isl-card__meta", text: Array.from({ length: m.groups }, (_, t) => teamName(m.names, t)).join(" · ") }) : null,
        h("span", { class: "isl-card__meta", text: `${when(m.created_at)} · ${m.minutes}분 · ${packLabel(m.pack)}` }),
        h("span", { class: "isl-card__meta", text: `참가 ${m.players}명 · 맞힌 정답 ${m.correct}개` }),
        badge),
      h("span", { class: "isl-card__acts" },
        h("button", { class: "ss-btn ss-btn--sm ss-btn--danger", type: "button", text: "지우기", "aria-label": `${when(m.created_at)} 경기 지우기`, onclick: () => remove(m) })));
  }

  async function remove(m) {
    if (!(await ask({ title: "경기를 지울까요?", text: "이 경기의 지도와 학생 기록이 모두 지워져요. 되돌릴 수 없어요.", ok: "지우기", danger: true }))) return;
    try { await api.deleteMatch(m.id); load(); }
    catch (e) { fill(listEl, errorBox(e.message || friendly(e), load)); }
  }

  /** 새 경기 창. 지난번 고른 값을 이 기기에 기억해 두어요(local) */
  async function create(from = preset) {
    const openOne = matches.find((m) => m.status !== "ended");
    if (openOne) {
      const go = await ask({ title: "열린 경기가 있어요", text: "경기는 한 번에 하나만 열 수 있어요. 열린 경기를 끝내고 새 경기를 만들까요?", ok: "끝내고 새로 만들기" });
      if (!go) return;
      try { await api.endMatch(openOne.id); }
      catch (e) { fill(listEl, errorBox(e.message || friendly(e), load)); return; }
    }
    const saved = from || store.get("last", null) || {};
    let mode = MODES.some((x) => x.id === saved.mode) ? saved.mode : "random";
    let groups = Math.min(8, Math.max(2, Number(saved.groups) || 4));
    let minutes = MINUTES.includes(Number(saved.minutes)) ? Number(saved.minutes) : 10;
    const pack = normPack(saved.pack) || DEFAULT_PACK;

    const modeBox = h("div", { class: "isl-radios", role: "radiogroup", "aria-label": "경기 방식" }, MODES.map((m) =>
      h("label", { class: "isl-radio" }, h("input", { type: "radio", name: "isl-mode", value: m.id, checked: m.id === mode, onchange: () => { mode = m.id; sync(); } }),
        h("span", {}, h("b", { text: m.label }), h("small", { text: m.hint })))));
    const groupSel = h("select", { class: "ss-input", "aria-label": "모둠 수", onchange: (e) => { groups = Number(e.target.value); } },
      [2, 3, 4, 5, 6, 7, 8].map((n) => h("option", { value: n, selected: n === groups, text: `${n}모둠` })));
    const groupRow = h("label", { class: "ss-label" }, "모둠 수", groupSel);
    const opsBox = h("div", { class: "isl-checks" }, OPS.map((o) =>
      h("label", { class: "isl-check" }, h("input", { type: "checkbox", value: o.id, checked: pack.ops.includes(o.id) }), h("span", { text: o.label }))));
    const lvBox = h("div", { class: "isl-radios" }, LEVELS.map((l) =>
      h("label", { class: "isl-radio" }, h("input", { type: "checkbox", value: l.id, checked: pack.levels.includes(l.id) }),
        h("span", {}, h("b", { text: l.label }), h("small", { text: l.hint })))));
    const minBox = h("div", { class: "isl-seg", role: "radiogroup", "aria-label": "경기 시간" }, MINUTES.map((n) =>
      h("label", { class: "isl-seg__b" }, h("input", { type: "radio", name: "isl-min", value: n, checked: n === minutes, onchange: () => { minutes = n; } }), h("span", { text: `${n}분` }))));
    const err = h("div", { class: "isl-formerr" });
    const okBtn = h("button", { class: "ss-btn ss-btn--main", type: "button", text: "경기 만들기" });
    function sync() { groupRow.hidden = mode === "solo"; }
    sync();

    okBtn.addEventListener("click", async () => {
      const p = normPack({ ops: [...opsBox.querySelectorAll("input:checked")].map((x) => x.value), levels: [...lvBox.querySelectorAll("input:checked")].map((x) => Number(x.value)) });
      if (!p) { fill(err, errorBox("셈(덧셈·뺄셈)과 수준을 하나 이상 골라 주세요.")); return; }
      okBtn.disabled = true;
      try {
        const m = await api.createMatch({ mode, groups, pack: p, minutes, names: mode === "solo" ? [] : fillNames([], groups) });   // 모둠 이름은 자동으로 넣고, 대기 화면에서 바꿔요
        store.set("last", { mode, groups, pack: p, minutes });
        modal.close(true);
        onOpen(m.id);
      } catch (e) { okBtn.disabled = false; fill(err, errorBox(e.message || friendly(e))); }
    });
    const modal = openModal({ title: "새 경기", wide: true,
      body: [h("div", { class: "isl-form" },
        h("fieldset", { class: "isl-field" }, h("legend", { text: "경기 방식" }), modeBox, groupRow),
        h("fieldset", { class: "isl-field" }, h("legend", { text: "문제 · 1~2학년 덧셈·뺄셈" }), opsBox, lvBox,
          h("p", { class: "isl-hint", text: "고른 셈과 수준 안에서 문제가 그때그때 나와요. 학년·단원별 문제는 다음에 더해요." })),
        h("fieldset", { class: "isl-field" }, h("legend", { text: "경기 시간" }), minBox)), err],
      foot: [h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => modal.close(false) }), okBtn] });
  }

  await load();
  if (openNew) create();
}
