// East Perth Trails (the modular build, app-next/; Phase 2 of the build brief of 3 Nov 2026). No network requests are made
// by this file except the map (OpenFreeMap style, tiles, fonts and sprites, loaded by MapLibre only when a map is on
// screen) and the stop pictures of a trail the walker opens, stored for offline. Progress lives only in this phone.
// Answers and stories are locked in trails-data.js (see _build/build_trails.py: each answer is a SHA-256 hash, and the
// stop's story is AES-GCM sealed under a key made from the answer).
// One kids' level, stars not letters (Jason, 4 Nov 2026): each kids' stop has a main task and maybe a bonus question for
// older kids. A star for each, shown on the stop, as a total per trail and as a total across all trails on Home, for
// bragging rights only: no letters, secret words, finish codes, venue card, badge or pin. The prototype's letters, codes
// and saved progress (eph.v1, eph.v2) are not read: this build starts clean under its own key.

const VERSION = 'next-2026-12-23z'; // must match version.txt; check.py compares every copy
// Phase 5 (3 Nov 2026): trails B and C (walk and talk), trail D (the Gecko Art Walk: walk, and the kids' gecko count, a
// kids' version with its own stops and route and no answers), held stops (walk.held), artist credits, real handoffs.
// ept.v1 (4 Nov 2026): {v: 1, cur, who: 'kids' | 'walk', welcome: {id, at}, safety: {trail id: 'start' | stop id},
//   saved: {v, at, tiles}, trails: {id: {kids: {started, stops: {stop id: {done, bonus, hints, bhints, at, story}},
//   geckos, finished, stars}, walk: {seen: {stop id: time first opened}}}}. kids.stars is kept in step on every save.
// 4 Nov 2026 (the queued changes): trails.<id>.rev = {walk, kids}: true when this walker walks a reversible trail (trail G)
//   last stop to first, false when they chose the usual way (then it never switches by itself); and install = {state, at}, the
//   install download's progress (asked once per install: 'asked', 'waiting' for Wi-Fi, 'started', 'done' or 'declined').
const KEY = 'ept.v1';
const TEST = new URLSearchParams(location.search).get('test') === '1';
const $ = (id) => document.getElementById(id);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) n.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) n.append(k.nodeType ? k : document.createTextNode(k));
  return n;
};

// ---------------------------------------------------------------- state ---
function storageWorks() {
  try { localStorage.setItem('__eph', '1'); localStorage.removeItem('__eph'); return true; } catch (e) { return false; }
}
const canStore = storageWorks();
let memory = null; // the whole state, kept here when this browser will not save it
const blankKids = () => ({ started: false, stops: {}, stars: 0 });
const blankAll = () => ({ v: 1, cur: 'a', who: null, trails: {}, safety: {} });
function tidy(all) {
  const out = Object.assign(blankAll(), all);
  if (!out.trails || typeof out.trails !== 'object') out.trails = {};
  if (!out.safety || typeof out.safety !== 'object') out.safety = {};
  return out;
}
function readAll() {
  if (!canStore) return memory || (memory = blankAll());
  if (memory) return memory; // a save failed earlier in this visit: carry on from memory
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { raw = null; }
  if (raw) { try { return tidy(JSON.parse(raw)); } catch (e) { /* unreadable: start clean */ } }
  return blankAll();
}
function writeAll(all) {
  if (!canStore) { memory = all; return false; }
  const text = JSON.stringify(all);
  try {
    localStorage.setItem(KEY, text);
    if (localStorage.getItem(KEY) !== text) throw new Error(`${KEY} did not read back`);
  } catch (e) { memory = all; return false; }
  memory = null;
  return true;
}
const slot = (all, tid) => all.trails[tid] || (all.trails[tid] = { kids: blankKids(), walk: { seen: {} } });
// load() and save() are the hunt's view of the state: one trail's kids slot (the current trail unless named). save() keeps
// the slot's star total in step with its stops.
function load(tid = CUR) { return Object.assign(blankKids(), slot(readAll(), tid).kids); }
function save(s, tid = CUR) { const all = readAll(); s.stars = starsIn(huntOf(trailById(tid)), s); slot(all, tid).kids = s; writeAll(all); }
function setCur(tid) { const all = readAll(); if (all.cur !== tid) { all.cur = tid; writeAll(all); } }
// Who's walking (4 Nov 2026, Jason: "put that on the landing page so you can choose which difficulty before loading into
// the trails"; then the same day, one kids' level: "Who's walking?" is Kids or Grown-ups): ept.v1 who = 'kids' | 'walk',
// chosen on Home. Deep links to a version (#a-kids, #a-walk-3) never read or write it.
// Later the same day (Jason: "the whole point of selecting your preferred hunt at the home screen is so you dont have to
// touch it again within each hunt - i still see the big box of hunt with your kids inside trail A"): a trail opens straight
// into the version chosen on Home, with no picker; one quiet link on the kids' start or the walk overview switches, and
// that link changes the saved choice too. With no choice yet: Kids where the trail has a kids' version, Grown-ups otherwise.
const WHO = ['kids', 'walk'];
const whoNow = () => { const w = readAll().who; return WHO.includes(w) ? w : null; };
function setWho(w) { const all = readAll(); if (WHO.includes(w) && all.who !== w) { all.who = w; writeAll(all); } }
function versionFor(t) { // 'kids' | 'walk' | null (neither version ready yet)
  const want = whoNow() || (t.kids.available ? 'kids' : 'walk');
  if (want === 'kids') return t.kids.available ? 'kids' : (t.walk.available ? 'walk' : null);
  return t.walk.available ? 'walk' : (t.kids.available ? 'kids' : null);
}
let kidsSoon = false; // set by route(): Kids was asked for on a trail with no kids' version, so its walk opens with a note
document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[data-switch]'); if (a && WHO.includes(a.dataset.switch)) setWho(a.dataset.switch); });
// The safety line is shown where a walker first meets a trail: its page or its kids' start, or else the first stop
// opened from a poster QR (Jason, 26 Sep 2026). Recorded per trail: 'start' or the stop id.
const safetySeen = (tid) => readAll().safety[tid];
function markSafety(tid, where) { const all = readAll(); if (all.safety[tid] == null) { all.safety[tid] = where; writeAll(all); } }
function reset() {
  const all = readAll(); const sl = slot(all, CUR); sl.kids = blankKids(); if (sl.rev) delete sl.rev.kids; delete all.safety[CUR]; writeAll(all);
  applyRev();
  location.hash = `${CUR}-kids`;
  render();
}

// ----------------------------------------------------------- the trails ---
let DATA = null;
let dataError = '';
let CUR = 'a', T = null, HUNT = null; // the current trail, and its kids' version (huntOf)
// A trail's stop list never changes once loaded, so the hunt's walking order is computed once.
let ORDERED = [];
const COLOURS = { petrol: '#004F71', blue: '#00A3E0', sky: '#5BC2E7', teal: '#49C5B1', lime: '#CEDC00', gold: '#F2C75C', pink: '#E782A9', lilac: '#CAA2DD' }; // token values; fills and lines only
const trailVars = (t) => `--trail: var(--epcg-${COLOURS[t.colour] ? t.colour : 'petrol'}); --trail-ink: ${!t.colour || t.colour === 'petrol' ? '#fff' : 'var(--epcg-ink)'}`;
const trailById = (id) => (DATA ? DATA.trails.find((t) => t.id === id) : null);
const comingById = (id) => (DATA ? (DATA.coming || []).find((t) => t.id === id) : null);
const hubById = (id) => (DATA ? DATA.hubs.find((h) => h.id === id) : null);
const hubName = (id) => (hubById(id) || {}).name || 'a hub to be named';
async function loadData() {
  try { DATA = (await import(`./trails-data.js?v=${VERSION}`)).TRAILS; } catch (e) { DATA = null; dataError = String(e && e.message || e); }
  if (!DATA) { $('fatal').hidden = false; $('fatal-detail').textContent = dataError.slice(0, 160); return; }
  const cur = readAll().cur;
  useTrail(trailById(cur) ? cur : (DATA.trails[0] || {}).id);
}
// The kids' version of a trail: each stop with its kids block (task, bonus, look_only) lifted to the top.
function huntOf(t) {
  if (!t || !t.kids || !t.kids.available) return null;
  if (t._hunt) return t._hunt;
  if (t.kids.mechanic === 'count') {
    // The gecko count (Phase 5, trail D): no answers. The version walks its own stops, in its own order (kids.stops), on
    // its own route; every stop counts, numbered 1 to n in that order.
    const o = t.kids.stops.map((id) => t.stops.find((s) => s.id === id)).filter(Boolean).map((s) => Object.assign({}, s, s.kids));
    t._hunt = Object.assign({}, t.kids, { route: t.kids.route || t.route, stops: o, ORDERED: o });
    return t._hunt;
  }
  const only = t.kids.stops ? new Set(t.kids.stops) : null;
  const stops = t.stops.filter((s) => s.kids && (!only || only.has(s.id))).map((s) => Object.assign({}, s, s.kids));
  const o = [...stops].sort((a, b) => a.order - b.order);
  // a hunt walks the trail's line, or its own when it has one (4 Nov 2026, trail G: its tasks start at stop 3)
  t._hunt = Object.assign({}, t.kids, { route: t.kids.route || t.route, stops, ORDERED: o });
  return t._hunt;
}
function useTrail(tid) {
  const t = trailById(tid);
  if (!t) return false;
  CUR = tid; T = t; HUNT = huntOf(t);
  applyRev();
  $('draft').hidden = !(HUNT && HUNT.draft);
  $('draft').textContent = isCount() ? 'Preview: draft gecko count, not checked on site' : `Preview: draft clues${T.walked ? '' : ', not checked on site'}`; // 23 Dec 2026: a walked trail drops the rest
  $('tab-tray-label').textContent = isCount() ? 'Geckos' : 'Stars'; // ADAPTED 5 Nov 2026: the bar's label (the old tab's text)
  $('tab-tray').querySelector('use').setAttribute('href', '#i-star');
  return true;
}
const isCount = (h = HUNT) => !!(h && h.mechanic === 'count');

// ------------------------------------------------------------ reverse ---
// Trail G walked last stop to first (Jason, 4 Nov 2026: "at the final stop if the others aren't at least somewhat ticked off,
// assume it's someone starting from the reverse and going 6-5-4-3-2-1"). A reversible trail (trail.reversible) switches to
// reverse for this walker, per version, when they open or solve its last stop while REV_MAX_DONE or fewer of its other stops
// are done (the walk: opened; the hunt: solved). Reversed, everything runs last to first: the stop order and the numbers
// shown, Next, the route line (drawn backwards, with arrows), "To the next stop" (each stop's dir_rev), Directions in Maps,
// the start line and the finish handoff (at the start hub). A quiet link switches it either way; once the walker has chosen
// (or it has switched once), it never switches by itself again. "Start again" on the hunt forgets the hunt's choice.
const REV_MAX_DONE = 1;
const canRev = (t) => !!(t && t.reversible);
const revRec = (tid) => ((readAll().trails[tid] || {}).rev) || {};
const isRev = (t, ver) => canRev(t) && revRec(t.id)[ver] === true;
function setRev(tid, ver, on) { const all = readAll(); const sl = slot(all, tid); sl.rev = Object.assign({}, sl.rev, { [ver]: !!on }); writeAll(all); applyRev(); }
// the hunt's walking order, reversed when this walker walks it from the far end
function applyRev() { ORDERED = HUNT ? (isRev(T, 'kids') ? [...HUNT.ORDERED].reverse() : HUNT.ORDERED) : []; }
const startHubOf = (t, ver) => (isRev(t, ver) ? (t.end_hub || t.start_hub) : t.start_hub);
const endHubOf = (t, ver) => (isRev(t, ver) ? t.start_hub : t.end_hub);
const routeLine = (R, rev) => (R && R.main ? (rev ? [...R.main].reverse() : R.main) : null);
// where the drawn line begins and ends ("lat,lng|lat,lng"), carried on the map's box so the direction can be checked without a map
const lineEnds = (R, rev) => { const l = routeLine(R, rev); return l && l.length ? `${l[0].join(',')}|${l[l.length - 1].join(',')}` : ''; };
let revJust = null; // {tid, ver, id}: the stop where the order has just switched, which says so once
// Called when a stop of a reversible trail opens (or is solved): the walker is at the trail's last stop with REV_MAX_DONE or
// fewer of its other stops done, and has never chosen a direction, so they started at the far end
function maybeRev(t, ver, stopId, doneIds) {
  if (!canRev(t) || typeof revRec(t.id)[ver] === 'boolean') return false;
  const fwd = ver === 'walk' ? walkStops(t) : (huntOf(t) || {}).ORDERED || [];
  if (!fwd.length || fwd[fwd.length - 1].id !== stopId) return false;
  if (fwd.filter((s) => s.id !== stopId && doneIds.has(s.id)).length > REV_MAX_DONE) return false;
  setRev(t.id, ver, true);
  revJust = { tid: t.id, ver, id: stopId };
  return true;
}
// ADAPTED 5 Nov 2026 (review item 9): the quiet link that switched the order is now the swap icon in the top bar (#ab-rev, on the
// walk overview and the kids' start), carrying the same data-rev (the version) and data-rev-on ('1' for reverse, '0' for the
// usual way), its accessible name the old link's words. A toast says what happened, with Undo.
const otherEnd = (t, on) => hubName(on ? t.start_hub : (t.end_hub || t.start_hub)).replace(/^The /, 'the ');
function switchRev(ver, on, undo = true) {
  setRev(T.id, ver, on);
  revJust = null;
  route();
  const n = ver === 'walk' ? walkStops(T).length : ORDERED.length;
  toast(on ? `The stops now run ${n} to 1.` : `The stops now run 1 to ${n}.`, undo ? { action: 'Undo', onAction: () => switchRev(ver, !on, false) } : {});
}
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[data-rev], button[data-rev]'); // not the start line's data-rev (a state)
  if (!a || !T) return;
  e.preventDefault();
  switchRev(a.dataset.rev, a.dataset.revOn === '1');
});
const stopHash = (id) => `${CUR}-kids-${id}`;
const stopNumber = (stop) => ORDERED.indexOf(stop) + 1; // walking order, 1 to n: a pin, a list circle and the stop kicker
// Stars (4 Nov 2026): a hunt gives one star for a stop's task and one more for its bonus; the gecko count gives one for
// each stop visited and one for finishing. Bragging rights only. starsIn() counts a kids slot; save() stores the result.
const starsAt = (st, r) => (r && r.done ? 1 : 0) + (r && r.bonus ? 1 : 0);
const starsMaxAt = (st) => 1 + (st.bonus ? 1 : 0);
function starsIn(h, s) {
  if (!h || !s) return 0;
  if (isCount(h)) return h.ORDERED.filter((st) => s.stops[st.id]?.done).length + (s.finished ? 1 : 0);
  return h.ORDERED.reduce((n, st) => n + starsAt(st, s.stops[st.id]), 0);
}
const starsMax = (h) => (!h ? 0 : isCount(h) ? h.ORDERED.length + 1 : h.ORDERED.reduce((n, st) => n + starsMaxAt(st), 0));
// Every star on this phone, across every trail with a kids' version
function starsAll() {
  const out = { total: 0, max: 0, trails: [] };
  for (const t of (DATA ? DATA.trails : [])) {
    const h = huntOf(t); if (!h) continue;
    const n = starsIn(h, load(t.id)), m = starsMax(h);
    out.total += n; out.max += m; out.trails.push({ id: t.id, name: t.name, stars: n, max: m });
  }
  return out;
}
const starWord = (n) => `${n} star${n === 1 ? '' : 's'}`;
// A row of star icons, earned ones filled (Gold is a fill; the outline is Petrol), with the count as its text alternative
function starIcons(got, of, label) {
  const svg = (on) => el('span', { class: `star${on ? ' on' : ''}`, 'aria-hidden': 'true' });
  return el('span', { class: 'stars', role: 'img', 'aria-label': label || `${got} of ${of} stars` }, ...Array.from({ length: of }, (_, i) => svg(i < got)));
}
function progressOf(t) {
  const h = huntOf(t);
  if (!h) return null;
  const s = load(t.id);
  if (!s.started) return null;
  const done = h.ORDERED.filter((st) => s.stops[st.id]?.done).length;
  if (isCount(h)) return { count: true, geckos: s.geckos || 0, done, of: h.ORDERED.length, stars: starsIn(h, s), max: starsMax(h) };
  return { done, of: h.ORDERED.length, stars: starsIn(h, s), max: starsMax(h) };
}
// Citations come from each stop's sources (build brief section 3): a Local Heritage Survey Place ID, or a named source.
const placeIds = (st) => (st.sources || []).filter((x) => x.kind === 'lhs').map((x) => x.place_id);
const otherSources = (st) => (st.sources || []).filter((x) => x.kind !== 'lhs' && x.title).map((x) => x.title);
function sourceShort(st) {
  const ids = placeIds(st);
  return (ids.length ? [`Place ID ${ids.join(', ')}`] : []).concat(otherSources(st)).join('; ');
}
function safetyPanel(t) {
  const line = String(t.safety || '');
  const i = line.indexOf('. ');
  return el('div', { class: 'panel home-safety' }, el('p', {}, i > 0 ? [el('b', {}, line.slice(0, i + 1)), line.slice(i + 1)] : line));
}
const km = (m) => (m ? `${(m / 1000).toFixed(1)} km` : '');
// "about 1 hour 50 minutes" (4 Nov 2026, trail D's full art walk: an hour and more reads better than "110 minutes")
function dur(m) {
  if (!m) return '';
  if (m <= 60) return `${m} minutes`;
  const h = Math.floor(m / 60), r = m % 60;
  return `${h} hour${h > 1 ? 's' : ''}${r ? ` ${r} minutes` : ''}`;
}
const figs = (m, d) => [m ? `About ${dur(m)}` : null, km(d) || null].filter(Boolean).join(', ');
// A walk with a time note (trail D's full art walk, Jason 4 Nov 2026: "put the estimate time in the cards before people
// start") shows its time up front: on its Home tile, its trail page and its walk overview
function timePanel(t) {
  if (!t.walk || !t.walk.available || !t.walk.time_note) return null;
  return el('div', { class: 'time-panel', 'data-time': '' }, el('p', {}, el('b', {}, `${figs(t.walk.minutes, t.walk.distance_m)}.`), ' ', t.walk.time_note));
}
function hubsLine(t) {
  if (!t.end_hub) return `Starts at ${hubName(t.start_hub)}`;
  return t.start_hub === t.end_hub ? `Starts and finishes at ${hubName(t.start_hub)}` : `From ${hubName(t.start_hub)} to ${hubName(t.end_hub)}`;
}
// "1 hr 15 min" (4 Nov 2026, card times before a choice: both versions' times side by side need the short form)
function durShort(m) {
  if (!m) return '';
  const h = Math.floor(m / 60), r = m % 60;
  return h ? `${h} hr${r ? ` ${r} min` : ''}` : `${r} min`;
}
// 4 Nov 2026 (hub cards go; Jason: "the starting positions can carry those information of how to reach etc."): one start line
// per version, where it starts and how to get there (the hub's transport and parking), built by build_trails.py. Reversed
// (trail G from the far end) it is the reversed start line. ver: 'kids' | 'walk'
function startLine(t, ver) {
  const v = t[ver] || {}, rev = isRev(t, ver);
  const s = (rev && v.start_line_rev) || v.start_line;
  if (!s) return null;
  // one paragraph, where in bold then how, so it stays two or three short lines (the kids' start must still fit one screen)
  return el('div', { class: 'start-line', 'data-start-line': ver, 'data-rev': rev ? '1' : '0' },
    el('p', {}, el('b', { class: 'w' }, s.where), s.how ? ' ' : null, s.how ? el('span', { class: 'h' }, s.how) : null));
}
// The way in from the hub to the first stop, where the version's line does not begin at its first stop (trail E's walk; trail G
// walked in reverse, from Hill Street to St John's)
function wayIn(t, ver) {
  const v = t[ver] || {}, d = isRev(t, ver) ? v.start_rev : v.start;
  return d ? el('p', { class: 'walk-start', 'data-start': '' }, el('b', {}, 'To the first stop: '), d) : null;
}

// Same normalise() as _build/build_data.py. Keep them in step; _build/tests/unlock.test.mjs checks both.
const NUM = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
function normalise(s) {
  let t = String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\x00-\x7f]/g, '').toLowerCase().trim();
  t = t.replace(/[^a-z0-9 ]+/g, ' ');
  let w = t.split(/\s+/).filter(Boolean).map((x) => (NUM.includes(x) ? String(NUM.indexOf(x)) : x));
  if (w.length > 1 && w[0] === 'the') w = w.slice(1);
  return w.join(' ');
}
const enc = new TextEncoder();
const hex = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const unhex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16));

// which: 'task' (the main task; its locks hold {story}) or 'bonus' (locked under "<stop id>-bonus"; holds {bonus: true})
async function unlock(stop, which, n) {
  const sid = which === 'bonus' ? `${stop.id}-bonus` : stop.id;
  const h = await hex(`h:${HUNT.salt}:${sid}:${n}`);
  const lk = ((stop[which] || {}).locks || []).find((l) => l.h === h);
  if (!lk) return null;
  const key = await crypto.subtle.importKey('raw', unhex(await hex(`k:${HUNT.salt}:${sid}:${n}`)), 'AES-GCM', false, ['decrypt']);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(lk.iv) }, key, unb64(lk.ct));
  return JSON.parse(new TextDecoder().decode(pt));
}
async function tryAnswer(stop, which, guess) {
  const n = normalise(guess);
  if (!n) return null;
  const r = await unlock(stop, which, n);
  if (r) return r;
  // A counting task typed as "3 bridges" or "nine arches": if the guess holds exactly one number, try the number alone.
  if (stop[which].kind === 'number') {
    const nums = n.split(' ').filter((w) => /^\d+$/.test(w));
    if (nums.length === 1 && nums[0] !== n) return unlock(stop, which, nums[0]);
  }
  return null;
}

