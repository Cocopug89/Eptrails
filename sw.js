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
const VERSION = 'eph-shell-next-2026-12-10r';// 10 Dec 2026, r: the two coming-soon trails (D and H) off Home, placeholders left out of the build by default (Jason); q: trail C's kids' vent line no longer says 1911; p: the same as o (o's shell locked mid-round); o: trail C after Perry Beor's documents (the 1925 MWSS&DD volume, his East Perth talk): sewers open January 1912, the drain taken over June 1916, the 1854 drain at the Cove, the second siphon from Premier Street; his pictures on stops 1, 5 and 6 (Jason: Perry sending them means we can use them); n: the same as m (m's shell locked mid-round); m: St Mary's off trail E's walk, to be a vista on E and G (Jason, after the Fireman Jack booklet); its kids' task kept as kids-only stop 112; E's safety lines from the new route. Before: 10 Dec 2026, l (k rebuilt): the stars board's tiles open their stop (Jason, 9 Dec). Before: 10 Dec 2026, j (i with PACKS.a updated, 21 files): Jason's 9 Dec walk photos on trail A's six drawing-only kids' stops (ducks, hut, playground, Goderich verge, gums, orphanage); h: trail A fully checked (Jason): every draft line, "from the map" and "not yet walked" note gone from trail A; g: welcome logos 42 to 76 units (two logos now); f (e rebuilt, logo as WebP): festival branding per the Heritage Perth Handbook (logo, name in full), placeholder logo boxes gone, partners in About > Credits > Acknowledgements (Jason); d: the transcript fold is a bordered "Read the transcript" row with a chevron (Jason could not see it); c: voice credit reads "Narrated by Jason Bo, EPCG Secretary", no AI voice line (Jason); b: trail A voice notes re-paused, splices only in the voice's own gaps with 10 ms fades (Jason heard abrupt stops); a: trail A walk voice notes, eight stops in the Jason Bo ElevenLabs clone, re-paused and at -16 LUFS; two fact fixes in the walk text (Jason). 9 Dec 2026, zz: the same as zy (the blurb reworded so it names no kids answer); zy: trail A's walk texts, kids' stories and blurb rewritten as stories, humanizer pass (Jason); zx: the old ABC studios are not homes (Jason): his photo replaces the drawing on both versions; zw: the same as zv (link button style); zv: a walk-complete page with the pit stop as its main button, and the pit stop on the hunt's finish (Jason); zu: the same as zt (safety lines, the last stop's closing line; zt's shell locked); zt: trail A finishes at its last stop, not the WACA (no end hub, no finish leg; Jason); zs: trail A renamed Clay and gold (Jason); zr: the same as zq (safety line, anchor words); zq: 51 Goderich Street (stop 4) joins trail A's walk, which now goes along Goderich Street (Jason); zp: stop 3, the street of roofs on Goderich Street, off the hunt (Jason: three stops on one stretch of houses); zo: the vista tab shows only on a walk leg that passes a vista, not on every map screen (Jason: overcrowding); zn: the same as zm (pack order, smaller images; zm's shell locked); zm: the Anglican Girls' Orphanage, 108 Adelaide Terrace, back on trail A for both the hunt (stop 107) and the walk (stop 24), at Jason's word, reversing 22 Sep; zl: the same as zk (safety line wording; zk's shell locked); zk: trail A's walk crosses Adelaide Terrace at Hill Street to stand at the ABC's doors and crosses back at Bennett Street; the kids stay on the north footpath (Jason); zj: trail A's last tree stop asks about the spotted gums outside 150 Adelaide Terrace (Jason, on site); zi: the same as zh (zh's shell locked mid-round; trail A's blurb names the ABC, not the pumping station); zh: trail A's walk drops the pumping station (a big detour, Jason) and goes on from the ABC along Adelaide Terrace; zg: trail A stop 10's picture is Jason's photo of the front steps, 3 then 5 (the bonus counts 8), not the survey's; zf: the same as ze (pack order); ze: the same as zd (zd's shell locked mid-round); zd: the old ABC studios, 187 Adelaide Terrace, replace the spotted gums on trail A's hunt and join the walk as stop 23 (Jason, on site); zc: the Hay and Hill tram pole is a vista with the 1936 SLWA aerial (BA575/370), not a stop on the way (Jason); zb: the same as za (za's shell locked by the version-format refusal); za: the hunt looks at Hills' Residence from the Hay Street footpath, no turn in to the fenced house (Jason, on site); z: the same as y (y's shell locked mid-round); y: trail A's walk stops at the tram pole on the Hay and Hill corner on the way to Industry House, which no longer asks you to look back up at it (Jason, on site); x: trail A stop 5's picture is the house that carries 49 today (Jason's photo, upper storey), not the survey's gabled building; w: trail A stop 5 asks the star in the tiled path and the arrow through the garden's armillary sphere, not the gable and chimney pots (Jason, on site); v: the same as u (u's shell locked mid-round); u: trail A stop 3's bonus asks what 65's front wall is built from, not the brick bond painted over on its front (Jason, on site); t: the same as s, the paws' point moved east on the verge (s's shell locked mid-round); s: trail A's 2.4 is the kangaroo paws on the Goderich Street verge, filling Plain Street to 51 Goderich (Jason, on site); r: the same as q (q's shell locked mid-round); q: the same as p (p's shell locked mid-round); p: trail A's hut stop pinned where it stands, north of Peter Pan between the footbridges (Jason, from the gardens' map sign); the Goderich Street jacarandas replaced by the shade sails at the Rod Evans playground (Jason, on site); the hunt's Queens Gardens order Peter Pan, clay pit, hut, ducks (no doubling back off the peninsula); Reset all trails on About (Jason); o: the same as n (n's shell locked mid-round); n: the ducks stop's bonus is the memorial bench by the pond (Jason, on site); m: trail A's 2.2 is the hut with the old heritage trail sign, not the camphor tree, and the walk text points to the sign (Jason, on site); l: trail A's 2.1 is the Queens Gardens ducks, not the cork oak (Jason, on site); k: the two map tabs at one height; j: both drawer tabs sit in the map's bottom corners, not over the text (Jason); i: vistas open in a drawer from the right (a tab on the right edge and the vista dots), not a map popup (Jason); h: the opening screen back on Petrol (Jason); g: the same as f with the tints as token mixes (f's shell locked mid-round); f: the whole app in Warm paper (cream ground, cards, Stone rules, Ink for Grey, Gold for Lime, the map warmed; Jason: "the current app is very hard on the eyes"); e: trail C rewritten after the drain research (six stops' walk text, new titles, sources) and the first two vista points, old State Library photos in Petrol dots always shown; d: the same as c (c's shell locked mid-round); c: the points-of-interest layer, an eye button on every map toggles grey dots for East Perth's heritage places (preview: names only, from Working files/poi/poi.yaml); b: the same as a (a's shell locked mid-round); a: Engineers Australia's logo box off the welcome, thanked in Credits instead (Perry Beor's advice); 27 Nov 2026 and before: 22 Nov 2026, f: the reward for a right answer (Jason: "doesnt feel rewarding ... the transition into the image is sudden"): the button teal with a tick, confetti, a gold star flying to the stop's star, the duck cheering, the photo growing and unblurring, then gliding into its solved place (a view transition) with "You found it" bouncing in; none of it under reduced motion; e (deployed): a type hierarchy (Jason: "everythign is loud and bold"): the title and the one main button loud, labels and rows 600 in sentence case, supporting and body text 400; d (deployed): less chrome on a walk stop (Jason: "all 3"): the stop's name, place and Stand here above the photo; the top bar floats over the map as round buttons until the stop covers it; the map shorter (33vh, 25vh on short phones), no zoom buttons on it; the Quick navigation tab low on the left; c (deployed): the drawer is Quick navigation (Jason: "Frame it as quick navigation"); the kids' grown-ups sheet no longer ends in a link out to the walk version (Jason: "the flow leads out of the kids side into the adults side once you read to the end - that shouldn't be there"); b (deployed): the stop rail off the bottom (Jason: "I don't think we need both bottom bars right - have the new thing as a left side pop out to check your progress"): a tab on the left edge ("3/6") opens a progress drawer from the left, every stop down the side with the metres between; a (deployed): walk mode (from the City's Perth Trails app): a walk stop's map held at the top with the stop scrolling over it as a sheet, the stop rail above the bar (every stop, the metres between, the one you are at in the trail's colour) on walk stops and walk screens, and Share on the walk overview and each walk stop; 10 Nov 2026, q: under Kids, trail F's Start is greyed, disabled and reads "Grown-ups only" (p, not deployed, read "Start"); o (deployed): choosing Kids or Grown-ups no longer jumps Home's carousel (it went to G on a first open: car.quiet); n (deployed): the logo boxes back (Jason: "i didnt mean to remove all the icons - i meant just remove engineer australia from the presented by in writing"); the written line stays EPCG alone; m (deployed, logos wrongly removed): the same as l, rebuilt after a test overwrote trails-data.js (check_next's refusal case, now fenced off); l (not deployed): the welcome presented by EPCG alone (Jason): no other presenter, partner or sponsor; k (deployed): the partner row stays on one line with four (the placeholder boxes share the width, names wrap inside), so the welcome fits again; j (not deployed): the National Trust of WA on the welcome screen's partner row, a placeholder until it agrees in writing; i (deployed): trail F's lost-ground stop tells the Chinese ground (the 2020 dig, 34 people, the queues, the Karrakatta memorial and ceremony, the Chung Wah Association); the Chinese memorial at the Wesleyan stop; h (not deployed): trail F's stops placed at the Trust's blue signs (the Wesleyan stop to the Plain and Wickham gate, the Hardey brothers its case; the Catholic stop at the Wittenoom Street sign), and an eighth stop, the ground under the tennis courts on Plain Street; g (not deployed): the pair of Trust signs is at Plain and Wickham Streets (Jason's correction), named at the Jewish Reserve stop, not the Congregational corner; f (not deployed): trail F ends at the gate, its finish leg 231 m to the Main Roads Yellow CAT stop (not the WACA end); the Trust's fence QR signs named at stops 1, 2, 3 and the gate; e (not deployed): trail F as a loop of the fence from the Nile Street CAT stop to the gate (seven stops, Waterloo Crescent's Church of England ground first), Graeme McCullagh's stories (Cemetery Road, the 1958 tennis courts, Karrakatta); d (not deployed): F's Home tile is the gates (756 px; the headstones photo, under 600 px, moved to stop 6); c (deployed): b's fixes from the suites (F's card says "Grown-ups only" under Kids; a one-way trail is not offered backwards from its far end; stop 3's photo dropped, a home in frame); b: the same as a (a's shell locked mid-round by a version mismatch); a: trail F, the cemetery fence walk (grown-ups only, a booking link at the gate stop); 5 Nov 2026, j: the same as i, with the kids' walk screen's "+N" row drawn only when it holds a step (i drew "+0"); i (deployed): one button carries the walker, grown-ups' and kids': "Walk to" the next stop opens a walk screen (the leg's map and steps), "I'm here" opens the stop, the Directions item and the kids' Next stop row gone; h: Home's trail photos grey until Kids or Grown-ups is chosen, a tap on a grey card pulses the toggle; g: the same as f, with Home kept hidden under the welcome (deployed); f (built, checked, not deployed: its shell locked mid-round): Home on one static screen, every carousel card one height (the photo takes the slack, the words in fixed rows), trail G stop 1 "in the CBD"; e: the leg map's credit folded, the Written directions row styled (d deployed); d: the fix round (safety lines from the corrected crossings, the directions sheet graphics first, the second text audit, named paths and final legs in the steps, the stars badge on the Kids toggle, every kids' screen on one static screen, toilet features as icons, short location lines); c: the map credit button drawn once (b deployed, its "i" tiled); b: each trail's landing page (map, description, chips), turn-by-turn directions with the leg's map, the UI text audit; a (built, checked, not deployed): the UX redesign (the review's top ten: task first on a kids' stop, the bottom bar, one sheet component, Home's icon toggle and compact cards, swipe between stops, the walk overview's map hero, the kids' start on one small screen, About on one screen, the top app bar, toasts and 44 px targets; Lucide icons inline). Earlier, 4 Nov 2026 and before. Phase 5b: trail C a loop (e); the welcome, Home as tiles, maps on trail and hub pages (f); walk texts rewritten as stories (g); anchors, photos and the design pass (4 Nov, a); trail B as a sports trail and the review fixes (4 Nov, b; c: a look-for line's capital); d: trail B's reclaimed land and Trinity Oval, trail D in full with its time up front, Who's walking on Home, trail F; e (not deployed), f and g: trails E and G, trail H, the pit stop (g: two look-for lines, the sheet names the stop's place; h: the proposed sports hub at trail B's Lake Vasto stop, not deployed; i: the Carlton's 1927, the pit stop steps aside from controls; j: one kids' level with stars, the letter ducks out of the shell, the welcome on Petrol with the reverse mark, additional reading, directions in Maps, not deployed; k: the same with the welcome's logo row, star sizes and the test panel out of main; l: no backtracking, every route rerouted and checked, McLean Lane on trail E; m: the duck intro, its art in the shell, not deployed; n: the same with shaped easing on two fades; o: a Petrol first paint, no version picker on the trail pages, the offline note where a trail opens, not deployed (a syntax slip); p: the same, fixed; q: kids' hunts at trail A's pace, B, C and E hunts, look-only stops with drawings, not deployed (its shell locked mid-round); r: the same, finished, not deployed; s: trail E's walkway stop answerable, so its hunt can be finished, not deployed; t: the same, and the welcome fits one screen with the sponsors on the Petrol and the presenters on lines of their own; u: Home leads with the trails as a carousel that wraps at both ends, no hero, 4:3 card photos; the install button on the welcome; kids' stop names that gave answers away renamed, not deployed (its shell locked mid-round); v: the same, finished, not deployed (its shell locked by a rebuild for the toilet data); w: the same, built once and deployed; x: the iPhone how-to's second drawing, its label clear of the plus icon; y: the five queued changes: no hub cards or pages, a start line with transport and parking, both versions' times on Home's cards, the install download with voice notes and range responses from AUDIO, no audio on kids' stops, trail G from Trinity and in reverse, not deployed (its shell locked mid-round); z: the same, finished, built once and deployed)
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
