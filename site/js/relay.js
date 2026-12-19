// 섬피스 바다모험 "선생님 PC로 보기" 연결(차례 경기·체험판): 태블릿이 경기를 하고, 선생님 PC 는 지켜봐요.
// 쌤허브가 이미 쓰는 실시간 방송(Supabase Realtime broadcast)으로 두 기기 사이에 전달만 해요. 서버에 저장하지 않고, 창을 닫으면 사라져요.
// 보내는 것: 지도·칸 상태·모둠 이름(6글자)·점수·시간뿐. 학생 정보는 없어요.
import { getClient } from "/shared/session.js";

const ABC = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";   // 헷갈리는 글자(0·O·1·I) 빼기
export const CODE_LEN = 8;
/** 차례 경기 "태블릿으로 하기" 코드: G 로 시작하지 않아요(G 는 체험판 모둠 태블릿 경기 코드) */
export function newCode() {
  const b = crypto.getRandomValues(new Uint8Array(CODE_LEN));
  const c = [...b].map((x) => ABC[x % ABC.length]).join("");
  return c[0] === "G" ? `H${c.slice(1)}` : c;
}
/** 체험판 모둠 태블릿 경기 코드: G + 7글자 */
export const newGroupCode = () => `G${newCode().slice(1)}`;
export const isGroupCode = (v) => isCode(v) && v[0] === "G";
export const isCode = (v) => typeof v === "string" && v.length === CODE_LEN && [...v].every((c) => ABC.includes(c));

/**
 * 연결 열기. on = { 이벤트 이름: (payload) => {} }, onStatus("live" | "wait" | "off"), prefix = 방송 채널 앞 글자(모둠 태블릿 경기는 "isl-grp-")
 * → { send(event, payload), close() }
 */
export async function openRelay(code, on = {}, onStatus = () => {}, { prefix = "isl-turn-" } = {}) {
  const sb = await getClient();
  const ch = sb.channel(`${prefix}${code}`, { config: { broadcast: { self: false, ack: false } } });
  for (const [ev, fn] of Object.entries(on)) ch.on("broadcast", { event: ev }, ({ payload }) => { try { fn(payload); } catch { /* 이상한 값은 무시 */ } });
  let live = false;
  ch.subscribe((status) => {
    live = status === "SUBSCRIBED";
    onStatus(live ? "live" : status === "CLOSED" ? "off" : "wait");
  });
  return {
    send(event, payload) { if (live) ch.send({ type: "broadcast", event, payload }).catch(() => {}); },
    get live() { return live; },
    close() { live = false; sb.removeChannel(ch).catch(() => {}); },
  };
}
