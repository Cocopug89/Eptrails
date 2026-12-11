// Loaded before the app. If anything in the app fails, say so on screen and offer a clean reload,
// instead of leaving buttons that silently do nothing. The reload clears this site's caches and service worker.
(function () {
  var VERSION = 'next-2026-12-11l';
  // The duck intro (4 Nov 2026): this file loads in the head, so on what looks like a first open (the plain address, no
  // welcome remembered in ept.v1) the page starts as plain Petrol instead of painting Home's empty shell while the app
  // loads, and the intro opens on Petrol. app.js lifts it as soon as it has decided; an error, or 8 s, lifts it too.
  var root = document.documentElement;
  try { if (!location.hash.replace(/^#/, '') && !((JSON.parse(localStorage.getItem('ept.v1') || 'null') || {}).welcome)) root.classList.add('first-open'); } catch (e) { /* no storage: paint as usual */ }
  function lift() { root.classList.remove('first-open'); }
  setTimeout(lift, 8000); // must match version.txt; bumped with every deploy. "next-": a preview build, never the live hunt
  function show(msg) {
    var box = document.getElementById('fatal');
    lift();
    if (!box || !box.hidden) return;
    box.hidden = false;
    document.getElementById('fatal-detail').textContent = String(msg || '').slice(0, 160);
  }
  window.addEventListener('error', function (e) { show(e.message); });
  window.addEventListener('unhandledrejection', function (e) { show(e.reason && (e.reason.message || e.reason)); });
  window.ephFreshStart = function () {
    if (!navigator.onLine) { location.reload(); return; } // offline, the caches are the only copy: keep them
    var jobs = [];
    if ('caches' in window) jobs.push(caches.keys().then(function (k) { return Promise.all(k.map(function (n) { return caches.delete(n); })); }));
    if (navigator.serviceWorker) jobs.push(navigator.serviceWorker.getRegistrations().then(function (r) { return Promise.all(r.map(function (x) { return x.unregister(); })); }));
    Promise.all(jobs).then(function () { location.reload(); }, function () { location.reload(); });
  };
  // Self-update: a home-screen copy on iOS can be stuck on an old cached build with no reload button.
  // If the server holds a newer version, clear this site's caches once and reload. Preview versions start "next-".
  function checkVersion() {
    if (!navigator.onLine) return;
    fetch('version.txt?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (t) {
      t = (t || '').trim();
      if (!/^(next-)?\d{4}-\d{2}-\d{2}\w*$/.test(t) || t === VERSION) return;
      var key = 'eph.updated.' + t;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch (e) { /* ignore */ }
      window.ephFreshStart();
    }).catch(function () {});
  }
  window.addEventListener('load', checkVersion);
  document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') checkVersion(); });
  document.addEventListener('DOMContentLoaded', function () {
    var v = document.getElementById('app-version'); if (v) v.textContent = 'v ' + VERSION;
    var b = document.getElementById('fatal-reload');
    if (b) b.addEventListener('click', window.ephFreshStart);
  });
})();
