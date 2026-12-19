// 섬피스 바다모험 연결 코드 규칙(공통 두 기기 연결 /shared/relay.js 위에 얹음, 2026-12-19 공통으로 옮김).
// 차례 경기 "태블릿으로 하기"는 채널 isl-turn, 체험판 모둠 태블릿 경기는 채널 isl-grp. 두 코드는 첫 글자로 나눠요(모둠 경기만 G).
import { newCode as anyCode, isCode } from "/shared/relay.js";
export { openRelay, isCode, normCode, CODE_LEN } from "/shared/relay.js";

export const TURN_CH = "isl-turn";
export const GROUP_CH = "isl-grp";
/** 차례 경기 코드: G 로 시작하지 않아요 */
export function newCode() { const c = anyCode(); return c[0] === "G" ? `H${c.slice(1)}` : c; }
/** 체험판 모둠 태블릿 경기 코드: G + 7글자 */
export const newGroupCode = () => `G${anyCode().slice(1)}`;
export const isGroupCode = (v) => isCode(v) && v[0] === "G";
