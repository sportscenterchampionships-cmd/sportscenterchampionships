importScripts('https://www.gstatic.com/firebasejs/12.18.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.18.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyDdUpyZUfNF82Za0I6ZwyT7c0zp1-Lasn4',
  authDomain: 'sportcenter-dc002.firebaseapp.com',
  projectId: 'sportcenter-dc002',
  storageBucket: 'sportcenter-dc002.firebasestorage.app',
  messagingSenderId: '771546243982',
  appId: '1:771546243982:web:8a7e8867c7d6c4eb167adf',
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  const data = payload.data || {};
  const title = data.title || 'Sportify';
  const link = data.link || '/dashboard';
  return self.registration.showNotification(title, {
    body: data.body || '',
    icon: 'assets/icons/pwa/icon-192x192.png',
    badge: 'assets/icons/pwa/icon-72x72.png',
    tag: data.notification_id || undefined,
    data: { link },
  });
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const requested = event.notification.data?.link;
  const route = typeof requested === 'string' && requested.startsWith('/') && !requested.startsWith('//')
    ? requested
    : '/dashboard';
  const appBase = new URL('../', self.registration.scope);
  appBase.hash = route;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = windows.find((item) => new URL(item.url).origin === appBase.origin);
    if (client && 'navigate' in client) {
      await client.navigate(appBase.href);
      await client.focus();
      return;
    }
    await self.clients.openWindow(appBase.href);
  })());
});
