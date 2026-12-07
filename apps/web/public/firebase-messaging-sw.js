/* eslint-disable no-undef */
// Service Worker for MAAT Browser Notifications & Background Web Push

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function sanitizeRelativeLink(rawLink, fallback) {
  if (typeof rawLink === 'string' && rawLink.startsWith('/') && !rawLink.startsWith('//')) {
    return rawLink;
  }
  return fallback || '/admin';
}

self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    try {
      const text = event.data.text();
      payload = { notification: { title: 'MAAT', body: text } };
    } catch {
      return;
    }
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'MAAT';
  const body = notif.body || data.body || data.message || '';
  const tag = data.tag || data.notificationId || data.conversationId || undefined;
  const derivedLink = data.conversationId
    ? `/admin/chat?conversationId=${encodeURIComponent(String(data.conversationId))}`
    : '/admin';
  const targetLink = sanitizeRelativeLink(data.link || notif.click_action, derivedLink);

  const options = {
    body,
    icon: notif.icon || '/logo-icon.png',
    badge: '/logo-icon.png',
    tag,
    renotify: Boolean(tag),
    data: {
      link: targetLink,
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const rawLink = event.notification.data && event.notification.data.link;
  const targetPath = sanitizeRelativeLink(rawLink, '/admin');

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        const origin = self.location.origin;
        for (const client of clientList) {
          if (client.url && client.url.startsWith(origin)) {
            try {
              if (typeof client.navigate === 'function') {
                await client.navigate(targetPath);
              }
            } catch {
              // Ignore navigation errors on restricted frames; still focus the window
            }
            if (typeof client.focus === 'function') {
              return client.focus();
            }
          }
        }
        if (typeof self.clients.openWindow === 'function') {
          return self.clients.openWindow(targetPath);
        }
        return undefined;
      })
  );
});
