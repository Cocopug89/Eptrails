// East Perth Trails service worker (the modular build, app-next/; Phase 2, 3 Nov 2026).
// Precaches the shell (at most 2.3 MB, check.py --target next) and trail A's stop pictures, so the live hunt's promise
// holds: after one visit trail A plays with no signal. Every other trail's pictures are stored by the app, in a cache of
// that trail's own, the first time the trail is opened (build brief section 5).
// Map data comes from OpenFreeMap (vector tiles, fonts, sprites, the style). Tiles inside BOX are cached as they are
// viewed, never prefetched; the style and tile index are network first so a new tile set is picked up.
// Voice notes (/audio/). ADAPTED 4 Nov 2026 (Jason: "Electing to download the app into your phone should also come with all
// the audio"): the app's install download and Save everything store the walk's voice notes, whole, in AUDIO (they are the
// only writers; this worker never stores one). A request for one is answered from AUDIO when it is there, as a range
// response (206, Content-Range) when asked for a range, which iOS Safari needs to play audio; a voice note not stored goes to
// the network untouched, Range header and all, so it still streams. AUDIO is not tied to VERSION, so a new version does not
// make the phone download every voice note again; the app replaces one whose content hash has changed.
// "Save everything for offline" (app.js saveEverything, Phase 3a) writes into the same caches this worker reads: the
// shell, each trail's pack and TILES. It stores every tile in BOX at the SAVE_Z zooms; build_trails.py reads SHELL, BOX,
// TILES and SAVE_Z from this file into trails-data.js, so the app and the worker never disagree.
// Bump VERSION whenever any file in SHELL or PACKS changes; check.py fails if it has not moved.
const VERSION = 'eph-shell-next-2026-12-23c';// 23 Dec 2026, a: trail B from Jason's site walk (a loop from the WACA, new stops and photos)
// 19 Dec 2026, b: app.js dockTabs holds the two drawer tabs instead of looking them up (route() stopped there between trails). a: trail F's Home tile (assets/home/tile-f.webp) added to SHELL; it was missing, so Home showed no trail F photo offline (found by the browser check).
// 11 Dec 2026, n: Wellington St warehouses vista withdrawn (photo is the Pier St end, off every route).
const V = VERSION.slice('eph-shell-'.length); // trail caches are eph-trail-<id>-<V>, the same names app.js uses
const AUDIO = 'eph-audio-v1'; // the voice notes the app stores (build_trails.py AUDIO_CACHE; check.py compares them). Not cleared on a new version
const TILES = 'eph-tiles-v4'; // v4: tiles at the zooms OpenFreeMap serves (v3 only took z15 to z19, and it serves z0 to z14)
const TILE_CAP = 1500;
// OpenFreeMap's vector tiles stop at z14 and MapLibre over-zooms them, so z12 to z14 are the tiles actually fetched here.
// The live hunt's worker (app/sw.js) only cached z15 to z19, which is why it never stored a tile; fixed here.
const TILE_Z = [12, 19];
const SAVE_Z = [12, 14]; // the zooms "Save everything" stores: every zoom OpenFreeMap serves inside TILE_Z
// Every hub, stop and route point of every trail, plus a margin (check.py --target next proves it covers them all).
const BOX = { s: -31.9645, n: -31.9480, w: 115.8600, e: 115.8860 };
const SHELL = [
  './',
  'index.html',
  'app.js',
  'boot.js',
  'trails-data.js',
  'manifest.webmanifest',
  'privacy.html',
  'fonts/montserrat-400.woff2',
  'fonts/montserrat-600.woff2',
  'fonts/montserrat-700.woff2',
  'fonts/montserrat-900.woff2',
  'fonts/brushup.woff2',
  'assets/epcg-mark.png',
  'assets/duck-wave.webp',
  'assets/duck-point.webp',
  'assets/duck-look.webp',
  'assets/duck-cheer.webp',
  'assets/duck-puzzled.webp',
  'assets/duck-medal.webp',
  'assets/gecko.webp',
  'assets/icon-192.png',
  'assets/favicon-32.png',
  'assets/apple-touch-icon.png',
  'assets/home/tile-a.webp',
  'assets/home/tile-b.webp',
  'assets/home/tile-c.webp',
  'assets/home/tile-d.webp',
  'assets/home/tile-e.webp',
  'assets/home/tile-f.webp',
  'assets/home/tile-g.webp',
  'assets/kinds/artwork.svg',
  'assets/kinds/bridge.svg',
  'assets/kinds/building.svg',
  'assets/kinds/park.svg',
  'assets/kinds/pole.svg',
  'assets/kinds/seat.svg',
  'assets/kinds/sign.svg',
  'assets/kinds/statue.svg',
  'assets/kinds/water.svg',
  // the duck intro (4 Nov 2026): the paper-roll set, 24 files, about 394 KB (the reverse mark left the shell: the logos now
  // sit on the cream parchment, where the positive mark above is the right cut)
  'assets/intro/duck-fly-scroll-1-up.webp',
  'assets/intro/duck-fly-scroll-2-level.webp',
  'assets/intro/duck-fly-scroll-3-down.webp',
  'assets/intro/duck-release-1-up.webp',
  'assets/intro/duck-release-2-level.webp',
  'assets/intro/duck-release-3-down.webp',
  'assets/intro/duck-tada-a-wings-up.webp',
  'assets/intro/duck-tada-b-wings-level.webp',
  'assets/intro/scroll-fall-1.webp',
  'assets/intro/scroll-fall-2.webp',
  'assets/intro/scroll-fall-3.webp',
  'assets/intro/scroll-fall-4.webp',
  'assets/intro/dust-1.webp',
  'assets/intro/dust-2.webp',
  'assets/intro/dust-3.webp',
  'assets/intro/dust-4.webp',
  'assets/intro/sparkle-1.webp',
  'assets/intro/sparkle-2.webp',
  'assets/intro/sparkle-3.webp',
  'assets/intro/sparkle-4.webp',
  'assets/intro/parchment-roll-top.webp',
  'assets/intro/parchment-roll-bottom.webp',
  'assets/intro/parchment-surface.webp',
  'assets/intro/parchment-surface-tile.webp',
  'map-style.js',
  'vendor/maplibre/maplibre-gl.js',
  'vendor/maplibre/maplibre-gl.css'
];
// Trail image packs precached on install. Only trail A: the others are stored when first opened. check.py proves this
// list is exactly trail A's `images` in trails-data.js.
const PACKS = { a: ['assets/stop-01.webp', 'assets/stop-01d.webp', 'assets/stop-02.webp', 'assets/a/stop-102.webp', 'assets/a/stop-101.webp', 'assets/a/stop-103.webp', 'assets/a/stop-106.webp', 'assets/stop-04.webp', 'assets/stop-05.webp', 'assets/stop-06.webp', 'assets/stop-07.webp', 'assets/stop-08.webp', 'assets/stop-08d.webp', 'assets/stop-09.webp', 'assets/a/stop-23.webp', 'assets/a/stop-22.webp', 'assets/stop-10.webp', 'assets/a/stop-105.webp', 'assets/stop-13.webp', 'assets/a/stop-24.webp', 'assets/stop-11.webp'] };