// ---------------------------------------------------------------- router ---
// Deep links (build brief section 4): #a, #a-kids, #a-walk, #a-kids-3, #c-walk-4, #hub-claisebrook. #stop-N still means
// trail A, kids' version, stop N (one line; kept because it costs nothing, though the prototype's posters need not be matched).
// #map, #stops, #tray (the Stars tab) and #finish are the current trail's kids' hunt.
// 4 Nov 2026 (hub cards go): no hub screen. An old hub link (#hub-claisebrook, on a poster or a saved page) opens Home and the
// address drops the hub part.
const SCREENS = ['home', 'trail', 'kids', 'walk', 'walkstop', 'leg', 'walkdone', 'about', 'map', 'stops', 'stop', 'tray', 'finish'];
let legVer = null; // 05i: 'walk' | 'kids', the version the walk screen (#screen-leg) is drawn for
const HUNTING = ['map', 'stops', 'stop', 'tray', 'finish'];
let current = { name: 'home', arg: null, hash: '' };
let prevHash = ''; // the address of the screen before this one (About's back chevron returns there)
let swipeDir = null; // 'next' | 'prev' while route() draws the stop a swipe moved to
function parse(h) {
  if (!h) return { name: 'home' };
  if (['about', 'map', 'stops', 'tray', 'finish'].includes(h)) return { name: h };
  let m;
  if ((m = h.match(/^stop-(\d+)$/))) return { name: 'stop', trail: 'a', arg: +m[1], deep: true };
  if ((m = h.match(/^hub-([a-z0-9-]+)$/))) return { name: 'home', oldHub: m[1] };
  if ((m = h.match(/^([a-z])-walk-done$/))) return { name: 'walkdone', trail: m[1] }; // g: the walk's congratulations
  if ((m = h.match(/^([a-z])(?:-(kids|walk)(?:-(\d+)(-go)?)?)?$/))) {
    const [, trail, ver, n, go] = m;
    if (!ver) return { name: 'trail', trail, arg: trail };
    if (go) return { name: 'leg', trail, arg: +n, ver }; // 05i: #a-walk-3-go, #a-kids-3-go: the walk screen from stop 3 to the next
    if (ver === 'walk') return n ? { name: 'walkstop', trail, arg: +n } : { name: 'walk', trail };
    return n ? { name: 'stop', trail, arg: +n, deep: true } : { name: 'kids', trail };
  }
  return { name: 'home' };
}
function route() {
  if (location.hash.replace(/^#/, '')) closeWelcome(); // a link followed while the welcome is up goes to its screen
  let r = parse(location.hash.replace(/^#/, ''));
  if (!DATA && r.name !== 'about') r = { name: 'home' };
  if (r.oldHub) history.replaceState(history.state, '', location.pathname + location.search); // an old hub link: Home, plain address
  if (r.trail) {
    if (trailById(r.trail)) { useTrail(r.trail); setCur(r.trail); }
    else if (!(r.name === 'trail' && comingById(r.trail))) r = { name: 'home' }; // a coming-soon trail has a page, nothing more
  }
  // a trail link (#a, a tile, a link from another screen) opens the Home choice's version straight away; the address follows
  kidsSoon = false;
  if (r.name === 'trail' && T && T.id === r.arg) {
    const v = versionFor(T);
    if (v) { kidsSoon = whoNow() === 'kids' && v === 'walk'; r = { name: v, trail: T.id }; history.replaceState(history.state, '', `#${T.id}-${v}`); }
  }
  if (r.name === 'kids' && !HUNT) {
    if (T && T.walk.available) { kidsSoon = true; r = { name: 'walk', trail: T.id }; history.replaceState(history.state, '', `#${T.id}-walk`); }
    else r = { name: 'trail', arg: CUR };
  }
  if (r.name === 'walk' && !HUNT && whoNow() === 'kids') kidsSoon = true; // however it was reached (a tile links the walk directly)
  // #a-walk-N opens walk stop N (a stop id, as #a-kids-N); a stop not in the walk version opens the walk's overview
  if (r.name === 'walkstop' && !(T && T.walk.available && walkStops(T).some((s) => s.id === r.arg))) r = { name: 'walk' };
  // 05i: a walk screen for a stop that is not in its version opens that version's start, as a stop link would
  if (r.name === 'leg' && r.ver === 'walk' && !(T && T.walk.available && walkStops(T).some((s) => s.id === r.arg))) r = { name: 'walk' };
  if (r.name === 'leg' && r.ver === 'kids') {
    if (!HUNT) r = T ? { name: 'trail', arg: CUR } : { name: 'home' };
    else if (!HUNT.stops.some((s) => s.id === r.arg)) r = { name: 'stops' };
    else if (!load().started) { const s = load(); s.started = true; save(s); } // as a deep link to a stop
  }
  legVer = r.name === 'leg' ? r.ver : null;
  closeAllSheets(); // ADAPTED 5 Nov 2026: moving screen shuts any sheet (the reading's voice note stops with it)
  if (HUNTING.includes(r.name)) {
    if (!HUNT) r = T ? { name: 'trail', arg: CUR } : { name: 'home' };
    else if (!load().started && r.name !== 'stops') { // fix round: the landing page's Stops tab opens the list before starting
      // a deep link from a poster starts the hunt (or, on a gecko count, starts counting); otherwise the kids' start first
      if (r.deep) { const s = load(); s.started = true; save(s); } else r = { name: 'kids' };
    }
  }
  const name = r.name;
  for (const s of SCREENS) $(`screen-${s}`).hidden = s !== name;
  const hunting = HUNTING.includes(name) || legVer === 'kids'; // 05i: the kids' walk screen is a hunting screen
  // the kids' draft banner belongs to the kids' screens; a walk screen carries its own draft note (Phase 5)
  $('draft').hidden = !(HUNT && HUNT.draft && (hunting || name === 'kids'));
  document.body.classList.toggle('hunting', hunting);
  document.body.classList.remove('fit'); // ADAPTED 5 Nov 2026, later: the kids' start is the landing page now; it scrolls, Start pinned
  document.body.classList.toggle('inner', name !== 'home');
  if (current.name !== name || current.arg !== (r.arg ?? null)) prevHash = current.hash;
  current = { name, arg: r.arg ?? null, hash: location.hash };
  // ADAPTED 5 Nov 2026 (review item 9): the top app bar on every inner screen, with this screen's defaults; a screen's renderer
  // sets its own (renderStop, renderWalkStop, renderKids, renderWalk, renderTrail)
  appBarFor(name);
  if (name === 'home') renderHome();
  if (name === 'trail') renderTrail(r.arg);
  if (name === 'kids') renderKids();
  if (name === 'walk') renderWalk();
  if (name === 'walkstop') renderWalkStop(r.arg);
  if (name === 'leg') renderLeg(legVer, r.arg);
  if (name === 'map' && HUNT) $('map').dataset.line = lineEnds(HUNT.route, isRev(T, 'kids'));
  if (name === 'stops') renderStops();
  if (name === 'stop') renderStop(r.arg);
  if (name === 'tray') renderTray();
  if (name === 'finish') renderFinish();
  if (name === 'walkdone') renderWalkDone();
  if (name === 'about') renderAbout();
  if (name === 'map') showMap('hunt').catch(() => mapFail($('map'), 'The map could not open. Use the stops list instead: it has every stop in order.'));
  // Phase 5b: no map on Home; a live trail's page opens its own (hub pages went on 4 Nov 2026)
  else if (name === 'trail' && T && T.id === r.arg) showMap('trail').catch(() => mapFail($('trail-map'), `The map could not open. ${FALLBACK.trail}`));
  else if (name === 'walk' && T && T.walk.available && $('walk-map')) showMap('walk').catch(() => mapFail($('walk-map'), `The map could not open. ${FALLBACK.walk}`));
  else if (name === 'kids' && HUNT) showMap('kids').catch(() => mapFail($('kids-map'), `The map could not open. ${FALLBACK.walk}`)); // the landing page's hero
  else if (name === 'leg' && legNow && webgl()) showMap('legscr').catch(() => {}); // 05i: the walk screen's leg (the line drawing stays if the map cannot come)
  else if (name === 'walkstop' && T && !$('walkstop-map').hidden) showMap('walkstop').catch(() => mapFail($('walkstop-map'))); // 22 Nov 2026, walk mode
  if (name !== 'map') stopLocating(); // the GPS watch only feeds the hunt map; leaving it running off-screen drains the battery
  if (T && name !== 'home' && name !== 'about') cacheTrail(T);
  // ADAPTED 5 Nov 2026 (review item 2): the bottom bar's items for this screen, after the screen has set their targets
  paintBottomBar(name, r.arg ?? null);
  dockTabs(false); // 9 Dec 2026, c: back on the screen edge until this screen's map is up (showMap docks them again)
  paintVista(name); // 9 Dec 2026, b: the vista tab and drawer on the right
  paintRail(name, r.arg ?? null); // 22 Nov 2026, walk mode: the stop rail on a walk stop and the walk screen between two
  // d (22 Nov 2026): on a walk stop with its map, the top bar floats over the map as round buttons until the stop covers the map
  document.body.classList.toggle('wsfloat', name === 'walkstop' && !$('walkstop-map').hidden);
  document.body.classList.remove('ws-solid');
  // focus the screen's heading for screen readers; the kids' start is a landing, like Home, so it keeps no focus ring
  if (name !== 'home' && name !== 'kids') { const t = document.querySelector(`#screen-${name} h2`); if (t) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); } }
  window.scrollTo(0, 0);
  // a swipe brings the next stop in from the side it came (instant under reduced motion: the CSS animation is off there)
  const scr = $(`screen-${name}`);
  scr.classList.remove('in-l', 'in-r');
  if (swipeDir) { void scr.offsetWidth; scr.classList.add(swipeDir === 'next' ? 'in-l' : 'in-r'); swipeDir = null; }
  // the safety line once per trail and version, as a gate before its first stop (Jason, 26 Sep 2026; review item 3); else
  // the swipe coach mark, once ever
  fitKids();
  if (name === 'stop' && HUNT) { if (!safetyGate('kids', r.arg)) maybeCoach(); }
  else if (name === 'walkstop') { if (!safetyGate('walk', r.arg)) maybeCoach(); }
  renderTest();
}

// ------------------------------------------------------- the kids' screens fit one screen ---
// Fix round, 5 Nov 2026 (Jason: "i think as a design we should avoid the need to scroll at all for the kids section, make all the
// elements scale to a static screen"). Every kids' screen (the landing page, a stop in every state, the map, the stops, the stars,
// the finish, the gecko count's) is one static screen at any phone size: body.kfit makes the page exactly the viewport's height
// (100dvh), the screen a column that fills what the top bar and the bottom bar leave, and one element on each screen takes up the
// slack and gives it back first (the map, the photo, the strip). If the screen still holds more than fits, fitKids() steps through
// three tighter levels (body data-kfit 1 to 3: less spacing; smaller headings and the question, never under 16 px, clamps of two
// lines, rows without their second line; the decorative ducks and captions go), stopping at the first that fits. What cannot fit
// on any phone moved into a sheet or a tab: the landing page's stops list (the Stops tab), the whole description and the whole
// story (a tap on the clamp), the bonus question (its row opens it). Grown-ups' screens still scroll: their stories are the reading.
const KFIT = ['kids', 'map', 'stops', 'stop', 'tray', 'finish'];
function fitKids() {
  const on = !!(HUNT && (KFIT.includes(current.name) || (current.name === 'leg' && legVer === 'kids'))); // 05i: the kids' walk screen too
  const b = document.body;
  // 05f (Jason, 5 Nov 2026: "can you make the carousel cards just scale to the full screen height, rather than adjusting with text
  // in it - kids and grown ups show different heights"): Home is one static screen too. body.hfit makes the page the viewport's
  // height (dvh) and the carousel takes everything under Kids | Grown-ups down to the dots, so every card is that one height,
  // whatever it holds and whoever is walking. The CSS does the sizing; this only says when Home is the screen.
  b.classList.toggle('hfit', current.name === 'home' && !!DATA);
  b.classList.toggle('kfit', on);
  if (!on) { delete b.dataset.kfit; return; }
  const scr = $(`screen-${current.name}`);
  const over = () => scr.scrollHeight > scr.clientHeight + 1;
  let lvl = 0;
  b.dataset.kfit = '0';
  if (current.name === 'leg') fitLegSteps(null); // every step back on the screen before measuring again
  while (lvl < 3 && over()) { lvl++; b.dataset.kfit = String(lvl); }
  if (current.name === 'leg' && over()) fitLegSteps(over);
}
// 05i: the kids' walk screen on one static screen. The map gives its height back first (down to 96 px); if the steps still do not
// fit, the last ones before Arrive fold, one at a time, into a row ("+3", the list icon) that opens every step in a sheet. Arrive
// always shows. fitLegSteps(null) shows them all again.
function fitLegSteps(over) {
  const ol = $('leg-body').querySelector('ol.steps'), more = ol && ol.querySelector('li[data-steps-more]');
  if (!ol || !more) return;
  const steps = [...ol.children].filter((x) => x !== more), body = steps.slice(0, -1); // the last is Arrive, which always shows
  for (const x of steps) x.hidden = false;
  more.hidden = true;
  if (!over) return;
  more.hidden = false;
  let k = 0;
  while (k < body.length - 1 && over()) {
    body[body.length - 1 - k].hidden = true; k++;
    more.querySelector('.t').textContent = `+${k}`;
    more.querySelector('button').setAttribute('aria-label', `${k} more step${k === 1 ? '' : 's'}: show all ${steps.length}`);
  }
  if (!k) more.hidden = true;
}
{
  let fitT = 0;
  const refit = () => { clearTimeout(fitT); fitT = setTimeout(fitKids, 60); };
  addEventListener('resize', refit);
  if (window.visualViewport) visualViewport.addEventListener('resize', refit);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);
}

// ======================================================================================================================
// 5 Nov 2026, THE UX REDESIGN (Jason: "Go ahead on all 10 redesign"; the review of 5 Nov 2026, its top ten). The shared parts:
// icons, the one sheet, toasts, the top app bar, the bottom bar, swipe between stops and its coach mark, the keyboard rule and
// the safety gate. The screens below use them.
// ======================================================================================================================
// An icon from the inline Lucide sprite in index.html (decorative: the control around it carries the name)
const SVGNS = 'http://www.w3.org/2000/svg';
function icn(name, cls = '') {
  const s = document.createElementNS(SVGNS, 'svg'), u = document.createElementNS(SVGNS, 'use');
  s.setAttribute('class', `ic${cls ? ` ${cls}` : ''}`); s.setAttribute('aria-hidden', 'true'); s.setAttribute('focusable', 'false');
  u.setAttribute('href', `#i-${name}`); s.append(u);
  return s;
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// A row that opens a sheet or another screen: an icon, a line, a quieter line under it, a chevron. 56 px or taller.
function row({ icon, t, d = null, href = null, onclick = null, attrs = {} }) {
  const kids = [icn(icon), el('span', { class: 't' }, t), d ? el('span', { class: 'd' }, d) : null, icn('chevron-right', 'chev')];
  return href ? el('a', { class: 'row', href, ...attrs }, ...kids)
    : el('button', { class: 'row', type: 'button', 'aria-haspopup': 'dialog', onclick, ...attrs }, ...kids);
}

// ------------------------------------------------------------- the one sheet ---
// Review item 3. Every sheet is a native <dialog> opened with showModal(): the browser makes the page behind inert, draws the
// scrim (::backdrop) and keeps focus inside; the rest of <body> is also marked inert (the toasts region stays live). It opens
// with focus on its heading (or a named control), scrolled to its top; the page under it is held still (iOS scrolls the page
// under a fixed sheet otherwise) and given back at the same place. It closes by Escape, a tap on the scrim, its labelled close
// icon, or a swipe down from its handle and header, or from its list when the list is at its top (so scrolling the toilets list
// never closes it). Focus goes back to the control that opened it. d._onDismiss replaces the plain close where a sheet means
// something by being dismissed (the download question: wait for Wi-Fi); d._onClose runs however it closed.
const openSheets = [];
let lockY = 0;
function lockPage(on) {
  const b = document.body.style;
  if (on) { lockY = scrollY; Object.assign(b, { position: 'fixed', top: `-${lockY}px`, left: '0', right: '0' }); }
  else { Object.assign(b, { position: '', top: '', left: '', right: '' }); scrollTo(0, lockY); }
}
function openSheet(d, from = document.activeElement, focus = null) {
  if (d.open) return;
  d._from = from && from.focus ? from : null;
  if (!openSheets.length) lockPage(true);
  openSheets.push(d);
  for (const n of document.body.children) if (n.tagName !== 'DIALOG' && n.tagName !== 'SCRIPT' && n.id !== 'toasts') n.inert = true;
  d.classList.remove('dragging', 'settle'); d.style.transform = '';
  try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
  const body = d.querySelector('.sheet-body'); if (body) body.scrollTop = 0;
  (focus || d.querySelector('h2')).focus({ preventScroll: true });
}
function closeSheet(d, refocus = true) {
  if (!d || !d.open) return;
  d._refocus = refocus;
  d.close();
}
function dismissSheet(d) { if (d._onDismiss) d._onDismiss(); else closeSheet(d); }
const closeAllSheets = () => { for (const d of [...openSheets].reverse()) closeSheet(d, false); };
const sheetOpen = () => openSheets.length > 0;
for (const d of document.querySelectorAll('dialog.sheet')) {
  d.addEventListener('close', () => {
    const i = openSheets.indexOf(d); if (i >= 0) openSheets.splice(i, 1);
    if (!openSheets.length) { for (const n of document.body.children) n.inert = false; lockPage(false); }
    const from = d._from, refocus = d._refocus !== false, done = d._onClose;
    d._from = null; d._refocus = true; d._onClose = null; d._onDismiss = null; d.style.transform = '';
    if (done) done();
    if (refocus && from && from.isConnected && !from.closest('[inert]')) from.focus({ preventScroll: true });
  });
  d.addEventListener('cancel', (e) => { e.preventDefault(); dismissSheet(d); }); // Escape
  d.addEventListener('click', (e) => { if (e.target === d) dismissSheet(d); }); // the scrim: the dialog has no padding of its own
  const x = d.querySelector('.sheet-x'); if (x) x.addEventListener('click', () => dismissSheet(d));
  dragToClose(d);
}
// Swipe down to close. The handle and the header drag at once (touch, or a mouse on a computer); the list drags only when it is
// scrolled to its top and the finger moves down. Past a quarter of the sheet (at most 120 px), or a quick flick, it closes;
// short of that it springs back. Nothing moves until the finger does, and reduced motion has no spring.
function dragToClose(d) {
  const top = d.querySelector('.sheet-top'), body = d.querySelector('.sheet-body');
  if (!top) return;
  let g = null;
  const start = (y, inBody) => { if (inBody && body.scrollTop > 0) return; g = { y, dy: 0, t: performance.now(), inBody }; };
  const move = (y, e) => {
    if (!g) return;
    g.dy = y - g.y;
    if (g.inBody && (g.dy < 0 || body.scrollTop > 0)) { if (g.dy < 0) g = null; return; } // scrolling the list: not a drag
    if (g.dy <= 0) { d.style.transform = ''; return; }
    if (e && e.cancelable) e.preventDefault();
    d.classList.add('dragging'); d.classList.remove('settle');
    d.style.transform = `translateY(${g.dy}px)`;
  };
  const end = () => {
    if (!g) return;
    const { dy, t } = g, v = dy / Math.max(1, performance.now() - t);
    g = null; d.classList.remove('dragging');
    if (dy > Math.min(120, d.offsetHeight * 0.25) || (dy > 30 && v > 0.6)) { dismissSheet(d); if (d.open) d.style.transform = ''; return; }
    if (!reducedMotion()) { d.classList.add('settle'); setTimeout(() => d.classList.remove('settle'), 220); }
    d.style.transform = '';
  };
  const skip = (e) => !!(e.target.closest && e.target.closest('button, a, input, label, summary'));
  top.addEventListener('touchstart', (e) => { if (!skip(e)) start(e.touches[0].clientY, false); }, { passive: true });
  if (body) body.addEventListener('touchstart', (e) => start(e.touches[0].clientY, true), { passive: true });
  for (const n of [top, body].filter(Boolean)) {
    n.addEventListener('touchmove', (e) => move(e.touches[0].clientY, e), { passive: false });
    n.addEventListener('touchend', end); n.addEventListener('touchcancel', end);
  }
  top.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' || skip(e)) return; try { top.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } start(e.clientY, false); });
  top.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') move(e.clientY, null); });
  top.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') end(); });
}
// The general sheet: For the grown-ups, To the next stop, Getting there, Safety, More. kind names it (data-kind) for tests.
function genSheet({ title, icon = 'info', body = [], from = document.activeElement, kind = '', onClose = null, focus = null }) {
  const d = $('gen-sheet');
  if (d.open) closeSheet(d, false);
  $('gen-title').textContent = title;
  $('gen-icon').querySelector('use').setAttribute('href', `#i-${icon}`);
  $('gen-body').replaceChildren(...body.filter(Boolean));
  d.dataset.kind = kind;
  openSheet(d, from, focus ? $('gen-body').querySelector(focus) : null);
  d._onClose = onClose;
}

// ---------------------------------------------------------------- toasts ---
// Review item 10: one line of feedback above the bottom bar ("Not quite", "Star earned", the reverse note with Undo, "Saved for
// offline"), instead of panels that push the page down. The region is always in the page (role status, polite), so each new
// toast is announced. Two and a half seconds, eight with an action; held while a finger or the focus is on it.
let toastTimer = 0;
function toast(text, { icon = null, star = false, action = null, onAction = null, ms = 0, attrs = {} } = {}) {
  clearTimeout(toastTimer);
  // 05i: a toast lets taps through to what lies under it, except on its button (index.html; helper 1's find: the "Star earned"
  // toast sat on a solved kids' stop's bonus row, and a tap there did nothing). The hold below now runs while a finger or the
  // focus is on the Undo button
  const t = el('div', { class: 'toast', 'data-toast': '', ...attrs },
    star ? el('span', { class: 'star on', 'aria-hidden': 'true' }) : icon ? icn(icon) : null,
    el('span', { class: 'tt' }, text),
    action ? el('button', { type: 'button', onclick: () => { clearToast(); onAction(); } }, action) : null);
  $('toasts').replaceChildren(t);
  const life = ms || (action ? 8000 : 2500);
  const arm = () => { clearTimeout(toastTimer); toastTimer = setTimeout(clearToast, life); };
  t.addEventListener('pointerenter', () => clearTimeout(toastTimer)); t.addEventListener('pointerleave', arm);
  t.addEventListener('focusin', () => clearTimeout(toastTimer)); t.addEventListener('focusout', arm);
  arm();
  return t;
}
function clearToast() { clearTimeout(toastTimer); $('toasts').replaceChildren(); }

// -------------------------------------------------------------- the top app bar ---
// Review item 9: a back chevron (its accessible name says where it goes), the screen's place centred (a kicker such as "Stop 3 of
// 17" over the trail), and icons right: Additional reading (book), the voice note (speaker), the other version (smile for the
// kids' hunt, users for the walk), reverse (trail G), About (info), More. The underlined back links and the list screens' header
// duck went with it.
const AB_RIGHT = ['ab-audio', 'ab-read', 'ab-who', 'ab-rev', 'ab-info', 'ab-more'];
let abStop = null; // {st, kids}: the stop whose reading the book (and speaker) open
function appBar(o = {}) {
  $('ab-back').href = o.back || '#';
  $('ab-back').setAttribute('aria-label', `Back to ${o.backLabel || 'all trails'}`);
  $('ab-kicker').textContent = o.kicker || '';
  $('ab-sub').textContent = o.sub || '';
  $('ab-sub').hidden = !o.sub;
  abStop = o.read ? { st: o.read, kids: !!o.kids } : null;
  const rd = $('ab-read'); rd.hidden = !o.read;
  const audio = !!(o.read && !o.kids && audioSrc(o.read)); // a kids' stop never offers the voice note (4 Nov 2026)
  if (o.read) {
    rd.dataset.reading = o.read.id;
    rd.setAttribute('aria-label', `Additional reading for ${walkTitle(o.read)}: sources${audio ? ' and the voice note' : ''}`);
  }
  $('ab-audio').hidden = !audio;
  if (audio) $('ab-audio').dataset.src = audioSrc(o.read); else delete $('ab-audio').dataset.src;
  paintAbAudio();
  const w = $('ab-who'); w.hidden = !o.who;
  if (o.who) {
    w.href = o.whoHref || `#${T.id}-${o.who}`; w.dataset.switch = o.who; // whoHref: the same stop in the other version, where it has one
    w.querySelector('use').setAttribute('href', o.who === 'kids' ? '#i-smile' : '#i-users');
    w.setAttribute('aria-label', o.who === 'kids' ? (isCount() ? 'Counting geckos with kids instead? Open the gecko count' : 'Hunting with kids instead? Open the kids’ hunt')
      : 'Walking with grown-ups instead? Open the walk and talk');
  }
  const rv = $('ab-rev'); rv.hidden = !o.rev;
  if (o.rev) {
    const on = isRev(T, o.rev), other = otherEnd(T, on);
    rv.dataset.rev = o.rev; rv.dataset.revOn = on ? '0' : '1';
    rv.setAttribute('aria-label', on ? `Starting from ${other}? Walk it the usual way.` : `Starting from ${other}? Walk it the other way.`);
  }
  $('ab-info').hidden = !o.info;
  $('ab-more').hidden = !o.more;
  // the centre stays centred: both sides as wide as the wider one, up to two icons a side
  const n = AB_RIGHT.filter((id) => !$(id).hidden).length;
  $('appbar').style.setProperty('--abs', `${n > 2 ? 48 : Math.max(48, n * 44 + 4)}px`);
  $('appbar').style.gridTemplateColumns = n > 2 ? `48px minmax(0, 1fr) ${n * 44 + 4}px` : '';
}
// The speaker greys with "Needs internet" offline when the note is not on this phone (as the player does)
function paintAbAudio() {
  const a = $('ab-audio'), src = a.dataset.src;
  if (!src) return;
  const off = !navigator.onLine && !audioHere.has(src);
  if (off) a.dataset.off = ''; else delete a.dataset.off;
  a.setAttribute('aria-label', off ? 'Voice note: needs internet' : `Play the voice note for ${abStop ? walkTitle(abStop.st) : 'this stop'}`);
}
const trailLine = () => (T ? `Trail ${T.id.toUpperCase()}. ${T.name}` : '');
// The defaults per screen; renderStop, renderWalkStop, renderKids, renderWalk and renderTrail set their own after this
function appBarFor(name) {
  $('appbar').hidden = name === 'home';
  const list = { map: 'Map', stops: 'Stops', tray: isCount() ? 'Geckos' : 'Stars', finish: 'Finish' };
  if (list[name]) appBar({ back: `#${CUR}-kids`, backLabel: `the start of ${(HUNT && HUNT.name) || 'the hunt'}`, kicker: list[name], sub: trailLine(), more: true, who: T && T.walk.available ? 'walk' : null });
  else if (name === 'about') appBar({ back: prevHash && !/^#?about$/.test(prevHash) ? prevHash : '#', backLabel: prevHash ? 'the previous screen' : 'all trails', kicker: 'About the trails' });
  else appBar({ back: '#', kicker: T ? `Trail ${T.id.toUpperCase()}` : '', sub: T ? T.name : '' });
}
$('ab-read').addEventListener('click', () => { if (abStop) openReading(abStop.st, $('ab-read'), abStop.kids); });
$('ab-audio').addEventListener('click', () => { if (abStop) openReading(abStop.st, $('ab-audio'), false, true); });
$('ab-more').addEventListener('click', () => {
  const again = el('button', { type: 'button', 'data-more-reset': '', 'aria-label': 'Start this trail again' }, 'Start again'); // text audit 2
  again.addEventListener('click', () => confirmReset(again));
  genSheet({ title: 'More', icon: 'ellipsis', kind: 'more', from: $('ab-more'), body: [el('ul', { class: 'link-rows' },
    HUNT ? el('li', {}, again) : null,
    el('li', {}, el('a', { href: '#about' }, 'About the trails', icn('chevron-right'))),
    el('li', {}, el('a', { href: 'privacy.html' }, 'Privacy', icn('chevron-right'))))] });
});

// ------------------------------------------------------------- the bottom bar ---
// Review item 2: one nav, an icon and a visible label on every item, aria-current on the list the walker is on. Its items per
// screen: a kids' stop Hint, Map, Pit stop, Next; a gecko count stop Map, Pit stop, the gecko counter, Next (which is Done here);
// a walk stop Back, Map, Directions, Pit stop, Next; the hunt's lists Map, Stops, Stars (or Geckos), Pit stop, and the gecko
// counter on a count; the kids' start and the walk overview Pit stop and their pinned Start. Hidden on Home, About and while a
// text box has focus (the keyboard is up). The screens set the targets (barNext, barBack); this shows the right ones.
// 05i: the walk stop's Directions item went (Jason: "that one button location should be all they need to press"); Next is "Walk to"
// the next stop and opens the walk screen, whose bar is Back, Map, Pit stop and "I'm here"
const BAR_IDS = ['bar-back', 'bar-hint', 'bar-map', 'bar-stops', 'tab-tray', 'pit-btn', 'gecko-fab', 'bar-next', 'kids-start', 'walk-go'];
function barSet(name) {
  const pit = pitShows(name) ? ['pit-btn'] : [];
  const count = isCount();
  if (name === 'stop' && HUNT) return count ? ['bar-map', ...pit, 'gecko-fab', 'bar-next'] : ['bar-hint', 'bar-map', ...pit, 'bar-next'];
  if (name === 'walkstop' || name === 'leg') return ['bar-back', 'bar-map', ...pit, 'bar-next'];
  if (['map', 'stops', 'tray', 'finish'].includes(name) && HUNT) return ['bar-map', 'bar-stops', 'tab-tray', ...pit, ...(count && name !== 'finish' ? ['gecko-fab'] : [])];
  if (name === 'kids' && HUNT) return ['bar-stops', ...pit, 'kids-start']; // fix round: the stops list is the Stops tab now
  if (name === 'walk') return [...pit, ...(walkStops(T).length ? ['walk-go'] : [])];
  if (name === 'walkdone') return ['bar-back', 'bar-map', ...pit];
  if (name === 'trail') return pit;
  return [];
}
function paintBottomBar(name) {
  const on = new Set(barSet(name));
  for (const id of BAR_IDS) $(id).hidden = !on.has(id);
  $('bbar').hidden = !on.size;
  document.body.classList.toggle('barred', !!on.size);
  for (const a of $('bbar').querySelectorAll('[data-tab]')) {
    if (a.dataset.tab === name) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (on.has('gecko-fab')) paintGeckos();
  $('pit-btn').setAttribute('aria-expanded', 'false');
  if (name !== 'walkstop' && !(name === 'leg' && legVer === 'walk')) { $('bar-map').href = '#map'; $('bar-map').removeAttribute('aria-label'); } // a walk stop's Map is its overview
  if (name !== 'stop' && name !== 'walkstop' && name !== 'leg') barNext('#', 'Next', 'Next');
}
// Next (and Back on a walk stop): a link, so Back in the browser still means "the stop before" (pushState); the label and its
// accessible name say where it goes. A count stop's Next is Done here (onDone marks the stop, then the link goes on).
// 05i: `to` makes it the wide button: "Walk to" over the next stop's name (label is then the whole line, "Walk to The Carlton");
// `wide` alone ("I'm here") is the wide button with one large line
function barNext(href, label, aria, { icon = 'chevron-right', onDone = null, to = null, wide = false } = {}) {
  const a = $('bar-next'), lab = $('bar-next-label');
  a.href = href; a.setAttribute('aria-label', aria);
  if (to) lab.replaceChildren(el('span', { class: 'k' }, 'Walk to'), ' ', el('span', { class: 'n' }, to));
  else if (wide) lab.replaceChildren(el('span', { class: 'one' }, label));
  else lab.textContent = label;
  a.classList.toggle('wide', !!(to || wide)); $('bbar').classList.toggle('widenext', !!(to || wide));
  a.querySelector('use').setAttribute('href', `#i-${icon}`);
  a.onclick = onDone;
  if (onDone) a.dataset.done = ''; else delete a.dataset.done;
}
// 05i: what the one button says on a stop: "Walk to <the next stop>", or "Walk to the finish" after the last
const walkToLabel = (name) => (name ? name : 'the finish');
function barBack(href, aria) { $('bar-back').href = href; $('bar-back').setAttribute('aria-label', aria); }

// ------------------------------------------------------------- the progress drawer ---
// Walk mode, 22 Nov 2026 (borrowed from the City's Perth Trails app; Jason: "definitely a massive improvement"). ADAPTED the same
// day, b (Jason: "I don't think we need both bottom bars right - have the new thing as a left side pop out to check your
// progress"): the stop rail that sat above the bar is now a tab on the left edge ("3/6") on a walk stop and on the walk screen
// between two stops, opening a drawer from the left. Every stop of the walk down the side in this walker's order, and on the line
// between each two the leg's metres from the routing (none shown where a leg has no steps, never a guess). The stop you are at is
// filled in the trail's colour ("You are here"); on a walk screen the leg you are walking is drawn thick instead ("Walking now").
// Visited stops tick. A stop opens it. "Walk to" stays the bar's one button (05i: "that one button location should be all they need").
const legDist = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);
function paintRail(name, arg) {
  const tab = $('rail-tab'), d = $('rail-drawer'), ol = $('rail-list');
  const on = !!T && T.walk.available && (name === 'walkstop' || (name === 'leg' && legVer === 'walk'));
  tab.hidden = !on;
  if (!on) { if (d.open) closeSheet(d, false); ol.replaceChildren(); return; }
  const list = walkList(T), seen = walkSeen(T.id), at = list.findIndex((s) => s.id === arg);
  const R = T.walk.route || T.route || {};
  const walking = name === 'leg'; // the leg from stop `at` to the next
  const nSeen = list.filter((s) => seen[s.id]).length;
  d.setAttribute('style', trailVars(T)); tab.setAttribute('style', trailVars(T));
  $('rail-sub').textContent = `${T.name} · ${nSeen} of ${list.length} visited`;
  const items = [];
  list.forEach((st, k) => {
    if (k) {
      const leg = legOf(R, list[k - 1].id, st.id), live = walking && k === at + 1;
      items.push(el('li', { class: `rg${live ? ' on' : ''}`, 'aria-hidden': 'true', 'data-m': leg && leg.m ? leg.m : '' },
        el('span', {}, [leg && leg.m ? legDist(leg.m) : '', live ? 'Walking now' : ''].filter(Boolean).join(' · '))));
    }
    const cur = !walking && k === at, been = seen[st.id] && !cur;
    const leg = k ? legOf(R, list[k - 1].id, st.id) : null;
    const sub = cur ? 'You are here' : walking && k === at + 1 ? 'Next' : been ? 'Visited' : (st.anchor ? st.anchor.landmark : st.place) || '';
    items.push(el('li', {}, el('a', { class: `rr${been ? ' seen' : ''}`, href: `#${walkHash(st)}`, 'data-rail': st.id, 'aria-current': cur ? 'step' : null,
      'aria-label': `Stop ${k + 1}: ${walkTitle(st)}${cur ? ', you are here' : been ? ', visited' : ''}${walking && k === at + 1 ? ', walking here now' : ''}${leg && leg.m ? `, ${legDist(leg.m)} from stop ${k}` : ''}` },
      el('span', { class: 'd', 'aria-hidden': 'true' }, been ? icn('check') : String(k + 1)),
      el('span', { 'aria-hidden': 'true' }, el('span', { class: 't' }, walkTitle(st)), el('span', { class: 's' }, sub)))));
  });
  ol.replaceChildren(...items);
  // the tab: where you are, and how far through ("3/6"; on a walk screen the stop you are walking to)
  const n = walking ? Math.min(at + 2, list.length) : at + 1;
  $('rail-tab-n').textContent = `${n}/${list.length}`;
  // c (Jason, 22 Nov 2026: "Frame it as quick navigation"): the drawer is Quick navigation, a way to jump to any stop
  tab.setAttribute('aria-label', `Quick navigation: ${walking ? `walking to stop ${n}` : `stop ${n}`} of ${list.length}, ${nSeen} visited. Jump to any stop`);
}
function openRail() {
  const d = $('rail-drawer');
  openSheet(d, $('rail-tab'));
  // the stop you are at (or the leg you are walking) in the middle of the list
  const f = d.querySelector('.rg.on') || d.querySelector('[aria-current]');
  if (f) { const b = d.querySelector('.sheet-body'); b.scrollTop = Math.max(0, f.offsetTop - b.clientHeight / 2 + f.offsetHeight / 2); }
}
$('rail-tab').addEventListener('click', openRail);
// ------------------------------------------------------------ the vista drawer ---
// 9 Dec 2026, b (Jason: "The photo should show up in a side panel for vistas ... The right hand side currently has nothing - it
// can be a drawer from there"). The mirror of Quick navigation: a Petrol tab on the right edge, with the photo icon and how many
// vistas, on any map screen of a trail that has vistas (the hunt map shows every vista); it opens a drawer from the right with
// each vista's old photo full width, its credit, its then-and-now line and a "Show on map" button. A vista dot opens the same
// drawer scrolled to its photo. Vistas are adults' walk material, so the kids' screens never show the tab.
// 9 Dec 2026, e (Jason: "they shouldn't be a permanent drawer - the drawer should only appear if there is a vista on the path ...
// We are overcrowding otherwise"): the tab shows only on a grown-ups' walk leg whose line passes within VISTA_NEAR_M of a vista
// of this trail, and lists only those vistas. Every other screen, and every kids' screen, has no tab. The vista dots stay on maps.
const VISTA_SCREENS = new Set(['leg']);
const VISTA_NEAR_M = 30;
let legVerNow = null; // the version of the leg screen on show, set by renderLeg
function distToLineM(p, geo) { // metres from {lat, lng} to a [[lat, lng]] line, flat-earth (fine over a few hundred metres)
  const ky = 111320, kx = 111320 * Math.cos(p.lat * Math.PI / 180);
  const xy = ([la, ln]) => [(ln - p.lng) * kx, (la - p.lat) * ky];
  let best = Infinity;
  for (let i = 1; i < geo.length; i++) {
    const [ax, ay] = xy(geo[i - 1]), [bx, by] = xy(geo[i]), dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
  }
  return best;
}
function vistasFor(name) {
  if (name !== 'leg' || legVerNow !== 'walk' || !T || !legNow || !legNow.geo) return [];
  return poiList().filter((p) => p.kind === 'vista' && (!p.trail || p.trail === T.id) && distToLineM(p, legNow.geo) <= VISTA_NEAR_M);
}
function paintVista(name) {
  const tab = $('vista-tab'), d = $('vista-drawer');
  const list = VISTA_SCREENS.has(name) && webgl() ? vistasFor(name) : [];
  tab.hidden = !list.length;
  if (!list.length) { if (d.open) closeSheet(d, false); $('vista-list').replaceChildren(); return; }
  const n = `${list.length} old photo${list.length === 1 ? '' : 's'} on this stretch`;
  $('vista-tab-n').textContent = String(list.length);
  tab.setAttribute('aria-label', `Then and now: ${n}`);
  $('vista-sub').textContent = n;
  $('vista-list').replaceChildren(...list.map((p) => el('li', { class: 'vista-item', 'data-vista': p.id },
    p.photo ? el('img', { class: 'vista-photo', src: p.photo.file, alt: p.name, loading: 'lazy' }) : null,
    p.photo ? el('p', { class: 'poi-credit' }, p.photo.credit) : null,
    el('h3', { class: 'vista-name' }, p.name),
    p.line ? el('p', { class: 'vista-line' }, p.line) : null,
    el('div', { class: 'vista-acts' },
      el('button', { class: 'share-btn', type: 'button', onclick: () => {
        closeSheet($('vista-drawer'), false);
        if (map) map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 16.5) });
      } }, icn('map-pin'), 'Show on map'),
      el('a', { class: 'poi-go', href: mapsUrl(p.lat, p.lng, p.name), target: '_blank', rel: 'noopener' }, 'Walk here')))));
}
function openVistas(id = null) {
  const d = $('vista-drawer');
  if (!d.querySelector('[data-vista]')) return;
  openSheet(d, $('vista-tab'));
  const f = id && d.querySelector(`[data-vista="${id}"]`);
  if (f) { const b = d.querySelector('.sheet-body'); b.scrollTop = Math.max(0, f.offsetTop - 8); }
}
$('vista-tab').addEventListener('click', () => openVistas());
// 9 Dec 2026, c (Jason: "The two drawer tabs are blocking main text - can they be placed in better places"): on a screen whose map
// is up, both tabs sit inside the map's bottom corners (Quick navigation bottom left, Then and now bottom right, above the map
// credit), so they scroll away with the map and never lie over a stop's words. Each route puts them back on the screen edge first;
// showMap docks them once this screen's map is in place, so a phone with no map keeps the edge tabs and loses nothing.
// 11 Dec 2026 (Jason, on an iPhone: "Shoulder buttons on this page doesn't work"): docked, the tabs sit inside the map's own
// container, where MapLibre listens for touches to pan and zoom and cancels the browser's default; on iOS that can swallow the tap
// before it becomes a click. Their touches and presses stop at the tab, so the map never sees them.
// 19 Dec 2026: held here, not looked up, because a tab docked in a map that has just left the page is not found by id
// (the browser check caught route() stopping at dockTabs on the way from trail F's walk to trail G's).
const DOCK_TABS = [$('rail-tab'), $('vista-tab')];
for (const t of DOCK_TABS) for (const ev of ['touchstart', 'touchmove', 'touchend', 'pointerdown', 'mousedown', 'dblclick', 'wheel'])
  t.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
function dockTabs(on) {
  const tabs = DOCK_TABS;
  if (on && mapEl) { for (const t of tabs) { t.classList.add('in-map'); if (t.parentNode !== mapEl) mapEl.append(t); } return; }
  for (const t of tabs) { t.classList.remove('in-map'); if (t.parentNode !== document.body) document.body.insertBefore(t, $('rail-drawer')); }
}
{ // a swipe to the right closes it, as it came in
  const d = $('vista-drawer'); let g = null;
  d.addEventListener('touchstart', (e) => { g = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  d.addEventListener('touchend', (e) => {
    if (!g) return; const t = e.changedTouches[0], dx = t.clientX - g.x, dy = t.clientY - g.y; g = null;
    if (dx > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) closeSheet(d);
  });
}
// d: the floating top bar turns solid (white, with its words) once the stop has scrolled up to it, so nothing floats over the text
function paintWsSolid() {
  if (!document.body.classList.contains('wsfloat')) return;
  const top = $('walkstop-sheet').getBoundingClientRect().top, bar = $('appbar').getBoundingClientRect().bottom;
  document.body.classList.toggle('ws-solid', top <= bar + 4);
}
addEventListener('scroll', paintWsSolid, { passive: true });
{ // a swipe to the left closes the drawer, as it came in (the scrim, Escape and the close icon also do)
  const d = $('rail-drawer'); let g = null;
  d.addEventListener('touchstart', (e) => { g = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
  d.addEventListener('touchend', (e) => {
    if (!g) return; const t = e.changedTouches[0], dx = t.clientX - g.x, dy = t.clientY - g.y; g = null;
    if (dx < -60 && Math.abs(dx) > Math.abs(dy) * 1.5) closeSheet(d);
  });
}

// --------------------------------------------------------------------- share ---
// 22 Nov 2026 (Jason: "share button is good"): a walk and each of its stops can be shared with the phone's own share menu, as a
// link straight to it (#a-walk, #a-walk-3). Where a browser has no share menu the link is copied, and a toast says so.
async function shareLink({ title, text, hash }) {
  const url = `${location.origin}${location.pathname}#${hash}`;
  if (navigator.share) { try { await navigator.share({ title, text, url }); } catch (e) { /* closed without sharing */ } return; }
  try { await navigator.clipboard.writeText(url); toast('Link copied', { icon: 'check', attrs: { 'data-share-toast': '' } }); }
  catch (e) { toast(url, { ms: 8000, attrs: { 'data-share-toast': '' } }); }
}
const shareBtn = (aria, o) => el('button', { type: 'button', class: 'share-btn', 'data-share': '', 'aria-label': aria, onclick: () => shareLink(o) }, icn('share'), 'Share');

// --------------------------------------------------------- the keyboard rule ---
// Review item 15: the bar hides while a text box has focus, so it never sits on the on-screen keyboard and the Check button is
// never under it; on a phone the visual viewport says when the keyboard has gone again while the box keeps focus.
const isTextBox = (n) => !!(n && n.matches && n.matches('input:not([type=checkbox]):not([type=radio]), textarea'));
document.addEventListener('focusin', (e) => { if (isTextBox(e.target)) document.body.classList.add('typing'); });
// it comes back a moment after the box loses focus, never during the press that took the focus away: pressing Check moves focus
// on the press, and a bar that reappeared at once could land under the finger before the click (helper C's find, 5 Nov 2026)
document.addEventListener('focusout', (e) => {
  if (isTextBox(e.target)) setTimeout(() => { if (!isTextBox(document.activeElement)) document.body.classList.remove('typing'); }, 350);
});
if (window.visualViewport) {
  let full = visualViewport.height;
  visualViewport.addEventListener('resize', () => {
    if (!isTextBox(document.activeElement)) { full = Math.max(full, visualViewport.height); return; }
    // a phone whose keyboard has gone (the box still focused) gets its bar back; it hides again when the keyboard returns
    if (matchMedia('(pointer: coarse)').matches) document.body.classList.toggle('typing', visualViewport.height < full * 0.85);
  });
}

// ------------------------------------------------------------ swipe between stops ---
// Review item 5. On a walk stop and a kids' stop a horizontal swipe moves one stop: left for the next, right for the one before,
// in this walker's order (trail G reversed too). The bar's Next and Back do the same, and are always there. iOS keeps the screen's
// edges for its own back gesture, so a touch that starts within 24 px of either edge is left alone. A swipe commits at 60 px of
// mostly sideways movement (one and a half times more across than down); until then the page does not move, and a hint at the
// screen's side shows where it is going (Petrol once it will commit). A swipe replaces the address (history.replaceState), so
// Back in the browser is not filled with every stop swiped past. Under reduced motion the new stop appears at once.
const SWIPE = { EDGE: 24, COMMIT: 60, RATIO: 1.5 };
let sw = null;
// 05i: the sequence is stop, walk screen, next stop (and after the last stop, the walk screen to the finish), both ways: from a
// stop, left goes to the walk screen to the next stop and right to the walk screen that led here; from a walk screen, left is
// "I'm here" and right is the stop it starts from
function swipeTargets() {
  const i0 = (list, id) => list.findIndex((s) => s.id === id);
  if (current.name === 'walkstop' && T) {
    const list = walkList(T), i = i0(list, current.arg);
    return i < 0 ? null : { prev: list[i - 1] ? `#${walkHash(list[i - 1])}-go` : null, next: `#${walkHash(list[i])}-go` };
  }
  if (current.name === 'stop' && HUNT) {
    const i = i0(ORDERED, current.arg);
    return i < 0 ? null : { prev: ORDERED[i - 1] ? `#${stopHash(ORDERED[i - 1].id)}-go` : null, next: `#${stopHash(ORDERED[i].id)}-go` };
  }
  if (current.name === 'leg' && T) { const L = legInfo(legVer, current.arg); return L ? { prev: L.back, next: L.here } : null; }
  return null;
}
function swipeHint(dx) {
  const h = $('swipe-hint');
  const dir = dx < 0 ? 'next' : 'prev', t = swipeTargets();
  if (!t || !t[dir]) { h.hidden = true; return; }
  const p = Math.min(1, Math.abs(dx) / SWIPE.COMMIT);
  h.hidden = false;
  h.className = `swipe-hint ${dir === 'next' ? 'r' : 'l'}${p >= 1 ? ' go' : ''}`;
  h.querySelector('use').setAttribute('href', `#i-chevron-${dir === 'next' ? 'right' : 'left'}`);
  h.querySelector('b').textContent = ''; // text audit 2: the chevron disc says it (the hint is aria-hidden)
  h.style.opacity = String(0.35 + 0.65 * p);
  h.style.transform = `translateX(${(dir === 'next' ? 1 : -1) * (1 - p) * 36}px)`;
}
function swipeGo(dir) {
  const t = swipeTargets(), h = t && t[dir];
  if (!h) return false;
  history.replaceState(history.state, '', h);
  swipeDir = dir;
  route();
  return true;
}
{
  const m = document.querySelector('main');
  const reset = () => { sw = null; $('swipe-hint').hidden = true; };
  m.addEventListener('touchstart', (e) => {
    sw = null;
    if (!['stop', 'walkstop', 'leg'].includes(current.name) || e.touches.length !== 1 || sheetOpen()) return;
    const p = e.touches[0];
    if (p.clientX < SWIPE.EDGE || p.clientX > innerWidth - SWIPE.EDGE) return; // the iOS back gesture's edge
    if (e.target.closest('input, textarea, select, .maplibregl-map, [data-noswipe]')) return;
    sw = { x: p.clientX, y: p.clientY, dx: 0, dy: 0, h: null };
  }, { passive: true });
  m.addEventListener('touchmove', (e) => {
    if (!sw) return;
    const p = e.touches[0];
    sw.dx = p.clientX - sw.x; sw.dy = p.clientY - sw.y;
    if (sw.h == null && Math.hypot(sw.dx, sw.dy) > 10) sw.h = Math.abs(sw.dx) > Math.abs(sw.dy) * SWIPE.RATIO;
    if (sw.h) swipeHint(sw.dx); else if (sw.h === false) $('swipe-hint').hidden = true;
  }, { passive: true });
  m.addEventListener('touchend', () => {
    const s = sw; reset();
    if (s && s.h && Math.abs(s.dx) >= SWIPE.COMMIT && Math.abs(s.dx) > Math.abs(s.dy) * SWIPE.RATIO) swipeGo(s.dx < 0 ? 'next' : 'prev');
  });
  m.addEventListener('touchcancel', reset);
}
// The coach mark (the review's first mitigation for a swipe nobody can see): once ever, on the first stop opened that has a next
// stop, "Swipe for the next stop", gone at the first touch or key. It is a status message, not a picture, and never blocks a tap.
function maybeCoach() {
  if (!swipeTargets() || !swipeTargets().next || sheetOpen()) return;
  const all = readAll(); if (all.coach) return;
  all.coach = Date.now(); writeAll(all);
  const c = $('coach'); c.hidden = false;
  const off = () => { c.hidden = true; removeEventListener('pointerdown', off, true); removeEventListener('keydown', off, true); removeEventListener('hashchange', off); };
  setTimeout(() => { addEventListener('pointerdown', off, true); addEventListener('keydown', off, true); addEventListener('hashchange', off); }, 0);
  setTimeout(off, 9000);
}

// ------------------------------------------------------------ the safety gate ---
// The safety line is seen before a trail's first stop (Jason, 26 Sep 2026). ADAPTED 5 Nov 2026 (review item 3 and mockup 5): the
// kids' start and the walk overview show it as a row that opens a sheet, and the first stop a walker opens on a trail shows it
// once as a sheet over the stop, whatever way they came (the start button, a card's Start, a poster QR). Recorded per trail and
// version in ept.v1 safety: the trail's id for its kids' version (as before), "<id>-walk" for its walk.
const safetyKey = (ver) => (ver === 'walk' ? `${T.id}-walk` : T.id);
const safetyText = (ver) => (ver === 'walk' ? (T.walk.safety || T.safety) : (isCount() && HUNT.safety ? HUNT.safety : T.safety));
function safetySheet(ver, from, gate = false, stopId = null) {
  genSheet({ title: gate ? 'Before you start' : 'Safety on this trail', icon: 'triangle-alert', kind: gate ? 'safety-gate' : 'safety', from,
    body: [safetyPanel({ safety: safetyText(ver) }), gate ? el('button', { class: 'btn', type: 'button', 'data-gate-ok': '', onclick: () => closeSheet($('gen-sheet')) }, 'Got it') : null],
    focus: gate ? '[data-gate-ok]' : null,
    onClose: () => { if (gate) maybeCoach(); } });
  markSafety(safetyKey(ver), stopId == null ? 'start' : stopId); // seen once it is on screen: shown once, as the 26 Sep rule asks
}
function safetyGate(ver, stopId) {
  if (!T || safetySeen(safetyKey(ver)) != null) return false;
  safetySheet(ver, null, true, stopId);
  return true;
}
function safetyRow(ver) {
  const line = String(safetyText(ver) || ''), i = line.indexOf('. ');
  return row({ icon: 'triangle-alert', t: i > 0 ? line.slice(0, i + 1) : 'Safety on this trail', d: null, // ADAPTED 5 Nov 2026 (text audit): the alert icon says "read this"
    onclick: (e) => safetySheet(ver, e.currentTarget), attrs: { 'data-safety-row': ver } });
}
// Getting there: the version's start line (where it starts; transport and parking) and its way in, as a row and a sheet
function startRow(ver) {
  const v = T[ver] || {}, s = (isRev(T, ver) && v.start_line_rev) || v.start_line;
  if (!s) return null;
  // ADAPTED 5 Nov 2026, later: where the line begins at a hub, not at stop 1 (trail E's walk; trail G from the Hill Street end), the
  // sheet carries "To the first stop" turn by turn too
  return row({ icon: 'map-pin', t: s.where, d: s.how || null, attrs: { 'data-start-line': ver, 'data-rev-state': isRev(T, ver) ? '1' : '0' },
    onclick: (e) => {
      const list = ver === 'walk' ? walkList(T) : ORDERED, first = list[0];
      const R = ver === 'walk' ? (T.walk.route || T.route) : HUNT && HUNT.route;
      const leg = first && wayIn(T, ver) ? legOf(R, 'hub', first.id) : null;
      // fix round: the map and steps first; where it starts (transport, parking) kept under them; the way in as Written directions
      legSheet({ title: 'Getting there', kind: 'getting-there', from: e.currentTarget, top: [startLine(T, ver)], keep: leg ? [startLine(T, ver)] : [], written: wayIn(T, ver), leg, toName: first ? (ver === 'walk' ? walkTitle(first) : first.name) : '', num: 1 });
      $('gen-icon').querySelector('use').setAttribute('href', '#i-map-pin');
    } });
}

// ----------------------------------------------------------------- home ---
// The duck: an Australian wood duck, six poses cut from Jason's Gemini pose sheet by _build/cut_ducks.py.
const DUCK = { wave: 'duck-wave.webp', point: 'duck-point.webp', look: 'duck-look.webp',
  cheer: 'duck-cheer.webp', puzzled: 'duck-puzzled.webp', medal: 'duck-medal.webp' };
function duck(img, pose) { if (img) { img.dataset.pose = pose; img.src = `assets/${DUCK[pose] || DUCK.wave}`; } }
for (const img of document.querySelectorAll('img.duck')) duck(img, img.dataset.pose);

function render() {
  $('storage-warn').hidden = canStore;
  $('preview').hidden = !VERSION.startsWith('next-');
  paintEvent();
  route();
}

// ------------------------------------------------------------- welcome ---
// Phase 5b (3 Nov 2026, Jason): a welcome naming the festival and who presents the trails, shown once, the first time
// the app opens at its plain address. A #link (a poster QR, #stop-N, #c-walk-3) always goes straight to its screen. The
// words and the switch are the event block in Working files/trails/site.yaml, built into trails-data.js (event: null
// when switched off; then no welcome and no festival line). ept.v1 welcome = {id, at} once shown; a new event id shows
// the new welcome once more. Logos: see showWelcome (4 Nov 2026).
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function eventNow() {
  const ev = DATA && DATA.event;
  if (!ev || !ev.enabled || !ev.title) return null;
  const d = today(); // the phone's own date, as YYYY-MM-DD, compared as text
  if ((ev.show_from && d < ev.show_from) || (ev.show_until && d > ev.show_until)) return null;
  return ev;
}
function paintEvent() {
  const ev = eventNow();
  for (const id of ['home-kicker']) { $(id).textContent = ev ? (ev.kicker || ev.title) : ''; $(id).hidden = !ev; }
  $('about-welcome').hidden = !ev;
}
const welcomed = (ev) => { const w = readAll().welcome; return !!(w && w.id === ev.id); };
// The welcome rework (Jason, 4 Nov 2026): full-screen Petrol, white type, the duck waddling in and waving (CSS keyframes in
// index.html, still under prefers-reduced-motion), the partner row under the festival line and the sponsors on a white band
// at the bottom. Logos come from site.yaml (DATA.logos): an organisation's own file, or a placeholder, a plain outlined box
// with its name in text. Its one button takes focus; nothing moves on by itself.
function logoItem(x) {
  return el('li', { class: `logo${x.file ? '' : ' ph-logo'}`, 'data-logo': x.id },
    x.file ? el('img', { src: x.file, alt: x.name }) : el('span', { class: 'ph-name' }, x.name));
}
function paintLogos() {
  const logos = (DATA && DATA.logos) || [];
  const part = logos.filter((x) => x.kind === 'partner'), spon = logos.filter((x) => x.kind === 'sponsor');
  $('welcome-partners').replaceChildren(...part.map(logoItem));
  $('welcome-partners').hidden = !part.length;
  $('welcome-sponsors').replaceChildren(...spon.map(logoItem));
  $('welcome-band').hidden = !spon.length;
  $('welcome-band-label').textContent = (DATA && DATA.welcome && DATA.welcome.sponsor_label) || 'Supported by';
}
// ADAPTED 4 Nov 2026 (welcome fit). Jason: "east perth community group and engineers australia should probably sit on
// their own lines?" The presenters are a list in site.yaml (event.presenters, each {name, detail}): "Presented by" (or
// event.presenters_label) and then each name on its own short centred line, a detail as a smaller line under its name.
function paintPresenters(ev) {
  const pres = (Array.isArray(ev.presenters) ? ev.presenters : []).filter((p) => p && p.name);
  $('welcome-by').replaceChildren(...(pres.length ? [el('p', { class: 'by-label' }, ev.presenters_label || 'Presented by')] : []),
    ...pres.flatMap((p) => (p.detail ? [el('p', { class: 'by-name' }, p.name), el('p', { class: 'by-detail' }, p.detail)] : [el('p', { class: 'by-name' }, p.name)])));
  $('welcome-by').hidden = !pres.length;
}
// The duck intro (4 Nov 2026) plays when the welcome is shown: on the first open, and from About's "Replay intro". Under
// prefers-reduced-motion the finished welcome shows at once, the duck still. Its one button takes focus when it appears.
function showWelcome(ev) {
  stopIntro();
  $('welcome-title').textContent = ev.title;
  $('welcome-dates').textContent = ev.dates || '';
  paintPresenters(ev);
  $('welcome-go').textContent = ev.button || 'Explore the trails';
  paintLogos();
  paintInstall(); // before the intro measures the layout
  $('welcome').hidden = false;
  document.body.classList.add('welcoming');
  const all = readAll(); all.welcome = { id: ev.id, at: Date.now() }; writeAll(all); // shown once: a return visit goes straight to Home
  if (reducedMotion()) $('welcome-go').focus({ preventScroll: true }); // the dialog is labelled by its title; focus sits on its one button
  else playIntro();
}
function closeWelcome() {
  if ($('welcome').hidden) return;
  stopIntro();
  $('welcome').hidden = true; document.body.classList.remove('welcoming');
  if (document.activeElement && $('welcome').contains(document.activeElement)) document.activeElement.blur();
  if (instPending && DATA) { instPending = false; installDownload(); } // the install download's question waited for the welcome
}
// The first open: the plain address, an event switched on and in its dates, and this welcome not yet shown on this phone
function firstOpen() {
  const ev = eventNow();
  if (ev && !location.hash.replace(/^#/, '') && !welcomed(ev)) showWelcome(ev);
}
$('welcome-go').addEventListener('click', closeWelcome);
$('welcome-skip').addEventListener('click', skipIntro);
// Tab stays inside the dialog: on Skip while the intro plays (the buttons are not on screen yet), then on the button, or round
// its two buttons when "Add to your home screen" shows (ADAPTED 4 Nov 2026, the install button)
$('welcome').addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeWelcome();
  else if (e.key === 'Tab') {
    e.preventDefault();
    if (introPlaying()) { $('welcome-skip').focus(); return; }
    const btns = [$('welcome-go'), ...($('welcome-install').hidden ? [] : [$('install-btn')])];
    const i = btns.indexOf(document.activeElement);
    btns[(i < 0 ? 0 : i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
  }
});
$('about-welcome-btn').addEventListener('click', () => { const ev = eventNow(); if (ev) showWelcome(ev); });

// --------------------------------------------------------------- the intro ---
// Jason, 4 Nov 2026: "the animation is too basic, give me something more cinematic that looks premium, use the duck's
// animation style to animate the intro screen, flying in with a treasure map in its beak, drops the scroll and it unfurls
// into our intro screen vertically". Art chosen: "paper rolls, duck stays on screen he's our mascot". Art and placement
// numbers: Working files/art/intro/ (copied into assets/intro/ by _build/make_intro_assets.py, which also checks BEAK).
// The sequence, about 5.5 s: the duck flies in from the left over Petrol (a three-frame flap, a bob, a rising arc that
// slows as it arrives, the motes drifting the other way); at the centre it lets go (the release frames, tilted nose-down to
// watch); the scroll tumbles toward the viewer, growing, and lands with a squash, dust and sparkles; it becomes the
// parchment's two rolls, the duck turns front-on and perches on the top roll; the parchment unrolls (the top roll stays,
// the bottom roll travels down with anticipation, overshoot and settle) while the whole scroll rises into place, the words
// appearing as the paper reaches them; the sponsor band rises last. Then the duck idles: a slow bob and a wing flick.
// Web Animations only, no library: transform and opacity, run by the compositor. Physical motion (the flight, the fall)
// is sampled in JS every 20 ms into linear keyframes; the unroll uses cubic-bezier segments. Every animation's last frame
// is the welcome's own CSS layout, so Skip (finish them all), the natural end and reduced motion all land on one still
// welcome; the animations are then cancelled and nothing is left holding a style.
const INTRO = { fly0: 150, release: 2250, land: 3050, turn: 3300, un0: 3450, un1: 4850 };
const BEAK = [452 / 520, 248 / 536]; // the scroll's centre in the 520 x 536 flight frames (make_intro_assets.py checks it)
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let intro = null; // {tok, anims, idle}
let introToken = 0;
const introPlaying = () => $('welcome').classList.contains('playing');
function cubicBezier(x1, y1, x2, y2) { // the CSS timing function, as a function of progress
  const f = (a, b, t) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
  return (x) => { let lo = 0, hi = 1; for (let i = 0; i < 28; i++) { const m = (lo + hi) / 2; if (f(x1, x2, m) < x) lo = m; else hi = m; } return f(y1, y2, (lo + hi) / 2); };
}
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (v) => { v = clamp01(v); return v * v * (3 - 2 * v); };
const backOut = (v) => { v = clamp01(v) - 1; return 1 + 2.4 * v * v * v + 1.4 * v * v; };
function stopIntro() {
  introToken++;
  if (intro) for (const a of [...intro.anims, ...intro.idle]) a.cancel();
  intro = null;
  $('welcome').classList.remove('playing', 'pre');
  $('welcome-skip').hidden = true;
}
function skipIntro() {
  if (!intro) return;
  if (!intro.anims.length) settleIntro(intro.tok); // still loading the art: straight to the finished welcome
  else for (const a of intro.anims) a.finish();
}
async function playIntro() {
  const tok = ++introToken, w = $('welcome');
  intro = { tok, anims: [], idle: [] };
  w.classList.add('playing', 'pre'); w.scrollTop = 0;
  $('welcome-skip').hidden = false; $('welcome-skip').focus({ preventScroll: true });
  // preload and decode every frame (and the parchment's two backgrounds) before the first move; give up after 4 s
  const bg = ['parchment-surface', 'parchment-surface-tile'].map((n) => { const i = new Image(); i.src = `assets/intro/${n}.webp`; return i; });
  const ready = Promise.all([...w.querySelectorAll('img'), ...bg].map((i) => i.decode().then(() => true, () => false)))
    .then((r) => document.fonts.ready.then(() => r.every(Boolean)));
  const ok = await Promise.race([ready, new Promise((res) => setTimeout(() => res(false), 4000))]);
  if (!intro || intro.tok !== tok || intro.settled || w.hidden) return; // closed, replayed or skipped while loading
  if (!ok) { settleIntro(tok); return; } // the art did not arrive in time: the finished welcome, at once
  buildIntro();
  w.classList.remove('pre');
  Promise.all(intro.anims.map((a) => a.finished)).then(() => settleIntro(tok), () => {});
}
function settleIntro(tok) {
  if (!intro || intro.tok !== tok || intro.settled) return;
  intro.settled = true;
  for (const a of intro.anims) a.cancel();
  intro.anims = [];
  const w = $('welcome');
  w.classList.remove('playing', 'pre');
  $('welcome-skip').hidden = true;
  paintInstall(); // an install event that came during the intro shows its button now, with the scroll at rest
  if (w.hidden) return;
  $('welcome-go').focus({ preventScroll: true });
  idleDuck();
}
function idleDuck() { // gently alive: a slow bob with its shadow, a wing flick every six seconds, the motes twinkling
  if (!intro || reducedMotion()) return;
  const d = $('welcome-duck');
  const add = (el, kf, o) => { const a = el.animate(kf, { fill: 'none', iterations: Infinity, ...o }); a.id = 'intro-idle'; intro.idle.push(a); };
  const bob = { duration: 1700, direction: 'alternate', easing: 'ease-in-out' };
  add(d.querySelector('.d-bob'), [{ transform: 'translateY(0)' }, { transform: 'translateY(-5px)' }], bob);
  add(d.querySelector('.wp-shade'), [{ transform: 'scaleX(1)', opacity: 1 }, { transform: 'scaleX(.84)', opacity: 0.65 }], bob);
  const flick = (up) => [{ offset: 0, opacity: up ? 0 : 1, easing: 'step-end' }, { offset: 0.92, opacity: up ? 1 : 0, easing: 'step-end' }, { offset: 0.96, opacity: up ? 0 : 1, easing: 'step-end' }, { offset: 1, opacity: up ? 0 : 1 }];
  add(d.querySelector('.t-a'), flick(true), { duration: 6000, delay: 900 });
  add(d.querySelector('.t-b'), flick(false), { duration: 6000, delay: 900 });
  [...document.querySelectorAll('#welcome .wfx img')].forEach((m, i) => add(m, [{ opacity: 0.3 }, { opacity: 0.12 }], { duration: 2600 + 500 * (i % 4), direction: 'alternate', easing: 'ease-in-out', delay: 300 * i }));
}
function buildIntro() {
  const T = INTRO, w = $('welcome'), P = $('welcome-parch'), fly = $('welcome-fly');
  const pr = P.getBoundingClientRect(), pw = pr.width, vw = w.clientWidth, vh = w.clientHeight;
  const rel = (e) => { const r = e.getBoundingClientRect(); return { x: r.left - pr.left, y: r.top - pr.top, w: r.width, h: r.height }; };
  const topEl = P.querySelector('.wp-top'), botEl = P.querySelector('.wp-bot'), clip = P.querySelector('.wp-clip'), sheet = P.querySelector('.wp-sheet');
  const top = rel(topEl), bot = rel(botEl), rest = rel($('welcome-duck'));
  const H = sheet.offsetHeight, ov = pw * 39 / 760, g = rel(clip).y - ov - top.y, D = bot.y - top.y, over = Math.min(16, ov - 3);
  const L = { x: top.x + top.w / 2, y: top.y + top.h / 2 }; // where the scroll lands: the top roll's centre
  const shift = Math.round(Math.max(-40, vh * 0.46 - (pr.top + L.y))); // the scroll lands a little above the middle of the screen
  const anim = (el, kf, delay, duration, easing = 'linear') => {
    const a = el.animate(kf, { delay, duration, easing, fill: 'both' }); a.id = 'intro'; intro.anims.push(a); return a;
  };
  const track = (el, t0, t1, fn) => {
    const n = Math.max(2, Math.ceil((t1 - t0) / 20)), kf = [];
    for (let i = 0; i <= n; i++) kf.push({ offset: i / n, ...fn(t0 + (t1 - t0) * i / n) });
    return anim(el, kf, t0, t1 - t0);
  };
  const frames = (imgs, steps, t1) => imgs.forEach((img, k) => { // one picture showing at a time, swapped on the beat
    const t0 = steps[0][0], kf = steps.map(([t, i]) => ({ offset: (t - t0) / (t1 - t0), opacity: i === k ? 1 : 0, easing: 'step-end' }));
    kf.push({ offset: 1, opacity: 0 });
    anim(img, kf, t0, t1 - t0);
  });
  const shown = (el, from, to) => anim(el, [{ opacity: 0, easing: 'step-end' }, { offset: from / to, opacity: 1, easing: 'step-end' }, { opacity: 0 }], 0, to); // visible from..to, hidden after

  // the duck in flight: 0.55 of the roll's width, its scroll 42% of the falling scroll's file size (the art notes)
  const fd = fly.querySelector('.f-duck'), fdw = fd.offsetWidth, fdh = fd.offsetHeight;
  const fall = Math.min(170, vh * 0.2);
  const B = { x: L.x - pw * 0.02, y: L.y - fall }; // the scroll's centre at the moment it is let go
  const Dr = { x: B.x - BEAK[0] * fdw, y: B.y - BEAK[1] * fdh }; // the duck's top-left then
  const P0 = { x: -pr.left - fdw - 10, y: Dr.y + 80 }, P1 = { x: Dr.x - vw * 0.3, y: Dr.y - 60 };
  const flyEase = cubicBezier(0.3, 0.5, 0.4, 1);
  const sT = (rest.w * 1.3) / fdw, cR = { x: rest.x + rest.w / 2, y: rest.y + rest.h / 2 };
  const hoverAt = (t) => { const v = t - T.release; return { x: Dr.x + 8 * Math.sin(Math.min(v, 900) / 900 * Math.PI / 2), y: Dr.y - 16 * backOut(v / 380), s: 1 }; };
  const glide0 = T.turn - 380;
  const duckAt = (t) => {
    if (t <= T.release) {
      const e = flyEase(clamp01((t - T.fly0) / (T.release - T.fly0))), m = 1 - e;
      return { x: m * m * P0.x + 2 * m * e * P1.x + e * e * Dr.x, y: m * m * P0.y + 2 * m * e * P1.y + e * e * Dr.y, s: 0.82 + 0.18 * e };
    }
    if (t <= glide0) return hoverAt(t);
    const a = hoverAt(glide0), e = smooth((t - glide0) / 380), s = 1 + (sT - 1) * e;
    const tx = cR.x - s * fdw / 2, ty = cR.y - s * fdh * 0.62;
    return { x: a.x + (tx - a.x) * e, y: a.y + (ty - a.y) * e, s };
  };
  track(fd, T.fly0, T.turn, (t) => { const p = duckAt(t); return { transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${p.s.toFixed(4)})` }; });
  shown(fd, 0, T.turn);
  const phase = (t) => (t < T.release ? (t - T.fly0) / 400 : (T.release - T.fly0) / 400 + (t - T.release) / 460) % 1;
  track(fd.querySelector('.f-bob'), T.fly0, T.turn, (t) => {
    const s = Math.sin(2 * Math.PI * (phase(t) - 0.375)), q = 1 - 0.88 * clamp01((t - (T.turn - 150)) / 150) ** 2;
    return { transform: `translateY(${(-4 * s).toFixed(2)}px) rotate(${(1.5 * s).toFixed(2)}deg) scaleX(${q.toFixed(3)})` };
  });
  track(fd.querySelector('.f-tilt'), T.release, T.turn, (t) => { // nose-down to watch the scroll, then level again to turn
    const r = 8 * backOut((t - T.release) / 320) * (1 - smooth((t - (T.turn - 320)) / 220));
    return { transform: `rotate(${r.toFixed(2)}deg)` };
  });
  const flap = [];
  for (let t = T.fly0, i = 0; t < T.turn; t += t < T.release ? 100 : 115, i++) flap.push([t, [0, 1, 2, 1][i % 4] + (t >= T.release ? 3 : 0)]);
  frames([...fd.querySelectorAll('img')], flap, T.turn);
  const ds = fly.querySelector('.f-dshadow'), groundY = L.y + top.h * 0.5 - 8; // the duck's shadow on the ground far below
  track(ds, T.fly0, T.land, (t) => {
    const p = duckAt(t), o = 0.55 * clamp01((t - T.fly0) / 1400) * (1 - clamp01((t - T.release) / 500));
    return { transform: `translate(${(p.x + p.s * fdw * 0.5 - 55).toFixed(1)}px, ${groundY.toFixed(1)}px)`, opacity: o.toFixed(3) };
  });

  // the scroll: let go at the beak, it tumbles toward the viewer, growing, and lands as the parchment's rolls
  const fs = fly.querySelector('.f-scroll'), sw0 = (300 * 0.42 * fdw / 520) / pw, sw1 = 0.98, tf = T.land - T.release;
  const sq = (v) => Math.exp(-4.5 * v) * Math.sin(Math.PI * v / 0.28); // the landing's squash and rebound
  track(fs, T.release, T.land + 380, (t) => {
    let x, y, s, sx = 1, sy = 1, r;
    if (t <= T.land) {
      const u = (t - T.release) / tf;
      x = B.x + (L.x - B.x) * smooth(u); y = B.y + (L.y - B.y) * u * u; s = sw0 * (sw1 / sw0) ** (u ** 1.25); r = 7 * Math.sin(2 * Math.PI * u);
    } else {
      const v = (t - T.land) / 380, a = sq(v);
      x = L.x; y = L.y + 4 * a; s = sw1; sx = 1 + 0.1 * a; sy = 1 - 0.16 * a; r = 0;
    }
    return { transform: `translate(${(x - pw / 2).toFixed(1)}px, ${(y - pw / 2).toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${(s * sx).toFixed(4)}, ${(s * sy).toFixed(4)})` };
  });
  const fsEnd = T.land + 300; // hidden until let go; crossfades into the rolls just after it lands
  anim(fs, [{ opacity: 0, easing: 'step-end' }, { offset: T.release / fsEnd, opacity: 1 }, { offset: (T.land + 120) / fsEnd, opacity: 1 }, { opacity: 0 }], 0, fsEnd);
  frames([...fs.querySelectorAll('img')], [[T.release, 0], [T.release + 0.3 * tf, 1], [T.release + 0.55 * tf, 2], [T.release + 0.78 * tf, 3]], T.land + 300);
  const sh = fly.querySelector('.f-shadow'), shw = sh.offsetWidth;
  track(sh, T.release, T.land + 520, (t) => {
    const u = clamp01((t - T.release) / tf), o = 0.85 * u * u * (1 - clamp01((t - T.land - 160) / 360));
    return { transform: `translate(${(L.x - shw / 2).toFixed(1)}px, ${(L.y + top.h * 0.42 - 13).toFixed(1)}px) scaleX(${(0.2 + 0.8 * u * u).toFixed(3)})`, opacity: o.toFixed(3) };
  });
  for (const el of [topEl, botEl]) anim(el, [{ opacity: 0 }, { opacity: 1 }], T.land + 120, 180, 'ease-out');
  // dust from both ends of the landed roll, sparkles above it
  const fx = [...fly.querySelectorAll('.f-fx')], dust = fx.filter((e) => e.dataset.fx === 'dust'), spark = fx.filter((e) => e.dataset.fx === 'spark');
  [[0.2, -1, 0.04], [0.26, 1, 0.02], [0.15, -1, -0.1], [0.11, 1, -0.12]].forEach(([size, dir, dy], i) => {
    const e = dust[i], wd = pw * size, hd = wd * e.naturalHeight / e.naturalWidth;
    e.style.width = `${wd}px`;
    const cx = L.x + dir * top.w * 0.4 - wd / 2, cy = L.y + top.h * (0.18 + dy) - hd / 2, at = (dx, ddy, s) => `translate(${(cx + dx).toFixed(1)}px, ${(cy + ddy).toFixed(1)}px) scale(${s})`;
    anim(e, [{ opacity: 0, transform: at(0, 0, 0.35) }, { offset: 0.12, opacity: 1, transform: at(dir * pw * 0.02, -2, 0.6) }, { offset: 0.45, opacity: 0.9 }, { opacity: 0, transform: at(dir * pw * 0.13, -16, 1.15) }],
      T.land + 20 + i * 45, 640, 'cubic-bezier(.15,.7,.3,1)');
  });
  const twinkle = (e, size, x, y, delay) => {
    const ws = pw * size; e.style.width = `${ws}px`;
    const at = (s, r) => `translate(${(x - ws / 2).toFixed(1)}px, ${(y - ws / 2).toFixed(1)}px) rotate(${r}deg) scale(${s})`;
    anim(e, [{ opacity: 1, transform: at(0, -40), easing: 'cubic-bezier(.2,.9,.3,1.3)' }, { offset: 0.3, transform: at(1.15, 8) }, { offset: 0.45, transform: at(1, 0) },
      { offset: 0.75, opacity: 1, transform: at(1, 0) }, { opacity: 0, transform: at(0.5, 20) }], delay, 820);
  };
  twinkle(spark[0], 0.13, L.x - pw * 0.3, L.y - pw * 0.15, T.land + 60);
  twinkle(spark[1], 0.08, L.x + pw * 0.33, L.y - pw * 0.19, T.land + 150);
  twinkle(spark[2], 0.06, L.x + pw * 0.06, L.y - pw * 0.26, T.land + 240);

  // the duck turns front-on and perches on the top roll (the flight duck squeezes to nothing, the settled one opens out)
  const dk = $('welcome-duck');
  anim(dk, [{ opacity: 0, easing: 'step-end' }, { opacity: 1 }], 0, T.turn);
  anim(dk.querySelector('.d-bob'), [{ transform: 'translateY(-10px) scaleX(.12)', easing: 'cubic-bezier(.2,.8,.3,1)' }, { offset: 0.38, transform: 'translateY(3px) scaleX(1.08)', easing: 'ease-in-out' },
    { offset: 0.68, transform: 'translateY(-2px) scaleX(.98)', easing: 'ease-in-out' }, { transform: 'none' }], T.turn, 520);
  anim(dk.querySelector('.wp-shade'), [{ opacity: 0 }, { opacity: 1 }], T.turn + 80, 300, 'ease-out');

  // the unroll: the top roll stays, the bottom roll gathers, rolls down past its mark and settles; the sheet is revealed
  // from the top by two opposite transforms (the clip box moves down, the sheet inside it moves up by the same amount), so
  // nothing but transform animates. The whole scroll rises into place over the same beat.
  const U = [[0, 0, [0.45, 0, 0.55, 1]], [0.12, -5, [0.3, 0.12, 0.2, 1]], [0.74, D + over, [0.45, 0, 0.55, 1]], [0.88, D - 4, [0.45, 0, 0.55, 1]], [1, D]];
  const ukf = (f) => U.map(([o, d, e]) => ({ offset: o, transform: f(d), ...(e ? { easing: `cubic-bezier(${e.join(',')})` } : {}) }));
  const ud = T.un1 - T.un0;
  anim(botEl, ukf((d) => `translateY(${(d - D).toFixed(1)}px)`), T.un0, ud);
  anim(clip, ukf((d) => `translateY(${(d - g - H).toFixed(1)}px)`), T.un0, ud);
  anim(sheet, ukf((d) => `translateY(${(H - d + g).toFixed(1)}px)`), T.un0, ud);
  anim(P, [{ transform: `translateY(${shift}px)`, easing: 'cubic-bezier(.45,0,.55,1)' }, { offset: 0.12, transform: `translateY(${shift + 3}px)`, easing: 'cubic-bezier(.35,0,.25,1)' },
    { offset: 0.82, transform: 'translateY(-3px)', easing: 'ease-in-out' }, { transform: 'none' }], T.un0, ud);
  const dAt = (t) => { // the bottom roll's travel at time t, from the same segments
    const o = clamp01((t - T.un0) / ud);
    for (let i = 0; i < U.length - 1; i++) if (o <= U[i + 1][0]) return U[i][1] + (U[i + 1][1] - U[i][1]) * cubicBezier(...U[i][2])((o - U[i][0]) / (U[i + 1][0] - U[i][0]));
    return D;
  };
  const revealAt = (y) => { for (let t = T.un0; t <= T.un1; t += 8) if (dAt(t) - g >= y) return t; return T.un1; };
  let goAt = T.un1;
  // ADAPTED 4 Nov 2026 (welcome fit): the presenters' lines appear one by one as the paper reaches each (they sit in one
  // box, #welcome-by), so each line's place is read from the layout, relative to the sheet
  const sTop = sheet.getBoundingClientRect().top;
  for (const el of [...sheet.children].flatMap((e) => (e.id === 'welcome-by' ? [...e.children] : [e]))) {
    if (el.hidden || !el.offsetHeight) continue;
    const r = el.getBoundingClientRect();
    const t = revealAt(r.top - sTop + r.height * 0.35);
    if (el.id === 'welcome-go') {
      goAt = t;
      const a = anim(el, [{ opacity: 0, transform: 'scale(.9)', easing: 'cubic-bezier(.2,.8,.3,1)' }, { offset: 0.6, opacity: 1, transform: 'scale(1.04)', easing: 'ease-in-out' }, { opacity: 1, transform: 'none' }], t, 560);
      a.finished.then(() => { if (intro && intro.tok === introToken && !w.hidden) el.focus({ preventScroll: true }); }, () => {}); // focus lands on the button as it appears
    } else anim(el, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], t - 40, 420, 'cubic-bezier(.2,.7,.3,1)');
  }
  twinkle(spark[3], 0.08, pw * 0.07, top.y + top.h * 0.25, T.un1 - 150);
  twinkle(spark[4], 0.06, pw * 0.93, bot.y + bot.h * 0.3, Math.max(T.un1, goAt));
  anim($('welcome-band'), [{ opacity: 0, transform: 'translateY(56px)' }, { opacity: 1, transform: 'none' }], T.un1 - 250, 650, 'cubic-bezier(.2,1.25,.4,1)');
  // the motes: in from nothing, drifting left as the duck flies right (the bigger, nearer ones further), at rest by the end
  [...w.querySelectorAll('.wfx img')].forEach((m, i) => {
    const dx = 18 + m.offsetWidth * 4;
    anim(m, [{ opacity: 0, transform: `translateX(${dx}px)` }, { offset: 0.15, opacity: 0.5 }, { offset: 0.55, opacity: 0.2 }, { offset: 0.8, opacity: 0.45 }, { opacity: 0.3, transform: 'none' }], 0, T.un1 + 200 * (i % 3), 'cubic-bezier(.3,.4,.4,1)');
  });
}

// Home (Phase 5b, Jason, 3 Nov 2026: "our landing page should be tiles, no point having a map on that page, the map is
// for when you open things"): a tile per trail, its colour as a band (the row of hub tiles went on 4 Nov 2026). No map, so MapLibre is
// never loaded on Home; it loads the first time a trail, a hub, a walk or a hunt map opens.
const adultsOnly = (t) => !!(t && t.kids && t.kids.adults_only); // 10 Nov 2026 (trail F): no kids' version, by design
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
function versionChips(t) {
  const count = isCount(huntOf(t));
  return el('span', { class: 'vers' },
    el('span', { class: `v${t.kids.available ? '' : ' later'}`, 'data-v': 'kids' }, t.kids.available ? (count ? 'Count geckos with the kids' : 'Hunt with the kids') : adultsOnly(t) ? 'Grown-ups only' : 'Kids’ hunt coming soon'),
    el('span', { class: `v${t.walk.available ? '' : ' later'}`, 'data-v': 'walk' }, t.walk.available ? 'Walk and talk' : 'Walk and talk coming soon'));
}
// 4 Nov 2026, the design pass: a photo on each trail's tile (site.yaml home.tiles; decorative inside the link, so alt "")
const tilePic = (id) => { const p = ((DATA && DATA.home && DATA.home.tiles) || {})[id]; return p && p.image ? el('img', { class: 'ph', src: p.image, alt: '', width: 640, height: 480 }) : null; }; // 4:3 since the carousel (4 Nov 2026)
// What a tile offers for the Home choice: where it opens, the figures it shows and its one version chip. With no choice,
// the tile links the trail (#a), which opens its default version (versionFor, 4 Nov 2026). A kids' choice on a trail with no kids' version yet
// says so and offers the grown-ups' walk instead.
function tileFor(t, who) {
  const count = isCount(huntOf(t));
  const walkFigs = t.walk.available ? figs(t.walk.minutes, t.walk.distance_m) : '';
  if (!who) {
    // 4 Nov 2026 (Jason's queued change): before anyone picks Kids or Grown-ups, each card shows both versions' own times,
    // from their own routes ("Kids' hunt 1 hr 15 min · Walk 45 min"). The trail file's minutes is never shown: trail A's 60
    // was the old hunt's figure, neither version's
    const times = [t.kids.available && t.kids.minutes ? `${count ? 'Gecko count' : 'Kids’ hunt'} ${durShort(t.kids.minutes)}` : null,
      t.walk.available && t.walk.minutes ? `Walk ${durShort(t.walk.minutes)}` : null].filter(Boolean);
    return { href: `#${t.id}`, meta: times.join(' · ') }; // ADAPTED 5 Nov 2026 (text audit): the "Choose Kids or Grown-ups" helper went
  }
  const low = (s) => s.replace(/^About/, 'about'); // "Walk and talk: about ..." after the colon
  const chip = (text, later = false, v = who) => el('span', { class: 'vers' }, el('span', { class: `v${later ? ' later' : ''}`, 'data-v': v }, text));
  if (who === 'walk') {
    return t.walk.available ? { href: `#${t.id}-walk`, meta: `Walk and talk: ${low(walkFigs)}`, chips: chip('Walk and talk') }
      : { href: `#${t.id}`, meta: 'Walk and talk coming soon', chips: chip('Walk and talk coming soon', true) };
  }
  if (t.kids.available) {
    const kf = figs(t.kids.minutes, t.kids.distance_m);
    const label = count ? 'Count geckos with the kids' : 'Kids’ hunt';
    return { href: `#${t.id}-kids`, meta: `${count ? 'Gecko count' : 'Kids’ hunt'}: ${low(kf)}`, chips: chip(label) };
  }
  // 10 Nov 2026 (trail F, Jason: "adults only - not quite suitable for children"): no kids' version is coming, so say so
  if (adultsOnly(t) && t.walk.available) return { href: `#${t.id}-walk`, meta: `Grown-ups only: ${walkFigs.replace(/^About/, 'about')}`, chips: chip('Grown-ups only', false, 'walk') };
  return t.walk.available
    ? { href: `#${t.id}-walk`, meta: `Kids’ hunt coming soon. The grown-ups’ walk is ready: ${walkFigs.replace(/^About/, 'about')}`, chips: chip('Try the grown-ups’ walk', false, 'walk') }
    : { href: `#${t.id}`, meta: 'Kids’ hunt coming soon', chips: chip('Kids’ hunt coming soon', true) };
}
// ADAPTED 4 Nov 2026 (Home carousel): a card is a tall slide, its photograph on top, then the colour band with its letter, then
// the words. ADAPTED 5 Nov 2026 (review item 4, mockup 3): compact. The figures are icons with numbers on one line (time,
// distance, stops, and stars under Kids), the start point is one map-pin line, and the card carries a Start or Carry on button
// that opens the version's next stop in one tap (the hunt's first unsolved stop, the walk's first unvisited). The card's name is
// the link to the version's start screen, stretched over the card (.cover), so a tap anywhere else on the card opens that. The
// chip and the progress sentence went (they repeated the figures). With no choice yet, the line of both versions' times stays.
const firstStop = (t, ver) => { // the stop a card's Start opens: the first not done, in this walker's order
  if (ver === 'walk') { const l = isRev(t, 'walk') ? [...walkStops(t)].reverse() : walkStops(t), seen = walkSeen(t.id); return l.find((s) => !seen[s.id]) || l[0]; }
  const h = huntOf(t); if (!h) return null;
  const l = isRev(t, 'kids') && !isCount(h) ? [...h.ORDERED].reverse() : h.ORDERED, s = load(t.id);
  return l.find((st) => !s.stops[st.id]?.done) || l[0];
};
function cardFigs(t, ver, meta) {
  const v = t[ver] || {}, h = huntOf(t), p = progressOf(t);
  const n = ver === 'walk' ? walkStops(t).length : h ? h.ORDERED.length : 0;
  const w = ver === 'walk' ? walkProgress(t) : null;
  const fig = (icon, text) => el('span', {}, icn(icon), text);
  // 05f: the walk's progress shows as "6/6" by its tick (it read "6 of 6 seen", which ran the row off a 360 px card); the words
  // join the figures' name
  return el('span', { class: 'ifigs', 'data-meta': '', role: 'img', 'aria-label': meta + (n ? `, ${n} stops` : '') + (w && w.seen ? `, ${w.seen} of ${w.of} seen` : '') },
    v.minutes ? fig('clock', durShort(v.minutes)) : null, v.distance_m ? fig('route', km(v.distance_m)) : null, n ? fig('list', `${n}`) : null, // text audit 2: the list icon says stops
    ver === 'kids' && h ? el('span', { 'data-card-stars': p ? p.stars : 0 }, el('span', { class: `star${p && p.stars ? ' on' : ''}`, 'aria-hidden': 'true' }), p ? `${p.stars}/${starsMax(h)}` : `${starsMax(h)}`) : null, // fix round: "0/25", so starting a trail never wraps the line and grows Home (helper E's find)
    ver === 'kids' && p && p.count && p.geckos ? fig('check', geckoWord(p.geckos)) : null,
    w && w.seen ? fig('check', `${w.seen}/${w.of}`) : null);
}
function trailCard(t) {
  const who = whoNow(), tile = tileFor(t, who);
  const ver = /-kids$/.test(tile.href) ? 'kids' : /-walk$/.test(tile.href) ? 'walk' : null;
  const v = ver ? t[ver] : t[versionFor(t) || 'walk'] || {}, start = (ver && isRev(t, ver) && v.start_line_rev) || v.start_line;
  const p = progressOf(t), w = walkProgress(t), go = ver ? firstStop(t, ver) : null;
  const count = isCount(huntOf(t));
  const carry = ver === 'kids' ? !!(p && (p.done || p.geckos)) : ver === 'walk' ? !!(w && w.seen) : false;
  const goText = ver === 'kids' ? (count ? (carry ? 'Carry on counting' : 'Start counting') : (carry ? 'Carry on the hunt' : 'Start the hunt'))
    : carry ? 'Carry on the walk' : 'Start the walk';
  const goShort = carry ? 'Carry on' : 'Start'; // text audit 2: one word on the button; goText is in its name
  return el('div', { class: 'tcard', 'data-card': t.id, style: trailVars(t) },
    tilePic(t.id),
    el('span', { class: 'band' }, el('span', {}, `Trail ${t.id.toUpperCase()}`), el('span', { class: 'badge', 'aria-hidden': 'true' }, t.id.toUpperCase())),
    el('span', { class: 'body' },
      // 05h: with no choice yet the photo is grey and a tap on the card points at Kids | Grown-ups instead of opening the trail
      // (Home's nowho, below); the link's name says so
      el('a', { class: 'trail-card cover t', href: tile.href, 'data-trail': t.id, 'aria-label': who ? null : `${t.name}. Choose Kids or Grown-ups first` }, t.name),
      // with no choice yet: each version's time behind its icon (smile, the kids'; users, the walk), the words as the name (text audit)
      ver ? cardFigs(t, ver, tile.meta) : el('span', { class: 'ifigs', 'data-meta': tile.meta, role: 'img', 'aria-label': tile.meta },
        t.kids.available && t.kids.minutes ? el('span', {}, icn('smile'), durShort(t.kids.minutes)) : null,
        t.walk.available && t.walk.minutes ? el('span', {}, icn('users'), durShort(t.walk.minutes)) : null),
      t.walk.time_note && who !== 'kids' ? el('span', { class: 'd tn', 'data-time-note': '' }, t.walk.time_note) : null,
      // 10 Nov 2026 (trail F): under Kids, a grown-ups-only trail says so in the row the time note uses under Grown-ups
      who === 'kids' && adultsOnly(t) ? el('span', { class: 'd tn', 'data-adults-only': '' }, 'Grown-ups only') : null,
      // 05f: the words in their own span, clamped to two lines, so a long start line never makes a card taller
      start ? el('span', { class: 'start-at', 'data-start-at': '' }, icn('map-pin'), el('span', { class: 'sa' }, start.where.replace(/\.$/, ''))) : el('span', { class: 'd', 'data-hubs': '' }, hubsLine(t)),
      // 10 Nov 2026 (Jason: "should grey out the button for graveyard tour if kids are selected"): under Kids, a grown-ups-only
      // trail's Start is a disabled button, greyed, in the same place
      // and the button itself says why (the "Grown-ups only" note row is squeezed out when the start line takes two lines)
      who === 'kids' && adultsOnly(t) ? el('button', { class: 'go off', type: 'button', disabled: true, 'data-go': 'off', 'aria-label': `Grown-ups only: trail ${t.id.toUpperCase()}, ${t.name}` },
        icn('users'), 'Grown-ups only')
        : ver && go ? el('a', { class: 'go', href: `#${ver === 'walk' ? walkHash(go, t.id) : `${t.id}-kids-${go.id}`}`, 'data-go': ver, 'aria-label': `${goText}: trail ${t.id.toUpperCase()}, ${t.name}` },
          icn('play'), goShort) : null));
}
// (hubTile, the "Where to start" row's hub tiles, removed 4 Nov 2026: hub cards go, Jason: "Now that we have pit stops we really
// don't need to provide the starting locations either - those can go." Each version's start line says where it starts.)
const geckoWord = (n) => `${n} gecko${n === 1 ? '' : 's'}`;
function walkLine(t) {
  const w = walkProgress(t);
  if (!w || !w.seen) return '';
  return w.seen >= w.of ? 'Your walk: every stop visited.' : `Your walk: ${w.seen} of ${w.of} stops visited.`;
}
function comingCard(c) {
  // a neutral placeholder (4 Nov 2026, trail F) shows its letter and "Coming soon" only: no hub, no topic, no photo, just a
  // plain drawn panel where the photo would be, so six tiles sit evenly two across
  // ADAPTED 5 Nov 2026: the card is a box; its name is the link, stretched over it (.cover), as on a live trail's card
  if (c.neutral) {
    return el('div', { class: 'tcard soon neutral', 'data-card': c.id },
      el('span', { class: 'ph ph-blank', 'aria-hidden': 'true' }),
      el('span', { class: 'band' }, el('span', {}, `Trail ${c.id.toUpperCase()}`), el('span', { class: 'badge', 'aria-hidden': 'true' }, c.id.toUpperCase())),
      el('span', { class: 'body' }, el('a', { class: 'trail-card cover t', href: `#${c.id}`, 'data-trail': c.id, 'aria-label': `Trail ${c.id.toUpperCase()}. Coming soon.` }, 'Coming soon')));
  }
  return el('div', { class: 'tcard soon', 'data-card': c.id },
    tilePic(c.id),
    el('span', { class: 'band' }, el('span', {}, `Trail ${c.id.toUpperCase()}`), el('span', { class: 'badge', 'aria-hidden': 'true' }, c.id.toUpperCase())),
    el('span', { class: 'body' },
      el('a', { class: 'trail-card cover t', href: `#${c.id}`, 'data-trail': c.id }, c.name),
      el('span', { class: 'd', 'data-hubs': '' }, hubsLine(c)),
      el('span', { class: 'd', 'data-v': 'soon' }, 'Coming soon')));
}
function renderHome(fade = false) { // fade: a choice was just made on Home, so the grey photos fade to colour (05h)
  const box = $('trail-cards'); box.replaceChildren();
  $('who-box').hidden = !DATA;
  $('home-note').textContent = DATA ? '' : (navigator.onLine ? 'The trails could not load. Tap Reload at the top, or try again soon.'
    : 'You are offline. Connect once to load the trails; after that trail A works without signal.');
  $('trails-car').hidden = !DATA;
  if (!DATA) { $('save-open').hidden = true; return; }
  paintWho();
  paintStarsHome();
  // cards in letter order, live and coming soon together (4 Nov 2026: with G live and F and H to come, A to H reads in order),
  // one slide each in the carousel
  const tiles = [...DATA.trails.map((t) => [t.id, () => trailCard(t)]), ...(DATA.coming || []).map((c) => [c.id, () => comingCard(c)])];
  carMount(tiles.sort((a, b) => a[0].localeCompare(b[0])).map(([, make]) => make()));
  paintNoWho(fade);
  noteUnsaved(box).then(carClones); // an offline note on a card is copied onto its clone too
  renderSave();
}

// ------------------------------------------------------------- the carousel ---
// 4 Nov 2026, Jason: "make the trails a carousel that scrolls horizontally and wraps at both ends". The track (#trail-cards) is
// a native scroller with mandatory scroll snap, one slide per trail in letter order, each a group labelled "Trail C, 3 of 8".
// THE WRAP: CAR_LEAD copies of the last slides go before A and CAR_LEAD copies of the first slides after H. A swipe or an arrow
// that comes to rest on a copy is moved, in the same frame, to the same spot on the real slide it copies: identical pixels, so
// nothing is seen to move, and the next swipe carries on round. Copies are aria-hidden with their links out of the tab order, so
// a screen reader and the keyboard meet each trail once. Two copies each side, so even a fast swipe (scroll-snap-stop keeps it
// to one slide) never runs off the end before it settles. Rest is the scrollend event, or 150 ms with no scroll and no finger
// down (Safari before scrollend). Arrows and dots are buttons; Left and Right arrow keys on a card move too. No autoplay. Under
// prefers-reduced-motion every move is instant, straight to the real slide.
const CAR_LEAD = 2;
const car = { idx: 0, n: 0, target: null, timer: 0, touching: false, say: false, keyMove: false, quiet: 0 };
const carTrack = () => $('trail-cards');
const carSlides = () => [...carTrack().children];
const carReal = (k) => ((k - CAR_LEAD) % car.n + car.n) % car.n; // a track index to its trail's index (0 = A)
function carPos(k) { const s = carSlides()[k], tr = carTrack(); return s ? s.offsetLeft - (tr.clientWidth - s.offsetWidth) / 2 : 0; }
function carNearest() {
  const tr = carTrack(), x = tr.scrollLeft, all = carSlides();
  let best = 0, d = Infinity;
  all.forEach((s, k) => { const dd = Math.abs(carPos(k) - x); if (dd < d) { d = dd; best = k; } });
  return best;
}
function carSet(k) { carTrack().scrollTo({ left: carPos(k), behavior: 'instant' }); }
function carSlide(card, i, n) {
  const id = card.dataset.card.toUpperCase();
  return el('div', { class: 'slide', role: 'group', 'aria-roledescription': 'slide', 'aria-label': `Trail ${id}, ${i + 1} of ${n}`, 'data-slide': i }, card);
}
function carMount(cards) {
  const tr = carTrack();
  car.n = cards.length;
  car.idx = Math.min(car.idx, Math.max(0, car.n - 1));
  car.quiet = Date.now() + 500; // see carSettle
  tr.replaceChildren(...cards.map((c, i) => carSlide(c, i, car.n)));
  $('car-dots').replaceChildren(...cards.map((c, i) => el('button', { class: 'car-dot', type: 'button', 'data-dot': i,
    'aria-label': `Trail ${c.dataset.card.toUpperCase()}, ${i + 1} of ${car.n}`, onclick: () => carGo(i, 0, true) })));
  carClones();
}
// (re)make the copies at both ends from the real slides as they are now, then put the real current slide in view
function carClones() {
  const tr = carTrack();
  for (const c of tr.querySelectorAll('.slide.clone')) c.remove();
  const real = carSlides();
  if (!real.length) return;
  const copy = (s) => {
    const c = s.cloneNode(true);
    c.classList.add('clone'); c.setAttribute('aria-hidden', 'true');
    for (const a of ['role', 'aria-roledescription', 'aria-label', 'data-slide']) c.removeAttribute(a);
    c.dataset.copyOf = s.dataset.slide;
    for (const a of c.querySelectorAll('a')) { a.tabIndex = -1; a.classList.remove('trail-card'); if (a.dataset.trail) a.dataset.clone = a.dataset.trail; delete a.dataset.trail; delete a.dataset.go; a.removeAttribute('aria-label'); }
    for (const k of c.querySelectorAll('[data-card]')) { k.dataset.cloneCard = k.dataset.card; delete k.dataset.card; } // ADAPTED 5 Nov 2026: the card box
    return c;
  };
  const lead = Math.min(CAR_LEAD, real.length);
  car.quiet = Date.now() + 500; // see carSettle: the redraw's own scrolls never pick the card
  tr.prepend(...real.slice(-lead).map(copy));
  tr.append(...real.slice(0, lead).map(copy));
  car.target = null;
  carSet(car.idx + CAR_LEAD);
  carPaint();
}
function carPaint(k = carNearest()) {
  if (!car.n) return;
  const i = carReal(k);
  for (const d of $('car-dots').children) { if (+d.dataset.dot === i) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); }
}
// came to rest: off a copy and onto the real slide it copies, without a visible move
function carSettle() {
  clearTimeout(car.timer);
  if (car.touching || !car.n) return;
  // 10 Nov 2026 (Jason: "why does pressing grown ups go straight to trail G?"): a redraw (carMount, carClones) takes the copies
  // out and puts them back, and the browser clamps the scroll on the way, which fires a scroll whose rest came here and read the
  // clamped spot (near the end of the row) as the walker's card. For a moment after a redraw the remembered card stands
  if (Date.now() < car.quiet) { carSet(CAR_LEAD + car.idx); carPaint(CAR_LEAD + car.idx); return; }
  const k = carNearest();
  if (k < CAR_LEAD || k >= CAR_LEAD + car.n) carSet(CAR_LEAD + carReal(k));
  car.target = null;
  car.idx = carReal(k);
  carPaint(CAR_LEAD + car.idx);
  if (car.say) {
    car.say = false;
    const s = carSlides()[CAR_LEAD + car.idx], name = s && s.querySelector('.t');
    $('car-status').textContent = `${s.getAttribute('aria-label')}: ${name ? name.textContent : ''}`;
  }
  if (car.keyMove) { car.keyMove = false; const a = carSlides()[CAR_LEAD + car.idx].querySelector('a'); if (a && document.activeElement !== a) a.focus({ preventScroll: true }); }
}
// move by dir (+1 or -1, wrapping round the ends) or, with dir 0, to trail index i
function carGo(i, dir = 0, say = false) {
  if (!car.n) return;
  const tr = carTrack();
  car.say = say;
  let from = car.target ?? carNearest();
  if (from < CAR_LEAD || from >= CAR_LEAD + car.n) { // on a copy, or heading for one: the same spot on the real slides first
    const to = CAR_LEAD + carReal(from);
    tr.scrollTo({ left: tr.scrollLeft + carPos(to) - carPos(from), behavior: 'instant' });
    from = to;
  }
  const k = dir ? from + dir : CAR_LEAD + i;
  if (reducedMotion()) { carSet(CAR_LEAD + carReal(k)); car.target = null; carSettle(); return; }
  car.target = k;
  tr.scrollTo({ left: carPos(k), behavior: 'smooth' });
  carPaint(k);
}
{
  const tr = carTrack();
  tr.addEventListener('scroll', () => {
    if (car.target == null) carPaint();
    clearTimeout(car.timer);
    car.timer = setTimeout(carSettle, 150);
  }, { passive: true });
  tr.addEventListener('scrollend', carSettle);
  tr.addEventListener('touchstart', () => { car.touching = true; car.target = null; }, { passive: true });
  const up = () => { car.touching = false; clearTimeout(car.timer); car.timer = setTimeout(carSettle, 150); };
  tr.addEventListener('touchend', up, { passive: true });
  tr.addEventListener('touchcancel', up, { passive: true });
  // a tab onto a card brings that card to the middle; Left and Right on a card move round
  tr.addEventListener('focusin', (e) => {
    const s = e.target.closest('.slide');
    if (!s || s.classList.contains('clone') || car.keyMove) return;
    const i = +s.dataset.slide;
    if (carReal(car.target ?? carNearest()) !== i) carGo(i);
  });
  tr.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    car.keyMove = true;
    carGo(0, e.key === 'ArrowRight' ? 1 : -1, true);
  });
  // remember the card tapped, so Home opens on it again when the walker comes back
  tr.addEventListener('click', (e) => { const s = e.target.closest('.slide'); if (s) car.idx = s.classList.contains('clone') ? +s.dataset.copyOf : +s.dataset.slide; });
  $('car-prev').addEventListener('click', () => carGo(0, -1, true));
  $('car-next').addEventListener('click', () => carGo(0, 1, true));
  addEventListener('resize', () => { if (current.name === 'home' && car.n) { car.target = null; carSet(CAR_LEAD + car.idx); } });
}
// ADAPTED 5 Nov 2026 (review item 4): the helper paragraphs went; the cards show what the choice did
function paintWho() {
  const w = whoNow();
  for (const b of document.querySelectorAll('.who-btn')) b.setAttribute('aria-pressed', String(b.dataset.who === w));
}
// 05h, Jason, 5 Nov 2026 (verbatim): "just grey out the walks pictures until a mode (kid/adult) is selected so its obvious that
// they need to". With no choice, #screen-home carries .nowho: every live trail's photo is greyscale and dimmed (the coming-soon
// cards keep their own look), and a tap on a live card pulses Kids | Grown-ups and moves focus to Kids instead of opening the
// trail. Once a choice is made the photos fade back to colour (instant under prefers-reduced-motion). No words on screen.
function paintNoWho(fade) {
  const home = $('screen-home'), none = !whoNow();
  if (none || !fade || !home.classList.contains('nowho') || reducedMotion()) { home.classList.toggle('nowho', none); return; }
  void $('trail-cards').offsetWidth; // the new cards are drawn grey first, so taking the class off runs the fade
  home.classList.remove('nowho');
}
function pulseWho() {
  const g = document.querySelector('.who-btns');
  g.classList.remove('nudge-who'); void g.offsetWidth; g.classList.add('nudge-who');
  clearTimeout(pulseWho.t); pulseWho.t = setTimeout(() => g.classList.remove('nudge-who'), 1200);
}
for (const b of document.querySelectorAll('.who-btn')) {
  b.addEventListener('click', () => { setWho(b.dataset.who); if (current.name === 'home') { renderHome(true); } renderTest(); });
}
// a tap (or Enter) on a live card before a choice: no trail opens, the toggle pulses and takes focus
carTrack().addEventListener('click', (e) => {
  if (whoNow()) return;
  const card = e.target.closest('.tcard');
  if (!card || card.classList.contains('soon')) return;
  e.preventDefault(); e.stopPropagation();
  pulseWho();
  const k = document.querySelector('.who-btn[data-who="kids"]'); if (k) k.focus({ preventScroll: true });
}, true);
// Home's star total (4 Nov 2026): every star on this phone, across all the trails, for bragging rights. Shown once a star
// is earned, or as soon as Kids is chosen
function paintStarsHome() {
  // ADAPTED fix round, 5 Nov 2026 (Jason: "the stars counter should really just go onto the kids toggle bauble - right now once it
  // appears it doesnt un-appear and it forces the page to scroll down"): the separate stars block is gone. The all-trails total is
  // a badge on the Kids button (a star and the number), hidden at zero, and the button's name carries it ("Kids, 30 stars
  // earned"). Each trail's stars stay on its card under Kids.
  const a = starsAll(), b = document.querySelector('.who-btn[data-who="kids"]');
  $('who-stars').hidden = !a.total;
  $('who-stars-n').textContent = String(a.total);
  $('who-stars').dataset.starsTotal = String(a.total);
  if (a.total) b.setAttribute('aria-label', `Kids, ${starWord(a.total)} earned`); else b.removeAttribute('aria-label');
}
// Offline, a trail whose pictures are not on this phone (never opened, not saved, or cleared by the phone) says so and
// points to the save button (build brief section 5).
const OFFLINE_NOTE = 'Not on this phone yet. Save it with the download icon on Home.'; // ADAPTED 5 Nov 2026 (text audit): shorter
// The same note where a trail opens (4 Nov 2026: a trail link now opens its kids' start or walk overview, not its page):
// offline, a trail whose pictures are not stored says so at the top of the screen it opened
function offlineNote(t, screen, box) {
  if (navigator.onLine) return;
  trailStored(t).then((ok) => {
    if (ok || current.name !== screen || CUR !== t.id || box.querySelector('[data-offline-note]')) return;
    box.prepend(el('div', { class: 'panel note', 'data-offline-note': '' }, el('p', {}, OFFLINE_NOTE.replace('below', 'on the home screen'))));
  });
}
async function noteUnsaved(box) {
  if (navigator.onLine || !DATA) return;
  for (const t of DATA.trails) {
    if (await trailStored(t)) continue;
    const card = box.querySelector(`[data-card="${t.id}"] > .body`); // ADAPTED 5 Nov 2026: the card is a box now
    if (card && !card.querySelector('.off')) card.insertBefore(el('span', { class: 'off' }, OFFLINE_NOTE.replace('below', 'from the download icon at the top')), card.querySelector('.go'));
  }
}

// ------------------------------------------------------------ trail page ---
// (hubCard, the hub card on trail pages, walk overviews, handoffs and hub pages, removed 4 Nov 2026: hub cards go. Coffee and
// toilets are the pit stop's job; where a trail starts and how to get there is its start line.)
function renderTrail(id) {
  const t = trailById(id), c = t ? null : comingById(id);
  const x = t || c;
  appBar({ back: '#', kicker: `Trail ${id.toUpperCase()}`, sub: c && c.neutral ? '' : x.name }); // ADAPTED 5 Nov 2026: the kicker is in the top bar
  $('trail-title').textContent = x.name;
  const body = $('trail-body'); body.replaceChildren();
  if (c && c.neutral) { // trail F (4 Nov 2026): "Trail F. Coming soon." and nothing else
    $('trail-title').textContent = 'Coming soon.';
    $('trail-meta').textContent = '';
    $('trail-safety').replaceChildren();
    return;
  }
  if (c) {
    $('trail-meta').textContent = hubsLine(c) + '.';
    $('trail-safety').replaceChildren();
    body.append(el('p', { class: 'note-line' }, icn('clock'), 'Coming soon.'), // ADAPTED 5 Nov 2026 (text audit)
      el('a', { class: 'btn', href: '#a', style: 'text-align:center;text-decoration:none;line-height:28px' }, 'Go to trail A'));
    return;
  }
  // 4 Nov 2026 (review fix 2): each version shows its own minutes and distance. The header gives them only when every
  // version shares them (one version, or the same line); otherwise each version's line in the picker carries its own
  const vers = [t.kids.available ? { m: t.kids.minutes, d: t.kids.distance_m } : null, t.walk.available ? { m: t.walk.minutes, d: t.walk.distance_m } : null].filter(Boolean);
  const shared = vers.length && vers.every((v) => v.m === vers[0].m && v.d === vers[0].d) ? vers[0] : null;
  $('trail-meta').textContent = [shared && shared.m ? `About ${dur(shared.m)}` : null, shared ? km(shared.d) : null, hubsLine(t)].filter(Boolean).join('. ') + '.';
  $('trail-safety').replaceChildren(...[timePanel(t), safetyPanel(t)].filter(Boolean));
  markSafety(t.id, 'start');
  // 4 Nov 2026 (Jason): no version picker. A trail link opens the Home choice's version (route), so this page shows for a
  // live trail only when neither version is ready, or when a hunt screen was asked for on a trail with no hunt; then it
  // offers the one way in that there is
  const v = versionFor(t);
  // 4 Nov 2026 (hub cards go): the start line of the version this page opens, in place of the start and finish hub cards
  if (v) body.append(startLine(t, v) || '');
  if (v) body.append(linkBtn(`#${t.id}-${v}`, v === 'kids' ? (isCount(huntOf(t)) ? 'Count geckos with the kids' : 'The kids’ hunt') : 'The walk and talk'));
  else body.append(el('div', { class: 'panel note' }, el('p', {}, 'This trail is coming soon.')));
  // Phase 5b: the trail's map opens here (its route and its stops), not on Home
  body.append(el('div', { id: 'trail-map', role: 'region', 'aria-label': `Map of trail ${t.id.toUpperCase()}` }), el('p', { id: 'trail-map-legend', class: 'sr-only' }));
  offlineNote(t, 'trail', body);
}
// The kids' start (4 Nov 2026: one level). ADAPTED 5 Nov 2026 (review item 7, one screen at 360 x 640): the hunt's name, a
// one-line lead, its figures as icons and numbers, two rows that open sheets (where it starts and how to get there; the safety
// line), the duck, and Start pinned in the bottom bar, opening the first stop still to solve (not the map). The safety line is
// still seen before the first stop: from its row, or as the gate over that stop. The grown-ups switch and trail G's reverse are
// icons in the top bar.
// ADAPTED 5 Nov 2026, later (Jason: "each trail should lead with its map, a brief description of the trail, its own landing page
// basically"; and "use common graphics to shorten the reading time, focus all the reading energy on the actual tour stops"): the
// kids' start is the trail's landing page, the same pattern as the walk's (landingTop). The map is the hero; the trail's name and
// its description (trail.blurb) are the reading; the figures and the progress are chips; the start and safety are rows; the
// stops follow; Start is pinned. The lead line and the progress sentence went (the chips say them).
function chipRow(items, label, attrs = {}) {
  return el('ul', { class: 'chips', role: 'img', 'aria-label': label, ...attrs }, ...items.filter(Boolean).map(([icon, text, cls]) =>
    el('li', { class: cls || null }, icon === 'star' || icon === 'star-on' ? el('span', { class: `star${icon === 'star-on' ? ' on' : ''}`, 'aria-hidden': 'true' }) : icn(icon), text)));
}
function landingTop(ver, box) {
  const title = el('h2', { id: ver === 'kids' ? 'kids-title' : 'walk-title' }, T.name);
  const R = ver === 'kids' ? HUNT.route : (T.walk.route || T.route);
  return [el('div', { class: 'hero' }, el('div', { id: box, role: 'region', 'aria-label': `Map of trail ${T.id.toUpperCase()}: its route and numbered stops`, 'data-line': lineEnds(R, isRev(T, ver)) })),
    el('div', { class: 'lp-head' }, title, ver === 'kids' ? el('img', { class: 'duck', 'data-pose': 'wave', src: `assets/${DUCK.wave}`, alt: '' }) : null),
    // fix round (no scrolling on a kids' screen): the kids' description is clamped to a few lines, the whole of it one tap away
    T.blurb ? (ver === 'kids'
      ? el('button', { type: 'button', class: 'blurb clamp', id: 'kids-lead', 'data-blurb': '', 'aria-haspopup': 'dialog',
        onclick: (e) => genSheet({ title: T.name, icon: 'book-open', kind: 'blurb', from: e.currentTarget, body: [el('p', { class: 'blurb' }, T.blurb)] }) }, el('span', { class: 'ct' }, T.blurb))
      : el('p', { class: 'blurb', id: 'walk-blurb', 'data-blurb': '' }, T.blurb)) : null].filter(Boolean);
}
function renderKids() {
  appBar({ back: '#', kicker: `Trail ${T.id.toUpperCase()} · ${isCount() ? 'Gecko count' : 'Kids’ hunt'}`, sub: HUNT.name || T.name, who: T.walk.available ? 'walk' : null, rev: canRev(T) ? 'kids' : null, info: true });
  const count = isCount();
  const s = load(), list = ORDERED;
  const solvedN = list.filter((st) => s.stops[st.id]?.done).length;
  const n = starsIn(HUNT, s), m = starsMax(HUNT);
  const started = s.started && (solvedN || n || s.geckos);
  const body = $('kids-body');
  body.replaceChildren(...landingTop('kids', 'kids-map'),
    // fix round (one static screen): once started, the progress takes the stops and stars chips' places in the one row
    started
      ? chipRow([HUNT.minutes ? ['clock', durShort(HUNT.minutes)] : null, HUNT.distance_m ? ['route', km(HUNT.distance_m)] : null, ['check', `${solvedN}/${list.length}`, 'done'], ['star-on', `${n}/${m}`], count ? ['eye', `${s.geckos || 0}`] : null],
        `About ${dur(HUNT.minutes)}. ` + (count ? `${geckoWord(s.geckos || 0)} so far, ${solvedN} of ${list.length} stops, ${n} of ${m} stars` : `${solvedN} of ${list.length} stops solved, ${n} of ${m} stars`), { id: 'kids-figs', 'data-started': '' })
      : chipRow([HUNT.minutes ? ['clock', durShort(HUNT.minutes)] : null, HUNT.distance_m ? ['route', km(HUNT.distance_m)] : null, ['list', `${list.length}`], ['star', `${m}`]],
        `About ${dur(HUNT.minutes)}, ${list.length} stops, ${m} stars to earn`, { id: 'kids-figs' }),
    started ? el('span', { id: 'start-note', class: 'sr-only', 'data-stars': n }, count ? `${geckoWord(s.geckos || 0)} so far, ${solvedN} of ${list.length} stops, ${n} of ${m} stars` : `${solvedN} of ${list.length} stops solved, ${n} of ${m} stars`) : el('span', { id: 'start-note' }),
    el('div', { id: 'kids-safety', class: 'rows' }, ...[startRow('kids'), safetyRow('kids')].filter(Boolean)));
  // (the stops list, #kids-list, moved to the Stops tab in the bar: fix round, 5 Nov 2026, so the landing page fits one screen)
  offlineNote(T, 'kids', $('kids-safety')); // offline and not stored: say so above the rows
  // text audit (fix round): one word on the pinned button; the full words are its name
  $('kids-start-label').textContent = s.started ? 'Carry on' : 'Start';
  $('kids-start').setAttribute('aria-label', s.started ? (count ? 'Carry on counting' : 'Carry on the hunt') : (count ? 'Start counting' : 'Start the hunt'));
}
$('kids-start').addEventListener('click', () => {
  const s = load(); if (!s.started) { s.started = true; if (isCount()) s.geckos = s.geckos || 0; save(s); }
  const st = ORDERED.find((x) => !s.stops[x.id]?.done) || ORDERED[0];
  location.hash = st ? stopHash(st.id) : 'map';
});
// ---------------------------------------------------------- walk and talk ---
// The walk version (Phase 3a): its own stop list (trail.walk.stops, or every stop with walk text), in walking order.
// Progress is the stops opened, per trail, in ept.v1 trails.<id>.walk.seen. Nothing here is locked: walk text is not a
// secret (build brief section 3).
function walkStops(t) {
  if (!t || !t.walk || !t.walk.available) return [];
  if (t._walk) return t._walk;
  const only = t.walk.stops ? new Set(t.walk.stops) : null;
  // a held stop (Phase 5: trail D stop 2, waiting for Whadjuk review) stays on the walk with its name and no story
  t._walk = t.stops.filter((s) => s.walk && (s.walk.text || s.walk.held) && (!only || only.has(s.id))).sort((a, b) => a.order - b.order);
  return t._walk;
}
// The walk in this walker's order: last stop first when they walk a reversible trail from the far end (4 Nov 2026)
const walkList = (t) => (isRev(t, 'walk') ? [...walkStops(t)].reverse() : walkStops(t));
const walkTitle = (st) => (st.walk && st.walk.title) || st.name;
const HELD_LINE = 'Story coming after review.';
const artistLine = (st) => (st.artist ? `Artist: ${st.artist}` : '');
const placeLine = (st) => [st.place, artistLine(st)].filter(Boolean).join(' · ');
const walkSeen = (tid) => ((readAll().trails[tid] || {}).walk || {}).seen || {};
function markSeen(tid, id) {
  const all = readAll(); const w = slot(all, tid).walk || (slot(all, tid).walk = { seen: {} });
  if (!w.seen) w.seen = {};
  if (!w.seen[id]) { w.seen[id] = Date.now(); writeAll(all); }
}
function walkProgress(t) {
  const list = walkStops(t);
  if (!list.length) return null;
  const seen = walkSeen(t.id);
  return { seen: list.filter((s) => seen[s.id]).length, of: list.length };
}
const walkHash = (st, tid = CUR) => `${tid}-walk-${st.id}`;
// Every source a walk stop names: the stop's own, then the walk version's (walk.sources), each once.
function walkSources(st) {
  const seen = new Set(), out = [];
  for (const x of [...(st.sources || []), ...((st.walk && st.walk.sources) || [])]) {
    const k = JSON.stringify([x.kind, x.place_id, x.title, x.url]);
    if (!seen.has(k)) { seen.add(k); out.push(x); }
  }
  return out;
}
const sourceText = (x) => (x.kind === 'lhs' ? `City of Perth Local Heritage Survey 2022, Place ID ${x.place_id}` : x.title);
function sourceList(st) {
  return el('ul', { class: 'sources' }, ...walkSources(st).map((x) => el('li', {},
    x.url ? el('a', { href: x.url, target: '_blank', rel: 'noopener' }, sourceText(x)) : sourceText(x))));
}
const paras = (text, cls = 'walk-text') => el('div', { class: cls }, ...String(text || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => el('p', {}, p)));
// ADAPTED 5 Nov 2026 (review: "the draft note is preview-only and can be a thin top band rather than a panel")
const draftNote = () => el('p', { class: 'draft-line', 'data-draft': '' }, 'Draft words for testing on the preview. Not yet checked on site or by our sources.');
function walkSafety(t) { return safetyPanel({ safety: t.walk.safety || t.safety }); }

// ADAPTED 5 Nov 2026 (review item 6, mockup 5): the map is the hero, with the walk's figures as a chip on it; where it starts (with
// transport and parking) and the safety line are two rows that open sheets; the stops list sits straight under; "Start at stop 1"
// (or Carry on) is pinned in the bottom bar. The kids switch and trail G's reverse are icons in the top bar.
function renderWalk() {
  appBar({ back: '#', kicker: `Trail ${T.id.toUpperCase()} · Walk`, sub: T.name, who: HUNT ? 'kids' : null, rev: canRev(T) ? 'walk' : null, info: true });
  const body = $('walk-body'); body.replaceChildren();
  const list = walkList(T);
  if (!list.length) {
    body.append(el('h2', { id: 'walk-title' }, T.name));
    // A trail whose walk text is not written yet says so.
    body.append(el('p', { class: 'note-line' }, icn('clock'), 'Walk and talk coming soon.')); // text audit: shorter
    if (HUNT) body.append(el('a', { class: 'btn', href: `#${T.id}-kids`, style: 'text-align:center;text-decoration:none;line-height:28px' }, 'Try the kids’ hunt'));
    return;
  }
  const seen = walkSeen(T.id);
  const n = list.filter((s) => seen[s.id]).length;
  const next = list.find((s) => !seen[s.id]);
  // ADAPTED 4 Nov 2026 (card times): the walk's own minutes and distance only, never the trail file's
  const mins = T.walk.minutes;
  // ADAPTED 5 Nov 2026, later: the landing page (landingTop); the figures and the progress are chips, the helper lines went
  const figs = [mins ? durShort(mins) : null, km(T.walk.distance_m) || null, `${list.length} stops`].filter(Boolean).join(' · ');
  body.append(...landingTop('walk', 'walk-map'),
    chipRow([mins ? ['clock', durShort(mins)] : null, T.walk.distance_m ? ['route', km(T.walk.distance_m)] : null, ['list', `${list.length}`],
      n ? ['check', `${n} of ${list.length}`, 'done'] : null], figs + (n ? `, ${n} of ${list.length} visited` : ''), { 'data-walk-chip': figs, id: 'walk-progress' }));
  if (kidsSoon && adultsOnly(T)) body.append(el('p', { class: 'note-line', 'data-adults-only': '' }, icn('users'), 'Grown-ups only. Not suited to children.'));
  else if (kidsSoon) body.append(el('p', { class: 'note-line', 'data-kids-soon': '' }, icn('smile'), 'Kids’ hunt coming soon.'));
  offlineNote(T, 'walk', body);
  if (T.walk.draft) body.append(draftNote());
  body.append(timePanel(T) || '',
    el('div', { class: 'rows' }, startRow('walk') || '', safetyRow('walk'), // the way in, where there is one, is in Getting there
      row({ icon: 'share', t: 'Share this walk', attrs: { 'data-share': '', 'aria-haspopup': null, 'aria-label': `Share this walk: ${T.name}` }, // 22 Nov 2026
        onclick: () => shareLink({ title: T.name, text: `${T.name}, an East Perth walk.`, hash: `${T.id}-walk` }) })),
    el('ul', { id: 'walk-list', class: 'list' }, ...list.map((st, i) => el('li', { class: seen[st.id] ? 'seen' : '' },
      el('a', { href: `#${walkHash(st)}`, 'aria-label': `Stop ${i + 1}: ${walkTitle(st)}${seen[st.id] ? ', visited' : ''}` },
        el('span', { class: 'num', 'aria-hidden': 'true' }, seen[st.id] ? '✓' : String(i + 1)),
        el('span', {}, el('span', { class: 't' }, walkTitle(st)),
          el('span', { class: 'd' }, (st.anchor ? st.anchor.landmark : st.place) + (st.walk.held ? `. ${HELD_LINE}` : ''))))))),
    el('p', { id: 'walk-map-legend', class: 'sr-only' }));
  // the pinned start: the first stop, or the first not yet visited
  const go = next || list[0];
  $('walk-go').href = `#${walkHash(go)}`;
  $('walk-go-label').textContent = n && next ? 'Carry on' : 'Start'; // text audit 2: one word; the stop is in its name
  $('walk-go').setAttribute('aria-label', n && next ? `Carry on: stop ${list.indexOf(next) + 1}, ${walkTitle(next)}` : `Start at stop 1: ${walkTitle(list[0])}`);
}

// 4 Nov 2026 (Jason: "we cant just tell people to stop at anywhere on hay st to read something"): every walk stop names
// the landmark you can see today, exactly where to stand and what to look at, above its story.
const lcFirst = (s) => String(s || '').replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase());
function standHere(st) {
  const a = st.anchor;
  if (!a) return null;
  // ADAPTED 5 Nov 2026 (mockup 2): one compact block with the map-pin icon; "Stand here" is its accessible label
  return el('div', { class: 'stand', 'data-stand': '', role: 'group', 'aria-label': 'Stand here' }, icn('map-pin'),
    el('p', {}, el('span', { class: 'lm' }, a.landmark), '. ', a.stand, '.', a.look_for ? ` Look for ${lcFirst(a.look_for)}.` : ''));
}
function renderWalkStop(id) {
  // trail G (4 Nov 2026): opening its last stop with no more than one other stop visited means this walker started at the far
  // end, so the walk turns round for them before this stop is drawn
  maybeRev(T, 'walk', id, new Set(Object.keys(walkSeen(T.id)).map(Number)));
  const list = walkList(T), rev = isRev(T, 'walk');
  const i = list.findIndex((s) => s.id === id);
  const st = list[i], w = st.walk;
  markSeen(T.id, st.id);
  // ADAPTED 5 Nov 2026 (mockup 2): the top bar carries "Walk · Stop N of M", the back chevron to the overview, and the book
  // (Additional reading) and speaker (the voice note) icons; photo first, then the title, Stand here and the story. Back,
  // Map, Directions (a sheet with Open in Maps), Pit stop and Next are the bottom bar.
  appBar({ back: `#${T.id}-walk`, backLabel: 'all walk stops', kicker: `Walk · Stop ${i + 1} of ${list.length}`, sub: T.name, read: w.held ? null : st,
    who: HUNT ? 'kids' : null, whoHref: HUNT && !isCount() && HUNT.stops.some((s) => s.id === st.id) ? `#${T.id}-kids-${st.id}` : null });
  $('walkstop-title').textContent = walkTitle(st);
  $('walkstop-place').textContent = placeLine(st);
  const body = $('walkstop-body'); body.replaceChildren();
  // d (22 Nov 2026): Stand here (and the "people live here" line) lead, above the photo, so a stop opens on where to stand
  const lead = $('walkstop-lead'); lead.replaceChildren(standHere(st) || '');
  // walk mode (22 Nov 2026): the map at the top where the phone can draw it (route() opens it); Share under the photo
  $('walkstop-map').hidden = !webgl();
  $('walkstop-map-legend').textContent = '';
  body.append(shareBtn(`Share this stop: ${walkTitle(st)}`, { title: walkTitle(st), text: `${walkTitle(st)}, stop ${i + 1} of ${T.name}, an East Perth walk.`, hash: walkHash(st) }));
  const ph = $('walkstop-photo'); ph.replaceChildren();
  const last = i === list.length - 1;
  const just = revJust && revJust.tid === T.id && revJust.ver === 'walk' && revJust.id === st.id;
  if (just) { // said once, on the stop where the order turned round: a toast now, with Undo (review item 10)
    revJust = null;
    toast(`Starting from ${otherEnd(T, false)}? Stops now run ${list.length} to 1.`, { action: 'Undo', attrs: { 'data-rev-note': 'walk' }, onAction: () => switchRev('walk', false, false) });
  }
  if (w.held) {
    // Held for review (trail D stop 2): the name and place only. No photo, no story, no voice note.
    body.append(el('div', { class: 'panel note held', 'data-held': w.hold || '' }, el('p', {}, el('b', {}, HELD_LINE)),
      el('p', {}, 'This stop’s story waits for review before we tell it here. The plaque beside the work tells it in the meantime.')));
  } else {
    const drawing = st.image_kind === 'drawing';
    ph.append(el('figure', { class: `walk-photo${st.image_small ? ' small-photo' : ''}${!st.image && st.placeholder ? ' small-photo kind-photo' : ''}` },
      st.image ? el('img', { src: st.image, alt: drawing ? `Drawing of ${st.place}` : `Photograph of ${walkTitle(st)}, ${st.place}` })
        : st.placeholder ? el('img', { class: 'kind', 'data-kind': st.placeholder, src: `assets/kinds/${st.placeholder}.svg`, alt: `Line drawing of ${walkTitle(st)}` })
          : el('div', { class: 'frame', role: 'img', 'aria-label': 'Photograph, to come' }, 'Photograph to come'),
      st.image && st.image_credit ? el('figcaption', {}, st.image_credit) : !st.image && st.placeholder ? el('figcaption', {}, 'Drawing, photo to come.') : null)); // text audit: shorter
    if (w.status !== 'approved') body.append(draftNote());
    if (drawing) lead.append(el('p', { class: 'note-line' }, icn('triangle-alert'), 'People live here. Footpath only, no photos of the houses.')); // text audit 2: shorter
    body.append(paras(w.text));
    // 10 Nov 2026 (trail F): one outside link under the story, e.g. the National Trust's booking page at the cemetery gate
    if (w.link && w.link.url) body.append(el('a', { class: 'btn secondary', href: w.link.url, target: '_blank', rel: 'noopener', 'data-stop-link': '',
      style: 'text-align:center;text-decoration:none;line-height:28px;display:block;margin-top:12px' }, w.link.label || 'Find out more'));
  }
  const joinHub = Object.keys(T.join_stops || {}).find((h) => T.join_stops[h] === st.id);
  if (joinHub) body.append(handoff(T, joinHub, false));
  // the last stop hands on where the walk finishes (the start hub, walked in reverse): what starts and finishes there
  const endHub = endHubOf(T, 'walk');
  if (last && endHub && hubById(endHub)) body.append(handoff(T, endHub, true, 'walk'));
  const next = list[i + 1], prev = list[i - 1];
  // 05i (Jason, 5 Nov 2026: "The next button really doesn't flow with the adults walk - it doesn't say where you're meant to go next
  // unless you press directions or open the map - this is for old people, that one button location should be all they need to
  // press."): the one button reads "Walk to" the next stop (or the finish) and opens the walk screen for that leg; Back steps back
  // through the same sequence, to the walk screen that led here. The Directions item went.
  barBack(prev ? `#${walkHash(prev)}-go` : `#${T.id}-walk`, prev ? `Back to the walk from stop ${i}, ${walkTitle(prev)}` : 'Back to all walk stops');
  $('bar-map').href = `#${T.id}-walk`; $('bar-map').setAttribute('aria-label', 'Map and all walk stops');
  // 9 Dec 2026, f (Jason: trail A "doesn't need to end at the WACA"): a version with no end hub finishes at its last stop, so the
  // last stop's one button finishes there, with no walk screen to a finish point
  if (!next && !endHubOf(T, 'walk')) barNext(`#${T.id}-walk-done`, 'Finish the walk', 'Finish the walk', { icon: 'flag' });
  else barNext(`#${walkHash(st)}-go`, `Walk to ${walkToLabel(next && walkTitle(next))}`,
    next ? `Walk to stop ${i + 2}: ${walkTitle(next)}` : 'Walk to the finish', { icon: 'footprints', to: walkToLabel(next && walkTitle(next)) });
}
// ------------------------------------------------------------- turn by turn ---
// 5 Nov 2026, later (Jason: "your directions could really use a map navigation style touch, left/right turns, clear lines for
// each"). Every leg of every version (and trail G's legs both ways) carries its steps, built from OSRM's foot routing with its
// manoeuvres by make_routes.py, the same routing as the trail's line, into the route's `steps` ("<from>><to>", a stop id or
// "hub"): its metres, its line (geo, [lat, lng]) and its steps ({a: action, name, m, say}). Nothing is fetched: it is in
// trails-data.js. FROM THE MAP, NOT WALKED: the sheet says so in one line. The written `dir` stays as the summary at the top.
const STEP_ICON = { start: 'arrow-up', straight: 'arrow-up', left: 'corner-up-left', right: 'corner-up-right', 'slight-left': 'arrow-up-left',
  'slight-right': 'arrow-up-right', 'sharp-left': 'corner-up-left', 'sharp-right': 'corner-up-right', uturn: 'undo-2', cross: 'move-horizontal', arrive: 'flag' };
const legOf = (R, from, to) => (R && R.steps && R.steps[`${from}>${to}`]) || null;
let legNow = null; // the leg the open sheet shows: {geo, num}
function stepsList(leg, toName) {
  return el('ol', { class: 'steps', 'data-steps': leg.steps.length, 'aria-label': 'Turn by turn' }, ...leg.steps.map((s) => el('li', { 'data-a': s.a },
    icn(STEP_ICON[s.a] || 'arrow-up'), el('span', { class: 't' }, s.a === 'arrive' ? `Arrive at ${toName}` : s.say),
    s.m && s.a !== 'arrive' && s.a !== 'cross' ? el('span', { class: 'm' }, `${s.m} m`) : el('span', {}))));
}
// the leg drawn at once as a simple line drawing (offline, and where the phone cannot draw the map); the map replaces it when it can
function legSvg(geo, num) {
  const lat = geo.map((p) => p[0]), lng = geo.map((p) => p[1]), k = Math.cos(lat[0] * Math.PI / 180);
  const x0 = Math.min(...lng) * k, x1 = Math.max(...lng) * k, y0 = Math.min(...lat), y1 = Math.max(...lat);
  const W = 340, H = 170, pad = 22, s = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-9), (H - 2 * pad) / Math.max(y1 - y0, 1e-9));
  const P = ([la, ln]) => [pad + (ln * k - x0) * s + ((W - 2 * pad) - (x1 - x0) * s) / 2, H - pad - (la - y0) * s - ((H - 2 * pad) - (y1 - y0) * s) / 2];
  const pts = geo.map(P), colour = COLOURS[T.colour] || COLOURS.petrol, [a, b] = [pts[0], pts[pts.length - 1]];
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `<polyline points="${pts.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${colour}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="7" fill="#fff" stroke="${COLOURS.petrol}" stroke-width="4"/>`
    + `<circle cx="${b[0].toFixed(1)}" cy="${b[1].toFixed(1)}" r="13" fill="${COLOURS.petrol}" stroke="#fff" stroke-width="2"/>`
    + `<text x="${b[0].toFixed(1)}" y="${(b[1] + 4.5).toFixed(1)}" text-anchor="middle" font-family="Montserrat, sans-serif" font-size="13" font-weight="800" fill="#fff">${num || ''}</text>`;
  return svg;
}
// the turn-by-turn part of a directions sheet: the leg's map, its steps, and the one line that says where they come from
function legParts(leg, toName, num) {
  if (!leg || !leg.steps || !leg.steps.length || !leg.geo || leg.geo.length < 2) return [];
  legNow = { geo: leg.geo, num };
  return [el('div', { id: 'leg-map', role: 'img', 'aria-label': `Map of this leg, about ${Math.round(leg.m / 10) * 10} metres, to ${toName}` }, legSvg(leg.geo, num)),
    stepsList(leg, toName), (T && T.walked) ? null : el('p', { class: 'cite', 'data-from-map': '' }, 'Steps from the map, not yet walked.')].filter(Boolean); // 10 Dec 2026: none on a walked trail
}
// after a sheet that borrowed the one map closes, the map goes back to the screen's own box
function mapBack() {
  legNow = null;
  if (current.name === 'walk' && $('walk-map')) showMap('walk').catch(() => {});
  else if (current.name === 'walkstop' && !$('walkstop-map').hidden) showMap('walkstop').catch(() => {}); // 22 Nov 2026
  else if (current.name === 'kids' && $('kids-map')) showMap('kids').catch(() => {});
  else if (current.name === 'map') showMap('hunt').catch(() => {});
}
// ADAPTED fix round, 5 Nov 2026 (graphics first; Jason: "use common graphics to shorten the reading time, focus all the reading
// energy on the actual tour stops"): a sheet with steps runs the leg's map, the turn-by-turn steps ending in Arrive, Open in Maps,
// the one "from the map" line, and the written direction last, folded behind a "Written directions" row (never a paragraph on
// top). `top` (the destination line, a start line) shows only where a leg has no steps, with the written direction open.
// written: the leg's `dir` (or a way-in element); data-dir 'fwd' | 'rev' says which way it was written (trail G).
function writtenRow(written, dirAttr) {
  if (!written) return null;
  return el('details', { class: 'written row-fold', 'data-written': '' },
    el('summary', {}, icn('text'), el('span', { class: 't' }, 'Written directions'), icn('chevron-down', 'chev')),
    typeof written === 'string' ? el('div', { class: 'walk-dir', 'data-dir': dirAttr || 'fwd' }, el('p', {}, written)) : written);
}
function legSheet({ title, from, kind = 'directions', top = [], leg, toName, num, after = [], written = null, dirAttr = null, keep = [] }) {
  legNow = null; // set again by legParts when this leg has steps
  const parts = legParts(leg, toName, num);
  const body = parts.length
    ? [parts[0], parts[1], ...after, ...keep, parts[2], writtenRow(written, dirAttr)]
    : [...top, ...keep, typeof written === 'string' ? el('div', { class: 'walk-dir', 'data-dir': dirAttr || 'fwd' }, el('p', {}, written)) : written, ...after];
  genSheet({ title, icon: 'navigation', kind, from, body, onClose: legNow ? mapBack : null });
  if (legNow && webgl()) showMap('leg').catch(() => {}); // the line drawing stays if the map cannot come
}
function drawLeg(ml) {
  const L = legNow;
  if (!L) return;
  const colour = COLOURS[T.colour] || COLOURS.petrol;
  setSource('route-main', line(L.geo)); setSource('route-short', EMPTY);
  if (!map.getLayer('route-main')) {
    map.addLayer({ id: 'route-main', type: 'line', source: 'route-main', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 5 } });
    map.addLayer({ id: 'route-short', type: 'line', source: 'route-short', layout: { 'line-join': 'round' }, paint: { 'line-color': '#E782A9', 'line-width': 5, 'line-dasharray': [1.6, 1.4] } });
  }
  map.setPaintProperty('route-main', 'line-color', colour);
  map.setPaintProperty('route-main', 'line-opacity', 1);
  showLayers(['route-']);
  routeArrows(true); // which way to walk it
  clearMarkers();
  const a = L.geo[0], b = L.geo[L.geo.length - 1];
  markers.push(new ml.Marker({ element: el('span', { class: 'leg-from', 'aria-hidden': 'true' }), anchor: 'center' }).setLngLat([a[1], a[0]]).addTo(map));
  markers.push(new ml.Marker({ element: el('span', { class: 'pin', 'aria-hidden': 'true' }, el('span', { class: 'dot' }, String(L.num || ''))), anchor: 'center' }).setLngLat([b[1], b[0]]).addTo(map));
  fitTo(ml, L.geo.map(toLngLat), 18);
  // fix round (05e): on the small leg map the map's credit starts folded to its "i" button (it opened over the whole leg); the
  // button still opens it, so the OpenStreetMap credit is one tap away as on every map
  const fold = () => { const at = map && map.getContainer().querySelector('.maplibregl-ctrl-attrib'); if (at && legNow) at.classList.remove('maplibregl-compact-show'); };
  fold(); setTimeout(fold, 400); setTimeout(fold, 1200); // MapLibre reopens it on the resize the sheet's slide brings
}
// ------------------------------------------------------------- the walk screen ---
// 05i, Jason, 5 Nov 2026 (verbatim): "The next button really doesn't flow with the adults walk - it doesn't say where you're meant to
// go next unless you press directions or open the map - this is for old people, that one button location should be all they need
// to press." And for the kids: "Similar problem with the kids side - upon getting a star the intuition is to press next, not read
// the instructions in the same screen for where to." Between two stops, grown-ups' and kids', is a screen of its own, #<t>-walk-N-go
// or #<t>-kids-N-go: the next stop's name, the leg's map (its line in the trail's colour, the start ringed, the next stop's numbered
// pin), the turn-by-turn steps ending in Arrive, Open in Maps, and the one "from the map" line. The grown-ups' screen leads with the
// written direction, clamped to two lines (the whole of it a tap away). The bar's one button reads "I'm here" and opens the next stop
// (after the last stop, the walk's overview or the kids' finish). It replaces the walk stop's Directions sheet and the solved kids'
// stop's Next stop row. ver: 'walk' | 'kids'; fromId: the stop the leg starts from, in this walker's order (trail G reversed too).
function legInfo(ver, fromId) {
  if (!T) return null;
  if (ver === 'walk') {
    const list = walkList(T), i = list.findIndex((s) => s.id === fromId);
    if (i < 0) return null;
    const st = list[i], next = list[i + 1] || null, rev = isRev(T, 'walk'), R = T.walk.route || T.route;
    return { ver, st, next, i, n: list.length, rev,
      leg: next ? legOf(R, st.id, next.id) : (legOf(R, st.id, 'hub') || legOf(R, st.id, list[0].id)),
      toName: next ? walkTitle(next) : hubName(endHubOf(T, 'walk')), num: next ? i + 2 : '', dir: (rev ? st.dir_rev : st.dir) || null,
      back: `#${walkHash(st)}`, backLabel: `Back to stop ${i + 1}, ${walkTitle(st)}`, here: next ? `#${walkHash(next)}` : `#${T.id}-walk`,
      hereLabel: next ? `I'm here: open stop ${i + 2}, ${walkTitle(next)}` : 'I\'m here: finish the walk' };
  }
  if (!HUNT) return null;
  const st = HUNT.stops.find((x) => x.id === fromId), i = ORDERED.indexOf(st);
  if (i < 0) return null;
  const next = ORDERED[i + 1] || null, R = HUNT.route;
  return { ver, st, next, i, n: ORDERED.length, rev: isRev(T, 'kids'),
    leg: next ? legOf(R, st.id, next.id) : (legOf(R, st.id, 'hub') || (ORDERED[0] && legOf(R, st.id, ORDERED[0].id))),
    toName: next ? next.name : hubName(endHubOf(T, 'kids')), num: next ? i + 2 : '', dir: null,
    back: `#${stopHash(st.id)}`, backLabel: `Back to stop ${i + 1}, ${st.name}`, here: next ? `#${stopHash(next.id)}` : '#finish',
    hereLabel: next ? `I'm here: open stop ${i + 2}, ${next.name}` : (isCount() ? 'I\'m here: see your count' : 'I\'m here: see your stars') };
}
function renderLeg(ver, fromId) {
  const L = legInfo(ver, fromId);
  if (!L) { location.hash = ver === 'kids' ? 'stops' : `${CUR}-walk`; return; }
  const kids = ver === 'kids';
  legVerNow = kids ? 'kids' : 'walk';
  appBar({ back: L.back, backLabel: `stop ${L.i + 1}`, kicker: L.next ? `${kids ? '' : 'Walk · '}To stop ${L.i + 2} of ${L.n}` : `${kids ? '' : 'Walk · '}To the finish`,
    sub: kids ? trailLine() : T.name, kids, more: kids, who: null });
  $('leg-title').textContent = L.next ? L.toName : `The finish: ${L.toName}`;
  const body = $('leg-body'); body.replaceChildren();
  legNow = null;
  const leg = L.leg && L.leg.steps && L.leg.steps.length && L.leg.geo && L.leg.geo.length > 1 ? L.leg : null;
  // the grown-ups' one-line summary, two lines at most; a tap opens the whole written direction
  if (!kids && L.dir) body.append(el('button', { type: 'button', class: 'leg-dir', 'data-dir': L.rev ? 'rev' : 'fwd', 'aria-haspopup': 'dialog',
    onclick: (e) => genSheet({ title: 'Written directions', icon: 'text', kind: 'directions', from: e.currentTarget, body: [el('div', { class: 'walk-dir', 'data-dir': L.rev ? 'rev' : 'fwd' }, el('p', {}, L.dir))] }) }, el('span', { class: 'leg-dir-txt' }, L.dir))); // 11 Dec 2026: Safari ignores line-clamp on a <button>, so the clamp sits on this span
  if (leg) {
    legNow = { geo: leg.geo, num: L.num };
    const ol = stepsList(leg, L.toName);
    if (kids) { // steps that do not fit the kids' screen fold into this row (fitLegSteps); it opens them all in a sheet
      ol.insertBefore(el('li', { class: 'more', 'data-steps-more': '', hidden: true },
        el('button', { type: 'button', 'aria-haspopup': 'dialog', onclick: (e) => genSheet({ title: 'Every step', icon: 'list', kind: 'directions', from: e.currentTarget,
          body: [stepsList(leg, L.toName)] }) }, icn('list'), el('span', { class: 't' }, '+0'), icn('chevron-right', 'chev'))), ol.lastChild);
    }
    body.append(el('div', { id: 'legscr-map', role: 'img', 'aria-label': `Map of this walk, about ${Math.round(leg.m / 10) * 10} metres, to ${L.toName}` }, legSvg(leg.geo, L.num)), ol);
  }
  body.append(mapsLink(L.next, L.next ? L.toName : null, ver) || '');
  if (leg && !(T && T.walked)) body.append(el('p', { class: 'cite', 'data-from-map': '' }, 'Steps from the map, not yet walked.')); // 10 Dec 2026: none on a walked trail
  barBack(L.back, L.backLabel);
  if (!kids) { $('bar-map').href = `#${T.id}-walk`; $('bar-map').setAttribute('aria-label', 'Map and all walk stops'); }
  barNext(L.here, 'I\'m here', L.hereLabel, { icon: 'map-pin', wide: true });
}

// The grown-ups' fold on a kids' stop (Jason, 3 Nov 2026): open from the start, never gated. Kids look, touch and feel;
// adults learn. It holds the stop's walk text; its sources and voice note are in the stop's additional reading (4 Nov 2026).
// ADAPTED 5 Nov 2026 (review item 1): the grown-ups' text sits behind a row that opens a sheet, closed on the screen but one tap
// away ("parents mostly off the phone"); the row names the stop's walk title. The link to the same stop in the walk is a row in
// the sheet.
function grownUps(st) {
  return row({ icon: 'users', t: 'Grown-ups', d: walkTitle(st) + (st.artist ? ` · ${artistLine(st)}` : ''), attrs: { 'data-adult': st.id, class: 'row solo', 'aria-label': `For the grown-ups: ${walkTitle(st)}` }, // text audit (fix round): the short label
    onclick: (e) => openGrownUps(st, e.currentTarget) });
}
// ADAPTED 22 Nov 2026 (Jason: "under the grown ups notes in the kids trail - the flow leads out of the kids side into the adults side
// once you read to the end - that shouldn't be there"): the Walk and talk row at the foot of the sheet went. The sheet is the stop's
// walk text and nothing that leaves the kids' hunt; the top bar's users icon still switches version for a parent who means to.
function openGrownUps(st, from) {
  genSheet({ title: 'For the grown-ups', icon: 'users', kind: 'adult', from, body: [
    el('p', {}, el('b', {}, walkTitle(st)), st.artist ? ` · ${artistLine(st)}` : ''),
    paras(st.walk.text)] }); // text audit 2
}

// ---------------------------------------------------------- additional reading ---
// Jason, 4 Nov 2026: "I know you love sources but they don't belong in the main body, provide a button for them that allows
// for 'additional reading' with the audio once that part is built, all in a modal." One compact button on every walk and
// kids' stop opens a modal dialog with the stop's sources as linked titles and, when the stop has a voice note, the player
// and its "Show the words" transcript. The button carries a small audio mark when there is a voice note. The dialog is
// labelled by its heading; opening it makes the page behind inert, locks its scroll and moves focus to the heading;
// Escape, Close or a tap on the shade shuts it and focus returns to the button; moving screen shuts it. Nothing in it is
// fetched (sources are in trails-data.js), so it opens offline; the voice note itself needs signal, as before.
// ADAPTED 5 Nov 2026 (review items 3 and 9): the button is the book icon in the top bar (#ab-read, data-reading = the stop), and the
// speaker beside it (#ab-audio) opens the same sheet with focus on the player; the modal is the one sheet component.
// kids: a kids' stop (Jason, 4 Nov 2026: "The audio parts will only go into the walk and talk adult version too - we actually
// don't want to create a situation where parents are paying attention to the app for too long"). A kids' stop never shows the
// speaker or the player, even where the same stop has a voice note in the grown-ups' walk.
const readOn = () => $('read-sheet').open;
function openReading(st, from, kids = false, toPlayer = false) {
  const w = st.walk || {};
  $('read-title').textContent = 'Additional reading';
  $('read-stop').textContent = walkTitle(st);
  const player = kids ? null : audioPlayer(st);
  $('read-body').replaceChildren(...[
    player ? el('h3', {}, 'Voice note') : null,
    player,
    // 10 Dec 2026 (Jason could not see the transcripts): a chevron and "Read the transcript", so the fold reads as one
    // "Show the words": the voice note's script, which is its transcript. Shown only when a script exists.
    player && w.transcript ? el('details', { class: 'words' }, el('summary', { 'aria-label': 'Show the words of the voice note' }, el('span', {}, 'Read the transcript'), icn('chevron-down')), paras(w.transcript)) : null,
    el('h3', {}, 'Sources'),
    sourceList(st),
  ].filter(Boolean));
  openSheet($('read-sheet'), from, toPlayer && player ? player.querySelector('.play') : null);
  $('read-sheet')._onClose = stopAudio; // the voice note stops when the sheet shuts
}
function closeReading(refocus = true) { closeSheet($('read-sheet'), refocus); }

// -------------------------------------------------------------- directions in maps ---
// Jason, 4 Nov 2026: "To the next stop should have an option to open your map and navigate to it." A link out, tapped by
// the walker, to the phone's own maps app with walking directions to the next stop's standing point (on the last stop, the
// trail's end hub). Apple Maps on iPhone and iPad, Google Maps everywhere else. Nothing is requested when the page loads;
// the maps app is sent the destination only.
const appleMaps = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function mapsUrl(lat, lng, name) {
  const ll = `${lat},${lng}`;
  return appleMaps()
    ? `https://maps.apple.com/?daddr=${ll}&dirflg=w&q=${encodeURIComponent(name)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=walking`;
}
// next: the next stop, or null for where the version finishes (its end hub; the start hub walked in reverse); label: the name
// the screen shows for that stop; ver: 'walk' | 'kids'
function mapsLink(next, label, ver = 'walk') {
  const hub = next ? null : hubById(endHubOf(T, ver));
  const to = next || hub;
  if (!to || to.lat == null) return null;
  const name = next ? (label || walkTitle(next) || next.name) : hub.name; // 4 Nov 2026: the place's name, no "hub" (hub cards go)
  // ADAPTED 5 Nov 2026 (mockup 2): "Open in Maps" with the navigation icon, inside the To the next stop sheet
  return el('a', { class: 'btn secondary maps-btn', href: mapsUrl(to.lat, to.lng, name), target: '_blank', rel: 'noopener',
    'data-maps': next ? `stop-${next.id}` : `hub-${hub.id}`, 'aria-label': `Directions in Maps to ${name}, opens your maps app` }, icn('navigation'), 'Open in Maps');
}

// -------------------------------------------------------------- voice notes ---
// The player is built but dormant until a stop has audio (walk.audio, or walk.audio_human from a real person). ADAPTED 4 Nov
// 2026: a voice note is streamed from the network unless the install download or Save everything has stored it, and then
// it plays from this phone, offline too (sw.js answers it from the audio cache with range responses). The app never preloads
// one. Offline, a voice note not on this phone greys and reads "Needs internet", and comes back by itself when the signal does. navigator.onLine
// can say online with no real signal, so a failed play also greys it, with "Couldn't load. Check your signal."
let AUD = null, AUD_SRC = null;
const players = new Set();
const audioSrc = (st) => (st && st.walk && (st.walk.audio_human || st.walk.audio)) || null;
const VOICE_CREDIT = 'Narrated by Jason Bo, EPCG Secretary'; // 10 Dec 2026 (Jason): no AI voice line; his ElevenLabs clone reads the walk
function audioPlayer(st) {
  const src = audioSrc(st);
  if (!src) return null;
  const w = st.walk;
  const box = el('div', { class: 'player', 'data-src': src },
    el('button', { type: 'button', class: 'play' }),
    el('p', { class: 'status', 'aria-live': 'polite' }),
    el('p', { class: 'credit' }, w.audio_human ? `Read by ${w.speaker || 'a guest reader'}` : VOICE_CREDIT));
  box.dataset.name = walkTitle(st);
  box.querySelector('.play').addEventListener('click', () => togglePlay(box));
  players.add(box);
  paintPlayer(box);
  return box;
}
function paintPlayer(box) {
  const src = box.dataset.src, name = box.dataset.name, btn = box.querySelector('.play'), status = box.querySelector('.status');
  let state = box.dataset.failed ? 'failed' : 'idle';
  if (!navigator.onLine && !audioHere.has(src)) state = 'offline'; // a voice note saved on this phone plays offline (4 Nov 2026)
  else if (AUD && AUD_SRC === src && !AUD.paused && !AUD.ended) state = 'playing';
  box.dataset.state = state;
  btn.disabled = state === 'offline';
  const text = { offline: 'Needs internet', playing: 'Pause', failed: 'Try again', idle: box.dataset.played ? 'Play again' : 'Play the voice note' }[state];
  btn.textContent = text;
  btn.setAttribute('aria-label', state === 'offline' ? `Voice note for ${name}: needs internet` : state === 'playing' ? `Pause the voice note for ${name}`
    : `${text}: the voice note for ${name}`);
  status.textContent = state === 'failed' ? "Couldn't load. Check your signal." : '';
}
function paintPlayers() { for (const b of [...players]) { if (!b.isConnected) players.delete(b); else paintPlayer(b); } paintAbAudio(); }
function failPlay(src) {
  if (AUD && AUD_SRC === src) { try { AUD.pause(); } catch (e) { /* ignore */ } AUD = null; AUD_SRC = null; }
  for (const b of players) if (b.dataset.src === src) b.dataset.failed = '1';
  paintPlayers();
}
function togglePlay(box) {
  const src = box.dataset.src;
  if (!navigator.onLine && !audioHere.has(src)) { paintPlayers(); return; }
  if (AUD && AUD_SRC === src && !AUD.paused && !AUD.ended) { AUD.pause(); paintPlayers(); return; }
  if (!AUD || AUD_SRC !== src) {
    if (AUD) AUD.pause();
    const a = new Audio(); a.preload = 'none'; a.src = src;
    AUD = a; AUD_SRC = src;
    a.addEventListener('error', () => { if (AUD === a) failPlay(src); });
    a.addEventListener('playing', paintPlayers);
    a.addEventListener('pause', paintPlayers);
    a.addEventListener('ended', () => { for (const b of players) if (b.dataset.src === src) b.dataset.played = '1'; paintPlayers(); });
  }
  delete box.dataset.failed;
  const a = AUD;
  a.play().then(paintPlayers, () => { if (AUD === a) failPlay(src); });
  paintPlayers();
}
function stopAudio() { if (AUD && !AUD.paused) AUD.pause(); }
addEventListener('online', () => { for (const b of players) delete b.dataset.failed; paintPlayers(); });
addEventListener('offline', paintPlayers);
// (renderHub, the hub pages #hub-<id>, removed 4 Nov 2026: hub cards go. An old hub link opens Home; route() says so.)
// The next-trail handoff (build brief Phase 2): at a trail's end hub and at each hub it joins, the hub card and what
// starts there. With only trail A live, that is the hub card and "more trails coming".
// Phase 5: the targets are real. At the WACA end, trails A and B start; at Claisebrook, trails C and D (Phase 5b, 3 Nov
// 2026: C is a loop from Claisebrook, so it no longer finishes away from its start and no live trail carries a reverse
// note); the one just walked is left out. At Hill Street, the City's trail is coming soon. reverseNote stays for any
// future trail that ends at a different hub from the one it starts at.
// A trail that finishes at this hub and can be walked from here: trail G (reversible) opens the other way round for this walker
// (4 Nov 2026); a trail that is not reversible says to walk its stops backwards. Times are the walk's own (never trail.minutes).
// ADAPTED 5 Nov 2026 (review item 10, tap targets): each trail in a handoff is a 56 px row with a chevron (was a 19 px inline link)
function reverseNote(x, hubId) {
  const mins = x.walk && x.walk.minutes;
  return row({ icon: 'arrow-left-right', t: `Trail ${x.id.toUpperCase()}. ${x.name}`, href: `#${x.id}`, attrs: { 'data-reverse': x.id, 'data-rev-trail': x.reversible ? x.id : null },
    d: x.reversible ? `Finishes here, and you can walk it from this end too, to ${hubName(x.start_hub).replace(/^The /, 'the ')}${mins ? `, about ${dur(mins)}` : ''}.`
      : `Finishes here. Walk it backwards, its stops in reverse order, to get to ${hubName(x.start_hub)}${mins ? `, about ${dur(mins)}` : ''}.` });
}
document.addEventListener('click', (e) => { // a reversible trail opened from its far end: reversed for this walker, both versions
  const a = e.target.closest && e.target.closest('a[data-rev-trail]');
  const t = a && trailById(a.dataset.revTrail);
  if (!t) return;
  for (const ver of ['walk', 'kids']) setRev(t.id, ver, true);
});
// The next-trail handoff (build brief Phase 2), without the hub card since 4 Nov 2026 (hub cards go): where the walker is, what
// starts there and what finishes there. ver: the version just walked, so a reversed walk arrives at its start hub.
function handoff(t, hubId, atEnd, ver = 'walk') {
  const h = hubById(hubId); if (!h) return null;
  const next = DATA.trails.filter((x) => x.id !== t.id && x.start_hub === hubId);
  // 10 Nov 2026 (trail F): only a reversible trail is offered from its far end. F runs one way to the cemetery gate and its
  // finish leg merely leads on to the WACA end, so "walk it backwards" from there would send walkers round in the wrong order
  const back = DATA.trails.filter((x) => x.reversible && x.end_hub === hubId && x.start_hub !== hubId && (x.id !== t.id || (atEnd && !isRev(t, ver))));
  const soon = (DATA.coming || []).filter((c) => c.start_hub === hubId);
  const arrived = atEnd && startHubOf(t, ver) !== hubId;
  return el('div', { class: 'handoff', 'data-handoff': hubId },
    el('h3', {}, atEnd ? 'What next' : 'Another trail from here'),
    // text audit 2: the pin and the place; the sentence is screen-reader text
    el('p', { class: 'note-line' }, icn('map-pin'), el('span', { class: 'sr-only' }, !atEnd || arrived ? 'You are at ' : 'You are back at '), h.name),
    el('div', { class: 'rows' },
      ...next.map((x) => row({ icon: 'flag', t: `Trail ${x.id.toUpperCase()}. ${x.name}`, d: null, href: `#${x.id}`, attrs: { 'data-next': x.id } })),
      ...back.map((x) => reverseNote(x, hubId))),
    soon.length ? el('p', {}, `Coming soon from here: ${soon.map((c) => c.name).join(', ')}.`) : null,
    null); // text audit: "More trails coming" went
}

// ---------------------------------------------------------------- stops ---
function renderStops() {
  const s = load();
  if (isCount()) return renderCountStops(s);
  const list = ORDERED;
  const done = list.filter((st) => s.stops[st.id]?.done).length;
  const n = starsIn(HUNT, s), m = starsMax(HUNT);
  // text audit: the progress as chips (stops solved, stars), the sentence as their name
  $('stops-progress').replaceChildren(chipRow([['check', `${done} of ${list.length}`, 'done'], ['star-on', `${n} of ${m}`]], `${done} of ${list.length} stops solved. ${n} of ${m} stars.`, { 'data-stars': n }));
  $('stops-bar').style.width = `${Math.round((100 * n) / m)}%`;
  // ADAPTED fix round, 5 Nov 2026 (no scrolling on a kids' screen; "use common graphics"): a grid of numbered tiles, the tick for a
  // solved stop, the stop's stars under the number; the stop's name, its place, solved and the bonus are the tile's accessible name
  const ul = $('stop-list'); ul.replaceChildren(); ul.className = 'list tiles';
  for (const st of list) {
    const r = s.stops[st.id], d = r?.done, got = starsAt(st, r), max = starsMaxAt(st);
    ul.append(el('li', { class: d ? 'done' : '', 'data-stop': st.id }, el('a', { href: `#${stopHash(st.id)}`,
      'aria-label': `Stop ${stopNumber(st)}: ${st.name}, ${st.place}${d ? ', solved' : ''}${st.bonus ? ', with a bonus question' : ''}. ${got} of ${starWord(max)}.` },
      el('span', { class: 'num', 'aria-hidden': 'true' }, d ? '✓' : String(stopNumber(st))),
      el('span', { class: 'st', 'aria-hidden': 'true', 'data-bonus-tag': st.bonus ? '' : null }, ...Array.from({ length: max }, (_, k) => el('span', { class: `star${k < got ? ' on' : ''}` }))))));
  }
}

// ---------------------------------------------------------- the gecko count ---
// Trail D's kids' version (Phase 5): the Gecko Art Walk app's tap counter, carried over as a pattern (its gw.geckos key
// is not read). Kids look, touch and count; there are no answers. The count lives in ept.v1 trails.<id>.kids:
// {started, geckos: total, stops: {id: {done, at, geckos}}, finished}. A tap on a stop screen counts for that stop too;
// a tap on the map, the list or the tally counts for the walk only (geckos spotted between stops). "Oops, minus one"
// takes back the last tap, and never goes below zero. Stars (4 Nov 2026, kept simple): one for each stop marked done
// ("Done here"), and one for reaching the finish; the geckos themselves are the count, not stars.
function addGecko(delta, stopId = null) {
  const s = load();
  s.started = true;
  const here = stopId != null ? (s.stops[stopId] || (s.stops[stopId] = { done: false, geckos: 0 })) : null;
  if (delta < 0) {
    if (here ? !(here.geckos > 0) : !(s.geckos > 0)) return;
    if (here) here.geckos--;
  } else if (here) here.geckos = (here.geckos || 0) + 1;
  s.geckos = Math.max(0, (s.geckos || 0) + delta);
  save(s);
  if (delta > 0) { try { navigator.vibrate && navigator.vibrate(12); } catch (e) { /* ignore */ } }
  paintGeckos(delta > 0);
}
function paintGeckos(pop = false) {
  const s = load(), n = s.geckos || 0;
  for (const e of document.querySelectorAll('[data-geckos]')) e.textContent = String(n);
  const fab = $('gecko-fab');
  fab.setAttribute('aria-label', `I spotted a gecko. ${geckoWord(n)} so far`);
  const here = $('stop-body').querySelector('[data-here]');
  if (here && current.name === 'stop') here.textContent = String((s.stops[current.arg] || {}).geckos || 0);
  if (pop) for (const b of document.querySelectorAll('.gecko-btn img, #gecko-fab img')) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
  if (current.name === 'tray' && isCount()) renderTray();
}
// ADAPTED 5 Nov 2026: the counter is the bar's gecko on every count screen; on a stop it counts for that stop, as its big button does
$('gecko-fab').addEventListener('click', () => addGecko(1, current.name === 'stop' ? current.arg : null));
function geckoButton(stopId) {
  return el('div', { class: 'counter' },
    el('button', { type: 'button', class: 'gecko-btn', 'aria-label': 'I spotted a gecko here', onclick: () => addGecko(1, stopId) },
      el('img', { src: 'assets/gecko.webp', alt: '' }), el('span', {}, '+1')), // text audit 2: the gecko and +1; its name says the rest
    // text audit: the two counts as icon and number (here: the pin; the whole walk: the route), the words as their names
    // fix round: "Oops, minus one" is the minus sign beside the tally (its words are its name), one line
    el('div', { class: 'tally ifigs', style: 'justify-content:center;align-items:center' },
      el('span', {}, icn('map-pin'), el('span', { class: 'sr-only' }, 'Here: '), el('b', { 'data-here': '' }, String((load().stops[stopId] || {}).geckos || 0))),
      el('span', {}, icn('route'), el('span', { class: 'sr-only' }, 'Whole walk: '), el('b', { 'data-geckos': '' }, String(load().geckos || 0))),
      el('button', { type: 'button', class: 'minus', 'aria-label': 'Oops, minus one', onclick: () => addGecko(-1, stopId) }, icn('minus'), '1')));
}
function renderCountStops(s) {
  const list = HUNT.ORDERED;
  const done = list.filter((st) => s.stops[st.id]?.done).length;
  $('stops-progress').replaceChildren(chipRow([['check', `${done} of ${list.length}`, 'done'], ['eye', `${s.geckos || 0}`], ['star-on', `${starsIn(HUNT, s)} of ${starsMax(HUNT)}`]], `${done} of ${list.length} stops visited. ${geckoWord(s.geckos || 0)} so far. ${starsIn(HUNT, s)} of ${starsMax(HUNT)} stars.`, { 'data-stars': starsIn(HUNT, s) })); // text audit: chips
  $('stops-bar').style.width = `${Math.round((100 * done) / list.length)}%`;
  const ul = $('stop-list'); ul.replaceChildren(); ul.className = 'list tiles';
  list.forEach((st, i) => { // fix round: tiles, as the hunt's; the geckos counted here under the number
    const r = s.stops[st.id] || {};
    ul.append(el('li', { class: r.done ? 'done' : '', 'data-stop': st.id }, el('a', { href: `#${stopHash(st.id)}`,
      'aria-label': `Stop ${i + 1}: ${st.name}, ${st.place}${r.done ? `, visited, ${geckoWord(r.geckos || 0)}` : ''}` },
      el('span', { class: 'num', 'aria-hidden': 'true' }, r.done ? '✓' : String(i + 1)),
      el('span', { class: 'st g', 'aria-hidden': 'true' }, r.done ? String(r.geckos || 0) : ''))));
  });
}
// ADAPTED 5 Nov 2026: the count's stop in the new layout. The gecko counter is in the bottom bar as on every count screen (and the
// big "I spotted one!" button stays on the stop, for small hands); the bar's Next is Done here: it marks the stop and goes on
// (review item 13). A swipe moves between stops without marking one.
function renderCountStop(st, s) {
  const list = HUNT.ORDERED, i = list.indexOf(st);
  appBar({ back: '#stops', backLabel: 'all stops', kicker: `Stop ${i + 1} of ${list.length}`, sub: `Trail ${T.id.toUpperCase()}. ${HUNT.name || 'Gecko count'}`, read: st, kids: true,
    who: T.walk.available ? 'walk' : null, whoHref: walkStops(T).some((s) => s.id === st.id) ? `#${T.id}-walk-${st.id}` : null });
  $('screen-stop').classList.add('solved'); // nothing to unlock: the photo sits under the title from the start
  $('stop-title').textContent = st.name;
  $('stop-place').textContent = placeLine(st);
  const here = !!s.stops[st.id]?.done;
  $('stop-stars').replaceChildren(starIcons(here ? 1 : 0, 1, here ? 'Star earned here' : 'One star here'));
  $('stop-stars').firstChild.dataset.starLine = '';
  // Nothing to unlock, so the photo is open from the start: the artwork to find
  $('stop-image').replaceChildren(el('figure', { class: `walk-photo${st.image_small ? ' small-photo' : ''}` },
    st.image ? el('img', { src: st.image, alt: `Photograph of ${st.name}` }) : el('div', { class: 'frame', role: 'img', 'aria-label': 'Photograph, to come' }, 'Photograph to come'),
    st.image && st.image_credit ? el('figcaption', {}, st.image_credit) : null));
  $('stop-warn').replaceChildren();
  const next = list[i + 1] || null;
  $('stop-adult').replaceChildren(st.walk && st.walk.text ? grownUps(st) : ''); // kids: no voice note (4 Nov 2026). ADAPTED 05i: the Next stop row went (the walk screen)
  const body = $('stop-body'); body.replaceChildren();
  body.append(el('p', { class: 'task' }, st.task || HUNT.task || 'Count the geckos you can spot here.'),
    el('p', { class: 'small' }, 'Look up at the lamp posts.'), // text audit: the gecko button says the rest
    geckoButton(st.id));
    // text audit: the star beside the place says it (its name: "Star earned here" / "One star here"); Done is the bar's Next
  const done = () => { const s2 = load(); s2.stops[st.id] = Object.assign({ geckos: 0 }, s2.stops[st.id], { done: true, at: Date.now() }); s2.started = true; save(s2); };
  // ADAPTED 05i: Done marks the stop and opens the walk screen to the next stop (or the finish), as the hunt's "Walk to" does
  barNext(`#${stopHash(st.id)}-go`, 'Done', next ? `Done here. Walk to stop ${i + 2}, ${next.name}` : 'Done here. Walk to the finish', { icon: next ? 'check' : 'flag', onDone: done });
}
function renderCountTray() {
  const s = load(), list = HUNT.ORDERED;
  $('tray-title').textContent = 'Geckos';
  $('tray-intro').textContent = ''; // text audit: the gecko and its number say it
  const tray = $('tray'); tray.replaceChildren(el('div', { class: 'gecko-total' }, el('img', { src: 'assets/gecko.webp', alt: '' }),
    el('span', {}, el('b', { 'data-geckos': '' }, String(s.geckos || 0)), el('span', { class: 'sr-only' }, ` gecko${(s.geckos || 0) === 1 ? '' : 's'} so far`)))); // text audit 2
  const done = list.filter((st) => s.stops[st.id]?.done).length;
  $('tray-note').replaceChildren(chipRow([['check', `${done} of ${list.length}`, 'done'], ['star-on', `${starsIn(HUNT, s)} of ${starsMax(HUNT)}`]], `${done} of ${list.length} stops visited, ${starsIn(HUNT, s)} of ${starsMax(HUNT)} stars`)); // text audit: chips
  const f = $('tray-finish'); f.replaceChildren(
    el('button', { type: 'button', class: 'btn secondary minus-btn', 'aria-label': 'Oops, minus one', onclick: () => addGecko(-1) }, icn('minus'), '1'), // text audit: the minus sign
    done || s.geckos ? finishBtn('Finish and see your count') : null);
}
function renderCountFinish() {
  let s = load();
  if (!s.finished) { s.finished = true; s.started = true; save(s); s = load(); } // reaching the finish earns its star
  const list = HUNT.ORDERED, n = s.geckos || 0;
  const done = list.filter((st) => s.stops[st.id]?.done).length;
  $('finish-done').hidden = true; $('finish-count').hidden = false;
  $('finish-kicker').textContent = 'Well spotted';
  $('finish-title').textContent = 'Finish';
  duck($('finish-duck'), 'cheer');
  // text audit: the count as the gecko and its number, the stars and the stops as chips; the trail's one fact stays (it is reading)
  $('finish-count-n').textContent = n ? `${n}` : '0';
  $('finish-count-n').setAttribute('aria-label', n ? `You found ${geckoWord(n)}` : 'No geckos counted yet');
  $('finish-count-stars').replaceChildren(chipRow([['star-on', `${starsIn(HUNT, s)} of ${starsMax(HUNT)}`], ['check', `${done} of ${list.length}`, 'done']],
    `${starsIn(HUNT, s)} of ${starsMax(HUNT)} stars: one for each stop you visited and one for finishing; ${done} of ${list.length} stops`, { 'data-stars': starsIn(HUNT, s) }));
  $('finish-count-note').textContent = 'Local artist Andrew Hawes painted around 150 geckos to mark the whole art trail, so there are plenty more to find.';
  const ul = $('finish-count-list'); ul.className = 'stars-list tiles'; // fix round: tiles, the stop's number and its geckos
  ul.replaceChildren(...list.filter((st) => s.stops[st.id]).map((st) =>
    el('li', {}, el('a', { class: 'tile', href: `#${stopHash(st.id)}` }, el('span', { class: 'num', 'aria-hidden': 'true' }, String(list.indexOf(st) + 1)), el('span', { class: 'st g', 'aria-hidden': 'true' }, String(s.stops[st.id].geckos || 0)),
      el('span', { class: 'sr-only' }, `${st.name}: ${geckoWord(s.stops[st.id].geckos || 0)}`)))));
  $('finish-count-next').replaceChildren(...[T.end_hub ? whatNext(handoff(T, T.end_hub, true, 'kids')) : null].filter(Boolean)); // fix round: a row, the handoff in its sheet
}

// ----------------------------------------------------------------- stop ---
const linkBtn = (href, text) => el('a', { class: 'btn', href, style: 'text-align:center;text-decoration:none;line-height:28px' }, text);
function renderStop(id) {
  const s = load();
  const st = HUNT.stops.find((x) => x.id === id);
  if (!st) { location.hash = 'stops'; return; }
  if (isCount()) { renderCountStop(st, s); return; }
  // trail G (4 Nov 2026): its last stop opened with no more than one other stop solved: this family started at the far end
  maybeRev(T, 'kids', st.id, new Set(Object.keys(s.stops).filter((k) => s.stops[k] && s.stops[k].done).map(Number)));
  const rec = s.stops[st.id];
  // 4 Nov 2026: `across` marks the look across a road (trail A stop 13); look_only alone is a stop with no story to tell
  // ADAPTED 5 Nov 2026 (review items 1 and 9): "Stop N of M" is in the top bar, over the trail; the book there is Additional
  // reading (sources only on a kids' stop: never the voice note). A look-only stop with no sources has nothing to read, so no book.
  const hasReading = (st.sources && st.sources.length) || (st.walk && st.walk.sources && st.walk.sources.length);
  appBar({ back: '#stops', backLabel: 'all stops', kicker: `Stop ${stopNumber(st)} of ${ORDERED.length}${st.across ? ' · Look across' : ''}`, sub: trailLine(), read: hasReading ? st : null, kids: true,
    who: T.walk.available ? 'walk' : null, whoHref: walkStops(T).some((s) => s.id === st.id) ? `#${T.id}-walk-${st.id}` : null });
  $('stop-title').textContent = st.name;
  $('stop-place').textContent = placeLine(st); // the place, and the artist where the stop is an artwork
  $('screen-stop').classList.toggle('solved', !!rec?.done);
  // the stop's stars beside its place: the old sentence ("One star for this stop, and one more for its bonus question") is
  // their accessible name
  const got = starsAt(st, rec), max = starsMaxAt(st);
  $('stop-stars').replaceChildren(starIcons(got, max, got === max ? (max > 1 ? 'Both stars earned here.' : 'Star earned here.')
    : got ? 'One star earned. The bonus question is worth one more.' : st.bonus ? 'One star for this stop, and one more for its bonus question.' : 'One star for this stop.'));
  $('stop-stars').firstChild.dataset.starLine = '';
  const drawing = st.image_kind === 'drawing';
  const image = st.image;
  // The picture sits behind a veil until the answer: greyed and blurred, with the duck on it looking for the clue. A right
  // answer opens the veil, so the photo itself is the reward for looking. ADAPTED 5 Nov 2026 (review item 1): veiled, it is a
  // slim strip under the answers, "Photo opens when you solve it"; the right answer grows it to the whole photo (taskForm).
  const box = $('stop-image'); box.replaceChildren();
  box.append(el('figure', { class: `veil${rec?.done ? ' open' : ''}` },
    el('div', { class: 'hold' },
      image
        ? el('img', { class: 'photo', src: image, alt: rec?.done ? (drawing ? `Drawing of ${st.place}` : `Photograph of ${st.place}`) : '', 'aria-hidden': rec?.done ? null : 'true' })
        // 4 Nov 2026: a kids' stop with no photo (a tree, a sign, an artwork whose photo waits for permission) shows the
        // line drawing of its kind, as a walk stop does
        : st.placeholder
          ? el('img', { class: 'photo kind', 'data-kind': st.placeholder, src: `assets/kinds/${st.placeholder}.svg`, alt: rec?.done ? `Line drawing of ${st.name}` : '', 'aria-hidden': rec?.done ? null : 'true' })
          : el('div', { class: 'frame photo', role: 'img', 'aria-label': 'Photograph, to come' }, 'Photograph to come'),
      // text audit: the eye-off icon on the blurred strip says it; the words are its name
      rec?.done ? null : el('div', { class: 'strip' }, el('span', { role: 'img', 'aria-label': 'Photo opens when you solve it' }, icn('eye-off'))),
      el('img', { class: 'duck-veil', src: `assets/${DUCK.look}`, alt: '' })),
    rec?.done && image ? el('figcaption', {}, st.image_credit)
      : rec?.done && st.placeholder ? el('figcaption', {}, st.artist ? 'Drawing, photo waits for the artist’s permission.' : 'Drawing, photo to come.') : null)); // text audit: shorter, the artist's permission kept (helper C)
  const warn = $('stop-warn'); warn.replaceChildren();
  // text audit 2: the privacy and safety notes kept, shorter
  if (drawing) warn.append(el('p', { class: 'note-line' }, icn('triangle-alert'), 'People live here. Footpath only, no photos of the houses.'));
  if (st.across) warn.append(el('p', { class: 'note-line' }, icn('triangle-alert'), 'Do not cross. Look from this side of the road.'));
  // the grown-ups' text behind a row that opens a sheet (review item 1)
  // fix round: solved, To the next stop and For the grown-ups share one row, half each (one static screen)
  // ADAPTED 05i: the Next stop row went (the walk screen, the bar's "Walk to", replaces it); For the grown-ups keeps the row alone
  $('stop-adult').replaceChildren(st.walk && st.walk.text ? grownUps(st) : '');
  const body = $('stop-body'); body.replaceChildren();
  if (revJust && revJust.tid === T.id && revJust.ver === 'kids' && revJust.id === st.id) { // said once, where the order turned round
    revJust = null;
    toast(`Starting from ${otherEnd(T, false)}? Stops now run ${ORDERED.length} to 1.`, { action: 'Undo', attrs: { 'data-rev-note': 'kids' }, onAction: () => switchRev('kids', false, false) });
  }
  const i = ORDERED.indexOf(st), next = ORDERED[i + 1] || null;
  // 05i (Jason, 5 Nov 2026: "upon getting a star the intuition is to press next, not read the instructions in the same screen for
  // where to"): solved, the one button reads "Walk to" the next stop (its kids' name, already checked for giving nothing away) or
  // the finish; before solving it stays Next (or Finish), since skipping a stop is allowed. Either way it opens the walk screen.
  const go = `#${stopHash(st.id)}-go`;
  if (!next && !endHubOf(T, 'kids')) { // f: the hunt finishes at its last stop (no end hub): straight to the stars
    if (rec?.done) barNext('#finish', isCount() ? 'See your count' : 'See your stars', isCount() ? 'See your count' : 'See your stars', { icon: 'flag', wide: true });
    else barNext('#finish', 'Finish', 'Finish the hunt', { icon: 'flag' });
  } else if (rec?.done) barNext(go, `Walk to ${walkToLabel(next && next.name)}`, next ? `Walk to stop ${i + 2}: ${next.name}` : 'Walk to the finish', { icon: 'footprints', to: walkToLabel(next && next.name) });
  else if (next) barNext(go, 'Next', `Next: walk to stop ${i + 2}, ${next.name}`);
  else barNext(go, 'Finish', 'Finish: walk to the finish', { icon: 'flag' });
  if (rec?.done) body.append(...solved(st, rec).filter(Boolean));
  else body.append(...taskForm(st, 'task'));
  paintHint();
  fitKids(); // fix round: one static screen in every state
}
// The bar's Hint (review item 2) gives the next hint on the task the child is on: the stop's own until it is solved, then its
// bonus question's while that is open. Two hints each, shown under the answers; with none left (or nothing to answer) it greys.
function hintTarget() {
  if (current.name !== 'stop' || !HUNT || isCount()) return null;
  const st = HUNT.stops.find((x) => x.id === current.arg), r = st && load().stops[st.id];
  if (!st) return null;
  if (!r || !r.done) return { st, which: 'task' };
  if (st.bonus && !r.bonus) return { st, which: 'bonus' };
  return null;
}
function paintHint() {
  const b = $('bar-hint'), h = hintTarget();
  const used = h ? (load().stops[h.st.id]?.[h.which === 'bonus' ? 'bhints' : 'hints'] || 0) : 2;
  const left = h ? 2 - used : 0;
  if (left > 0) b.removeAttribute('aria-disabled'); else b.setAttribute('aria-disabled', 'true');
  b.setAttribute('aria-label', !h ? 'Hint: nothing to answer here' : left === 2 ? `Hint${h.which === 'bonus' ? ' for the bonus question' : ''}` : left === 1 ? 'Another hint' : 'Hint: both hints shown');
}
$('bar-hint').addEventListener('click', () => {
  const h = hintTarget();
  if (!h) return;
  if (h.which === 'bonus') { openBonus(h.st, $('bar-hint'), true); paintHint(); return; } // fix round: the bonus is in its sheet
  const hk = h.which === 'bonus' ? 'bhints' : 'hints', s = load();
  s.stops[h.st.id] = Object.assign({ done: false, hints: 0, bhints: 0 }, s.stops[h.st.id]);
  if ((s.stops[h.st.id][hk] || 0) >= 2) return;
  s.stops[h.st.id][hk] = (s.stops[h.st.id][hk] || 0) + 1;
  save(s);
  const box = $('stop-body').querySelector(`.hints[data-hints="${h.which}"]`);
  if (box && box._paint) { box._paint(); fitKids(); }
  paintHint();
});
// ------------------------------------------------------------------ the reward (22 Nov 2026) ---
// Jason: "pressing the right answer doesnt feel rewarding, and the transition into the image is sudden, we need to rethink how to
// animate that for a better dopamine hit for the kid". Web Animations only, no library, transform and opacity (the compositor's),
// every piece removed when done. Never called under reduced motion. The confetti is the EPCG palette's fills, never type.
const PARTY = ['#F2C75C', '#CEDC00', '#5BC2E7', '#E782A9', '#49C5B1', '#00A3E0', '#CAA2DD'];
const centreOf = (n) => { const r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
function celebrate(btn, which) {
  if (navigator.vibrate) { try { navigator.vibrate([16, 40, 26]); } catch (e) { /* not on this phone */ } }
  const open = document.querySelector('dialog[open]'); // the bonus is answered in its sheet, which sits in the top layer
  const host = open || document.body;
  const [x, y] = btn && btn.isConnected ? centreOf(btn) : [innerWidth / 2, innerHeight / 2];
  if (btn && btn.isConnected) { // the button that was right: teal, a tick, a pop
    btn.classList.add('right');
    if (!btn.querySelector('.tick-in')) btn.prepend(el('span', { class: 'tick-in', 'aria-hidden': 'true' }, icn('check')));
    btn.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)', offset: 0.35 }, { transform: 'scale(.97)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 420, easing: 'ease-out' });
  }
  burst(host, x, y, which === 'bonus' ? 22 : 34);
  if (which === 'task' && !open) {
    const slot = $('stop-stars').querySelector('.star:not(.on)') || $('stop-stars').querySelector('.star');
    if (slot) setTimeout(() => flyStar(x, y, slot), 120);
  }
}
function burst(host, x, y, n) {
  const box = host === document.body ? null : host.getBoundingClientRect(); // inside a sheet, fixed is relative to the sheet
  const layer = el('div', { class: 'confetti', 'aria-hidden': 'true' });
  host.append(layer);
  for (let k = 0; k < n; k++) {
    const a = -Math.PI * (0.08 + 0.84 * Math.random()) + (Math.random() < 0.15 ? Math.PI : 0); // mostly up and out
    const v = 90 + Math.random() * 150, dx = Math.cos(a) * v, dy = Math.sin(a) * v;
    const round = k % 3 === 0, w = round ? 9 : 7 + Math.random() * 5, h = round ? 9 : 10 + Math.random() * 7, rot = (Math.random() - 0.5) * 900;
    const p = el('i', { style: `left:${x - (box ? box.left : 0)}px;top:${y - (box ? box.top : 0)}px;width:${w}px;height:${h}px;background:${PARTY[k % PARTY.length]};${round ? 'border-radius:50%;' : ''}` });
    layer.append(p);
    p.animate([
      { transform: 'translate(-50%,-50%) rotate(0deg) scale(.4)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot / 2}deg) scale(1)`, opacity: 1, offset: 0.45 },
      { transform: `translate(calc(-50% + ${dx * 1.25}px), calc(-50% + ${dy + 170}px)) rotate(${rot}deg) scale(.9)`, opacity: 0 }],
    { duration: 950 + Math.random() * 550, easing: 'cubic-bezier(.15,.7,.35,1)', fill: 'forwards' });
  }
  setTimeout(() => layer.remove(), 1700);
}
// a big gold star flies in an arc from the button to the stop's star, which fills with a pop when it lands
function flyStar(x, y, slot) {
  const [tx, ty] = centreOf(slot);
  const s = el('span', { class: 'star on big fly-star', 'aria-hidden': 'true', style: `left:${x}px;top:${y}px` });
  document.body.append(s);
  const mx = (tx - x) * 0.45, my = Math.min(ty - y, 0) - 90; // up and over
  const a = s.animate([
    { transform: 'translate(-50%,-50%) scale(.3) rotate(-30deg)', opacity: 0 },
    { transform: 'translate(-50%,-50%) scale(1.5) rotate(0deg)', opacity: 1, offset: 0.22 },
    { transform: `translate(calc(-50% + ${mx}px), calc(-50% + ${my}px)) scale(1.25) rotate(160deg)`, opacity: 1, offset: 0.6 },
    { transform: `translate(calc(-50% + ${tx - x}px), calc(-50% + ${ty - y}px)) scale(.55) rotate(360deg)`, opacity: 1 }],
  { duration: 820, easing: 'cubic-bezier(.45,0,.3,1)', fill: 'forwards' });
  a.onfinish = () => {
    s.remove();
    if (!slot.isConnected) return;
    slot.classList.add('on');
    slot.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.7) rotate(18deg)', offset: 0.35 }, { transform: 'scale(.9)', offset: 0.7 }, { transform: 'scale(1)' }], { duration: 520, easing: 'ease-out' });
    const [sx, sy] = centreOf(slot); burst(document.body, sx, sy, 12); // a small sparkle where it lands
  };
}
// the duck on the veil cheers and jumps, then the veil's opening carries it off (its own transition)
function duckJump(vd) {
  vd.classList.remove('wobble'); vd.src = `assets/${DUCK.cheer}`;
  vd.animate([{ transform: 'translateY(0) rotate(0)' }, { transform: 'translateY(-46px) rotate(-14deg) scale(1.08)', offset: 0.35 },
    { transform: 'translateY(0) rotate(4deg) scale(.96)', offset: 0.65 }, { transform: 'translateY(-16px) rotate(0)', offset: 0.82 }, { transform: 'translateY(0)' }],
  { duration: 620, easing: 'ease-out' });
}
// the redraw into the solved stop: a view transition where the browser has one (the photo is named, so it glides from the open strip
// to its place under the title; everything else crossfades), else a quick fade
async function morphTo(update, party) {
  if (!party) { update(); return; }
  if (document.startViewTransition) {
    try { await document.startViewTransition(update).finished; return; } catch (e) { return; } // the update has run either way
  }
  const m = document.querySelector('main');
  await m.animate([{ opacity: 1 }, { opacity: 0.25 }], { duration: 120, easing: 'ease-in' }).finished.catch(() => {});
  update();
  m.animate([{ opacity: 0.25 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
}

// A task's question, its answer buttons or box, the feedback line and its two hints. which: 'task' | 'bonus'.
function taskForm(st, which) {
  const t = st[which], out = [];
  const hk = which === 'bonus' ? 'bhints' : 'hints';
  out.push(el('p', { class: 'task' }, t.task));
  const noAnswer = !(t.locks && t.locks.length);
  // ADAPTED 5 Nov 2026 (review item 10): "Not quite" and "Star earned" are toasts above the bar, not lines and panels that push the
  // page; the puzzled duck still wobbles on the strip
  const submit = async (guess, btn = null) => {
    let r = null;
    try { r = await tryAnswer(st, which, guess); } catch (e) { r = null; }
    const vd = $('stop-image').querySelector('.duck-veil');
    if (!r) {
      toast(noAnswer ? 'This answer is still being checked on site.' : 'Not quite', { icon: noAnswer ? 'info' : 'lightbulb', attrs: { 'data-feedback': which } }); // text audit 2: the lightbulb points at the hint
      if (which === 'task' && vd) { vd.src = `assets/${DUCK.puzzled}`; vd.classList.remove('wobble'); void vd.offsetWidth; vd.classList.add('wobble'); }
      return;
    }
    const s2 = load(), was = s2.stops[st.id] || {};
    if (which === 'bonus') s2.stops[st.id] = Object.assign({}, was, { bonus: true, bonus_at: Date.now() });
    else s2.stops[st.id] = Object.assign({ hints: 0, bhints: 0 }, was, { done: true, at: Date.now(), story: r.story });
    save(s2);
    toast(which === 'bonus' ? 'Bonus star earned' : 'Star earned', { star: true, attrs: { 'data-star-toast': which } });
    // 22 Nov 2026 (Jason: "pressing the right answer doesnt feel rewarding, and the transition into the image is sudden, we need to
    // rethink how to animate that for a better dopamine hit for the kid"): the reward, in order. The button goes teal with a tick and
    // pops (a short buzz where the phone has one), confetti bursts from it, a gold star flies from it to the stop's star, the duck
    // cheers and jumps off, then the veil lifts and the photo glides into its solved place (celebrate, revealPhoto, morphTo below).
    // Under reduced motion none of it moves: the toast, then the solved stop, as before.
    const party = !reducedMotion();
    if (party) celebrate(btn, which);
    if (which === 'task') {
      // the strip grows to the whole photo, in colour, and the duck hops off it (a cut under reduced motion)
      const veil = $('stop-image').querySelector('.veil'), hold = veil && veil.querySelector('.hold'), img = veil && veil.querySelector('img.photo');
      if (veil && party) {
        if (vd) duckJump(vd);
        await sleep(520); // the star is on its way and the duck in the air before the photo starts to open
        const ratio = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.75;
        veil.style.setProperty('--open-h', `${Math.round(hold.clientWidth * ratio)}px`);
        veil.classList.add('opening');
        await sleep(900);
      }
    } else if (party) await sleep(650); // the bonus: the star lands before its sheet closes
    if (current.name !== 'stop' || current.arg !== st.id) return; // the family moved on during the reveal
    if (which === 'bonus') { // fix round: the bonus was answered in its sheet. Wait for its close event, which lifts the page's inert
      // (helper F's find: focusing the row before then did nothing, and focus fell to the body)
      const d = $('gen-sheet');
      if (d.open) await new Promise((ok) => { d.addEventListener('close', () => setTimeout(ok, 0), { once: true }); closeSheet(d, false); });
      if (current.name !== 'stop' || current.arg !== st.id) return;
    }
    // the solved stop: the photo glides from the open strip to its place under the title, the rest crossfades, and "You found it"
    // bounces in with the duck (a plain redraw where the browser has no view transitions, or under reduced motion)
    await morphTo(() => { // the opened photo, under the title, is the reward
      renderStop(st.id); window.scrollTo(0, 0);
      // marked inside the redraw, so the bounce plays as the new stop is revealed (added after, it showed the panel, then replayed it)
      if (party && which === 'task') { const p = $('stop-body').querySelector('.success'); if (p) p.classList.add('enter'); }
    }, party);
    const h = $('stop-body').querySelector(which === 'bonus' ? '[data-bonus-row]' : '.success h3'); if (h) h.focus({ preventScroll: true });
  };
  const label = which === 'bonus' ? 'Your answer to the bonus question' : 'Your answer';
  if (t.kind === 'choice') {
    // fix round (one static screen): short answers sit side by side in one row
    const short = t.choices.every((c) => String(c).length <= 11);
    out.push(el('div', { class: `choices${short ? ' short' : ''}`, role: 'group', 'aria-label': which === 'bonus' ? 'Bonus answers' : 'Answers' }, ...t.choices.map((c) => el('button', { type: 'button', onclick: (e) => submit(c, e.currentTarget) }, c))));
  } else {
    const input = el('input', { id: which === 'bonus' ? 'answer-bonus' : 'answer', type: 'text', inputmode: t.kind === 'number' ? 'numeric' : 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': label });
    const check = el('button', { class: 'btn', type: 'submit' }, 'Check');
    out.push(el('form', { class: 'answer-row', onsubmit: (e) => { e.preventDefault(); submit(input.value, check); } }, input, check));
  }
  // the hints asked for so far, under the answers; the bar's Hint asks for the next (review item 2)
  const hints = el('div', { class: 'hints', 'data-hints': which, 'aria-live': 'polite' });
  hints._paint = () => {
    const n = load().stops[st.id]?.[hk] || 0;
    hints.replaceChildren();
    // text audit 2: the lightbulb (one, then two) in place of "Hint:" and "Another hint:", which are screen-reader text
    if (n >= 1) hints.append(el('p', { 'data-hint': '1' }, icn('lightbulb', 'hint-ic'), el('span', { class: 'sr-only' }, 'Hint: '), t.hint1));
    if (n >= 2) hints.append(el('p', { 'data-hint': '2' }, icn('lightbulb', 'hint-ic'), icn('lightbulb', 'hint-ic'), el('span', { class: 'sr-only' }, 'Another hint: '), t.hint2));
  };
  hints._paint();
  out.push(hints);
  return out;
}
// A solved stop: the cheering duck, the story, the bonus question, the way to the next stop as a row that opens its sheet (Next
// itself is the bar's), and a handoff where another trail joins. ADAPTED 5 Nov 2026: Next went to the bar (the same button in the
// same place, solved or not); the stop after this one in walking order, as the bar's Next and a swipe.
function solved(st, rec) {
  const i = ORDERED.indexOf(st), next = ORDERED[i + 1] || null;
  const joinHub = Object.keys(T.join_stops || {}).find((h) => T.join_stops[h] === st.id);
  const b = st.bonus;
  return [
    el('div', { class: 'panel success' },
      el('img', { id: 'stop-duck', class: 'duck duck-cheer', 'data-pose': 'cheer', src: `assets/${DUCK.cheer}`, alt: '' }),
      el('h3', { tabindex: '-1' }, st.look_only ? 'Well spotted' : 'You found it'),
      el('p', { class: 'star-won' }, starIcons(1, 1, 'Star earned')), // text audit: the star
      // a look-only stop has no story to tell (4 Nov 2026). ADAPTED fix round, 5 Nov 2026 (no scrolling on a kids' screen): the
      // story is clamped to a few lines; the whole story is one tap away, in a sheet
      rec.story ? el('button', { type: 'button', class: 'story clamp', 'data-story': '', 'aria-haspopup': 'dialog',
        onclick: (e) => genSheet({ title: st.look_only ? 'Well spotted' : 'You found it', icon: 'star', kind: 'story', from: e.currentTarget, body: [el('p', { class: 'story-full' }, rec.story)] }) }, el('span', { class: 'ct' }, rec.story)) : null),
    b ? bonusRow(st, rec) : null,
    joinHub ? whatNext(handoff(T, joinHub, false), 'Another trail') : null, // fix round: one row, the handoff in its sheet (one static screen)
  ];
}
// The bonus question (ADAPTED fix round, 5 Nov 2026, Jason: "i think as a design we should avoid the need to scroll at all for the
// kids section, make all the elements scale to a static screen"): on the solved stop a row, "Bonus question" with its +1 star, that
// opens the question in a sheet (its answers, and a Hint button of its own, since the bar sits under the sheet); solved, the row
// says so with the gold star and opens the bonus photo where there is one. The panels keep their data-bonus attributes inside the sheet.
// (pairRows, Next stop and Grown-ups side by side, removed in 05i with the Next stop row)
function bonusRow(st, rec) {
  const b = st.bonus;
  if (rec.bonus) {
    return row({ icon: 'star', t: 'Bonus solved', d: null, attrs: { class: 'row solo bonus-row done', 'data-bonus-row': 'done', 'aria-label': 'Bonus solved: bonus star earned' },
      onclick: b.image ? (e) => genSheet({ title: 'Bonus solved', icon: 'star', kind: 'bonus', from: e.currentTarget, body: [el('div', { class: 'panel bonus done', 'data-bonus': 'done' },
        el('p', { class: 'star-won' }, starIcons(1, 1, 'Bonus star earned')),
        el('img', { class: 'bonus-photo', src: b.image, alt: `Photograph for the bonus question at ${st.name}` }))] }) : null });
  }
  return row({ icon: 'star', t: 'Bonus question', d: null, attrs: { class: 'row solo bonus-row', 'data-bonus-row': 'open', 'aria-label': 'Bonus question, for older kids: one more star' },
    onclick: (e) => openBonus(st, e.currentTarget) });
}
function openBonus(st, from = null, hint = false) {
  const hk = 'bhints', s = load();
  if (hint && (s.stops[st.id]?.[hk] || 0) < 2) { s.stops[st.id] = Object.assign({ hints: 0, bhints: 0 }, s.stops[st.id]); s.stops[st.id][hk] = (s.stops[st.id][hk] || 0) + 1; save(s); }
  const form = taskForm(st, 'bonus');
  const hintBtn = el('button', { type: 'button', class: 'btn secondary bonus-hint', 'data-bonus-hint': '', onclick: () => {
    const s2 = load(); s2.stops[st.id] = Object.assign({ hints: 0, bhints: 0 }, s2.stops[st.id]);
    if ((s2.stops[st.id][hk] || 0) >= 2) return;
    s2.stops[st.id][hk] = (s2.stops[st.id][hk] || 0) + 1; save(s2);
    const box = $('gen-body').querySelector('.hints[data-hints="bonus"]'); if (box && box._paint) box._paint();
    paintBonusHint(hintBtn, st);
  } }, icn('lightbulb'), 'Hint');
  genSheet({ title: 'Bonus question', icon: 'star', kind: 'bonus', from: from || $('stop-body').querySelector('[data-bonus-row]'),
    body: [el('div', { class: 'panel bonus', 'data-bonus': 'open' }, chipRow([['star-on', '+1']], 'For older kids: one more star'), ...form, hintBtn)] });
  paintBonusHint(hintBtn, st);
}
function paintBonusHint(btn, st) {
  const left = 2 - (load().stops[st.id]?.bhints || 0);
  if (left > 0) btn.removeAttribute('aria-disabled'); else btn.setAttribute('aria-disabled', 'true');
  btn.setAttribute('aria-label', left === 2 ? 'Hint for the bonus question' : left === 1 ? 'Another hint' : 'Hint: both hints shown');
}
// (nextRow, a kids' stop's "To the next stop" row and its sheet, removed in 05i: the walk screen, #<t>-kids-N-go, replaces it)

// ----------------------------------------------------------------- tray ---
function renderTray() {
  for (const e of document.querySelectorAll('#screen-tray .hunt-only')) e.hidden = isCount();
  $('tray').className = isCount() ? 'tray' : 'stars-board';
  if (isCount()) { renderCountTray(); return; }
  // The Stars tab (4 Nov 2026, replacing the letter tray): every stop with its stars, and the trail's total
  $('tray-title').textContent = 'Stars';
  $('tray-intro').textContent = ''; // text audit: the stars say it
  const s = load(), n = starsIn(HUNT, s), m = starsMax(HUNT);
  $('tray').replaceChildren(starsBoard(s));
  const need = ORDERED.filter((st) => !s.stops[st.id]?.done).length;
  // fix round: the stars chip went (the total above says it); the tick chip names both
  $('tray-note').replaceChildren(chipRow([['check', `${ORDERED.length - need} of ${ORDERED.length}`, 'done']], `${n} of ${m} stars on this trail; ${ORDERED.length - need} of ${ORDERED.length} stops solved`)); // text audit: chips
  const f = $('tray-finish'); f.replaceChildren();
  if (need < ORDERED.length) f.append(finishBtn(need ? 'Finish now and see your stars' : 'Go to the finish'));
}
// fix round (text audit and one static screen): the finish link is the flag and one word; the old words are its name
const finishBtn = (aria) => el('a', { class: 'btn finish-btn', href: '#finish', 'aria-label': aria, 'data-finish-link': '' }, icn('flag'), 'Finish');
// The trail's stars, stop by stop: the total, then each stop with its stars
function starsBoard(s) {
  const n = starsIn(HUNT, s), m = starsMax(HUNT);
  // ADAPTED fix round, 5 Nov 2026 (no scrolling on a kids' screen): the total, then a tile per stop, its number and its stars; the
  // stop's name is screen-reader text
  return el('div', {},
    el('p', { class: 'stars-total' }, el('span', { class: 'star on big', 'aria-hidden': 'true' }), el('span', {}, el('b', { 'data-stars': n }, String(n)), ` / ${m}`, el('span', { class: 'sr-only' }, ' stars'))),
    el('ul', { class: 'stars-list tiles' }, ...ORDERED.map((st) => {
      const r = s.stops[st.id];
      // 9 Dec 2026 (Jason: "your stats page should let you click into questions to complete it"): each tile opens its stop
      return el('li', { 'data-stop': st.id, class: r?.done ? 'done' : '' }, el('a', { class: 'tile', href: `#${stopHash(st.id)}` },
        el('span', { class: 'num', 'aria-hidden': 'true' }, String(stopNumber(st))),
        el('span', { class: 'sr-only' }, `Stop ${stopNumber(st)}, ${st.name}: `), starIcons(starsAt(st, r), starsMaxAt(st), `${starsAt(st, r)} of ${starWord(starsMaxAt(st))}`)));
    })));
}

// ---------------------------------------------------------------- about ---
// ADAPTED 5 Nov 2026 (review item 8): About on one screen. Each trail's stops and their sources sit in a closed accordion
// ("Trail A. Clay, gold and jarrah: 17 stops and their sources"); every stop's sources are also in its Additional reading sheet.
// The trail photo credit (it was on Home) and the icons' licence are here too.
function renderAbout() {
  const box = $('about-stops'); if (!box || !DATA) return;
  box.replaceChildren(el('h3', { class: 'sr-only' }, 'Each trail’s stops and their sources')); // text audit 2: screen-reader only
  for (const t of DATA.trails) {
    const h = huntOf(t);
    const stops = h ? h.ORDERED : [...t.stops].sort((a, b) => a.order - b.order);
    const walk = walkStops(t);
    box.append(el('details', { 'data-about-trail': t.id },
      el('summary', { 'aria-label': `Trail ${t.id.toUpperCase()}. ${t.name}: its stops and their sources` }, el('span', {}, `Trail ${t.id.toUpperCase()}. ${t.name}`), icn('chevron-down')),
      el('h3', {}, h ? (isCount(h) ? 'Gecko count' : 'Kids’ hunt') : 'Stops'),
      el('ul', { class: 'list' }, ...stops.map((st) => el('li', {}, el('span', { style: 'display:block;padding:8px 0;border-top:1px solid var(--epcg-line-soft)' },
        el('span', { class: 't' }, `${h ? h.ORDERED.indexOf(st) + 1 : st.order}. ${st.name}`),
        el('span', { class: 'd' }, `${st.place}. ${sourceShort(st)}.`))))),
      walk.length ? el('h3', { 'data-walk-about': t.id }, 'Walk and talk') : null,
      walk.length ? el('ul', { class: 'list' }, ...walk.map((st, i) => el('li', {}, el('span', { style: 'display:block;padding:8px 0;border-top:1px solid var(--epcg-line-soft)' },
        el('span', { class: 't' }, `${i + 1}. ${walkTitle(st)}`),
        el('span', { class: 'd' }, `${st.place}. ${walkSources(st).map(sourceText).join('; ')}.`))))) : null,
      walk.some(audioSrc) ? el('p', { class: 'small' }, 'Voice notes narrated by Jason Bo, EPCG Secretary, unless a stop names its reader.') : null));
  }
  aboutPitstop();
  const who = [...new Set(Object.values((DATA.home || {}).tiles || {}).map((x) => x && x.credit).filter(Boolean).map((c) => c.replace(/^Photo:\s*/, '').replace(/[,.].*$/, '')))];
  $('home-credit').textContent = who.length ? `Trail photos: ${who.join(', ')}.` : '';
  $('app-version').textContent = `Version ${VERSION}.`;
}
// ------------------------------------------------------------ pit stop ---
// Jason, 4 Nov 2026: "a coffee/food stop button - make it a floating element for a quick pit stop, and it lists the nearby
// stops along with any public toilets". A floating button on every trail and stop screen opens a sheet of the nearest cafes
// and food places (the cafe map's data, joined at build time) and public toilets (the National Public Toilet Map), sorted by
// straight-line distance from the stop on screen, or from the version's first stop on a trail or overview screen, or from the
// phone if the walker taps "Use my location". That position is asked for once per tap, held only while the sheet is open,
// never stored and never sent. Everything is in trails-data.js (DATA.pitstop), which the service worker precaches, so the
// sheet works offline. The sheet is a modal dialog: the page behind is inert, focus goes to its heading, Escape or Close
// shuts it and focus returns to the button.
// ADAPTED 5 Nov 2026 (review items 2 and 3, mockup 4): Pit stop is an item in the bottom bar on those screens, always in the same
// place (the floating pill, and its stepping aside from controls, went). The sheet is the one sheet component: a Coffee and food |
// Toilets toggle at its top, so a toilet is two taps from any stop; Use my location is the locate icon beside the title; each row
// has a kind icon, the name, its distance on the right and a sub-line; the whole list scrolls inside the sheet (no Show more).
const PIT_SCREENS = ['trail', 'kids', 'walk', 'walkstop', 'leg', 'walkdone', 'map', 'stops', 'stop', 'tray', 'finish']; // leg: 05i, the walk screen
let pitHere = null, pitTab = 'cafes', pitAsk = 0;
const pitOn = () => $('pit-sheet').open;
function pitShows(name) {
  if (!DATA || !DATA.pitstop || !T || !PIT_SCREENS.includes(name)) return false;
  return name !== 'trail' || T.id === current.arg; // a coming-soon trail's page has no trail of its own
}
function pitOrigin() {
  if (pitHere) return { at: pitHere, label: 'Nearest to you.' };
  const n = current.name;
  let st = null, first = false;
  if (n === 'walkstop') st = walkStops(T).find((s) => s.id === current.arg);
  else if (n === 'stop' && HUNT) st = HUNT.stops.find((s) => s.id === current.arg);
  else if (n === 'leg') { const L = legInfo(legVer, current.arg); st = L && L.st; } // 05i: from the stop the walk starts at
  else if (n === 'walkdone') st = walkList(T).slice(-1)[0] || null; // g: from where the walk finished
  else if (n === 'finish' && HUNT) st = HUNT.ORDERED.slice(-1)[0] || null; // g: and where the hunt finished
  if (!st) {
    first = true;
    st = (['kids', 'map', 'stops', 'tray', 'stop'].includes(n) && HUNT ? HUNT.ORDERED[0] : null)
      || walkStops(T)[0] || [...T.stops].sort((a, b) => a.order - b.order)[0];
  }
  if (!st) return null;
  const where = st.place || st.name; // the place reads better here than a story title ("One button, and the poles")
  return { at: [st.lat, st.lng], label: first ? `Nearest to the first stop: ${where}.` : `Nearest to this stop: ${where}.` };
}
const pitDist = (m) => (m < 950 ? `${Math.max(10, Math.round(m / 10) * 10)} m` : `${(m / 1000).toFixed(1)} km`);
function pitCafe(v, d) {
  const kind = v.kind === 'cafe' ? 'Cafe' : 'Restaurant';
  return el('li', { 'data-pit': v.id }, icn('coffee'),
    el('span', { class: 't' }, v.name), el('span', { class: 'm' }, pitDist(d)),
    el('span', { class: 'd' }, [kind, v.cuisine].filter(Boolean).join(', ')),
    v.address ? el('span', { class: 'd' }, v.address) : null);
}
// ADAPTED fix round, 5 Nov 2026 (Jason: "toilets could use icons too for baby change and accessible"): a toilet's features are a row
// of small Lucide icons, each named (Accessible toilet, MLAK key, Baby change, Key needed, Fee), never the words; the hours stay as
// words, short, behind a clock (a closed toilet: the circle-x). The National Public Toilet Map's other fields (showers, drinking
// water, adult change) are not in the data the app ships (fetch_toilets.py keeps these five).
const TOILET_FEATS = [['accessible', 'accessibility', 'Accessible toilet'], ['mlak', 'key-round', 'MLAK key'], ['baby_change', 'baby', 'Baby change'],
  ['key', 'key-round', 'Key needed'], ['payment', 'circle-dollar-sign', 'Fee']];
function pitToilet(x, d) {
  const feats = TOILET_FEATS.filter(([k]) => x[k] && !(k === 'key' && x.mlak)).map(([k, icon, name]) => el('span', { class: 'feat', role: 'img', 'aria-label': name, 'data-feat': k, title: name }, icn(icon)));
  const raw = x.hours ? x.hours.replace(/^OPEN:\s*/i, '') : null, closed = /closed/i.test(x.hours || '');
  const hours = raw ? el('span', { class: 'hrs', 'data-hours': '' }, icn(closed ? 'circle-x' : 'clock'), el('span', { class: 'sr-only' }, closed ? '' : 'Open '), raw) : null;
  return el('li', { 'data-pit': x.id }, icn('toilet'),
    el('span', { class: 't' }, x.name), el('span', { class: 'm' }, pitDist(d)),
    hours || feats.length ? el('span', { class: 'd feats' }, hours, ...feats) : null,
    x.hours_note ? el('span', { class: 'd' }, x.hours_note) : null,
    x.address ? el('span', { class: 'd' }, x.address) : null);
}
function paintPitTab() {
  for (const b of document.querySelectorAll('[data-pit-tab]')) b.setAttribute('aria-pressed', String(b.dataset.pitTab === pitTab));
  $('pit-cafes').hidden = pitTab !== 'cafes'; $('pit-toilets').hidden = pitTab !== 'toilets';
}
for (const b of document.querySelectorAll('[data-pit-tab]')) {
  b.addEventListener('click', () => { pitTab = b.dataset.pitTab; paintPitTab(); $('pit-sheet').querySelector('.sheet-body').scrollTop = 0; });
}
function renderPit() {
  const p = DATA.pitstop, o = pitOrigin();
  $('pit-from').textContent = o ? o.label : ''; // text audit: "Straight-line distances" moved to the credit line at the foot
  const near = (xs) => (o ? xs.map((x) => [x, metres(o.at, [x.lat, x.lng])]).sort((a, b) => a[1] - b[1]) : []);
  for (const [key, xs, make] of [['cafes', p.cafes, pitCafe], ['toilets', p.toilets, pitToilet]]) {
    const list = near(xs);
    $(`pit-${key}`).replaceChildren(...(list.length ? list.map(([x, d]) => make(x, d)) : [el('li', { class: 'none' }, 'None nearby.')])); // text audit 2
  }
  paintPitTab();
  const s = p.toilets_source;
  $('pit-credit').textContent = (s ? `Toilets: ${s.title}, ${s.publisher}, data of ${fmtDate(s.resource_modified)}. ${s.disclaimer} Check the signs on site. ` : '')
    + 'Coffee and food: the East Perth Community Group\'s eat and drink map.'; // text audit 2: the distance note went
}
const fmtDate = (iso) => { const [y, m, d] = String(iso || '').split('-').map(Number); return y ? `${d} ${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1]} ${y}` : ''; };
function openPit(from = $('pit-btn')) {
  pitHere = null;
  $('pit-status').textContent = '';
  renderPit();
  openSheet($('pit-sheet'), from);
  $('pit-btn').setAttribute('aria-expanded', 'true');
  $('pit-sheet')._onClose = () => { pitHere = null; pitAsk++; $('pit-btn').setAttribute('aria-expanded', 'false'); }; // a late location answer is ignored
}
function closePit(refocus = true) { closeSheet($('pit-sheet'), refocus); }
$('pit-btn').addEventListener('click', () => openPit($('pit-btn')));
$('pit-locate').addEventListener('click', () => {
  if (!('geolocation' in navigator)) { $('pit-status').textContent = 'This phone cannot share its location. The list stays sorted from the stop.'; return; }
  const ask = ++pitAsk;
  $('pit-status').textContent = 'Finding you...';
  navigator.geolocation.getCurrentPosition((p) => {
    if (ask !== pitAsk || !pitOn()) return;
    pitHere = [p.coords.latitude, p.coords.longitude];
    $('pit-status').textContent = 'Your location stays on this phone.'; // text audit 2: the privacy line kept; "Nearest to you" above says the rest
    renderPit();
  }, () => {
    if (ask !== pitAsk || !pitOn()) return;
    $('pit-status').textContent = 'Your location is not available. The list stays sorted from the stop.';
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
});
function aboutPitstop() {
  const box = $('about-pitstop'); if (!box) return;
  const s = DATA && DATA.pitstop && DATA.pitstop.toilets_source;
  box.replaceChildren(...(s ? [el('h3', {}, 'Pit stops: coffee, food and toilets'),
    el('p', {}, 'The pit stop button lists the nearest cafes and food places, from the East Perth Community Group\'s own eat and drink map, and public toilets from the ',
      el('a', { href: s.page, rel: 'noopener' }, s.title), `, published by the ${s.publisher} on data.gov.au and used under a `,
      el('a', { href: s.licence_url, rel: 'noopener' }, s.licence), ` licence. Toilet data of ${fmtDate(s.resource_modified)}, downloaded ${fmtDate(s.downloaded)}. ${s.disclaimer} Opening hours and access can change, so check the signs on site.`)] : []));
}

// ------------------------------------------------------------ walk done ---
// 9 Dec 2026, g (Jason: "The last stop can lead to a congratulations page you've completed the trail - and then have a button to
// open the pit stops so they can grab a cool drink or lunch nearby"). The grown-ups' walk's last stop ends here (#a-walk-done):
// a line of congratulations, the walk's figures, the pit stop as the main button (nearest to the last stop), and the way back to
// the walk's stops. A walk that finishes at a hub hands on to the trails from there, as the hunt's finish does.
function pitButton() {
  const b = el('button', { type: 'button', class: 'btn', 'data-finish-pit': '', 'aria-haspopup': 'dialog' }, icn('coffee'), ' Grab a cool drink or lunch nearby');
  b.addEventListener('click', () => openPit(b));
  return b;
}
function renderWalkDone() {
  if (!T || !T.walk.available) { location.hash = '#'; return; }
  const list = walkList(T), last = list[list.length - 1];
  appBar({ back: last ? `#${walkHash(last)}` : `#${T.id}-walk`, backLabel: last ? `stop ${list.length}, ${walkTitle(last)}` : 'all walk stops',
    kicker: 'Walk complete', sub: T.name });
  $('walkdone-title').textContent = `You've finished ${T.name}`;
  const figsLine = [`${list.length} stops`, T.walk.distance_m ? `about ${km(T.walk.distance_m)}` : null].filter(Boolean).join(', ');
  const endHub = endHubOf(T, 'walk');
  $('walkdone-body').replaceChildren(
    el('p', {}, `Thanks for walking with us: ${figsLine}. Time for a rest.`),
    pitButton(),
    el('a', { class: 'btn secondary', href: `#${T.id}-walk` }, 'Back to all walk stops'),
    ...(endHub && hubById(endHub) ? [handoff(T, endHub, true, 'walk')] : []));
  barBack(last ? `#${walkHash(last)}` : `#${T.id}-walk`, last ? `Back to stop ${list.length}, ${walkTitle(last)}` : 'Back to all walk stops');
  $('bar-map').href = `#${T.id}-walk`; $('bar-map').setAttribute('aria-label', 'Map and all walk stops');
}

// --------------------------------------------------------------- finish ---
// The finish (4 Nov 2026): a stars summary for the trail, the total across all trails, and the next-trail handoff. No
// code, no badge: the stars are the reward. Open once any stop is solved; a trail with stops left says so.
function renderFinish() {
  if (isCount()) { renderCountFinish(); return; }
  $('finish-count').hidden = true;
  const s = load();
  if (!ORDERED.some((st) => s.stops[st.id]?.done)) { location.hash = 'tray'; return; }
  $('finish-done').hidden = false;
  const left = ORDERED.filter((st) => !s.stops[st.id]?.done).length;
  const n = starsIn(HUNT, s), m = starsMax(HUNT), all = starsAll();
  $('finish-kicker').textContent = left ? 'Your stars so far' : 'You did it';
  $('finish-title').textContent = 'Finish';
  duck($('finish-duck'), 'cheer');
  $('finish-stars').replaceChildren(starsBoard(s));
  // text audit: the stops solved and the total across all trails as chips (the board above shows this trail's stars)
  $('finish-note').replaceChildren(chipRow([['check', `${ORDERED.length - left} of ${ORDERED.length}`, 'done'], ['route', `${all.total}`]],
    `${n} of ${m} stars${left ? `, ${left} stop${left > 1 ? 's' : ''} still to solve` : ''}. Across all the trails: ${starWord(all.total)}.`, { 'data-stars-total': all.total }));
  $('finish-pit').replaceChildren(left ? '' : pitButton()); // g: a cool drink or lunch nearby, once the hunt is done
  $('finish-next').replaceChildren(...[endHubOf(T, 'kids') ? whatNext(handoff(T, endHubOf(T, 'kids'), true, 'kids')) : null].filter(Boolean)); // reversed: the start hub
}
// fix round, 5 Nov 2026 (no scrolling on a kids' screen): the finish's handoff, the trails to try from here, is one row that opens
// them in a sheet
// (and on a kids' stop where another trail joins, "Another trail" opens the same handoff in a sheet)
function whatNext(h, label = 'What next') {
  if (!h) return null;
  return el('div', { class: 'rows', 'data-what-next': '' }, row({ icon: 'flag', t: label, d: null, attrs: { class: 'row solo', 'data-what-next-row': '' },
    onclick: (e) => genSheet({ title: label, icon: 'flag', kind: 'what-next', from: e.currentTarget, body: [h] }) }));
}
for (const b of document.querySelectorAll('#finish-reset, #tray-reset')) b.addEventListener('click', () => confirmReset(b));
// 9 Dec 2026 (Jason: "put a reset all trails button into the about page"): clears every trail's stars, stops seen, chosen
// directions and safety lines, so each trail starts fresh. Who's walking (Kids or Grown-ups) and the map's points-of-interest
// toggle are preferences, not progress, and are kept. Asks twice, like "Start again".
function resetAll() {
  const all = readAll(); all.trails = {}; all.safety = {}; writeAll(all);
  applyRev();
  $('about-reset-t').textContent = 'All trails reset';
  setTimeout(() => { if (!$('about-reset').dataset.armed) $('about-reset-t').textContent = 'Reset all trails'; }, 2500);
}
$('about-reset').addEventListener('click', () => {
  const b = $('about-reset'), t = $('about-reset-t');
  if (b.dataset.armed) { delete b.dataset.armed; resetAll(); return; }
  b.dataset.armed = '1'; t.textContent = 'Tap again to clear every trail'; // text audit 2
  setTimeout(() => { if (b.dataset.armed) { delete b.dataset.armed; t.textContent = 'Reset all trails'; } }, 4000);
});

// ------------------------------------------------------------------ map ---
// MapLibre with OpenFreeMap vector tiles, restyled in the EPCG palette (map-style.js). Loaded only when a map opens.
// One map serves every screen that has one: the hunt's Map tab ('hunt'), the walk overview ('walk'), a trail's page
// ('trail'); a hub's page had one until 4 Nov 2026. Its canvas moves between their boxes, so a phone only ever holds one WebGL map.
// Phase 5b (3 Nov 2026): Home has no map, so MapLibre (about 1.1 MB) is never fetched or run on Home.
let mapFit = null, mapTouched = false, mapReady = null, mapMode = null;
let map = null, mapEl = null, markers = [], meMarker = null, watch = null;
// Leaving a map and coming back on a slow connection calls showMap() again before the first call has finished.
// Share one script load and one map build, or a second copy of MapLibre loads and its fitBounds rejects the first
// copy's LngLatBounds ("reading 'lng'"), and a second map can wipe the first one's canvas (build 0.6).
let mapLib = null, mapInit = null, mapGen = 0;
function maplibre() {
  if (window.maplibregl) return Promise.resolve(window.maplibregl);
  if (!mapLib) mapLib = new Promise((ok, no) => {
    document.head.append(el('link', { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }));
    const sc = el('script', { src: 'vendor/maplibre/maplibre-gl.js' });
    sc.onload = () => ok(window.maplibregl);
    sc.onerror = () => { mapLib = null; sc.remove(); no(); }; // let the next visit try again
    document.head.append(sc);
  });
  return mapLib;
}
const toLngLat = ([lat, lng]) => [lng, lat];
const FALLBACK = { hunt: 'Use the stops list instead: it has every stop in order.', walk: 'The list below has every stop in order.',
  trail: 'The button above opens the trail, with every stop in order.', // trail: 4 Nov 2026, no picker any more
  kids: 'The list below has every stop in order.', leg: '', legscr: '', walkstop: '' }; // 5 Nov 2026: the landing page's hero, and a leg (which keeps its line drawing)
// Phase 5b: Home has no map. The one map moves between the hunt's Map tab, the walk overview and a trail's page (hub pages
// went on 4 Nov 2026).
// legscr (05i): the walk screen between two stops, its own box so a directions sheet's #leg-map never clashes
// walkstop (22 Nov 2026, walk mode): the map at the top of a walk stop
const BOXES = { hunt: 'map', walk: 'walk-map', trail: 'trail-map', kids: 'kids-map', leg: 'leg-map', legscr: 'legscr-map', walkstop: 'walkstop-map' }; // kids: the kids' landing page; leg: a directions sheet
const boxFor = (mode) => $(BOXES[mode]);
function mapFail(box, msg) {
  if (box && box.id === 'walkstop-map') { box.hidden = true; document.body.classList.remove('wsfloat', 'ws-solid'); return; } // a walk stop without its map reads as it did before walk mode, under the solid top bar
  if (box && box.id !== 'leg-map' && box.id !== 'legscr-map') box.replaceChildren(el('p', { class: 'small', style: 'padding:16px' }, msg)); // a leg keeps its line drawing
}
function webgl() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
}
// Build the one MapLibre map. Runs once, however many times showMap() is called while it is in flight.
async function buildMap(ml, mode) {
  const box = boxFor(mode);
  const { STYLE_URL, restyle } = await import(`./map-style.js?v=${VERSION}`);
  let style;
  try { style = restyle(await (await fetch(STYLE_URL)).json()); }
  catch (e) { mapFail(box, mode === 'hunt' ? 'The map needs signal the first time it opens. Use the stops list, and try the map again when you have signal.' : `The map needs signal the first time it opens. ${FALLBACK[mode]}`); return; }
  try {
    mapEl = el('div', { class: 'map-canvas' });
    box.replaceChildren(mapEl); // clear an earlier "needs signal" note before MapLibre builds inside the box
    map = new ml.Map({ container: mapEl, style, center: [115.8725, -31.958], zoom: 15, minZoom: 13, maxZoom: 19,
      dragRotate: false, pitchWithRotate: false, attributionControl: false, fadeDuration: 0 });
  } catch (e) { map = null; mapEl = null; mapFail(box, `This phone cannot draw the map. ${FALLBACK[mode]}`); return; }
  map.touchZoomRotate.disableRotation();
  map.addControl(new ml.NavigationControl({ showCompass: false }), 'top-left');
  map.addControl(poiControl(ml), 'top-right'); // 9 Dec 2026: the points-of-interest switch
  map.addControl(new ml.AttributionControl({ compact: true, customAttribution: '<a href="https://openfreemap.org" target="_blank" rel="noopener">OpenFreeMap</a> &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>' }), 'bottom-right');
  // Fit the whole route (or every trail) whenever the box changes size, until the walker moves the map themselves.
  map.on('dragstart', () => { mapTouched = true; });
  map.on('zoomstart', (e) => { if (e && e.originalEvent) mapTouched = true; });
  map.on('zoomend', declutter);
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (!mapEl || !mapEl.offsetWidth) return; map.resize(); if (!mapTouched && mapFit) mapFit(); }).observe(mapEl);
  // Wait for the style only (not the first full render), so pins and the route never hang on a slow tile
  mapReady = new Promise((ok) => { if (map.isStyleLoaded()) ok(); else map.once('style.load', ok); });
  map.on('error', () => {}); // a missing tile offline is not worth a console storm
  // The compact credit opens expanded on first load and covers the bottom of a short map (the WACA hub on Home); start it
  // folded, one tap on the (i) opens it
  map.once('load', () => { const a = mapEl && mapEl.querySelector('.maplibregl-ctrl-attrib'); if (a) a.classList.remove('maplibregl-compact-show'); });
}
async function showMap(mode) {
  const gen = ++mapGen; // a later call (the walker came back to a map) takes over from this one
  const box = boxFor(mode);
  if (!map && !webgl()) { mapFail(box, `This phone cannot draw the map. ${FALLBACK[mode]}`); return; } // MapLibre 5 throws without WebGL
  const ml = await maplibre().catch(() => null);
  if (gen !== mapGen) return;
  if (!ml) { mapFail(box, `The map could not load. ${FALLBACK[mode]}`); return; }
  if (!map) {
    if (!mapInit) mapInit = buildMap(ml, mode).finally(() => { mapInit = null; });
    await mapInit;
    if (!map || gen !== mapGen) return; // buildMap has already said why, or a later call is drawing
  }
  if (mapEl.parentNode !== box) box.replaceChildren(mapEl); // move the one map into this screen's box
  dockTabs(true); // 9 Dec 2026, c: the drawer tabs ride on the map
  await mapReady;
  if (gen !== mapGen) return;
  mapMode = mode;
  if (mode === 'hunt' || mode === 'kids') drawHunt(ml); else if (mode === 'walk') drawWalk(ml); else if (mode === 'walkstop') drawWalkStop(ml);
  else if (mode === 'leg' || mode === 'legscr') drawLeg(ml); else drawTrail(ml);
  applyPoi(ml); // 9 Dec 2026: on top of whatever the mode drew
}
// The route line's direction (4 Nov 2026, trail G walked either way): on a reversible trail small arrows ride the line in the
// direction this walker walks it, and the line itself is drawn last to first when reversed (routeLine). Other trails show
// no arrows, as before. The arrow is drawn once, in Ink on a white halo, into an image MapLibre places along the line.
function routeArrows(on) {
  if (!map.hasImage('route-arrow')) {
    const n = 24, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d');
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [w, col] of [[6, '#ffffff'], [3, '#12303F']]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(8, 5); g.lineTo(16, 12); g.lineTo(8, 19); g.stroke(); }
    map.addImage('route-arrow', g.getImageData(0, 0, n, n), { pixelRatio: 2 });
  }
  if (!map.getLayer('route-arrows')) {
    map.addLayer({ id: 'route-arrows', type: 'symbol', source: 'route-main', layout: { 'symbol-placement': 'line', 'symbol-spacing': 70,
      'icon-image': 'route-arrow', 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true } });
  }
  map.setLayoutProperty('route-arrows', 'visibility', on ? 'visible' : 'none');
}
const EMPTY = { type: 'FeatureCollection', features: [] };
const line = (pts) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: pts.map(toLngLat) }, properties: {} });
function setSource(id, data) { if (map.getSource(id)) map.getSource(id).setData(data); else map.addSource(id, { type: 'geojson', data }); }
function showLayers(prefixes) {
  for (const l of map.getStyle().layers) {
    if (!/^(route-|ov-)/.test(l.id)) continue;
    map.setLayoutProperty(l.id, 'visibility', prefixes.some((p) => l.id.startsWith(p)) ? 'visible' : 'none');
  }
}
function clearMarkers() { for (const m of markers) m.remove(); markers = []; }
// Points of interest (9 Dec 2026, Jason: "toggle points of interest ... people can make their own walk if they want to
// connect the dots"). Every shown point in DATA.poi as a small dot on whichever map is up, off until the walker turns it on
// with the map's eye button; the choice is remembered on the phone (eph.poi). A tap on a dot opens its name, its line and a
// walking-directions link. Its layers start "poi-", so showLayers() (route- and ov- only) never hides them.
const POI_KEY = 'eph.poi';
let poiOn = false, poiPopup = null, poiBtn = null;
try { poiOn = localStorage.getItem(POI_KEY) === '1'; } catch (e) { poiOn = false; }
const poiList = () => (DATA && DATA.poi) || [];
function poiCard(p) {
  const kind = p.kind === 'vista' ? 'Then and now' : p.kind === 'art' ? 'Public art' : p.cls === 'site' ? 'Historic site' : 'Heritage place';
  return el('div', { class: 'poi-card' },
    // 9 Dec 2026: a vista's old photograph, from about where the walker stands, with its credit under it
    p.photo ? el('img', { class: 'poi-photo', src: p.photo.file, alt: p.name, loading: 'lazy' }) : null,
    p.photo ? el('p', { class: 'poi-credit' }, p.photo.credit) : null,
    el('p', { class: 'poi-kind' }, kind),
    el('p', { class: 'poi-name' }, p.name),
    p.line ? el('p', { class: 'poi-line' }, p.line) : null,
    el('a', { class: 'poi-go', href: mapsUrl(p.lat, p.lng, p.name), target: '_blank', rel: 'noopener' }, 'Walk here'));
}
function applyPoi(ml) {
  if (!map || !poiList().length) { if (poiBtn) poiBtn.hidden = true; return; }
  if (poiBtn) { poiBtn.hidden = false; poiBtn.setAttribute('aria-pressed', poiOn ? 'true' : 'false'); }
  if (!map.getSource('poi')) {
    map.addSource('poi', { type: 'geojson', data: { type: 'FeatureCollection', features: poiList().map((p, i) => ({
      type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties: { i, v: p.kind === 'vista' } })) } });
    map.addLayer({ id: 'poi-dots', type: 'circle', source: 'poi', filter: ['!', ['get', 'v']], paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 3.5, 17, 7], 'circle-color': '#5E7986',
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } });
    // 9 Dec 2026: vista points (an old photo on a trail's path) are always shown, larger and in Petrol, whatever the switch
    map.addLayer({ id: 'poi-vista', type: 'circle', source: 'poi', filter: ['get', 'v'], paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 13, 5, 17, 9], 'circle-color': '#004F71',
      'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2.5 } });
    // 9 Dec 2026, b (Jason: "The photo should show up in a side panel for vistas rather [than] in map - hard to use in map"):
    // a vista dot opens the vista drawer from the right at that photo, not a popup on the map
    map.on('click', 'poi-vista', (e) => {
      const f = e.features && e.features[0]; if (!f) return;
      const p = poiList()[f.properties.i]; if (!p) return;
      if (poiPopup) { poiPopup.remove(); poiPopup = null; }
      // e: the drawer only exists on a walk leg that passes this vista; anywhere else the dot opens its photo card on the map
      if ($('vista-drawer').querySelector(`[data-vista="${p.id}"]`)) { openVistas(p.id); return; }
      poiPopup = new ml.Popup({ closeButton: true, maxWidth: '260px', offset: 10 }).setLngLat([p.lng, p.lat]).setDOMContent(poiCard(p)).addTo(map);
    });
    map.on('click', 'poi-dots', (e) => {
      const f = e.features && e.features[0]; if (!f) return;
      const p = poiList()[f.properties.i]; if (!p) return;
      if (poiPopup) poiPopup.remove();
      poiPopup = new ml.Popup({ closeButton: true, maxWidth: '260px', offset: 10 }).setLngLat([p.lng, p.lat]).setDOMContent(poiCard(p)).addTo(map);
    });
    for (const id of ['poi-dots', 'poi-vista']) map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
    for (const id of ['poi-dots', 'poi-vista']) map.on('mouseleave', id, () => { map.getCanvas().style.cursor = ''; });
  }
  map.setLayoutProperty('poi-dots', 'visibility', poiOn ? 'visible' : 'none');
  if (!poiOn && poiPopup) { poiPopup.remove(); poiPopup = null; }
}
function poiControl(ml) {
  return { onAdd() {
    const box = el('div', { class: 'maplibregl-ctrl maplibregl-ctrl-group poi-ctrl' });
    poiBtn = el('button', { type: 'button', 'aria-label': 'Points of interest', title: 'Points of interest', 'aria-pressed': poiOn ? 'true' : 'false',
      onclick: () => { poiOn = !poiOn; try { localStorage.setItem(POI_KEY, poiOn ? '1' : '0'); } catch (e) { /* not kept */ } applyPoi(ml); } });
    poiBtn.innerHTML = '<svg class="ic" aria-hidden="true" focusable="false"><use href="#i-eye"/></svg>';
    box.append(poiBtn);
    return box;
  }, onRemove() {} };
}
function fitTo(ml, pts, maxZoom, padding = null) {
  const bounds = pts.reduce((b, p) => b.extend(p), new ml.LngLatBounds(pts[0], pts[0]));
  const fit = () => {
    if (!mapEl || !mapEl.offsetWidth || !mapEl.offsetHeight) return;
    map.resize();
    map.fitBounds(bounds, { padding: padding || { top: 44, bottom: 28, left: 28, right: 28 }, animate: false, maxZoom }); // room above for hub labels
    declutter();
  };
  mapFit = fit; mapTouched = false;
  fit(); requestAnimationFrame(() => requestAnimationFrame(fit)); setTimeout(fit, 300);
}
function drawHunt(ml) {
  const s = load();
  const list = ORDERED;
  const R = HUNT.route || {};
  const colour = COLOURS[T.colour] || COLOURS.petrol;
  if (isCount()) return drawCount(ml, s, list, R, colour);
  setSource('route-main', R.main ? line(routeLine(R, isRev(T, 'kids'))) : EMPTY);
  setSource('route-short', EMPTY); // the Explorer shortcut line is retired with the two levels (4 Nov 2026)
  if (!map.getLayer('route-main')) {
    map.addLayer({ id: 'route-main', type: 'line', source: 'route-main', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 5 } });
    map.addLayer({ id: 'route-short', type: 'line', source: 'route-short', layout: { 'line-join': 'round' }, paint: { 'line-color': '#E782A9', 'line-width': 5, 'line-dasharray': [1.6, 1.4] } });
  }
  map.setPaintProperty('route-main', 'line-color', colour);
  map.setPaintProperty('route-main', 'line-opacity', 0.9);
  showLayers(['route-']);
  routeArrows(canRev(T));
  clearMarkers();
  for (const st of list) {
    const d = s.stops[st.id]?.done;
    const n = stopNumber(st);
    const pin = el('button', { type: 'button', class: `pin${d ? ' done' : ''}`,
      'aria-label': `Stop ${n}: ${st.name}${d ? ', solved' : ''}`, onclick: () => { location.hash = stopHash(st.id); } }, el('span', { class: 'dot' }, String(n)));
    markers.push(new ml.Marker({ element: pin, anchor: 'center' }).setLngLat([st.lng, st.lat]).addTo(map));
  }
  $('map-legend').textContent = R.main ? `The line is the walk, about ${(R.main_m / 1000).toFixed(1)} km on footpaths.` : '';
  fitTo(ml, list.map((st) => [st.lng, st.lat]).concat((R.main || []).map(toLngLat)), 17);
}
// The gecko count's map: its own loop (kids.route), a numbered pin per stop in its walking order, teal once visited.
function drawCount(ml, s, list, R, colour) {
  setSource('route-main', R.main ? line(R.main) : EMPTY);
  setSource('route-short', EMPTY);
  if (!map.getLayer('route-main')) {
    map.addLayer({ id: 'route-main', type: 'line', source: 'route-main', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 5 } });
    map.addLayer({ id: 'route-short', type: 'line', source: 'route-short', layout: { 'line-join': 'round' }, paint: { 'line-color': '#E782A9', 'line-width': 5, 'line-dasharray': [1.6, 1.4] } });
  }
  map.setPaintProperty('route-main', 'line-color', colour);
  map.setPaintProperty('route-main', 'line-opacity', 0.85);
  showLayers(['route-']);
  routeArrows(false);
  clearMarkers();
  list.forEach((st, i) => {
    const d = s.stops[st.id]?.done;
    const pin = el('button', { type: 'button', class: `pin${d ? ' done' : ''}`, 'aria-label': `Stop ${i + 1}: ${st.name}`, onclick: () => { location.hash = stopHash(st.id); } }, el('span', { class: 'dot' }, String(i + 1)));
    markers.push(new ml.Marker({ element: pin, anchor: 'center' }).setLngLat([st.lng, st.lat]).addTo(map));
  });
  $('map-legend').textContent = R.main ? `The line is the loop around the Cove, about ${(R.main_m / 1000).toFixed(1)} km${R.straight ? ', drawn straight between stops (not a route)' : ''}. Start at stop 1, at the head of the Cove.` : '';
  fitTo(ml, list.map((st) => [st.lng, st.lat]).concat((R.main || []).map(toLngLat)), 17);
}
// The walk version: the trail's route line and a numbered pin per walk stop, gold once visited.
function drawWalk(ml) {
  const list = walkList(T), seen = walkSeen(T.id);
  const R = T.walk.route || T.route || {};
  const colour = COLOURS[T.colour] || COLOURS.petrol;
  setSource('route-main', R.main ? line(routeLine(R, isRev(T, 'walk'))) : EMPTY);
  setSource('route-short', EMPTY);
  if (!map.getLayer('route-main')) {
    map.addLayer({ id: 'route-main', type: 'line', source: 'route-main', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 5 } });
    map.addLayer({ id: 'route-short', type: 'line', source: 'route-short', layout: { 'line-join': 'round' }, paint: { 'line-color': '#E782A9', 'line-width': 5, 'line-dasharray': [1.6, 1.4] } });
  }
  map.setPaintProperty('route-main', 'line-color', colour);
  map.setPaintProperty('route-main', 'line-opacity', 0.75);
  showLayers(['route-']);
  routeArrows(canRev(T));
  clearMarkers();
  list.forEach((st, i) => {
    const pin = el('button', { type: 'button', class: `pin${seen[st.id] ? ' seen' : ''}`, 'aria-label': `Stop ${i + 1}: ${walkTitle(st)}`, onclick: () => { location.hash = walkHash(st); } }, el('span', { class: 'dot' }, String(i + 1)));
    markers.push(new ml.Marker({ element: pin, anchor: 'center' }).setLngLat([st.lng, st.lat]).addTo(map));
  });
  $('walk-map-legend').textContent = `The line is the ${T.walk.route ? 'walk' : 'trail'}'s route${R.main_m ? `, about ${(R.main_m / 1000).toFixed(1)} km` : ''}${R.straight ? ', drawn straight between stops (not a route)' : ''}. The numbers are the ${list.length} walk stops; a stop off the line is a short side trip. Gold pins are stops you have visited.`;
  fitTo(ml, list.map((st) => [st.lng, st.lat]).concat((R.main || []).map(toLngLat)), 17);
}
// Walk mode (22 Nov 2026, borrowed from the City's Perth Trails app): a walk stop's map. The whole route and every pin as on the
// overview, the stop you are at larger in Ink ringed in the trail's colour, framed on this stop and the next (the one before, at
// the last stop) with the leg's line between them, so the map says where you are and where you go next. A pin opens its stop.
function drawWalkStop(ml) {
  const list = walkList(T), seen = walkSeen(T.id), i = list.findIndex((s) => s.id === current.arg);
  if (i < 0) return;
  const R = T.walk.route || T.route || {};
  const colour = COLOURS[T.colour] || COLOURS.petrol;
  setSource('route-main', R.main ? line(routeLine(R, isRev(T, 'walk'))) : EMPTY);
  setSource('route-short', EMPTY);
  if (!map.getLayer('route-main')) {
    map.addLayer({ id: 'route-main', type: 'line', source: 'route-main', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 5 } });
    map.addLayer({ id: 'route-short', type: 'line', source: 'route-short', layout: { 'line-join': 'round' }, paint: { 'line-color': '#E782A9', 'line-width': 5, 'line-dasharray': [1.6, 1.4] } });
  }
  map.setPaintProperty('route-main', 'line-color', colour);
  map.setPaintProperty('route-main', 'line-opacity', 0.9);
  showLayers(['route-']);
  routeArrows(canRev(T));
  clearMarkers();
  list.forEach((st, k) => {
    const cur = k === i;
    const pin = el('button', { type: 'button', class: `pin${cur ? ' cur' : seen[st.id] ? ' seen' : ''}`, 'aria-label': `Stop ${k + 1}: ${walkTitle(st)}${cur ? ', you are here' : ''}`,
      'aria-current': cur ? 'location' : null, style: cur ? `--pin-ring: ${colour}` : null, onclick: () => { location.hash = walkHash(st); } }, el('span', { class: 'dot' }, String(k + 1)));
    markers.push(new ml.Marker({ element: pin, anchor: 'center' }).setLngLat([st.lng, st.lat]).addTo(map));
  });
  const st = list[i], other = list[i + 1] || list[i - 1];
  const leg = list[i + 1] ? legOf(R, st.id, list[i + 1].id) : null;
  const pts = [[st.lng, st.lat]].concat(other ? [[other.lng, other.lat]] : []).concat(leg && leg.geo ? leg.geo.map(toLngLat) : []);
  // clear of the floating top bar's buttons (d: no zoom buttons here), the credit (bottom right) and the sheet's rounded top, which
  // overlaps the map's foot
  fitTo(ml, pts, 17, { top: 68, bottom: 44, left: 36, right: 40 });
  $('walkstop-map-legend').textContent = `The map shows the walk's route and its ${list.length} stops. You are at stop ${i + 1}, the larger pin${list[i + 1] ? `; stop ${i + 2} is next` : ', the last stop'}.`;
}
// (hubPin, the hub dots and labels on a trail's map that opened the hub pages, removed 4 Nov 2026: hub cards go.)
// Each hub label (no hub labels are drawn since 4 Nov 2026; kept for any label marker, it does nothing without one): the first spot (above its dot, higher, below, left, right) that keeps it inside the map and off every
// pin; failing that, the spot that covers least.
function placeLabels(pins) {
  if (!mapEl) return;
  const W = mapEl.offsetWidth, H = mapEl.offsetHeight, R = 20;
  for (const m of markers.filter((x) => x._label)) {
    const e = m.getElement(), w = e.offsetWidth, h = e.offsetHeight, p = map.project(m.getLngLat());
    let best = null;
    for (const [cx, dy] of [[0, -9], [0, -36], [0, h + 12], [-(w / 2 + 16), -9], [w / 2 + 16, -9], [0, -64]]) {
      let dx = cx;
      dx += Math.max(0, 4 - (p.x + dx - w / 2)); dx -= Math.max(0, p.x + dx + w / 2 - (W - 4));
      const l = p.x + dx - w / 2, r = l + w, b = p.y + dy, t = b - h;
      let cost = (t < 2 || b > H - 2) ? 1e6 : 0;
      for (const [x, y] of pins) cost += Math.max(0, Math.min(r, x + R) - Math.max(l, x - R)) * Math.max(0, Math.min(b, y + R) - Math.max(t, y - R));
      if (!best || cost < best[0]) best = [cost, dx, dy];
      if (!cost) break;
    }
    m.setOffset([best[1], best[2]]);
  }
}
// A trail's page (Phase 5b): its route in its colour, a numbered pin per stop in walking order (the walk's stops where it
// has a walk, else the kids' stops), each opening its stop, and a pin for each hub the trail starts, finishes or passes at.
function drawTrail(ml) {
  const walk = T.walk.available ? walkList(T) : [];
  const list = walk.length ? walk : ORDERED;
  const R = T.walk.route || T.route || {};
  const colour = COLOURS[T.colour] || COLOURS.petrol;
  setSource('route-main', R.main ? line(routeLine(R, isRev(T, walk.length ? 'walk' : 'kids'))) : EMPTY);
  setSource('route-short', EMPTY);
  if (!map.getLayer('route-main')) {
    map.addLayer({ id: 'route-main', type: 'line', source: 'route-main', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': colour, 'line-width': 5 } });
    map.addLayer({ id: 'route-short', type: 'line', source: 'route-short', layout: { 'line-join': 'round' }, paint: { 'line-color': '#E782A9', 'line-width': 5, 'line-dasharray': [1.6, 1.4] } });
  }
  map.setPaintProperty('route-main', 'line-color', colour);
  map.setPaintProperty('route-main', 'line-opacity', 0.8);
  showLayers(['route-']);
  routeArrows(canRev(T));
  clearMarkers();
  list.forEach((st, i) => {
    const pin = el('button', { type: 'button', class: 'pin', 'aria-label': `Stop ${i + 1}: ${walk.length ? walkTitle(st) : st.name}`,
      onclick: () => { location.hash = walk.length ? walkHash(st) : stopHash(st.id); } }, el('span', { class: 'dot' }, String(i + 1)));
    markers.push(new ml.Marker({ element: pin, anchor: 'center' }).setLngLat([st.lng, st.lat]).addTo(map));
  });
  $('trail-map-legend').textContent = `The line is the trail's route${R.main_m ? `, about ${(R.main_m / 1000).toFixed(1)} km` : ''}${R.straight ? ', drawn straight between stops (not a route)' : ''}. The numbers are its ${list.length} ${walk.length ? 'walk ' : ''}stops in order: tap one to open it.`;
  fitTo(ml, list.map((st) => [st.lng, st.lat]).concat((R.main || []).map(toLngLat)), 17);
}
// (drawHub, the hub page's map of every trail at a hub, removed 4 Nov 2026 with the hub pages.)
// Pins under 60 m apart (1 and 2, 3 and 4, 5 and 6) sit on top of each other at the zoom that fits the whole loop.
// Push any two pins closer than one pin width apart, along the line between them, so both stay tappable.
function declutter() {
  if (!map || !markers.length) return;
  const MIN = 36;
  const pins = markers.filter((m) => !m._hub); // hub dots and labels are placed apart (placeLabels)
  const pts = pins.map((m) => { m.setOffset([0, 0]); const p = map.project(m.getLngLat()); return [p.x, p.y]; });
  const off = pts.map(() => [0, 0]);
  for (let pass = 0; pass < 4; pass++) { // a chain of pins (3, 4, 5, 6 on a small phone) needs a few rounds to settle
    let moved = false;
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) {
      let dx = (pts[j][0] + off[j][0]) - (pts[i][0] + off[i][0]), dy = (pts[j][1] + off[j][1]) - (pts[i][1] + off[i][1]);
      const d = Math.hypot(dx, dy);
      if (d >= MIN) continue;
      if (d < 1) { dx = 1; dy = 0; } else { dx /= d; dy /= d; }
      const push = (MIN - d) / 2;
      off[i][0] -= dx * push; off[i][1] -= dy * push; off[j][0] += dx * push; off[j][1] += dy * push;
      moved = true;
    }
    if (!moved) break;
  }
  pins.forEach((m, i) => { if (off[i][0] || off[i][1]) m.setOffset(off[i]); });
  placeLabels(pts.map((p, i) => [p[0] + off[i][0], p[1] + off[i][1]]));
}
function stopLocating() {
  if (watch == null) return;
  if (navigator.geolocation) navigator.geolocation.clearWatch(watch);
  watch = null;
  $('nudge').textContent = '';
}
function metres(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const dl = (b[0] - a[0]) * r, dn = (b[1] - a[1]) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
$('locate').addEventListener('click', () => {
  if (!('geolocation' in navigator)) { $('nudge').textContent = 'This phone cannot share its location. Use the stops list.'; return; }
  if (watch != null) return;
  $('nudge').textContent = 'Finding you...';
  watch = navigator.geolocation.watchPosition((p) => {
    const here = [p.coords.latitude, p.coords.longitude];
    if (map && window.maplibregl) {
      if (!meMarker) meMarker = new window.maplibregl.Marker({ element: el('div', { class: 'me', 'aria-hidden': 'true' }) }).setLngLat([here[1], here[0]]).addTo(map);
      else meMarker.setLngLat([here[1], here[0]]);
    }
    // A nudge only. Phone GPS is 7 to 13 m out on average and worse between tall buildings, so it never unlocks anything.
    const s = load();
    const open = ORDERED.filter((st) => !s.stops[st.id]?.done);
    let best = null;
    for (const st of open) { const d = metres(here, [st.lat, st.lng]); if (!best || d < best.d) best = { st, d }; }
    const near = best && best.d <= 40 + Math.min(p.coords.accuracy || 0, 40);
    $('nudge').textContent = !best ? 'Every stop is solved.' : near ? `You are near: ${best.st.name}.` : `Nearest stop: ${best.st.name}, about ${Math.round(best.d / 10) * 10} m away.`;
  }, () => { $('nudge').textContent = 'Location is off. That is fine: follow the map and the stops list.'; watch = null; }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
});

// ------------------------------------------------- per-trail offline store ---
// Each trail's stop pictures (its image pack, listed in trails-data.js) are stored the first time the trail is opened,
// in a cache of its own (build brief section 5). sw.js also stores trail A's pack on install, so the live hunt's
// offline promise holds after one visit. Voice notes are stored only by the install download or Save everything (4 Nov 2026).
const stored = new Set();
async function cacheTrail(t) {
  if (!t || !t.images || !t.images.length || stored.has(t.id) || !('caches' in window) || !navigator.onLine) return;
  stored.add(t.id);
  try {
    const c = await caches.open(`eph-trail-${t.id}-${VERSION}`);
    for (const u of t.images) {
      if (await caches.match(u, { ignoreSearch: true })) continue;
      try { await c.add(u); } catch (e) { stored.delete(t.id); } // try again on the next visit
    }
  } catch (e) { stored.delete(t.id); }
}

// Every picture of a trail is on this phone (in any of this site's caches).
async function trailStored(t) {
  if (!('caches' in window)) return false;
  try {
    for (const u of t.images || []) if (!(await caches.match(u, { ignoreSearch: true }))) return false;
    return true;
  } catch (e) { return false; }
}

// ------------------------------------------------- save everything for offline ---
// One tap on Home stores every trail's pages (the shell), pictures (each trail's pack) and map (the style, its tile
// index, every tile in sw.js BOX at SAVE_Z, the glyphs and the sprites), into the same caches the service worker reads.
// The manifest and the size on the button come from trails-data.js `offline`, which build_trails.py reads from sw.js
// and measures at build time. After a full save the app asks the browser to keep the
// storage (navigator.storage.persist()); if the phone clears it anyway, the button offers itself again.
// ADAPTED 4 Nov 2026 (Jason: "Electing to download the app into your phone should also come with all the audio"): the walk's
// voice notes (offline.audio, walk stops only) can be saved too, into their own cache (offline.audio_cache), each stored whole
// with its content hash so a re-recorded note is fetched again. sw.js answers them from there with range responses, which
// Safari needs to play them. Save everything offers them as a choice with their size; the install download always takes them.
let saving = false;
const OFF = () => (DATA && DATA.offline) || null;
const saved = () => readAll().saved || null;
const AUDIO = () => ((OFF() || {}).audio) || [];
const audioCache = () => (OFF() || {}).audio_cache || 'eph-audio-v1';
// Every voice note in the manifest is on this phone, at its current recording
async function audioStored() {
  if (!AUDIO().length) return true;
  try {
    const c = await caches.open(audioCache());
    for (const a of AUDIO()) { const r = await c.match(a.url, { ignoreSearch: true }); if (!r || r.headers.get('x-eph-hash') !== a.hash) return false; }
    return true;
  } catch (e) { return false; }
}
// The voice notes this phone holds (paths), so a player can play offline from the cache (refreshed after a save)
let audioHere = new Set();
async function refreshAudioHere() {
  if (!('caches' in window) || !AUDIO().length) { audioHere = new Set(); return; }
  try {
    const c = await caches.open(audioCache());
    audioHere = new Set((await c.keys()).map((r) => new URL(r.url).pathname.replace(/^\//, '')));
  } catch (e) { audioHere = new Set(); }
  paintPlayers();
}
// Tiles whose centre is inside BOX padded by one tile: sw.js tileInBox() run over the box (and measure_offline.py).
function boxTiles(box, zooms) {
  const out = [];
  for (let z = zooms[0]; z <= zooms[1]; z++) {
    const n = 2 ** z, pad = 360 / n;
    const latY = (lat) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); };
    const x0 = Math.floor((box.w - pad + 180) / 360 * n), x1 = Math.floor((box.e + pad + 180) / 360 * n);
    const y0 = latY(Math.min(85, box.n + pad)), y1 = latY(Math.max(-85, box.s - pad));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const lon = ((x + 0.5) / n) * 360 - 180;
      const k = Math.PI - (2 * Math.PI * (y + 0.5)) / n;
      const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(k) - Math.exp(-k)));
      if (lat >= box.s - pad && lat <= box.n + pad && lon >= box.w - pad && lon <= box.e + pad) out.push([z, x, y]);
    }
  }
  return out;
}
// 'none' (never saved), 'saved', 'stale' (saved for an older version, whose caches the new worker cleared) or 'evicted'
async function saveState() {
  const rec = saved(), off = OFF();
  if (!rec || !off) return 'none';
  if (rec.v !== VERSION) return 'stale';
  if (!('caches' in window)) return 'evicted';
  try {
    if (!(await caches.has(`eph-shell-${VERSION}`))) return 'evicted';
    for (const t of DATA.trails) if (!(await trailStored(t))) return 'evicted';
    if ((await (await caches.open(off.tiles_cache)).keys()).length < (rec.tiles || 0)) return 'evicted';
    if (rec.audio && !(await audioStored())) return 'evicted';
  } catch (e) { return 'evicted'; }
  return 'saved';
}
// Save everything's voice note choice (4 Nov 2026): shown once there are voice notes, with their size; the button's size
// follows it. Ticked when the last save took them.
const withAudio = () => AUDIO().length > 0 && $('save-audio').checked;
$('save-audio').addEventListener('change', () => { $('save-audio').dataset.touched = '1'; if (current.name === 'home') renderSave(); });
async function renderSave() {
  const off = OFF(), btn = $('save-btn'), status = $('save-status');
  $('save-open').hidden = !off; // ADAPTED 5 Nov 2026: the download icon in Home's header opens the save sheet
  if (!off || saving) return;
  if (!('caches' in window)) { btn.hidden = true; $('save-audio-row').hidden = true; status.textContent = 'This browser cannot save the trails for offline use.'; return; }
  const aud = AUDIO().length > 0;
  $('save-audio-row').hidden = !aud;
  if (aud) {
    $('save-audio-text').textContent = `Include the voice notes (${off.audio_label} more)`;
    if (!$('save-audio').dataset.touched) { $('save-audio').checked = !!(saved() && saved().audio); }
  }
  $('save-text').textContent = aud ? 'Save every trail’s pages, photos and map on this phone before you go, and the voice notes too if you like.'
    : 'Save every trail’s pages, photos and map on this phone before you go.';
  const st = await saveState();
  const rec = saved();
  const size = withAudio() ? off.label_with_audio : off.label;
  // the icon gains a tick once everything is saved for this version (review item 4)
  $('save-tick').hidden = st !== 'saved';
  $('save-open').setAttribute('aria-label', st === 'saved' ? 'Saved for offline: every trail is on this phone' : 'Save every trail for offline');
  btn.hidden = false;
  btn.className = st === 'saved' ? 'btn secondary' : 'btn';
  btn.textContent = st === 'saved' ? `Save again (${size})` : `Save everything for offline (${size})`;
  btn.disabled = !navigator.onLine;
  btn.dataset.state = st;
  status.textContent = st === 'saved'
    // text audit 2: shorter status lines
    ? `Saved ${new Date(rec.at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}.`
    : {
      none: navigator.onLine ? '' : 'Needs signal to save.',
      stale: 'Updated since you saved. Save again.',
      evicted: 'This phone cleared them. Save again.',
    }[st];
}
// opts.audio: take the voice notes too (default: Save everything's choice); opts.banner: show the progress in the download
// banner (the install download, which can run on any screen) instead of Home's save box. Resolves true when every file saved.
async function saveEverything(opts = {}) {
  const off = OFF();
  if (saving || !off || !('caches' in window)) return false;
  const banner = !!opts.banner, audio = opts.audio == null ? withAudio() : !!opts.audio && AUDIO().length > 0;
  const btn = $('save-btn'), status = banner ? $('dl-status') : $('save-status'), bar = banner ? $('dl-bar') : $('save-bar');
  if (banner) { $('dl').hidden = false; $('dl-close').hidden = true; }
  if (!navigator.onLine) { status.textContent = 'Connect to the internet to save the trails.'; if (banner) $('dl-close').hidden = false; return false; }
  saving = true; btn.disabled = true; bar.hidden = false;
  const jobs = [];
  const shellCache = `eph-shell-${VERSION}`;
  for (const f of off.shell) jobs.push({ url: f, cache: shellCache });
  for (const t of DATA.trails) for (const u of t.images || []) jobs.push({ url: u, cache: `eph-trail-${t.id}-${VERSION}` });
  if (audio) for (const a of AUDIO()) jobs.push({ url: a.url, cache: audioCache(), audio: a }); // walk stops only (build_trails.py)
  let done = 0, failed = 0, tiles = 0, total = jobs.length + 2 + off.tiles;
  const show = () => {
    const pc = Math.min(100, Math.round((100 * done) / total));
    bar.firstElementChild.style.width = `${pc}%`; bar.setAttribute('aria-valuenow', String(pc));
    status.textContent = `${banner ? 'Downloading the trails' + (audio ? ' and voice notes' : '') + ' for offline' : 'Saving'}: ${done} of ${total} files.`;
  };
  const store = async (job) => {
    const c = await caches.open(job.cache);
    if (job.audio) { // a voice note: stored whole (a 200, never a range) with its content hash, for sw.js to answer ranges from
      const hit = await c.match(job.url, { ignoreSearch: true });
      if (hit && hit.headers.get('x-eph-hash') === job.audio.hash) return;
      const res = await fetch(job.url, { cache: 'no-cache' });
      if (res.status !== 200) throw new Error(`${res.status} ${job.url}`);
      const blob = await res.blob();
      await c.put(job.url, new Response(blob, { status: 200, headers: { 'Content-Type': res.headers.get('Content-Type') || 'audio/mpeg',
        'Content-Length': String(blob.size), 'Accept-Ranges': 'bytes', 'x-eph-hash': job.audio.hash } }));
      return;
    }
    if (!job.fresh && await c.match(job.url, { ignoreSearch: true, ignoreVary: true })) return;
    const res = await fetch(job.url, job.cors ? { mode: 'cors', cache: 'no-cache' } : { cache: 'no-cache' });
    if (!res.ok) throw new Error(`${res.status} ${job.url}`);
    await c.put(job.url, res);
  };
  const run = async (job) => {
    try { await store(job); if (job.tile) tiles++; }
    catch (e) { failed++; }
    done++; show();
  };
  show();
  // The map: the style and its tile index first (always fresh, as the worker fetches them network first), then the rest
  try {
    const { STYLE_URL, restyle } = await import(`./map-style.js?v=${VERSION}`);
    const style = await (await fetch(STYLE_URL, { mode: 'cors', cache: 'no-cache' })).clone().json();
    await run({ url: STYLE_URL, cache: off.tiles_cache, cors: true, fresh: true });
    const src = Object.values(style.sources || {}).find((s) => s.type === 'vector' && s.url);
    const tj = await (await fetch(src.url, { mode: 'cors', cache: 'no-cache' })).json();
    await run({ url: src.url, cache: off.tiles_cache, cors: true, fresh: true });
    const tpl = tj.tiles[0];
    for (const [z, x, y] of boxTiles(off.box, off.zooms)) jobs.push({ url: tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y), cache: off.tiles_cache, cors: true, tile: true });
    const fonts = new Set();
    for (const l of restyle(style).layers) {
      let f = l.layout && l.layout['text-font'];
      if (Array.isArray(f) && f[0] === 'literal' && Array.isArray(f[1])) f = f[1];
      if (Array.isArray(f) && f.length && f.every((x) => typeof x === 'string')) fonts.add(f.join(','));
    }
    if (style.glyphs) for (const f of fonts) for (const r of off.glyph_ranges) jobs.push({ url: style.glyphs.replace('{fontstack}', f).replace('{range}', r), cache: off.tiles_cache, cors: true });
    const sprite = typeof style.sprite === 'string' ? style.sprite : (style.sprite && style.sprite[0] && style.sprite[0].url);
    if (sprite) for (const v of ['', '@2x']) for (const ext of ['json', 'png']) jobs.push({ url: `${sprite}${v}.${ext}`, cache: off.tiles_cache, cors: true });
  } catch (e) { failed++; }
  total = done + jobs.length; show();
  let next = 0;
  const lane = async () => { while (next < jobs.length) await run(jobs[next++]); };
  await Promise.all([lane(), lane(), lane(), lane()]);
  saving = false;
  bar.hidden = true;
  if (banner) $('dl-close').hidden = false;
  if (failed) {
    btn.disabled = false;
    status.textContent = `Saved ${done - failed} of ${done} files. ${failed} did not download. Try again with better signal${banner ? ', from Save everything on the home screen' : ''}.`;
    return false;
  }
  if (audio) { // a voice note no longer in the app (re-recorded under a new name, or removed) leaves the phone
    try { const c = await caches.open(audioCache()), want = new Set(AUDIO().map((a) => new URL(a.url, location.href).href)); for (const k of await c.keys()) if (!want.has(k.url.split('?')[0])) await c.delete(k); } catch (e) { /* not worth failing the save */ }
  }
  const all = readAll(); all.saved = { v: VERSION, at: Date.now(), tiles, audio }; writeAll(all);
  let kept = false;
  try { if (navigator.storage && navigator.storage.persist) kept = await navigator.storage.persist(); } catch (e) { kept = false; }
  await refreshAudioHere();
  if (current.name === 'home' || $('save-sheet').open) await renderSave();
  toast('Saved for offline', { icon: 'circle-check', attrs: { 'data-saved-toast': '' } }); // review item 10
  status.textContent = audio ? 'Saved.' : 'Saved, without the voice notes.'; // text audit 2: the rest went (kept, banner unused now)
  void kept; void banner;
  return true;
}
$('save-btn').addEventListener('click', () => saveEverything());
$('save-open').addEventListener('click', () => { openSheet($('save-sheet'), $('save-open')); renderSave(); });

