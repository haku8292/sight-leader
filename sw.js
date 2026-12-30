// 초견 트레이너: 이미지·소리·글꼴만 폰에 저장한다. 앱 코드(html/js)는 건드리지 않아서 새 버전이 바로 반영된다.
const CACHE = 'sr-assets-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
function kind(url) {
  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (/\/samples\/[^/]+\.mp3$/.test(p)) return 'cache-first'; // 바뀌지 않는 소리 파일
    if (/\/(faces|evo|paper|intro|anim)\/[^/]+\.webp$/.test(p)) return 'swr';
    if (/\/kw\/[^/]+\.js$/.test(p)) return 'swr';
    if (/\/rec\/(tf\.min\.js|bp\.js|model\.json|group1-shard1of1\.bin)$/.test(p)) return 'cache-first'; // 마이크 채점 엔진(바뀌지 않음)
    return null;
  }
  if (url.hostname === 'fonts.gstatic.com') return 'cache-first';
  if (url.hostname === 'fonts.googleapis.com') return 'swr';
  return null;
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const k = kind(url);
  if (!k) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req);
    const net = () => fetch(req).then(r => { if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone()); return r; });
    if (hit) { if (k === 'swr') net().catch(() => {}); return hit; }
    return net();
  }));
});
