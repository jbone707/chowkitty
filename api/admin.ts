// Vercel Function: POST /api/admin (the admin dashboard, 2026-12-14, James and Gary).
// Every request is checked here, on the server, before anything runs:
//   1. the sign-in token is real (the auth server accepts it),
//   2. the session finished 2FA (aal2),
//   3. the account is on public.admin_users (which only the SQL editor can change).
// Needs VITE_SUPABASE_URL and SUPABASE_SECRET_KEY. The secret key lives only in Vercel
// (marked Sensitive) and never reaches a browser. Admins see counts, people and departments,
// never a shift's books.
import { randomInt } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { adminGate, newRef, readClaims, tempPassword } from "./_lib/admin-gate.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

type Body = { action?: string; tz?: string; search?: string; userId?: string; id?: string | null; name?: string; stationCount?: number; letters?: string[] };

export async function POST(request: Request): Promise<Response> {
  const ref = newRef(randomInt);
  const url = process.env.VITE_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return json({ error: "The admin dashboard isn't set up on this site yet.", ref }, 503);

  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Sign in first.", ref }, 401);
  let body: Body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Something went wrong. Try again.", ref }, 400);
  }

  const db = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: who } = await db.auth.getUser(token);
  const userId = who.user?.id ?? null;
  const { data: adminName } = userId ? await db.rpc("admin_whoami", { p_user: userId }) : { data: null };
  const gate = adminGate(userId, readClaims(token), (adminName as string | null) ?? null);
  if (!gate.ok) return json({ error: gate.error, ref }, gate.status);

  try {
    return await act(db, gate.userId, gate.name, body, ref, request);
  } catch (e) {
    console.error("admin", ref, body.action, e);
    return json({ error: "Something went wrong. Try again.", ref }, 500);
  }
}

async function act(db: SupabaseClient, me: string, name: string, body: Body, ref: string, request: Request): Promise<Response> {
  const rpc = async (fn: string, args: Record<string, unknown> = {}) => {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw error;
    return data;
  };
  switch (body.action) {
    case "whoami":
      return json({ name, ref });
    case "usage":
      return json({ usage: await rpc("admin_usage", { p_tz: body.tz || "America/Los_Angeles" }), ref });
    case "people":
      return json({ people: await rpc("admin_people", { p_search: (body.search ?? "").slice(0, 100) }), ref });
    case "departments":
      return json({ departments: await rpc("admin_departments"), ref });
    case "activity":
      return json({ activity: await rpc("admin_activity"), ref });
    case "saveDepartment": {
      const { data, error } = await db.rpc("admin_save_department", {
        p_admin: me, p_id: body.id ?? null, p_name: body.name ?? "", p_station_count: body.stationCount ?? null,
        p_letters: Array.isArray(body.letters) ? body.letters.slice(0, 26) : [], p_ref: ref,
      });
      // The database's own sentences ("Station 11 already has a kitty ...") go straight to the screen.
      if (error) {
        if (["22023", "23505", "P0002"].includes(error.code ?? "")) return json({ error: error.message, ref }, 400);
        throw error;
      }
      return json({ id: data, ref });
    }
    case "resetEmail":
    case "tempPassword": {
      const target = typeof body.userId === "string" ? body.userId : "";
      const { data: found } = target ? await db.auth.admin.getUserById(target) : { data: { user: null } };
      const user = found.user;
      if (!user?.email) return json({ error: "That person is gone. Reload the page.", ref }, 404);
      if (await rpc("admin_whoami", { p_user: user.id })) {
        return json({ error: "Admin accounts can't be reset from here. Use Forgot password on the admin sign-in.", ref }, 403);
      }
      if (body.action === "resetEmail") {
        const site = new URL(request.url).origin + "/";
        const { error } = await db.auth.resetPasswordForEmail(user.email, { redirectTo: site });
        if (error) {
          if (/rate limit|too many/i.test(error.message)) return json({ error: "Too many emails sent this hour. Try again later, or set a temporary password.", ref }, 429);
          throw error;
        }
        await rpc("admin_log", { p_admin: me, p_action: "Emailed a reset link", p_target: user.email, p_ref: ref });
        return json({ sent: user.email, ref });
      }
      const password = tempPassword(randomInt);
      const { error } = await db.auth.admin.updateUserById(user.id, { password });
      if (error) throw error;
      await rpc("admin_log", { p_admin: me, p_action: "Set a temporary password", p_target: user.email, p_ref: ref });
      return json({ password, email: user.email, ref });
    }
    default:
      return json({ error: "Something went wrong. Try again.", ref }, 400);
  }
}
