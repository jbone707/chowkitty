import type { SupabaseClient } from "@supabase/supabase-js";

// Usage reports for the admin dashboard (2026-12-14, James: "track usage data such as number of
// logins, login attempts, failed logins and errors, concurrent users"). The app tells /api/event
// about sign-ins, failed sign-ins, sign-ups, reset requests, sign-outs and errors, and sends a
// "still open" heartbeat every 5 minutes while it is on screen. Never anything from the books.
// Reports are fire-and-forget: they never slow a screen down or show an error.

declare const __BUILD__: string;

export type UsageKind = "heartbeat" | "sign_in" | "sign_in_failed" | "sign_up" | "reset_asked" | "sign_out" | "error";

const HEARTBEAT_MS = 5 * 60 * 1000;
const MAX_ERRORS = 5;
let client: SupabaseClient | null = null;
let errorsSent = 0;
const seenErrors = new Set<string>();

function on(): boolean {
  // The claude.ai click-through preview and sample-only builds have no server to tell.
  return !!client && import.meta.env.MODE !== "preview" && typeof fetch === "function";
}

export function deviceId(): string {
  const key = "chowkitty:device";
  try {
    const have = localStorage.getItem(key);
    if (have && /^[A-Za-z0-9_-]{8,64}$/.test(have)) return have;
    const made = "d" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem(key, made);
    return made;
  } catch {
    return "private-browsing";
  }
}

/** Tell the server something happened. A token, when given, is the session it happened to. */
export async function report(kind: UsageKind, extra: { email?: string; detail?: string; token?: string | null } = {}): Promise<void> {
  if (!on()) return;
  try {
    const token = extra.token !== undefined ? extra.token : (await client!.auth.getSession()).data.session?.access_token;
    await fetch("/api/event", {
      method: "POST",
      keepalive: true,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({
        kind,
        device: deviceId(),
        email: extra.email,
        detail: extra.detail,
        path: location.hash.slice(0, 100) || "#",
        build: typeof __BUILD__ === "string" ? __BUILD__ : "dev",
      }),
    });
  } catch {
    // Offline or blocked: usage is best effort.
  }
}

/** An error worth an admin's attention. At most a few per page, each message once. */
export function reportError(detail: string): void {
  const d = detail.slice(0, 500);
  if (!d || seenErrors.has(d) || errorsSent >= MAX_ERRORS) return;
  seenErrors.add(d);
  errorsSent++;
  void report("error", { detail: d });
}

const GOOGLE = "chowkitty:google-pending";

/** About to leave for Google: count the sign-in when the person comes back with a session. */
export function markGoogleStart(): void {
  try {
    sessionStorage.setItem(GOOGLE, "1");
  } catch {
    // Private mode: the Google sign-in just isn't counted.
  }
}

/** Start reporting: heartbeats while the app is on screen, errors from anywhere, Google returns. */
export function startUsage(sb: SupabaseClient | null): void {
  client = sb;
  if (!on()) return;
  let last = 0;
  const beat = () => {
    if (document.visibilityState !== "visible" || Date.now() - last < HEARTBEAT_MS - 30_000) return;
    last = Date.now();
    void report("heartbeat");
  };
  beat();
  setInterval(beat, 60_000);
  document.addEventListener("visibilitychange", beat);
  window.addEventListener("error", (e) => reportError(`${e.message || "Script error"}${e.filename ? ` at ${e.filename.split("/").pop()}:${e.lineno}` : ""}`));
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { message?: string } | string | undefined;
    reportError("Unhandled: " + (typeof r === "string" ? r : r?.message ?? "unknown"));
  });
  sb!.auth.onAuthStateChange((_event, session) => {
    let pending = false;
    try {
      pending = sessionStorage.getItem(GOOGLE) === "1";
      if (pending && session) sessionStorage.removeItem(GOOGLE);
    } catch {
      return;
    }
    if (!pending || !session) return;
    const created = Date.parse(session.user.created_at ?? "");
    const isNew = Number.isFinite(created) && Date.now() - created < 2 * 60 * 1000;
    void report(isNew ? "sign_up" : "sign_in", { detail: "google", token: session.access_token });
  });
}
