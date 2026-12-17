// 학생용 저장소: 학생은 DB 를 직접 쓰지 못하고 서버 함수 islands-student 만 부른다(me.call: 세션·입장 시간·오류 문구는 공통 모듈이 맡아요).
import { FN } from "./common.js";

/** 경기 하나에 대한 호출. 판 모양은 처음 한 번만 받아요(have_map) */
export function createStudentApi({ me, matchId }) {
  let haveMap = false;
  const call = async (action, body = {}) => {
    const r = await me.call(FN, { ...body, action, content_id: matchId, have_map: haveMap });
    if (r && r.map) haveMap = true;
    return r;
  };
  return {
    /** 참가(처음이면 팀을 정함) + 판·문제·순위 */
    state: () => call("state"),
    /** 답 내기: qn = 문제 번호, tile = 고른 칸 번호. 돌려주는 값은 state + result */
    answer: (qn, answer, tile) => call("answer", { qn, answer, tile }),
    /** 아이템 쓰기: id = scope(망원경, tile = 볼 칸) | step(한 칸 더) | double(정답 2배). 돌려주는 값은 state + result { used, why } */
    item: (id, tile) => call("item", { id, tile }),
    /** 판 모양을 다시 받기(다음 state 에) */
    forgetMap: () => { haveMap = false; },
  };
}

/** 서버가 보낸 판(칸마다 [주인, 깃발 높이, 우리 정답, 우리 항로, 우리 안개, 보호 초, (다른 모둠이 모은 정답 { 팀: 수 })])을 규칙(rules.js)의 칸 상태로 */
export function tilesFromView(view, team, now = Date.now()) {
  return (view || []).map(([o, l, p, rt, sn, g, rv]) => ({
    o, l, g: g > 0 ? now + g * 1000 : 0, p: { ...(rv && typeof rv === "object" ? rv : {}), ...(p > 0 ? { [team]: p } : {}) }, rt: rt ? [team] : [], sn: sn ? [team] : [],
  }));
}
