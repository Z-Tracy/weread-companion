const SHELL_CACHE = 'zhimai-pwa-v1';
const SHARE_INBOX_CACHE = 'zhimai-share-inbox';

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== SHARE_INBOX_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

async function handleShareTarget(request) {
  try {
    const formData = await request.formData();
    const title = String(formData.get('title') || '');
    const text = String(formData.get('text') || '');
    const url = String(formData.get('url') || '');
    const file = formData.get('screenshot');

    const inbox = await caches.open(SHARE_INBOX_CACHE);
    const metaPayload = JSON.stringify({
      title,
      text,
      url,
      hasImage: Boolean(file && typeof file === 'object' && 'size' in file && file.size > 0),
      receivedAt: Date.now(),
    });

    await inbox.put(
      './__share_inbox__/meta.json',
      new Response(metaPayload, {
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      }),
    );

    if (file && typeof file === 'object' && 'size' in file && file.size > 0) {
      const contentType = file.type || 'image/png';
      await inbox.put(
        './__share_inbox__/image',
        new Response(file, {
          headers: { 'Content-Type': contentType },
        }),
      );
    } else {
      await inbox.delete('./__share_inbox__/image');
    }
  } catch {
    // Redirect cleanly even if formData parsing failed
  }

  return Response.redirect('./mobile.html?shared=1', 303);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Intercept Android Web Share Target POST submission
  if (event.request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(handleShareTarget(event.request));
    return;
  }

  if (event.request.method !== 'GET' || url.origin !== self.location.origin) {
    return;
  }

  // Skip internal synthetic cache keys
  if (url.pathname.includes('__share_inbox__')) {
    return;
  }

  // Network-first with offline cache fallback for static PWA shell & KaTeX assets
  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        if (networkRes && networkRes.ok) {
          const clone = networkRes.clone();
          caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, clone));
        }
        return networkRes;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          const fallback = await caches.match('./mobile.html');
          if (fallback) return fallback;
        }
        return Response.error();
      }),
  );
});
