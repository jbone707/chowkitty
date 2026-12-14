import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import type { SaveProblem, Saved } from "./sync";
import type { MemberId, Shift } from "./types";
import { markGoogleStart, report, reportError } from "./usage";

// Shared crew accounts (2026-12-13). Everything the app asks the server goes through here.
// The server decides who can do what (supabase/migrations/0001_shared_crews.sql); this file
// only asks. With no Supabase settings in the build, the app runs on the phone as before.

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

export const cloud: SupabaseClient | null =
  url && key
    ? createClient(url, key, {
        auth: {
          // The sign-in link carries the session in the address, so it works even when the
          // email app opens it in a different browser than the one that asked for it.
          flowType: "implicit",
          detectSessionInUrl: true,
          persistSession: true,
          autoRefreshToken: true,
          storageKey: "chowkitty:auth",
        },
      })
    : null;

export const cloudReady = cloud !== null;

function need(): SupabaseClient {
  if (!cloud) throw new Error("Shared accounts aren't set up on this site yet.");
  return cloud;
}

interface DbError {
  code?: string;
  message?: string;
}

const OURS = new Set(["42501", "22023", "23505", "P0002", "28000"]);

function isOffline(e: DbError | null | undefined): boolean {
  const m = e?.message ?? "";
  return !e?.code && /fetch|network|load failed|timed? ?out/i.test(m);
}

/** One sentence a person can act on, for any error that reaches a screen. */
export function friendly(e: unknown): string {
  const err = e as DbError | null;
  if (isOffline(err)) return "Couldn't reach Chowkitty. Check your signal and try again.";
  if (err?.code && OURS.has(err.code) && err.message && !/^permission denied/i.test(err.message)) return err.message;
  if (err?.code === "42501") return "Only the treasurer can do that.";
  const m = err?.message ?? "";
  if ((err?.code as string) === "user_already_exists" || /already registered|already exists/i.test(m)) return "That email already has an account. Sign in instead.";
  if (/invalid login credentials|invalid_credentials/i.test(m) || err?.code === "invalid_credentials") return "That email and password don't match. Try again, or tap Forgot password.";
  if (/provider is not enabled|unsupported provider/i.test(m)) return "Google sign-in isn't switched on yet. Use your email and a password for now.";
  if (/email not confirmed/i.test(m)) return "Open the confirmation email we sent, then sign in.";
  if (/password/i.test(m) && /(at least|characters|weak|short)/i.test(m)) return `Use at least ${MIN_PASSWORD} characters for your password.`;
  if (/same.*password|different from the old/i.test(m)) return "That's already your password.";
  if (/rate limit|too many/i.test(m)) return "Too many tries. Wait a minute, then try again.";
  if (/expired|invalid/i.test(err?.message ?? "")) return "That code didn't work. Check it, or ask for a new email.";
  // Nothing above knew this one: worth an admin's look (admin dashboard, Recent errors).
  reportError(`${err?.code ? err.code + ": " : ""}${m || "unknown error"}`);
  return "Something went wrong. Try again.";
}

export function classify(e: unknown): SaveProblem {
  const err = e as DbError | null;
  if (isOffline(err)) return { kind: "offline" };
  if (err?.code === "40001") return { kind: "stale" };
  return { kind: "refused", message: friendly(e) };
}

// ------------------------------------------------------------------ sign-in

export async function getSession(): Promise<Session | null> {
  const { data } = await need().auth.getSession();
  return data.session;
}

export function onSessionChange(fn: (s: Session | null) => void): () => void {
  const { data } = need().auth.onAuthStateChange((_e, s) => fn(s));
  return () => data.subscription.unsubscribe();
}

/** Email a sign-in link (and code). A join token rides along so the link finishes joining. */
export async function sendSignIn(email: string, joinToken: string | null): Promise<void> {
  const back = new URL(location.origin + location.pathname);
  if (joinToken) back.searchParams.set("join", joinToken);
  const { error } = await need().auth.signInWithOtp({ email, options: { emailRedirectTo: back.toString(), shouldCreateUser: true } });
  if (error) throw error;
}

export async function verifyCode(email: string, code: string): Promise<void> {
  const { error } = await need().auth.verifyOtp({ email, token: code, type: "email" });
  if (error) throw error;
}

// Email and password (James, 2026-12-13: "the email thing is very annoying"). Sign-up gives a
// session straight away once Supabase's "Confirm email" is off; with it on, signedIn is false
// and the person has to open a confirmation email first.

