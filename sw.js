// 바디로그 (BodyLog) 오프라인 캐시 (세이비스, 2026-12-17)
// http(s)로 열었을 때만 동작해. 파일을 직접(file://) 열면 서비스 워커가 등록되지 않지만,
// 앱이 단일 HTML이라 그 경우에도 인터넷 없이 그대로 쓸 수 있어.
const CACHE = "saybis-selfcare-v2";
const ASSETS = ["./", "./index.html", "./native-bridge.js", "./manifest.webmanifest", "./icon.svg", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  // 네트워크 먼저, 안 되면 캐시 (새 버전을 받으면 캐시도 갱신)
  e.respondWith(
    fetch(e.request).then((res) => {
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match("./index.html")))
  );
});
