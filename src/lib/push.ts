import { cloud, getSession } from "./cloud";
import type { MemberId } from "./types";

// Pay reminders by web push (2026-12-13, James: push on iPhone and Android, same as his other
// apps). Android: works in Chrome, with Pay now / I paid buttons on the notification. iPhone
// (iOS 16.4+): only once Chowkitty is on the Home Screen, permission asked from a tap, and no
// buttons (a tap opens the Pay screen). Nothing here sends money.

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined;

export type PushState =
  | "unavailable" // this build has no push key, or no shared accounts
  | "unsupported" // this browser can't do web push
  | "ios-install" // iPhone in Safari: add to Home Screen first
  | "denied" // the person said no; only phone settings can undo it
  | "off"
  | "on";

const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

/** Register the service worker that shows notifications. Safe to call more than once. */
export async function registerWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("./sw.js");
  } catch {
    return null;
  }
}

/** Where this phone stands with pay reminders. "on" is read from the server as well as the phone. */
export async function pushState(): Promise<PushState> {
  if (!VAPID || !cloud) return "unavailable";
  if (isIOS() && !standalone()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registerWorker();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub || Notification.permission !== "granted") return "off";
  const { data } = await cloud.rpc("my_push_count");
  if (!data) {
    // The server forgot this phone (it was dropped); save it again.
    await saveSub(sub);
  }
  return "on";
}

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function saveSub(sub: PushSubscription): Promise<void> {
  const j = sub.toJSON();
  const { error } = await cloud!.rpc("save_push_subscription", { p_endpoint: j.endpoint, p_p256dh: j.keys?.p256dh, p_auth: j.keys?.auth });
  if (error) throw error;
}

/** Turn reminders on. Must run from a tap (iPhone refuses otherwise). */
export async function turnOn(): Promise<PushState> {
  if (!VAPID || !cloud) return "unavailable";
  const reg = await registerWorker();
  if (!reg) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID) }));
  await saveSub(sub);
  return "on";
}

/** Turn reminders off on this phone. */
export async function turnOff(): Promise<void> {
  const reg = await registerWorker();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  if (cloud) await cloud.rpc("forget_push_subscription", { p_endpoint: sub.endpoint });
  await sub.unsubscribe();
}

type Ask = { kind: "owe"; memberIds: MemberId[] } | { kind: "claim"; settlementId: string } | { kind: "nudge"; memberIds: MemberId[] } | { kind: "test" };

/** Ask the server to send a reminder. "sent" when at least one phone got it. Never throws. */
async function ask(shiftId: string, body: Ask): Promise<"sent" | "none"> {
  try {
    const session = await getSession();
    if (!session) return "none";
    const r = await fetch("/api/push", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${session.access_token}` },
      body: JSON.stringify({ shiftId, ...body }),
    });
    const j = (await r.json().catch(() => ({}))) as { sent?: number };
    return r.ok && (j.sent ?? 0) > 0 ? "sent" : "none";
  } catch {
    return "none";
  }
}

/** Treasurer: remind one person to pay. */
export const sendNudge = (shiftId: string, memberId: MemberId) => ask(shiftId, { kind: "nudge", memberIds: [memberId] });
/** Treasurer confirmed totals: tell everyone who owes. */
export const sendOwe = (shiftId: string, memberIds: MemberId[]) => ask(shiftId, { kind: "owe", memberIds });
/** "I paid": ask the person paid to confirm. */
export const sendClaim = (shiftId: string, settlementId: string) => ask(shiftId, { kind: "claim", settlementId });
/** A test reminder to every phone where I turned reminders on. */
export const sendTest = (shiftId: string) => ask(shiftId, { kind: "test" });