export async function signUpWithPassword(email: string, password: string): Promise<{ signedIn: boolean }> {
  const { data, error } = await need().auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  // Supabase hides whether an address already has an account: no identities means it does.
  if (data.user && !data.session && (data.user.identities?.length ?? 0) === 0) {
    throw { code: "user_already_exists", message: "That email already has an account. Sign in instead." };
  }
  if (data.session) void report("sign_up", { detail: "password", token: data.session.access_token });
  return { signedIn: !!data.session };
}

export async function signInWithPassword(email: string, password: string): Promise<void> {
  const { data, error } = await need().auth.signInWithPassword({ email, password });
  if (error) {
    void report("sign_in_failed", { email, detail: error.code ?? error.message, token: null });
    throw error;
  }
  void report("sign_in", { detail: "password", token: data.session?.access_token ?? null });
}

/** Email a link that opens the app ready to set a new password. */
export async function sendPasswordReset(email: string): Promise<void> {
  const { error } = await need().auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
  void report("reset_asked", { email, token: null });
}

/** Set or change the signed-in person's password. */
export async function setPassword(password: string): Promise<void> {
  const { error } = await need().auth.updateUser({ password });
  if (error) throw error;
}

/** Called when the app was opened from a password reset email. */
export function onPasswordRecovery(fn: () => void): () => void {
  const { data } = need().auth.onAuthStateChange((e) => {
    if (e === "PASSWORD_RECOVERY") fn();
  });
  return () => data.subscription.unsubscribe();
}

export const MIN_PASSWORD = 8;

/** Off to Google and back. Any invite link waiting on this phone is kept and used on return. */
export async function signInWithGoogle(): Promise<void> {
  markGoogleStart();
  const { error } = await need().auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.origin + location.pathname } });
  if (error) throw error;
}

/** Sign out on this phone only, never every phone on the account. */
export async function signOut(): Promise<void> {
  // Counted while the session is still good, but never held up more than a moment.
  await Promise.race([report("sign_out"), new Promise((r) => setTimeout(r, 1500))]);
  await need().auth.signOut({ scope: "local" });
}

// ------------------------------------------------------------------ shifts

export interface MyShift {
  id: string;
  station: string;
  name: string;
}

export async function myShifts(): Promise<MyShift[]> {
  const { data, error } = await need().from("shifts").select("id, station, name").order("created_at");
  if (error) throw error;
  return data ?? [];
}

export async function loadShift(id: string): Promise<Saved> {
  const { data, error } = await need().from("shifts").select("doc, version").eq("id", id).single();
  if (error) throw error;
  return { doc: data.doc as Shift, version: data.version as number };
}

export async function saveShift(id: string, doc: Shift, version: number): Promise<number> {
  const { data, error } = await need().rpc("save_shift", { p_shift: id, p_doc: doc, p_version: version });
  if (error) throw error;
  return data as number;
}

export async function createShift(doc: Shift): Promise<string> {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { data, error } = await need().rpc("create_shift", { p_doc: doc, p_tz: tz });
  if (error) throw error;
  return data as string;
}

/** The stations and shifts a new kitty can be started for (James, 2026-12-13: a fixed list). */
export async function startOptions(department = "main"): Promise<{ stations: string[]; shifts: string[] }> {
  const { data, error } = await need().rpc("start_options", { p_department: department });
  if (error) throw error;
  const row = (data as { stations: string[]; shifts: string[] }[] | null)?.[0];
  return { stations: row?.stations ?? [], shifts: row?.shifts ?? [] };
}

/** The departments to pick from at first sign-in (Santa Rosa Fire first, 2026-12-13). */
export async function departmentOptions(): Promise<{ id: string; name: string }[]> {
  const { data, error } = await need().rpc("department_options");
  if (error) throw error;
  return (data as { id: string; name: string }[] | null) ?? [];
}

/** Who on this shift has joined, by their person on the crew list. */
export async function linkedMembers(shiftId: string): Promise<{ memberId: MemberId; userId: string }[]> {
  const { data, error } = await need().from("shift_members").select("member_id, user_id").eq("shift_id", shiftId);
  if (error) throw error;
  return (data ?? []).map((r) => ({ memberId: r.member_id as string, userId: r.user_id as string }));
}

/** Calls back whenever someone saves this shift. */
export function watchShift(id: string, fn: () => void): () => void {
  const c = need();
  const ch = c
    .channel("shift:" + id)
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "shifts", filter: `id=eq.${id}` }, () => fn())
    .subscribe();
  return () => {
    void c.removeChannel(ch);
  };
}

// ------------------------------------------------------------------ invites

