// Network first, so a fresh deploy is never hidden behind an old cache.
// The cache is only a fallback for when the phone is offline.
const CACHE = "golomb-shell-v2"

self.addEventListener("install", () => self.skipWaiting())

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener("fetch", (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== "GET" || url.origin !== self.location.origin) return
  // "no-cache" makes the browser ask the server first (a cheap 304 when nothing changed), so a
  // normal reload always shows the newest deploy and nobody needs a hard refresh.
  const fresh =
    request.mode === "navigate"
      ? fetch(request.url, { cache: "no-cache", credentials: "same-origin" })
      : fetch(new Request(request, { cache: "no-cache" }))
  event.respondWith(
    fresh
      .then((response) => {
        if (response.ok) {
          const copy = response.clone()
          caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match("./index.html"))),
  )
})
