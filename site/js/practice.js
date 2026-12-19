// 학생 해적 도전 화면(개인 연습, 2026-12-19): 단계 고르기(해적 10단계, 문제 범위) → 경기(student.js 화면 그대로, 판은 practice-core.js 가 이 기기에서) → 끝(결과 남기기·다음 단계).
// 차례로 깨기: 해적을 이기면 다음 단계가 열려요(진행은 서버에 남은 결과로 계산 — 같은 방이면 다른 기기에서도 이어서). 한 단계만: 선생님이 정한 단계만.
// 선생님이 "학생이 범위 바꾸기 허용"을 끄면 문제 범위는 선생님이 정한 대로(잠김). 학생이 고른 범위는 이 기기에 기억해요(방마다).
// 학생 화면 규칙: 글자 20px 이상·터치 52px 이상·한 화면에 하나만. 학생 이름은 me.label 만.
import { h, fill, FN, QUIZ_GRADES } from "./common.js";
import { createPractice } from "./practice-core.js";
import { PIRATE_STAGES, starsOf } from "./rules.js";
import { PIRATES, pirateOf, pirateImg, stageText } from "./pirates.js";
import { mountStudent } from "./student.js";
import { normPack, packLabel } from "/shared/quiz.js";
import { openModal, errorBox, loadingBox } from "/shared/dialog.js";
import { local } from "/shared/local.js";

const store = local("islands");
const starText = (n) => "★".repeat(n) + "☆".repeat(3 - n);

