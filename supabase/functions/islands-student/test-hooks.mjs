// 시험 때만 씀: 화면 코드가 부르는 쌤허브 공통 파일 "/shared/quiz….js"·"/shared/teams.js" 를 포털 공통 도우미 사본(supabase/functions/_shared/)으로 이어 줘요.
// (사이트에서는 /shared/ 가 포털이 내주는 주소라 Node 시험에서는 찾을 수 없어요. _shared 는 배포 워크플로가 포털에서 복사해 와요)
//   node --import ./supabase/functions/islands-student/test-hooks.mjs --experimental-strip-types --test supabase/functions/islands-student/logic.test.ts
import { register } from "node:module";

const shared = new URL("../_shared/", import.meta.url).href;
register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec.startsWith("/shared/quiz") || spec === "/shared/teams.js") return next(${JSON.stringify(shared)} + spec.slice("/shared/".length), ctx);
  return next(spec, ctx);
}`));
