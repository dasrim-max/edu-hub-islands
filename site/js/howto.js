// 게임 방법 안내 영상(1분 41초, 자막·음악). 선생님이 TV·전자칠판으로 함께 보여 줘요(학생 태블릿마다 틀지 않음 — 학교 인터넷 부담).
// 단추는 교사 경기 대기 화면(match.js)과 체험판 설정 화면(turn.js). 영상은 누를 때만 받고, 웹앱 저장(sw.js)에는 넣지 않아요.
// 만든 방법·장면: 디자인 세션 기록(브랜치 claude/howto-video-…, docs/howto-video/README.md)
import { h } from "./common.js";
import { openModal } from "/shared/dialog.js";

const SRC = new URL("../media/howto.mp4", import.meta.url).href;
const POSTER = new URL("../img/hero-map.webp", import.meta.url).href;

export function openHowto() {
  const video = h("video", { class: "isl-howto__video", src: SRC, poster: POSTER, controls: true, playsinline: true, preload: "auto", "aria-label": "섬피스 바다모험 게임 방법 영상" });
  const err = h("p", { class: "isl-hint isl-howto__err", hidden: true, text: "영상을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 열어 주세요." });
  video.addEventListener("error", () => { err.hidden = false; });
  openModal({ title: "게임 방법", wide: true, body: [h("div", { class: "isl-howto" }, video, err)], onClose: () => { video.pause(); video.removeAttribute("src"); video.load(); } });
  video.play().catch(() => { /* 자동 재생이 막히면 재생 단추를 눌러요 */ });
}

export const howtoButton = () => h("button", { class: "ss-btn isl-menu-btn", type: "button", text: "게임 방법", onclick: () => openHowto() });
