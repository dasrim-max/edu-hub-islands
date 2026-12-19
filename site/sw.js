// 섬피스 바다모험 서비스 워커(웹앱 설치용). 범위: /islands/
// 화면 파일(HTML·CSS·JS·그림·글꼴)만 저장해 아이콘으로 빨리 열고, 인터넷이 잠깐 끊겨도 체험판(이 기기에서 하는 차례 경기) 화면이 뜨게 해요.
// 늘 인터넷에서 먼저 새로 받고(최신 유지), 3초 넘게 걸리거나 안 되면 저장본을 써요.
// 서버(Supabase) 요청·학생 정보는 다루지 않아요: 같은 사이트의 /islands/·/shared/ 파일만.
const CACHE = "isl-v38";
const SHELL = [
  "/islands/", "/islands/index.html", "/islands/manifest.webmanifest",
  "/islands/css/islands.css", "/islands/css/islands-art.css",
  "/islands/img/art.svg", "/islands/img/hero-map.webp", "/islands/img/icon-192.png",
  ...["coin", "land", "trophy", "round"].map((f) => `/islands/img/ico-${f}.svg`),
  ...["tex-grass", "tex-sea", "tex-route", "tex-deep", "tex-shallow", "tex-sand", "tex-cliff", "prop-pine", "prop-home", "prop-roundtree", "prop-fruit", "prop-palm", "prop-flowers",
    "prop-rock", "prop-bush", "prop-cloud", "prop-storm", "prop-wave", "prop-sparkle", "prop-fish", "prop-vortex", "prop-bottle", "prop-sign"]
    .map((f) => `/islands/img/map/${f}.webp`),
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `/islands/img/pirates/${n}.webp`),
  ...["main", "common", "turn", "turn-core", "items", "howto", "watch", "codes", "board", "rules", "practice", "practice-core", "pirates", "group", "group-core"].map((f) => `/islands/js/${f}.js`),
  "/shared/ui/js/theme.js", "/shared/ui/js/ui.js",
  ...["tokens", "components", "fonts", "skin-apple", "app-styles", "app-window"].map((f) => `/shared/ui/css/${f}.css`),
  ...["app", "config", "dialog", "local", "pick", "ui", "util", "design", "poll", "teams", "relay", "install", "quota", "quiz", "quiz-text", "quiz-kinds", "quiz-kinds-34", "quiz-kinds-56", "quiz-kinds-fd", "quiz-kinds-mc", "quiz-kinds-geo", "quiz-kinds-box", "quiz-kinds-word", "quiz-figure", "quiz-curriculum", "quiz-curriculum-2", "quiz-curriculum-mc", "quiz-picker", "quiz-answer"].map((f) => `/shared/${f}.js`),
];
const mine = (url) => {
  const u = new URL(url);
  return u.origin === self.location.origin && (u.pathname.startsWith("/islands/") || u.pathname.startsWith("/shared/"));
};

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: "reload" })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("isl-") && k !== CACHE).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

/** 인터넷 먼저(3초 넘게 걸리면 저장본), 받으면 저장본도 새로 */
async function networkFirst(req) {
  const c = await caches.open(CACHE);
  const net = fetch(req).then((res) => { if (res.ok && res.type === "basic") c.put(req, res.clone()).catch(() => {}); return res; });
  const timeout = new Promise((ok) => setTimeout(ok, 3000));
  try {
    const res = await Promise.race([net, timeout]);
    if (res) return res;
  } catch { /* 인터넷 안 됨 */ }
  const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === "navigate" ? await c.match("/islands/") : null);
  return hit || net;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || !mine(req.url) || new URL(req.url).pathname.startsWith("/islands/media/")) return;   // 영상은 저장하지 않아요(용량, 이어 받기)
  e.respondWith(networkFirst(req));
});
