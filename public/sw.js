const CACHE_NAME = 'pcc-shell-v3';
const APP_SHELL = ['/', '/manifest.webmanifest', '/icon.svg'];
try {
  importScripts('/precache-manifest.js');
} catch {
  self.PCC_PRECACHE_URLS = [];
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll([...APP_SHELL, ...(self.PCC_PRECACHE_URLS || [])]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('pcc-shell-') && key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          void caches.open(CACHE_NAME).then((cache) => cache.put('/', copy));
        }
        return response;
      }).catch(async () => {
        const cached = await caches.match('/');
        if (cached) return cached;
        return new Response('The app shell is not available offline yet. Reconnect and open the app once.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })
    );
    return;
  }

  if (url.pathname.startsWith('/assets/') || url.pathname === '/manifest.webmanifest' || url.pathname === '/icon.svg') {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone();
            void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});

self.addEventListener('message', (event) => {
  const payload = event.data;
  if (!payload || typeof payload !== 'object') return;

  if (payload.type === 'SHOW_NOTIFICATION') {
    const { title, body, tag, taskId, priority, requireInteraction } = payload.data || {};
    const options = {
      body: body || '',
      icon: '/icon.svg',
      badge: '/icon.svg',
      tag: tag || undefined,
      renotify: false,
      requireInteraction: Boolean(requireInteraction),
      data: { taskId: taskId || null, priority: priority || null },
      actions: taskId ? [{ action: 'open-task', title: 'Open Task' }] : [],
    };
    event.waitUntil(self.registration.showNotification(title || 'ORBIT', options));
  }
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const taskId = data.taskId || null;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            client.focus();
            if (taskId) client.postMessage({ type: 'OPEN_TASK', taskId });
            return;
          }
        }
        const targetUrl = taskId ? `/?taskId=${encodeURIComponent(taskId)}` : '/';
        if (self.clients.openWindow) return self.clients.openWindow(targetUrl);
      })
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'pcc-reminder-check') {
    event.waitUntil(
      self.clients
        .matchAll({ type: 'window', includeUncontrolled: true })
        .then((clientList) => {
          for (const client of clientList) client.postMessage({ type: 'SW_TRIGGER_REMINDER_CHECK' });
        })
    );
  }
});
