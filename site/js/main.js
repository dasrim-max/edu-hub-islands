// 섬피스 바다모험 입구. 쌤허브 공통 입구(initApp)가 주소로 교사·학생을 가르고, 여기서는 화면만 고릅니다.
//   /islands/                          교사: 경기 목록   (?mode=new 이면 바로 새 경기 만들기)
//   /islands/?m=<경기 id>               교사: 경기(대기 → 진행 중 → 끝)
//   /islands/?as=student&c=<경기 id>    학생: 그 경기
//   /islands/?as=student&c=APP_ENTRY_ID 학생(앱 바구니 "앱 전체"): 지금 열린 경기(하나뿐이면 바로)
//   /islands/?turn=1                    교사: 한 대로 차례 경기(서버 없이 이 기기에서), &qr=1 이면 바로 "선생님 PC로 보기"(태블릿이 QR 로)
//   /islands/?app=1                     홈 화면 아이콘(웹앱 설치, manifest.webmanifest)으로 연 체험판(guest). 태블릿은 [선생님 PC 연결]에 연결 코드
//   그 밖의 주소(쌤허브가 띄운 창이 아님)   로그인 없는 체험판 = 한 대로 차례 경기(guest). 쌤허브가 띄운 창은 이 탭에 기억돼요(launch=hub)
import { initApp } from "/shared/app.js";
import { pickContent } from "/shared/pick.js";
import { APP_ENTRY_ID } from "/shared/config.js";
import { isUuid } from "/shared/util.js";
import { SLUG, APP_NAME, VERSION, FN, modeOf, TRIAL_GROUP } from "./common.js";
import { createTeacherApi } from "./api-teacher.js";
import { createStudentApi } from "./api-student.js";
import { mountList } from "./list.js";
import { mountMatch } from "./match.js";
import { mountStudent } from "./student.js";
import { mountTurn } from "./turn.js";
import { mountPractice } from "./practice.js";
import { mountGroupJoin } from "./group.js";
import { isGroupCode } from "./codes.js";
import { registerSW } from "/shared/install.js";   // 일찍 불러야 설치 신호(beforeinstallprompt)를 놓치지 않아요

const q = new URLSearchParams(location.search);
registerSW(new URL("../sw.js", import.meta.url), new URL("../", import.meta.url));   // 웹앱 설치(태블릿 홈 화면 아이콘)용: 화면 파일을 저장해 빨리 열어요
const root = document.getElementById("app");
const setTitle = (t) => (document.title = `${t} · ${APP_NAME}`);
const studentUrl = q.get("as") === "student";
if (studentUrl) {
  document.body.classList.add("isl-body--stu");
  document.getElementById("bar").remove();        // 학생 화면에는 쌤허브 메뉴를 넣지 않아요
}

// appHome: 이름표의 "섬피스 바다모험"을 누르면 경기 목록. 앱 이름은 화면에 따로 넣지 않아요(이름표가 보여 줘요)
const app = await initApp({ appSlug: SLUG, appName: APP_NAME, appVersion: VERSION, appHome: "./", topbar: studentUrl ? undefined : "#bar", guest: true });

if (app.role === "guest") {
  // 체험판: 로그인 없이 기기 한 대로 모둠 차례 경기. 경기는 이 기기에만 저장해요.
  // ?link=코드 = 선생님 PC 의 QR 로 들어온 태블릿: 경기 상태를 그 PC 로 전달만 해요(공통 /shared/relay.js, 서버에 저장 없음)
  document.getElementById("bar").remove();
  // ?link=G… = 체험판 모둠 태블릿 경기의 모둠 태블릿(선생님 PC 가 판을 맡음, group.js)
  if (TRIAL_GROUP && isGroupCode(q.get("link"))) mountGroupJoin({ root, code: q.get("link"), onTitle: setTitle });
  else mountTurn({ root, guest: true, onTitle: setTitle, link: q.get("link") });
} else if (app.role === "student") {
  const me = app.me;
  // 해적 도전(개인 연습) 방이면 서버가 처음 읽을 때 알려 줘요 → 해적 도전 화면
  const open = (id) => { root.classList.remove("ss-pick"); return mountStudent({ root, api: createStudentApi({ me, matchId: id }), me, onTitle: setTitle,
    onPractice: () => mountPractice({ root, me, matchId: id, onTitle: setTitle }) }); };
  if (app.isEntry) {
    await pickContent({ root, title: "참여할 경기를 골라요", text: `${me.label || ""} 학생으로 들어왔어요`,
      emptyTitle: "지금 열린 경기가 없어요", emptyText: "선생님이 경기를 만들면 여기에 보여요.",
      load: async () => (await me.call(FN, { action: "matches", content_id: APP_ENTRY_ID })).matches
        .map((m) => ({ id: m.id, title: `${modeOf(m.mode).label}${m.groups ? ` · ${m.groups}모둠` : ""}`, sub: m.mode === "practice" ? "해적과 겨뤄 단계 깨기" : m.status === "running" ? "진행 중" : "곧 시작해요" })),
      onPick: (it) => open(it.id) });
  } else {
    open(app.contentId);
  }
} else {
  const hub = app.hub;
  const api = createTeacherApi(hub);
  // 학생 실명은 이 컴퓨터에만(쌤허브 학생 가명 방식): 실명 표를 읽어 두고 nameOf 로 보여 줘요. 표가 없으면 "7번 · 파란고래"
  const roster = await import("/shared/roster.js").catch(() => null);
  await roster?.loadRoster(hub.user.id).catch(() => {});
  const nameOf = roster?.nameOf ?? null;
  const m = q.get("m");
  const invite = (match) => hub.openInvite({ appSlug: SLUG, contentId: match.id, title: `${APP_NAME} · ${modeOf(match.mode).label}` });
  const goList = () => { location.href = "./"; };
  const goMatch = (id) => { location.href = `?m=${encodeURIComponent(id)}`; };
  if (q.get("turn") === "1") {
    mountTurn({ root, onBack: goList, onTitle: setTitle, link: q.get("link"), qr: q.get("qr") === "1" });
  } else if (isUuid(m)) {
    await mountMatch({ root, api, matchId: m, nameOf, onBack: goList, onInvite: invite, onTitle: setTitle,
      onNew: (match) => { location.href = `./?mode=new&from=${encodeURIComponent(match.id)}`; } });
  } else {
    let preset = null;
    const from = q.get("from");
    if (isUuid(from)) preset = await api.getMatch(from).catch(() => null);
    await mountList({ root, api, onOpen: goMatch, preset });
  }
}