export function inviteLink(token: string): string {
  return `${location.origin}${location.pathname}?join=${token}`;
}

export async function createInvite(shiftId: string, memberId: MemberId): Promise<string> {
  const { data, error } = await need().rpc("create_invite", { p_shift: shiftId, p_member: memberId });
  if (error) throw error;
  return inviteLink(data as string);
}

export interface InviteInfo {
  station: string;
  shiftName: string;
  memberName: string;
  status: "ok" | "used" | "expired";
}

export async function inviteInfo(token: string): Promise<InviteInfo | null> {
  const { data, error } = await need().rpc("invite_info", { p_token: token });
  if (error) throw error;
  const row = (data as { station: string; shift_name: string; member_name: string; status: InviteInfo["status"] }[] | null)?.[0];
  return row ? { station: row.station, shiftName: row.shift_name, memberName: row.member_name, status: row.status } : null;
}

export async function acceptInvite(token: string): Promise<string> {
  const { data, error } = await need().rpc("accept_invite", { p_token: token });
  if (error) throw error;
  return data as string;
}

export async function removeAccess(shiftId: string, memberId: MemberId): Promise<void> {
  const { error } = await need().rpc("remove_access", { p_shift: shiftId, p_member: memberId });
  if (error) throw error;
}

// ------------------------------------------------------------------ the department's people (0003)

export interface Person {
  id: string;
  name: string;
  /** Their home station and shift, like "Station 11 B Shift", to tell two Mikes apart. */
  home: string | null;
}

/** Firefighters in the department whose name starts with what's typed. Names only. */
export async function searchPeople(query: string): Promise<Person[]> {
  const { data, error } = await need().rpc("search_people", { p_query: query });
  if (error) throw error;
  return (data as Person[] | null) ?? [];
}

/** A general invite for someone who isn't in the department's list yet. */
export async function invitePerson(shiftId: string, name: string): Promise<{ link: string; personId: string }> {
  const { data, error } = await need().rpc("invite_person", { p_shift: shiftId, p_name: name });
  if (error) throw error;
  const row = (data as { token: string; person_id: string }[] | null)?.[0];
  if (!row) throw new Error("No invite came back.");
  return { link: inviteLink(row.token), personId: row.person_id };
}

export interface PersonInviteInfo {
  personName: string;
  fromShift: string | null;
  status: "ok" | "used" | "expired";
}

export async function personInviteInfo(token: string): Promise<PersonInviteInfo | null> {
  const { data, error } = await need().rpc("person_invite_info", { p_token: token });
  if (error) throw error;
  const row = (data as { person_name: string; from_shift: string | null; status: PersonInviteInfo["status"] }[] | null)?.[0];
  return row ? { personName: row.person_name, fromShift: row.from_shift, status: row.status } : null;
}

export async function acceptPersonInvite(token: string): Promise<void> {
  const { error } = await need().rpc("accept_person_invite", { p_token: token });
  if (error) throw error;
}

/** Send a link with the phone's share sheet, or copy it. Says what happened, or throws a sentence. */
export async function shareLink(link: string, text: string): Promise<"shared" | "copied"> {
  if (navigator.share) {
    try {
      await navigator.share({ title: "Chowkitty", text: `${text} ${link}` });
      return "shared";
    } catch {
      // Closed the share sheet: copy instead.
    }
  }
  try {
    await navigator.clipboard.writeText(link);
    return "copied";
  } catch {
    throw new Error("Couldn't copy. Press and hold the link to copy it.");
  }
}

// ------------------------------------------------------------------ joining and leaving (0005)

/** Stations and shifts in the department that already have a kitty, as "Station 5|A Shift". */
export async function kittiesIn(department: string): Promise<Set<string>> {
  const { data, error } = await need().rpc("kitties_in", { p_department: department });
  if (error) throw error;
  return new Set(((data as { station: string; shift: string }[] | null) ?? []).map((k) => `${k.station}|${k.shift}`));
}

/** Join a shift's kitty as crew, no invite needed (James, 2026-12-13). */
export async function joinShift(department: string, station: string, shift: string, name: string): Promise<string> {
  const { data, error } = await need().rpc("join_shift", { p_department: department, p_station: station, p_shift: shift, p_name: name });
  if (error) throw error;
  return data as string;
}

/** Leave a shift (moving to another one). The main treasurer hands the job over first. */
export async function leaveShift(shiftId: string): Promise<void> {
  const { error } = await need().rpc("leave_shift", { p_shift: shiftId });
  if (error) throw error;
}
