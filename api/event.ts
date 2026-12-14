// Vercel Function: POST /api/event (usage for the admin dashboard, 2026-12-14).
// The app reports sign-ins, failed sign-ins, sign-ups, reset requests, sign-outs, errors, and a
// "still open" heartbeat every few minutes. Always answers 204, so a phone never waits on it or
// shows an error because of it. A sign-in only counts with the new session's token; the address
// is kept only as a one-way hash to slow down floods (30 reports a minute).
// Needs VITE_SUPABASE_URL and SUPABASE_SECRET_KEY (server only).
import { createHmac } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { needsSignIn, parseEvent } from "./_lib/admin-gate.js";

const done = () => new Response(null, { status: 204 });

export async function POST(request: Request): Promise<Response> {
  const url = process.env.VITE_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return done();
  let raw: unknown;
  try {
    const text = await request.text();
    if (text.length > 4000) return done();
    raw = JSON.parse(text);
  } catch {
    return done();
  }
  const ev = parseEvent(raw);
  if (!ev) return done();

  const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  let userId: string | null = null;
  if (token) {
    const { data } = await db.auth.getClaims(token);
    userId = typeof data?.claims?.sub === "string" ? data.claims.sub : null;
  }
  if (needsSignIn(ev.kind) && !userId) return done();

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const ipHash = ip ? createHmac("sha256", secret).update(ip).digest("hex").slice(0, 32) : null;
  const { error } = await db.rpc("log_app_event", {
    p_kind: ev.kind, p_user: userId, p_email: ev.email, p_device: ev.device, p_detail: ev.detail,
    p_path: ev.path, p_build: ev.build, p_ip_hash: ipHash,
  });
  if (error) console.error("event", ev.kind, error.message);
  return done();
}