// ------------------------------------------------------ install download ---
// 4 Nov 2026 (Jason: "Electing to download the app into your phone should also come with all the audio"). Installing the app
// downloads everything for offline in the background, voice notes included, with a progress bar in the download banner:
//   * when: on install (the appinstalled event, Android), or on the first launch running installed (display-mode standalone or
//     navigator.standalone: iPhone and iPad have no install event). Once per install: ept.v1 install.state remembers it
//   * on Wi-Fi (navigator.connection.type wifi or ethernet) it starts straight away
//   * on mobile data, or where the phone cannot say (iOS, a browser with no navigator.connection), it asks once with the size:
//     "Download all trails and voice notes for offline? About N MB, best on Wi-Fi." Download now, or Wait for Wi-Fi, which
//     starts by itself when the phone reports Wi-Fi (Android); where it cannot report, Save everything on Home stays the way
// The question waits while the welcome is up, so it never lands on the intro.
function connKind() {
  const c = navigator.connection, t = c && c.type;
  if (!t) return 'unknown';
  return t === 'wifi' || t === 'ethernet' ? 'wifi' : t === 'cellular' ? 'cell' : 'unknown';
}
const instState = () => (readAll().install || {}).state || null;
function setInst(state) { const all = readAll(); all.install = { state, at: Date.now() }; writeAll(all); }
let instPending = false, wifiWatch = false;
function installDownload() {
  if (!DATA) { instPending = true; return; }
  const off = OFF();
  if (!off || !('caches' in window)) return;
  const st = instState();
  if (st && st !== 'waiting') return; // once per install
  if (connKind() === 'wifi') { startInstallDl(); return; }
  if (st === 'waiting') { watchWifi(); return; }
  if (!$('welcome').hidden) { instPending = true; return; }
  askInstallDl();
}
function startInstallDl() {
  closeDlAsk();
  setInst('started');
  saveEverything({ audio: true, banner: true }).then((ok) => { setInst(ok ? 'done' : 'failed'); });
}
function watchWifi() {
  const c = navigator.connection;
  if (wifiWatch || !c || !c.addEventListener) return;
  wifiWatch = true;
  c.addEventListener('change', () => { if (instState() === 'waiting' && connKind() === 'wifi') startInstallDl(); });
}
function askInstallDl() {
  const off = OFF(), aud = AUDIO().length > 0;
  setInst('asked');
  $('dl-ask-title').textContent = 'Save for offline?'; // text audit 2 (helper D's find: this line still set the old words)
  $('dl-ask-title').setAttribute('aria-label', aud ? 'Download all trails and voice notes for offline?' : 'Download all trails for offline?');
  $('dl-ask-size').textContent = `${(aud ? off.label_with_audio : off.label).replace(/^about/, 'About')}. Wi-Fi is best.`; // text audit 2
  // ADAPTED 5 Nov 2026: one of the sheets. Focus on Download now; dismissing it (Escape, the scrim, a swipe down) waits for Wi-Fi
  openSheet($('dl-ask'), document.activeElement, $('dl-now'));
  $('dl-ask')._onDismiss = dlWait;
}
function closeDlAsk(refocus = true) { closeSheet($('dl-ask'), refocus); }
function dlWait() { closeDlAsk(); setInst('waiting'); watchWifi(); }
$('dl-now').addEventListener('click', startInstallDl);
$('dl-wait').addEventListener('click', dlWait);
$('dl-close').addEventListener('click', () => { $('dl').hidden = true; });

