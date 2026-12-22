// Target Academy — service worker (v124 instant-open architecture):
// 1) Cache-first for versioned static assets (?v=...) so CSS/JS load in 0ms.
// 2) Instant Stale-While-Revalidate for index.html so repeat opens paint immediately
//    while refreshing in the background (zero 2.5s stall on slow mobile data).
// 3) version.json always bypasses SW cache so update checks stay live.
// 4) Web Push notifications for announcements, homework, live classes & tests.
const CACHE_NAME = "ta-shell-v127";
const SHELL_ASSETS = [
  "./",
  "index.html",
  "styles.css?v=127",
  "app.min.js?v=127",
  "config.js?v=16",
  "vendor/supabase-2.89.0.js",
  "icon.svg?v=31",
  "manifest.webmanifest",
  "js/core.js?v=6",
  "js/branding.js?v=1",
  "js/csv.js?v=3",
  "js/media.js?v=2",
  "js/enhancements.js?v=5",
  "js/ai-format.js?v=1",
];

self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) => Promise.all(SHELL_ASSETS.map((a) => c.add(a).catch(() => {})))).catch(() => {})
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache version.json so live version checks always hit network
  if (url.pathname.endsWith("/version.json")) return;

  // Versioned static assets (styles.css?v=..., app.min.js?v=..., js/*, icon.svg): Cache-First (0ms)
  if (url.search.includes("v=") || /\.(css|js|svg|png|webmanifest)$/.test(url.pathname)) {
    e.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }))
    );
    return;
  }

  // HTML navigation: Instant Stale-While-Revalidate (0ms cached shell + background update)
  const bgRevalidate = fetch(req).then((res) => {
    if (res && res.ok) {
      const copy = res.clone();
      caches.open(CACHE_NAME).then((c) => c.put(req, copy)).catch(() => {});
    }
    return res;
  }).catch(() => null);
  e.waitUntil(bgRevalidate);
  e.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = (await cache.match(req)) || (await cache.match("index.html"));
      if (cached) return cached;
      const fresh = await bgRevalidate;
      if (fresh) return fresh;
      return caches.match("index.html");
    })
  );
});

self.addEventListener("push", (e) => {
  let d = { title: "Target Academy", body: "", url: "./" };
  try { if (e.data) d = Object.assign(d, e.data.json()); } catch (_) { /* keep defaults */ }
  e.waitUntil(self.registration.showNotification(d.title, {
    body: d.body,
    icon: "icon.svg?v=31",
    badge: "icon.svg?v=31",
    data: { url: d.url },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) { if ("focus" in c) { try { c.navigate(url); } catch (_) {} return c.focus(); } }
      return self.clients.openWindow(url);
    })
  );
});