const fresh = (u) => new Request(u, { cache: 'reload' }); // bypass the browser's HTTP cache, so a new worker never stores a stale copy
self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(VERSION).then((c) => c.addAll(SHELL.map(fresh))),
    ...Object.entries(PACKS).map(([id, list]) => caches.open(`eph-trail-${id}-${V}`).then((c) => c.addAll(list.map(fresh)))),
  ]).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  const stale = (k) => (k.startsWith('eph-shell-') && k !== VERSION) || (k.startsWith('eph-tiles-') && k !== TILES)
    || (k.startsWith('eph-trail-') && !k.endsWith(`-${V}`));
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter(stale).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function tileInBox(url) {
  const m = url.pathname.match(/\/(\d+)\/(\d+)\/(\d+)\.pbf$/);
  if (!m) return false;
  const z = +m[1], x = +m[2], y = +m[3];
  if (z < TILE_Z[0] || z > TILE_Z[1]) return false;
  const lon = ((x + 0.5) / 2 ** z) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * (y + 0.5)) / 2 ** z;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  const pad = 360 / 2 ** z; // one tile of slack at the edge
  return lat >= BOX.s - pad && lat <= BOX.n + pad && lon >= BOX.w - pad && lon <= BOX.e + pad;
}
let puts = 0;
// Map files never change under one URL, so a stored copy matches whatever headers asked for it (ignoreVary): a tile
// stored by "Save everything" from the page answers MapLibre's own request for it offline.
const ANY = { ignoreVary: true };
async function tile(req) {
  const c = await caches.open(TILES);
  const hit = await c.match(req, ANY);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { // tiles are requested with CORS, so a blocked or failed tile is visible here and never cached
    await c.put(req, res.clone());
    if (++puts % 25 === 0) { // trim the oldest tiles now and then, not on every put (keys() walks the whole cache)
      const keys = await c.keys();
      for (const k of keys.filter((k) => /\.pbf$/.test(k.url) && !/\/fonts\//.test(k.url)).slice(0, Math.max(0, keys.length - TILE_CAP))) await c.delete(k);
    }
  }
  return res;
}

// A stored voice note, whole or the range asked for (bytes=a-b, bytes=a-, bytes=-n). Not stored: the network, as asked.
async function voiceNote(req) {
  const c = await caches.open(AUDIO);
  const hit = await c.match(req, { ignoreSearch: true, ignoreVary: true });
  if (!hit) return fetch(req);
  const range = req.headers.get('range');
  const type = hit.headers.get('Content-Type') || 'audio/mpeg';
  const buf = await hit.arrayBuffer(), size = buf.byteLength;
  if (!range) return new Response(buf, { status: 200, headers: { 'Content-Type': type, 'Content-Length': String(size), 'Accept-Ranges': 'bytes' } });
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  let start = 0, end = size - 1;
  if (m && m[1] === '' && m[2] !== '') start = Math.max(0, size - Number(m[2]));
  else if (m) { start = Number(m[1]); if (m[2] !== '') end = Math.min(Number(m[2]), size - 1); }
  if (!m || start >= size || start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  return new Response(buf.slice(start, end + 1), { status: 206, statusText: 'Partial Content', headers: { 'Content-Type': type,
    'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes' } });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.hostname === 'tiles.openfreemap.org') {
    if (/\.pbf$/.test(url.pathname) && /\/\d+\/\d+\/\d+\.pbf$/.test(url.pathname) && !/\/fonts\//.test(url.pathname)) {
      if (tileInBox(url)) e.respondWith(tile(req).catch(() => caches.match(req, ANY).then((r) => r || Response.error())));
      return;
    }
    if (/\/(fonts|sprites)\//.test(url.pathname)) { e.respondWith(tile(req).catch(() => caches.match(req, ANY).then((r) => r || Response.error()))); return; }
    // the style and the tile index: network first, cached copy offline
    e.respondWith(fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(TILES).then((k) => k.put(req, c)); } return res; })
      .catch(() => caches.match(req, ANY).then((r) => r || Response.error())));
    return;
  }
  if (url.origin !== location.origin) return;
  if (/\/audio\//.test(url.pathname)) { e.respondWith(voiceNote(req).catch(() => fetch(req))); return; } // voice notes: from AUDIO with ranges, else the network
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone(); caches.open(VERSION).then((c) => c.put('index.html', copy)); return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
    return;
  }
  // Code and data are network first, so a redeploy can never pair a new page with an old script
  // (22 Sep 2026: a phone kept the old app.js from cache under the new page and the start buttons died).
  // The map library is the exception: 1 MB, precached, and it only ever changes with a VERSION bump, which is a new cache.
  // Fonts and images are cache first, from whichever cache holds them (the shell or a trail's pack).
  // Everything falls back to the cache offline.
  if (!/\/vendor\//.test(url.pathname) && /\.(js|html|webmanifest|json|txt)$/.test(url.pathname)) {
    e.respondWith(fetch(req, { cache: 'no-cache' }).then((res) => { // revalidate: never the browser's stale copy
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || Response.error())));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req)));
});