// ------------------------------------------------------------ test panel ---
function renderTest() {
  if (!TEST) return;
  $('test-panel').hidden = false;
  $('test-reveal').hidden = current.name !== 'stop';
  $('test-state').textContent = JSON.stringify({ storage: canStore, version: VERSION, trail: CUR, draft: HUNT && HUNT.draft, state: readAll() }, null, 1);
}
$('test-reset').addEventListener('click', () => { reset(); renderTest(); });
$('test-reveal').addEventListener('click', () => {
  // Test mode only: the first tap marks the stop's task solved, without its story (which cannot be read without the
  // answer); on a solved stop with a bonus question, the next tap marks the bonus solved.
  const s = load(); const st = HUNT && HUNT.stops.find((x) => x.id === current.arg);
  if (!st || isCount()) return;
  const r = s.stops[st.id];
  if (r && r.done && st.bonus) s.stops[st.id] = Object.assign({}, r, { bonus: true, bonus_at: Date.now() });
  else s.stops[st.id] = Object.assign({ hints: 0, bhints: 0 }, r, { done: true, at: Date.now(), story: '(Solved in test mode. The story opens only with the right answer.)' });
  s.started = true;
  save(s); renderStop(st.id); renderTest();
});

// -------------------------------------------------------------- offline ---
function net() {
  $('offline').hidden = navigator.onLine;
  if (DATA && current.name === 'home') renderHome(); // the save button and the not-yet-saved notes follow the signal
}
addEventListener('online', net); addEventListener('offline', net);

