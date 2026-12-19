const { chromium } = require("playwright");
const B = "http://localhost:8090";
const W = 1280, H = 720;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const INIT = () => {
  const css = `#rec-cap{position:fixed;left:24px;bottom:24px;max-width:610px;z-index:99999;padding:14px 22px;border-radius:16px;background:rgba(18,38,68,.9);color:#fff;font:700 27px/1.45 CookieRun,'Noto Sans KR',sans-serif;box-shadow:0 6px 20px rgba(0,0,0,.3);transition:opacity .3s}
#rec-cap:empty{opacity:0}#rec-cap b{color:#ffd23f}
#rec-card{position:fixed;inset:0;z-index:100000;display:grid;place-content:center;gap:20px;text-align:center;color:#fff;background:radial-gradient(circle at 50% 40%,#2a78b8,#0d2c55 75%);font-family:CookieRun,'Noto Sans KR',sans-serif}
#rec-card h1{font-size:66px;margin:0;font-weight:900}#rec-card p{font-size:31px;margin:0;font-weight:700}#rec-card p:nth-of-type(1){color:#ffd23f;font-size:40px}
#rec-tap{position:fixed;z-index:99998;width:60px;height:60px;margin:-30px 0 0 -30px;border-radius:50%;border:6px solid #ffd23f;box-shadow:0 0 0 6px rgba(255,210,63,.35);pointer-events:none;animation:rt .9s ease-out forwards}
@keyframes rt{from{transform:scale(.4);opacity:1}to{transform:scale(1.35);opacity:0}}`;
  window.addEventListener("DOMContentLoaded", () => { const st = document.createElement("style"); st.textContent = css; document.head.append(st); const c = document.createElement("div"); c.id = "rec-cap"; document.body.append(c); });
  window.__cap = (t) => { const c = document.getElementById("rec-cap"); c.replaceChildren(); if (!t) return; const [a, ...rest] = t.split("|"); if (rest.length) { const bb = document.createElement("b"); bb.textContent = a; c.append(bb, document.createElement("br"), rest.join("|")); } else c.textContent = a; };
  window.__card = (h, p) => { let el = document.getElementById("rec-card"); if (!h) { el?.remove(); return; } if (!el) { el = document.createElement("div"); el.id = "rec-card"; document.body.append(el); } el.replaceChildren(); const a = document.createElement("h1"); a.textContent = h; el.append(a); for (const line of [].concat(p || [])) { const q = document.createElement("p"); q.textContent = line; el.append(q); } };
  window.__tap = (x, y) => { const d = document.createElement("div"); d.id = "rec-tap"; d.style.left = x + "px"; d.style.top = y + "px"; document.body.append(d); setTimeout(() => d.remove(), 900); };
};
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: W, height: H }, recordVideo: { dir: ".", size: { width: W, height: H } } });
  await ctx.addInitScript(INIT);
  const t = await ctx.newPage();
  await t.goto(B + "/preview/?reset=1"); await sleep(800);
  const id = await t.evaluate(async () => { const d = window.__demo; const a = await d.teacher.createMatch({ mode: "random", groups: 4, pack: { v: 2, kinds: ["add.le9", "add.make10", "sub.le9"] }, minutes: 10, names: ["햇살", "파도", "구름", "바람"] }); d.fakeJoin(7); return a.id || a; });

  const s = await ctx.newPage();
  const cap = (x) => s.evaluate((x) => window.__cap(x), x);
  await s.goto(`${B}/preview/?as=student&c=${id}`); await sleep(1500);
  await s.evaluate(() => window.__card("섬피스 바다모험", ["게임 방법", "정답을 모아 안개 바다를 걷고, 섬을 차지해요"])); await sleep(4500);
  await s.evaluate(() => window.__card(null));
  await cap("학생 초대 QR로 들어오면|우리 모둠이 정해지고, 선생님이 시작하기를 기다려요"); await sleep(4000);

  // 선생님이 경기 시작
  await t.goto(`${B}/preview/?m=${id}`); await sleep(1200);
  await t.click('button:has-text("경기 시작")'); await sleep(400);
  const ok = t.locator('.ss-modal button:has-text("시작"), dialog button:has-text("시작")'); if (await ok.count()) await ok.last().click();
  await sleep(2500);
  await s.bringToFront();

  const db = () => s.evaluate(() => JSON.parse(localStorage.getItem("isl-demo-v1")));
  const myQ = async () => { const d = await db(); const m = d.matches.find((x) => x.status === "running"); const p = d.players.find((x) => x.match_id === m.id && x.student_id === "stu-1"); return p.q; };
  async function tapCell(pred) {
    const pt = await s.evaluate((src) => {
      const pred = eval(src);
      const d = JSON.parse(localStorage.getItem("isl-demo-v1")); const m = d.matches.find((x) => x.status === "running");
      const tiles = d.tiles.filter((x) => x.match_id === m.id);
      const cells = [...document.querySelectorAll('.isl-stu__map .isl-cell[tabindex="0"]')];
      const vw = document.querySelector(".isl-stu__map").getBoundingClientRect();
      const ok = cells.map((c) => ({ c, i: +c.dataset.i, label: c.getAttribute("aria-label"), r: c.getBoundingClientRect() }))
        .filter((o) => o.r.width > 10 && o.r.left > vw.left + 30 && o.r.right < vw.right - 30 && o.r.top > vw.top + 30 && o.r.bottom < vw.bottom - 30)
        .filter((o) => pred(o, m.map, tiles[o.i]));
      if (!ok.length) return null;
      ok.sort((a, b) => (a.r.top - b.r.top));
      const o = ok[Math.floor(ok.length / 2)];
      o.c.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      return { x: o.r.left + o.r.width / 2, y: o.r.top + o.r.height * 0.45, label: o.label };
    }, pred.toString());
    if (pt) await s.evaluate(({ x, y }) => window.__tap(x, y), pt);
    return pt;
  }
  const typeAns = async (v) => { for (const ch of String(v)) { await s.keyboard.press(ch); await sleep(260); } await sleep(250); await s.keyboard.press("Enter"); };
  async function solve(n, gap = 1100) { for (let k = 0; k < n; k++) { const q = await myQ(); await sleep(700); await typeAns(q.a); await sleep(gap); } }
  const need = () => s.evaluate(() => { const m = (document.querySelector(".isl-stu__panel .isl-stu__tip")?.textContent || "").match(/(\d+) \/ (\d+)/); return m ? +m[2] - +m[1] : 0; });

  await cap("① 점선 칸을 눌러|갈 곳을 골라요. 처음엔 우리 항구 둘레만 보여요"); await sleep(3500);
  let p = await tapCell((o) => o.label === "안개"); await sleep(1800);
  await cap("② 문제를 맞히면 정답이 쌓여요|안개 칸은 정답 2개면 걷혀요"); await sleep(1500);
  await solve(await need() || 2); await sleep(1200);
  p = await tapCell((o) => o.label === "안개"); await sleep(1000); await solve(await need() || 2); await sleep(800);

  await cap("③ 바다 칸은 정답 1개로|항로를 그어요 (소용돌이는 4개)"); await sleep(2500);
  for (let k = 0; k < 2; k++) { p = await tapCell((o) => o.label === "바다 도전"); if (!p) break; await sleep(1000); await solve(await need() || 1); await sleep(600); }

  await cap("④ 섬에 닿으면 정답을 모아 깃발을 꽂아요|깃발을 꽂은 칸이 우리 땅이 돼요"); await sleep(2500);
  p = await tapCell((o, map, tl) => o.label.endsWith("도전") && !["안개", "바다 도전", "소용돌이 도전"].includes(o.label) && tl.o < 0 && map.h[o.i] <= 1);
  if (!p) { for (let k = 0; k < 3 && !p; k++) { const f = await tapCell((o) => o.label === "안개" || o.label === "바다 도전"); if (f) { await sleep(800); await solve(await need() || 1); } p = await tapCell((o, map, tl) => o.label.endsWith("도전") && !["안개", "바다 도전", "소용돌이 도전"].includes(o.label) && tl.o < 0); } }
  await sleep(1500); await solve(await need() || 3, 900); await sleep(1500);

  await cap("⑤ 우리 땅을 또 누르면 깃발이 높아져요(3배까지)|깃발이 높을수록 빼앗기 어려워요"); await sleep(1500);
  if (p) { await s.evaluate(({ x, y }) => window.__tap(x, y), p); await s.evaluate((i) => 0, 0); await tapCell((o, map, tl) => tl.o >= 0 && o.label.endsWith("도전") && !o.label.startsWith("안개") && !o.label.startsWith("바다")); await sleep(1500); await solve(1); }
  await sleep(1800);

  await cap("⑥ 다른 모둠 땅도 빼앗을 수 있어요|그 땅의 깃발 높이만큼 정답을 모아요. 빼앗긴 땅은 30초 동안 보호돼요"); await sleep(6000);

  await cap("⑦ 틀리면 정답을 보여 주고 잠깐 쉬어요|대충 빨리 찍을수록 더 오래 쉬어요. 차근차근 정확하게!"); await sleep(1200);
  await tapCell((o) => o.label === "안개" || o.label === "바다 도전"); await sleep(1500);
  { const q = await myQ(); await typeAns(Number(q.a) + 1); } await sleep(5500);

  await s.evaluate(() => window.__demo.fakeBag({ scope: 1, step: 1, double: 1 })); await sleep(2500);
  await cap("⑧ 유리병 편지 칸에 항로를 그으면 아이템!|망원경 · 한 칸 더 · 정답 2배 — 우리 모둠 모두가 함께 써요"); await sleep(6500);
  await cap(""); 

  // 선생님 큰 화면: 순위
  await t.bringToFront(); await s.close();
  await t.evaluate(() => window.__cap("⑨ 점수 = 우리 땅 높이의 합|섬 하나를 통째로 가지면 그 섬 점수는 2배!")); await sleep(6500);
  await t.evaluate(() => window.__cap("")); 
  await t.evaluate(() => window.__card("준비됐나요?", ["바다로 출발!", "정답을 모아 우리 모둠의 섬을 넓혀 보세요"])); await sleep(4000);
  const vs = await t.video().path(); const vstu = null;
  await ctx.close(); await b.close();
  console.log("teacher video", vs);
})();
