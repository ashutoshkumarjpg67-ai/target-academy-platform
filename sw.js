// Target Academy — service worker (v129 instant-open + public font cache):
// 1) Cache-first for versioned static assets (?v=...) so CSS/JS load in 0ms.
// 2) Cache-first for immutable public Google Fonts .woff2 files (fonts.gstatic.com)
//    so repeat mobile visits spend 0 KB on fonts (never caches private/API data).
// 3) Instant Stale-While-Revalidate for index.html (0ms repeat open + background refresh).
// 4) version.json always bypasses SW cache so live update checks stay fresh.
// 5) Web Push notifications for announcements, homework, live classes & tests.
const CACHE_NAME = "ta-shell-v136";
const FONT_CACHE = "ta-fonts-v1";
const SHELL_ASSETS = [
  "./",
  "index.html",
  "styles.min.css?v=136",
  "app.min.js?v=136",
  "config.js?v=16",
  "vendor/supabase-2.89.0.js",
  "icon.svg?v=31",
  "manifest.webmanifest",
  "js/core.js?v=7",
  "js/icons.js?v=1",
  "js/branding.js?v=2",
  "js/csv.js?v=3",
  "js/media.js?v=2",
  "js/enhancements.js?v=5",
  "js/ai-format.js?v=136",
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((c) => c.addAll(SHELL_ASSETS)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== FONT_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Public immutable Google Font files (.woff2) — safe to cache long-term, saves 100-200KB on 4G
  if (url.origin === "https://fonts.gstatic.com" && /\.woff2?$/i.test(url.pathname)) {
    e.respondWith(
      caches.open(FONT_CACHE).then((c) =>
        c.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res && res.ok) c.put(req, res.clone()).catch(() => {});
          return res;
        }))
      )
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  // Never cache version.json so live version checks always hit network
  if (url.pathname.endsWith("/version.json")) return;

  // Versioned static assets (styles.min.css?v=..., app.min.js?v=..., js/*, icon.svg): Cache-First (0ms)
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
  let data = { title: "Target Academy", body: "नया अपडेट आया है" };
  try { data = Object.assign(data, e.data ? e.data.json() : {}); } catch (_) {}
  e.waitUntil(self.registration.showNotification(data.title || "Target Academy", {
    body: data.body || "",
    icon: "icon.svg?v=31",
    badge: "icon.svg?v=31",
    data: { url: data.url || "./" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = (e.notification.data && e.notification.data.url) || "./";
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});
