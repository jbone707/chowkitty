import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// The admin dashboard's own sign-in (2026-12-14, James: "separate logins from our normal ones").
// It keeps its session under its own key, so signing in here never touches the app's sign-in on
// the same browser, and the reverse. Everything it shows comes from /api/admin, which checks the
// account, its 2FA and the admin list on the server for every request.

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const sb: SupabaseClient | null = url && key
  ? createClient(url, key, {
      auth: { storageKey: "chowkitty:admin-auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" },
    })
  : null;

export class AdminError extends Error {
  constructor(message: string, readonly status: number, readonly ref?: string) {
    super(message);
  }
}

/** Ask the server. Refusals come back as sentences, with the reference to quote. */
export async function call<T>(action: string, body: Record<string, unknown> = {}): Promise<T & { ref: string }> {
  if (!sb) throw new AdminError("The admin dashboard isn't set up on this site yet.", 503);
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new AdminError("Sign in again.", 401);
  let res: Response;
  try {
    res = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, ...body }),
    });
  } catch {
    throw new AdminError("Couldn't reach Chowkitty. Check your connection and try again.", 0);
  }
  const out = (await res.json().catch(() => ({}))) as T & { ref: string; error?: string };
  if (!res.ok) throw new AdminError(out.error ?? "Something went wrong. Try again.", res.status, out.ref);
  return out;
}

/** One sentence for any error that reaches an admin screen, with its reference. */
export function say(e: unknown): string {
  if (e instanceof AdminError) return e.ref ? `${e.message} (Ref ${e.ref})` : e.message;
  const m = (e as { message?: string; code?: string } | null)?.message ?? "";
  const code = (e as { code?: string } | null)?.code ?? "";
  if (/invalid login credentials/i.test(m) || code === "invalid_credentials") return "That email and password don't match.";
  if (/invalid totp code|invalid.*code|mfa_verification_failed/i.test(m) || code === "mfa_verification_failed") return "That code didn't work. Codes change every 30 seconds; try the new one.";
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a minute, then try again.";
  if (/fetch|network|load failed/i.test(m)) return "Couldn't reach Chowkitty. Check your connection and try again.";
  return "Something went wrong. Try again.";
}

// ---------------------------------------------------------------- formatters (one each)

const when = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** An instant, in this browser's time zone: "Dec 13, 4:52 PM". */
export function formatWhen(iso: string | null | undefined): string {
  return iso ? when.format(new Date(iso)) : "Never";
}

/** A calendar date from the server ("2026-12-13"), never shifted by time zone: "Dec 13". */
export function formatDay(date: string): string {
  return day.format(new Date(date + "T00:00:00Z"));
}

export function plural(n: number, one: string, many = one + "s"): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;
}

export function signsInWith(provider: string): string {
  return provider === "google" ? "Google" : "Email and password";
}