// -------------------------------------------------------------- install ---
// 4 Nov 2026 (Jason: "add that as a button next to begin hunt - the webapp works a lot better without the browser bars"). One
// "Add to your home screen" button on the welcome, under "Explore the trails". Offered, never required. Replaces the old tip on
// the map screen. Where it shows:
//   * a browser that fires beforeinstallprompt (Chrome and Samsung Internet on Android, Chrome and Edge on a computer): the
//     event is kept (its default banner prevented) and the button opens the browser's own install prompt; accepted, dismissed
//     or appinstalled, the button goes (the event can be used once; a new one brings it back)
//   * an iPhone or iPad (no install API at all): the button opens a three-step how-to sheet
//   * nowhere else, and never when the app is already running installed (display-mode standalone, fullscreen or minimal-ui, or
//     navigator.standalone on iOS)
// The row changes the welcome's height, so the welcome carries .can-install while it shows (its sizing rule makes room). If the
// event arrives while the intro is playing, the row waits for the intro to settle, so the unroll never lands on a moved layout.
const installed = () => matchMedia('(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)').matches || navigator.standalone === true;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let deferred = null;
const canInstall = () => !installed() && (isIOS || !!deferred);
function paintInstall() {
  const on = canInstall();
  if (on && introPlaying()) return; // settleIntro paints it once the scroll has opened
  $('welcome-install').hidden = !on;
  $('welcome').classList.toggle('can-install', on);
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; paintInstall(); });
addEventListener('appinstalled', () => { deferred = null; paintInstall(); closeIosSheet(false); installDownload(); }); // 4 Nov 2026: and download everything
$('install-btn').addEventListener('click', async () => {
  if (deferred) {
    const ev = deferred;
    deferred = null;
    try { ev.prompt(); await ev.userChoice; } catch (e) { /* the browser refused: nothing to do */ }
    paintInstall();
    if ($('welcome-install').hidden && !$('welcome').hidden) $('welcome-go').focus({ preventScroll: true });
  } else if (isIOS) openIosSheet();
});
// The iPhone how-to. Step 1 differs a little by browser; Chrome and Firefox on an iPhone can add to the home screen only on
// iOS 16.4 and later, so before that the sheet says to open the page in Safari first.
function openIosSheet() {
  const ua = navigator.userAgent, m = ua.match(/OS (\d+)_(\d+)/), ios = m ? +m[1] + +m[2] / 10 : 99;
  const other = /CriOS|FxiOS|EdgiOS/.test(ua);
  // text audit 2: a few words beside the Share glyph
  $('ios-step1').textContent = /FxiOS/.test(ua) ? '(in the menu)' : /CriOS/.test(ua) ? '(beside the address bar)' : '(or the three dots first)';
  $('ios-note').hidden = !(other && ios < 16.4);
  $('ios-note').textContent = "This browser can't add to the home screen on this iPhone. Open the page in Safari and follow the same steps.";
  openSheet($('ios-sheet'), $('install-btn')); // ADAPTED 5 Nov 2026: one of the sheets; focus goes back to the button
}
function closeIosSheet(refocus = true) { closeSheet($('ios-sheet'), refocus); }
paintInstall();
if ('serviceWorker' in navigator) addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });

addEventListener('hashchange', route);
net();
// the first launch running installed (iPhone and iPad have no install event), or an install that came before the data:
// download everything (4 Nov 2026)
loadData().then(() => { render(); firstOpen(); refreshAudioHere(); if (installed() || instPending) { instPending = false; installDownload(); } }).finally(() => document.documentElement.classList.remove('first-open')); // boot.js's Petrol first paint ends here
