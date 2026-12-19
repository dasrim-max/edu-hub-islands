// 학생 개인 연습 화면(컴퓨터와 겨루기): 시작 화면(문제 범위·난이도) → 경기(student.js 화면 그대로, 판은 practice-core.js 가 이 기기에서) → 끝(결과 남기기·다시 하기).
// 선생님이 "학생이 바꾸기 허용"을 끄면 문제 범위·난이도는 선생님이 정한 대로(잠김). 학생이 고른 범위·난이도는 이 기기에 기억해요(연습 방마다).
// 학생 화면 규칙: 글자 20px 이상·터치 52px 이상·한 화면에 하나만. 학생 이름은 me.label 만.
import { h, fill, FN, LEVELS, levelOf, QUIZ_GRADES } from "./common.js";
import { createPractice } from "./practice-core.js";
import { mountStudent } from "./student.js";
import { normPack, packLabel } from "/shared/quiz.js";
import { openModal, errorBox, loadingBox } from "/shared/dialog.js";
import { local } from "/shared/local.js";

const store = local("islands");

/** @param {{ root: HTMLElement, me: any, matchId: string, onTitle?: (t: string) => void }} o */
export async function mountPractice({ root, me, matchId, onTitle = () => {} }) {
  const call = (action, body = {}) => me.call(FN, { ...body, action, content_id: matchId });
  root.classList.add("isl-stu");
  root.replaceChildren(loadingBox("연습 방을 여는 중이에요"));
  let info;
  try { info = await call("practice"); }
  catch (e) { fill(root, errorBox(e.message || "연습 방을 열지 못했어요. 다시 해 주세요.", () => mountPractice({ root, me, matchId, onTitle }))); return; }
  if (info.status === "ended") {
    onTitle("연습 방이 닫혔어요");
    fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: "연습 방이 닫혔어요" }),
      h("p", { class: "isl-stu__tip", text: "선생님이 새 연습 방을 열면 다시 할 수 있어요." })));
    return;
  }
  home(info);

  // ── 시작 화면 ──
  function home(info) {
    onTitle("컴퓨터와 겨루기");
    root.classList.remove("isl-art");
    const free = info.free !== false;
    const key = `practice:${matchId}`;
    const mine = free ? store.get(key, {}) || {} : {};
    let pack = (free && normPack(mine.pack)) || normPack(info.pack);
    let lv = free && LEVELS.some((x) => x.id === mine.lv) ? mine.lv : info.lv;
    const remember = () => { if (free) store.set(key, { pack, lv }); };

    const rangeName = h("b", { class: "isl-prh__rng-nm" });
    const rangeWho = h("small", { class: "isl-prh__rng-who" });
    const showRange = () => {
      rangeName.textContent = pack ? packLabel(pack) : "범위를 골라 주세요";
      rangeWho.textContent = JSON.stringify(pack) === JSON.stringify(normPack(info.pack)) ? "선생님이 정해 줬어요" : "내가 고른 범위예요";
    };
    showRange();
    const lvBtns = LEVELS.map((x) => h("button", { class: "isl-prh__lv", type: "button", "aria-pressed": String(x.id === lv), disabled: !free,
      onclick: () => { lv = x.id; lvBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(LEVELS[i].id === lv))); remember(); } },
      h("span", { text: x.label }), h("small", { text: x.tip })));
    const rec = info.mine?.runs ? `지난 연습: ${info.mine.runs}번 해서 ${info.mine.wins}번 이김 · 가장 많이 맞힌 문제 ${info.mine.best}개` : "아직 연습한 기록이 없어요";
    fill(root, h("section", { class: "isl-prh" },
      h("h1", { class: "isl-prh__title", text: "컴퓨터와 겨루기" }),
      me.label ? h("p", { class: "isl-prh__who", text: me.label }) : null,
      h("div", { class: "isl-prh__row" }, h("p", { class: "isl-prh__lab", text: "문제 범위" }),
        h("div", { class: "isl-prh__rng" }, h("div", {}, rangeName, rangeWho),
          free ? h("button", { class: "ss-btn isl-prh__btn", type: "button", text: "범위 바꾸기", onclick: () => pickRange() }) : null)),
      h("div", { class: "isl-prh__row" }, h("p", { class: "isl-prh__lab", text: "컴퓨터 난이도" }),
        h("div", { class: "isl-prh__lvs", role: "group", "aria-label": "컴퓨터 난이도" }, lvBtns),
        free ? null : h("p", { class: "isl-prh__lock", text: "🔒 선생님이 정한 문제 범위와 난이도예요" })),
      h("button", { class: "ss-btn ss-btn--main isl-prh__go", type: "button", text: `경기 시작 (${info.minutes}분)`, onclick: () => play(info, pack, lv) }),
      h("p", { class: "isl-prh__rec", text: rec })));

    function pickRange() {
      const host = h("div", { class: "isl-prh__picker" }, loadingBox("문제 고르기를 여는 중이에요"));
      const err = h("div", { class: "isl-formerr" });
      const okBtn = h("button", { class: "ss-btn ss-btn--main", type: "button", text: "이 범위로", disabled: true });
      const modal = openModal({ title: "문제 범위 바꾸기", wide: true, large: true, body: [host, err],
        foot: [h("button", { class: "ss-btn", type: "button", text: "선생님 범위로", onclick: () => { pack = normPack(info.pack); remember(); showRange(); modal.close(true); } }),
          h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => modal.close(false) }), okBtn] });
      import("/shared/quiz-picker.js").then(({ mountQuizPicker }) => {
        host.replaceChildren();
        const picker = mountQuizPicker({ root: host, grades: QUIZ_GRADES, oneGrade: true, value: pack });
        okBtn.disabled = false;
        okBtn.onclick = () => {
          const p = normPack(picker.get(), { oneGrade: true });
          if (!p) { fill(err, errorBox(picker.get() ? "한 학년(한 교과서)에서만 골라 주세요." : "차시를 하나 이상 골라 주세요.")); return; }
          if (JSON.stringify(p).length > 4000) { fill(err, errorBox("너무 많이 골랐어요. 조금 줄여 주세요.")); return; }
          pack = p; remember(); showRange(); modal.close(true);
        };
      }).catch(() => fill(host, errorBox("문제 고르기를 열지 못했어요. 인터넷 연결을 확인해 주세요.")));
    }
  }

  // ── 경기 ──
  function play(info, pack, lv) {
    const game = createPractice({ pack, lv, minutes: info.minutes, rival: `컴퓨터(${levelOf(lv).label})` });
    let saved = null;   // 결과 남기기: null 아직 · Promise 보내는 중/끝
    let view = null;
    const again = () => { view?.stop(); mountPractice({ root, me, matchId, onTitle }); };
    function endActions() {
      const msg = h("p", { class: "isl-stu__tip", role: "status", text: "결과를 선생님께 보내는 중이에요…" });
      const retry = h("button", { class: "ss-btn", type: "button", text: "다시 보내기", hidden: true, onclick: () => send() });
      const box = h("div", { class: "isl-prh__end" }, msg, h("div", { class: "isl-prh__endbtns" }, retry,
        h("button", { class: "ss-btn ss-btn--main isl-prh__btn", type: "button", text: "다시 하기", onclick: again })));
      async function send() {
        retry.hidden = true; msg.textContent = "결과를 선생님께 보내는 중이에요…";
        try {
          saved ??= call("practice_save", game.result());
          await saved;
          msg.textContent = "결과를 선생님께 보냈어요.";
        } catch (e) {
          saved = null;
          msg.textContent = e.message || "결과를 보내지 못했어요.";
          retry.hidden = e.code === "ended" || /닫았어요/.test(String(e.message));
        }
      }
      send();
      return box;
    }
    view = mountStudent({ root, api: game, me, onTitle, pollMs: 1000, endActions });
  }
}
