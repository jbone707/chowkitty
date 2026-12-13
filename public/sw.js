// Chowkitty service worker: shows pay reminders and opens the app when one is tapped.
// It does nothing else (no offline cache), so it can never serve an old copy of the app.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let m = {};
  try {
    m = event.data ? event.data.json() : {};
  } catch {
    m = { title: "Chowkitty", body: event.data ? event.data.text() : "" };
  }
  // iPhone drops a subscription that gets a push without a notification, so always show one.
  event.waitUntil(
    self.registration.showNotification(m.title || "Chowkitty", {
      body: m.body || "Tap to open Chowkitty.",
      icon: "./icon-192.png",
      badge: "./icon-192.png",
      tag: "chowkitty-pay",
      renotify: true,
      data: { url: m.url || "/#pay" },
      actions: Array.isArray(m.actions) ? m.actions.slice(0, 2) : [],
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const base = new URL(event.notification.data?.url || "/#pay", self.location.origin);
  // "I paid" on Android opens the Pay screen ready to confirm; everything else just opens Pay.
  if (event.action === "paid") base.searchParams.set("paid", "1");
  const url = base.toString();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
