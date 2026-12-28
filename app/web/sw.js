// The installed web app on a computer: opens without the internet. The network comes first, so updates arrive.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  e.respondWith(caches.open('notti').then(async box => {
    try {
      const r = await fetch(e.request);
      if (r.ok) box.put(e.request, r.clone());
      return r;
    } catch (x) { const kept = await box.match(e.request, { ignoreSearch: true }); if (kept) return kept; throw x; }
  }));
});
