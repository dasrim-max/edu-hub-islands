// 다시 읽기(폴링)를 한 곳에 모아 둔 도구. 학교망에서는 실시간 연결이 막히는 일이 많아 몇 초마다 다시 읽어요.
// 나중에 포털 공통 실시간 신호(live.js)가 생기면 이 함수 안만 바꾸면 돼요(화면은 startPolling 만 불러요).
//   const p = startPolling(async () => { … 읽어서 그리기 … }, 3000, { onError, onOk });
//   p.now()   바로 한 번 더 읽기      p.stop()   멈추기(화면을 떠날 때)
// 화면이 보이지 않으면(탭이 가려지거나 휴대폰이 꺼지면) 쉬고, 다시 보이면 곧바로 한 번 읽어요.
export function startPolling(fn, ms = 3000, { onError, onOk } = {}) {
  let timer = null, busy = false, stopped = false;
  async function tick() {
    if (busy || stopped || document.hidden) return;
    busy = true;
    try { await fn(); onOk?.(); } catch (e) { onError?.(e); } finally { busy = false; }
  }
  function arm() {
    clearInterval(timer);
    timer = null;
    if (stopped || document.hidden) return;
    timer = setInterval(tick, ms);
    tick();
  }
  const onVis = () => arm();
  document.addEventListener("visibilitychange", onVis);
  arm();
  return {
    now: tick,
    stop() { stopped = true; clearInterval(timer); timer = null; document.removeEventListener("visibilitychange", onVis); },
  };
}
