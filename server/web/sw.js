// Waka service worker: shows alerts even when the page is closed.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'Waka', {
    body: d.body || '', tag: d.tag || 'trip', renotify: true, requireInteraction: !!d.urgent,
    vibrate: d.urgent ? [400, 200, 400, 200, 400] : [200], data: { url: d.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = e.notification.data.url;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.includes(url) && 'focus' in c) return c.focus();
    return clients.openWindow(url);
  }));
});
