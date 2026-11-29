const CACHE_NAME = "gahub-shell-v2";
const INDEX_PATH = "/index.html";
const CORE_FILES = ["/", INDEX_PATH, "/manifest.webmanifest", "/gahub-mark.svg"];

async function precacheApplicationShell() {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(CORE_FILES.map(async (path) => {
    const response = await fetch(path, { cache: "no-store" });
    if (response.ok) await cache.put(path, response.clone());
  }));
}

function isNavigation(request, url) {
  return request.mode === "navigate" || url.pathname === "/" || url.pathname === INDEX_PATH;
}

function isFingerprintedAsset(url) {
  return url.pathname.startsWith("/assets/") && /-[A-Za-z0-9_-]{8,}\.[a-z0-9]+$/i.test(url.pathname);
}

async function networkFirstNavigation(request, cache) {
  try {
    const response = await fetch(request, { cache: "no-store" });
    if (response.ok) await cache.put(INDEX_PATH, response.clone());
    return response;
  } catch {
    return (await cache.match(INDEX_PATH)) || (await cache.match("/")) || Response.error();
  }
}

async function cacheFirstAsset(request, cache) {
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  } catch {
    return Response.error();
  }
}

function readPushPayload(event) {
  if (!event.data) return {};
  try {
    const payload = event.data.json();
    return payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {};
  } catch {
    try {
      const message = event.data.text();
      return message ? { message } : {};
    } catch {
      return {};
    }
  }
}

function reminderTarget(payload) {
  const target = new URL("/", self.location.origin);
  if (typeof payload.documentId === "string" && payload.documentId.trim()) {
    target.searchParams.set("reminder", payload.documentId.trim());
  }
  if (typeof payload.reminderKey === "string" && payload.reminderKey.trim()) {
    target.searchParams.set("reminderKey", payload.reminderKey.trim());
  }
  return target.href;
}

async function focusOrOpenReminder(payload) {
  const target = reminderTarget(payload);
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const existing = windows.find((client) => client.url === target) || windows.find((client) => {
    try {
      return new URL(client.url).origin === self.location.origin;
    } catch {
      return false;
    }
  });

  if (existing) {
    if (existing.url !== target) await existing.navigate(target);
    await existing.focus();
    return;
  }
  await self.clients.openWindow(target);
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheApplicationShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("gahub-shell-") && key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (isNavigation(request, url)) return networkFirstNavigation(request, cache);
    if (isFingerprintedAsset(url)) return cacheFirstAsset(request, cache);
    return fetch(request);
  })());
});

self.addEventListener("push", (event) => {
  const payload = readPushPayload(event);
  const title = typeof payload.title === "string" && payload.title.trim() ? payload.title.trim() : "GAHub";
  const message = typeof payload.message === "string" ? payload.message.trim() : "";
  const tag = typeof payload.reminderKey === "string" && payload.reminderKey
    ? payload.reminderKey
    : typeof payload.documentId === "string" && payload.documentId
      ? payload.documentId
      : "gahub-reminder";

  event.waitUntil(self.registration.showNotification(title, {
    body: message,
    icon: "/gahub-mark.svg",
    badge: "/gahub-mark.svg",
    tag,
    renotify: true,
    lang: "id-ID",
    data: {
      documentId: typeof payload.documentId === "string" ? payload.documentId : "",
      reminderKey: typeof payload.reminderKey === "string" ? payload.reminderKey : "",
    },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(focusOrOpenReminder(event.notification.data || {}));
});
