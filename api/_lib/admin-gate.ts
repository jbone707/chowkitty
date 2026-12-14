// Pure checks behind api/admin.ts and api/event.ts, kept apart so they can be tested without a
// server. Files under api/_lib are not routes (Vercel skips paths that start with an underscore).

export interface TokenClaims {
  sub?: string;
  aal?: string;
  amr?: { method?: string }[] | string[];
  session_id?: string;
}

/**
 * Read a sign-in token's claims. This does NOT prove the token is real; the caller must first
 * have the auth server accept the same token (getUser), and only then trust what this reads.
 */
export function readClaims(token: string): TokenClaims | null {
  const part = token.split(".")[1];
  if (!part) return null;
  try {
    const json = Buffer.from(part.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
    const claims = JSON.parse(json) as TokenClaims;
    return claims && typeof claims === "object" ? claims : null;
  } catch {
    return null;
  }
}

export type GateResult = { ok: true; userId: string; name: string } | { ok: false; status: number; error: string };

/**
 * Who may use the admin dashboard: a real sign-in (verifiedUserId comes from the auth server),
 * whose session finished 2FA (aal2), and who is on the admin list (adminName from the database).
 * The order matters only for which sentence a person sees.
 */
export function adminGate(verifiedUserId: string | null, claims: TokenClaims | null, adminName: string | null): GateResult {
  if (!verifiedUserId || !claims || claims.sub !== verifiedUserId) return { ok: false, status: 401, error: "Sign in again." };
  if (!adminName) return { ok: false, status: 403, error: "This account isn't an admin." };
  if (claims.aal !== "aal2") return { ok: false, status: 403, error: "Enter the code from your authenticator app first." };
  return { ok: true, userId: verifiedUserId, name: adminName };
}

export const EVENT_KINDS = ["heartbeat", "sign_in", "sign_in_failed", "sign_up", "reset_asked", "sign_out", "error"] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

export interface EventBody {
  kind: EventKind;
  device: string | null;
  email: string | null;
  detail: string | null;
  path: string | null;
  build: string | null;
}

const text = (v: unknown, max: number): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

/** What the app reported, cleaned, or null when it isn't one of ours. */
export function parseEvent(raw: unknown): EventBody | null {
  if (!raw || typeof raw !== "object") return null;
  const b = raw as Record<string, unknown>;
  if (!EVENT_KINDS.includes(b.kind as EventKind)) return null;
  const device = text(b.device, 64);
  if (device && !/^[A-Za-z0-9_-]{8,64}$/.test(device)) return null;
  return {
    kind: b.kind as EventKind,
    device,
    email: text(b.email, 200),
    detail: text(b.detail, 500),
    path: text(b.path, 100),
    build: text(b.build, 40),
  };
}

/** Sign-ins and sign-ups only count when they come with the new session's token. */
export function needsSignIn(kind: EventKind): boolean {
  return kind === "sign_in" || kind === "sign_up" || kind === "sign_out";
}

/** A temporary password an admin can read out over the phone: three short words and four digits. */
export function tempPassword(random: (n: number) => number): string {
  const words = ["ember", "ladder", "engine", "hydrant", "siren", "tiller", "rescue", "pumper", "brass", "bunker",
    "chili", "taco", "pasta", "biscuit", "gravy", "pepper", "kitty", "tabby", "whisker", "maple"];
  const pick = () => words[random(words.length)];
  const digits = String(1000 + random(9000));
  return `${pick()}-${pick()}-${pick()}-${digits}`;
}

/** A short reference shown with every admin result and error, also kept in the activity log. */
export function newRef(random: (n: number) => number): string {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => abc[random(abc.length)]).join("");
}