/** @param {{ root: HTMLElement, me: any, matchId: string, onTitle?: (t: string) => void }} o */
export async function mountPractice({ root, me, matchId, onTitle = () => {} }) {
  const call = (action, body = {}) => me.call(FN, { ...body, action, content_id: matchId });
  root.classList.add("isl-stu");
  root.replaceChildren(loadingBox("해적 도전을 여는 중이에요"));
  let info;
  try { info = await call("practice"); }
  catch (e) { fill(root, errorBox(e.message || "해적 도전을 열지 못했어요. 다시 해 주세요.", () => mountPractice({ root, me, matchId, onTitle }))); return; }
  if (info.status === "ended") {
    onTitle("해적 도전 방이 닫혔어요");
    fill(root, h("section", { class: "isl-stu__wait" }, h("p", { class: "isl-stu__big", text: "해적 도전 방이 닫혔어요" }),
      h("p", { class: "isl-stu__tip", text: "선생님이 새 해적 도전 방을 열면 다시 할 수 있어요." })));
    return;
  }
  home(info);

  // ── 단계 고르기 ──
  function home(info) {
    onTitle("해적 도전");
    root.classList.remove("isl-art");
    const free = info.free !== false, climb = info.climb !== false;
    const prog = info.mine || { stars: [], open: 0, runs: 0, wins: 0 };
    const open = climb ? prog.open ?? 0 : info.lv;
    const key = `practice:${matchId}`;
    const mine = free ? store.get(key, {}) || {} : {};
    let pack = (free && normPack(mine.pack)) || normPack(info.pack);
    const remember = () => { if (free) store.set(key, { pack }); };

    const rangeName = h("b", { class: "isl-prh__rng-nm" });
    const rangeWho = h("small", { class: "isl-prh__rng-who" });
    const showRange = () => {
      rangeName.textContent = pack ? packLabel(pack) : "범위를 골라 주세요";
      rangeWho.textContent = JSON.stringify(pack) === JSON.stringify(normPack(info.pack)) ? "선생님이 정해 줬어요" : "내가 고른 범위예요";
    };
    showRange();
    // 단계 카드(한 장 = 단추 하나): 깬 단계(별·다시 도전) · 지금 도전할 단계 · 잠긴 단계
    const cards = PIRATES.map((p, i) => {
      const stars = prog.stars?.[i] || 0;
      const can = climb ? i <= open : i === info.lv;
      const now = can && (climb ? i === open : true);
      const state = now ? "now" : can ? "done" : "lock";
      return h("button", { class: `isl-stg is-${state}`, type: "button", disabled: !can,
        "aria-label": `${stageText(i)} · ${p.tier}${stars ? ` · 별 ${stars}개` : ""}${can ? " · 도전하기" : " · 잠김"}`,
        onclick: () => play(info, pack, i) },
        h("span", { class: "isl-stg__no", text: `${p.n}` }), pirateImg(i, "isl-stg__img"),
        h("b", { class: "isl-stg__nm", text: p.name }),
        state === "now" ? h("span", { class: "isl-stg__go", text: stars ? "다시 도전" : "도전하기" })
          : h("span", { class: "isl-stg__st", text: state === "lock" ? "🔒" : stars ? starText(stars) : "도전" }));
    });
    const rec = prog.runs ? `지금까지 ${prog.runs}판 · ${prog.wins}번 이김 · 한 판 ${info.minutes}분` : `해적을 이기면 다음 단계가 열려요 · 한 판 ${info.minutes}분`;
    fill(root, h("section", { class: "isl-prh" },
      h("div", { class: "isl-prh__top" },
        h("div", {}, h("h1", { class: "isl-prh__title", text: "해적 도전" }),
          h("p", { class: "isl-prh__who", text: [me.label, climb ? "해적을 하나씩 물리치고 다음 단계로!" : `선생님이 정한 ${stageText(info.lv)}에 도전해요`].filter(Boolean).join(" · ") })),
        h("div", { class: "isl-prh__rng" }, h("div", {}, rangeName, rangeWho),
          free ? h("button", { class: "ss-btn isl-prh__btn", type: "button", text: "범위 바꾸기", onclick: () => pickRange() })
            : h("span", { class: "isl-prh__lock", text: "🔒 선생님 범위" }))),
      h("div", { class: "isl-prh__stages", role: "group", "aria-label": "해적 단계" }, cards),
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
    const p = pirateOf(lv);
    const climb = info.climb !== false;
    const wasOpen = climb ? info.mine?.open ?? 0 : info.lv;
    const game = createPractice({ pack, lv, minutes: info.minutes, rival: p.name });
    let saved = null;   // 결과 남기기: null 아직 · Promise 보내는 중/끝
    let view = null;
    const again = () => { view?.stop(); mountPractice({ root, me, matchId, onTitle }); };
    function endActions() {
      const r = game.result();
      const stars = starsOf(r.score, r.bot);
      const unlocked = stars && climb && lv === wasOpen && lv < PIRATE_STAGES - 1;   // 이번에 새로 열린 단계
      const msg = h("p", { class: "isl-stu__tip", role: "status", text: "결과를 선생님께 보내는 중이에요…" });
      const retry = h("button", { class: "ss-btn", type: "button", text: "다시 보내기", hidden: true, onclick: () => send() });
      const next = h("button", { class: "ss-btn ss-btn--main isl-prh__btn", type: "button", hidden: true,
        text: unlocked ? "다음 단계 도전" : "다시 도전", onclick: () => { view?.stop(); go(unlocked ? lv + 1 : lv); } });
      const box = h("div", { class: "isl-prh__end" },
        h("div", { class: "isl-prh__foe" }, pirateImg(lv, `isl-prh__foeimg${stars ? " is-beaten" : ""}`),
          h("div", {}, h("b", { text: stageText(lv) }), stars ? h("span", { class: "isl-prh__stars", text: starText(stars) }) : null,
            unlocked ? h("span", { class: "isl-prh__new", text: `${stageText(lv + 1)} 새로 열렸어요!` }) : null)),
        msg, h("div", { class: "isl-prh__endbtns" }, retry,
          h("button", { class: "ss-btn isl-prh__btn", type: "button", text: "단계 고르기", onclick: again }), next));
      async function send() {
        retry.hidden = true; msg.textContent = "결과를 선생님께 보내는 중이에요…";
        try {
          saved ??= call("practice_save", r);
          const out = await saved;
          if (out?.mine) info = { ...info, mine: out.mine };
          msg.textContent = "결과를 선생님께 보냈어요.";
          next.hidden = false;
        } catch (e) {
          saved = null;
          msg.textContent = e.message || "결과를 보내지 못했어요.";
          retry.hidden = e.code === "ended" || /닫았어요/.test(String(e.message));
        }
      }
      send();
      return box;
    }
    const go = (n) => play(info, pack, n);
    view = mountStudent({ root, api: game, me, onTitle, pollMs: 1000, endActions, rivalIcon: () => pirateImg(lv, "isl-pirate--bar") });
  }
}
