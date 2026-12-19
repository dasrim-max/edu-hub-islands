// 섬피스 바다모험 시안 입구(가짜 서버, 서버 연결 없음). 배포하지 않아요(site/ 밖). 실제 입구는 site/js/main.js
//   ./                  교사: 경기 목록        ./?m=<id>  교사: 경기
//   ./?as=student       학생(1번 학생, &me=3 이면 3번)   ./?reset=1  처음으로
//   ./?bots=1           가짜 학생이 들어와 2초마다 풀어요(교사 탭에서)
import * as demo from "./api-demo.js";
import { APP_NAME, VERSION, modeOf } from "../site/js/common.js";
import { mountList } from "../site/js/list.js";
import { mountMatch } from "../site/js/match.js";
import { mountStudent } from "../site/js/student.js";

const q = new URLSearchParams(location.search);
const root = document.getElementById("app");
const barHost = document.getElementById("bar");
if (q.get("reset")) demo.reset();
const setTitle = (t) => (document.title = `${t} · ${APP_NAME}`);
window.__demo = demo;

if (q.get("as") === "student") {
  document.body.classList.add("isl-body--stu");
  barHost.remove();
  const n = Math.max(1, Math.min(12, Number(q.get("me")) || 1));
  const s = demo.STUDENTS[n - 1];
  const me = { ...s, label: `${s.number}번 · ${s.nickname}` };
  me.call = async (_fn, body) => demo.practiceCall(s.id, body);
  const { mountPractice } = await import("../site/js/practice.js");
  mountStudent({ root, api: demo.createStudentApi({ studentId: s.id, matchId: q.get("c") }), me, onTitle: setTitle,
    onPractice: () => mountPractice({ root, me, matchId: q.get("c"), onTitle: setTitle }) });
} else {
  const { mountAppBadge } = await import("/shared/appbadge.js");
  barHost.replaceChildren();
  document.documentElement.setAttribute("data-ss-appbadge", "");
  mountAppBadge({ name: APP_NAME, version: VERSION, home: "./" });
  if (q.get("bots")) { demo.fakeJoin(Number(q.get("bots")) > 1 ? Number(q.get("bots")) : 6); setInterval(() => { demo.fakeJoin(0); demo.botTick(); }, 2000); }
  const m = q.get("m");
  const invite = (match) => alert(`학생 초대 창(시안): ${modeOf(match.mode).label}`);
  const keep = q.get("bots") ? `&bots=${q.get("bots")}` : "";
  if (m) await mountMatch({ root, api: demo.teacher, matchId: m, nameOf: demo.nameOf, onBack: () => { location.href = "./"; }, onInvite: invite, onTitle: setTitle,
    onNew: (match) => { location.href = `./?mode=new&from=${match.id}`; } });
  else {
    const from = q.get("from");
    const preset = from ? await demo.teacher.getMatch(from) : null;
    await mountList({ root, api: demo.teacher, onOpen: (id) => { location.href = `?m=${id}${keep}`; }, preset });
  }
}
