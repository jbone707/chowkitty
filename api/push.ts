// Vercel Function: POST /api/push
// Sends a pay reminder (2026-12-13, James: push "to the person to pay"). Runs as the signed-in
// person who asked: their sign-in token reads the shift (row security decides if they may) and
// fetches the phones to send to (push_targets checks they're on that shift). It never takes
// message text from the phone; push-message.ts builds the words from the books.
// Needs VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, VITE_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY.
import { createClient } from "@supabase/supabase-js";
import * as webPush from "web-push";
import { buildPush, type PushRequest } from "./push-message.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export async function POST(request: Request): Promise<Response> {
  const url = process.env.VITE_SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const vapidPublic = process.env.VITE_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!url || !key || !vapidPublic || !vapidPrivate) return json({ error: "Pay reminders aren't set up on this site yet." }, 503);

  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sign in first." }, 401);
  let body: PushRequest & { shiftId?: string };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Something went wrong. Try again." }, 400);
  }
  if (!body.shiftId || !["owe", "claim", "nudge", "test"].includes(body.kind)) return json({ error: "Something went wrong. Try again." }, 400);

  const db = createClient(url, key, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false } });
  const { data: user } = await db.auth.getUser(token);
  if (!user.user) return json({ error: "Sign in again." }, 401);
  const { data: row } = await db.from("shifts").select("doc, tz").eq("id", body.shiftId).maybeSingle();
  const { data: link } = await db.from("shift_members").select("member_id").eq("shift_id", body.shiftId).eq("user_id", user.user.id).maybeSingle();
  if (!row || !link) return json({ error: "You are not on this shift." }, 403);

  const today = new Date().toLocaleDateString("en-CA", { timeZone: row.tz || "America/Los_Angeles" });
  const plan = buildPush(row.doc, link.member_id, body, today);
  if ("refused" in plan) return json({ error: plan.refused }, 403);
  if (!plan.to.length) return json({ sent: 0 });

  const { data: targets, error } = await db.rpc("push_targets", { p_shift: body.shiftId, p_members: plan.to });
  if (error) return json({ error: "Something went wrong. Try again." }, 500);

  webPush.setVapidDetails("https://chowkitty.vercel.app", vapidPublic, vapidPrivate);
  const payload = JSON.stringify(plan.message);
  let sent = 0;
  await Promise.all(((targets ?? []) as { endpoint: string; p256dh: string; auth: string }[]).map(async (t) => {
    try {
      await webPush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, payload, { TTL: 60 * 60 * 24, urgency: "normal" });
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      // The phone unsubscribed or the app was removed: forget it.
      if (code === 404 || code === 410) await db.rpc("drop_push_endpoint", { p_shift: body.shiftId, p_endpoint: t.endpoint });
    }
  }));
  return json({ sent, people: plan.to.length });
}
