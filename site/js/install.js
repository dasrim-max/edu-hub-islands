// 섬피스 바다모험 웹앱 설치(태블릿 홈 화면 아이콘). 안드로이드·크롬은 [앱으로 설치] 단추, 아이패드(사파리)는 "홈 화면에 추가" 안내.
// 설치한 앱은 QR 주소를 따로 받을 수 없을 때가 있어(아이패드), 선생님 PC 화면의 참여 코드 8글자를 넣어 연결할 수 있게 해요.
import { h, fill } from "./common.js";
import { openModal, errorBox } from "/shared/dialog.js";
import { isCode, CODE_LEN } from "./relay.js";

const ua = navigator.userAgent;
export const isIOS = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
/** 손가락으로 쓰는 기기(태블릿·휴대폰): 마우스가 있는 PC 가 아니면 */
export const isTouch = isIOS || /Android/.test(ua) || (matchMedia("(pointer: coarse)").matches && !matchMedia("(any-pointer: fine)").matches);

/** 화면 파일을 저장해 두는 서비스 워커(안 되어도 화면은 그대로) */
export function registerSW() {
  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register(new URL("../sw.js", import.meta.url).pathname, { scope: new URL("../", import.meta.url).pathname }).catch(() => {});
  }
}

/** [앱으로 설치] 또는 [홈 화면에 추가] 단추. 이미 설치한 앱이면 null */
export function installButton() {
  if (standalone) return null;
  if (isIOS) return h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "홈 화면에 추가", onclick: iosTip });
  const btn = h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "📲 앱으로 설치", hidden: !window.__islInstall, onclick: async () => {
    const ev = window.__islInstall;
    if (!ev) return;
    window.__islInstall = null;
    btn.hidden = true;
    ev.prompt();
    await ev.userChoice.catch(() => null);
  } });
  document.addEventListener("isl:installable", () => { btn.hidden = !window.__islInstall; });
  addEventListener("appinstalled", () => { btn.hidden = true; });
  return btn;
}

function iosTip() {
  const li = (t) => h("li", { text: t });
  openModal({ title: "홈 화면에 추가하기", body: [
    h("ol", { class: "isl-steps" },
      li("사파리 위쪽(또는 아래쪽)의 공유 단추(네모 위 화살표)를 눌러요."),
      li("목록에서 「홈 화면에 추가」를 눌러요."),
      li("오른쪽 위 「추가」를 누르면 홈 화면에 섬피스 아이콘이 생겨요.")),
    h("p", { class: "isl-hint", text: "다음부터는 아이콘을 누르면 주소창 없이 앱처럼 열려요. 선생님 PC와 연결할 때는 [선생님 PC 연결]에서 참여 코드를 넣어요." })] });
}

/** 선생님 PC 화면의 참여 코드(8글자)를 넣어 연결. 맞으면 onCode(코드) */
export function askLinkCode(onCode) {
  const input = h("input", { class: "ss-input isl-code-in", type: "text", maxlength: CODE_LEN + 2, autocomplete: "off", autocapitalize: "characters", "aria-label": "참여 코드", placeholder: "예) K7M2 QX4P" });
  const err = h("div", { class: "isl-formerr" });
  const go = () => {
    const code = input.value.replace(/\s/g, "").toUpperCase();
    if (!isCode(code)) { fill(err, errorBox(`선생님 PC 화면의 참여 코드 ${CODE_LEN}글자를 넣어 주세요.`)); return; }
    modal.close(true);
    onCode(code);
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  const modal = openModal({ title: "선생님 PC와 연결",
    body: [h("p", { class: "isl-hint", text: "선생님 PC에서 체험판을 열고 [태블릿으로 하기(QR)]를 누르면 QR 아래에 참여 코드가 보여요. QR을 찍어도 되고, 코드를 넣어도 돼요." }), input, err],
    foot: [h("button", { class: "ss-btn", type: "button", text: "취소", onclick: () => modal.close(false) }),
      h("button", { class: "ss-btn ss-btn--main", type: "button", text: "연결", onclick: go })] });
  setTimeout(() => input.focus(), 50);
}
