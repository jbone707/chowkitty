import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import * as api from "../lib/cloud";
import { blankShift } from "../lib/blank";
import { useAccount } from "../lib/account";
import { usePageTitle } from "../lib/route";
import { HungryCat } from "../components/HungryCat";
import { LegalLinks } from "../components/LegalLinks";

// Signing in with no password (shared crew accounts, 2026-12-13): type your email, tap the
// link in the email. Signed-out people never see the app's header or tabs.

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <header className="top">
        <span className="brand">
          <img src="./logo.svg" alt="" />
          Chowkitty
        </span>
      </header>
      <main className="stack-lg">{children}</main>
      <footer className="legal-foot">
        <LegalLinks />
      </footer>
    </div>
  );
}

export function Loading() {
  usePageTitle("Opening");
  return (
    <Frame>
      <div role="status" className="lede">Opening your shift...</div>
    </Frame>
  );
}

export function Joining() {
  usePageTitle("Joining");
  return (
    <Frame>
      <div role="status" className="lede">Getting your shift ready...</div>
    </Frame>
  );
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Mode = "signin" | "create" | "forgot";

export function SignIn({ join }: { join: string | null }) {
  const { trySample } = useAccount();
  // Someone opening an invite is almost always new: start them on Create account.
  const [mode, setMode] = useState<Mode>(join ? "create" : "signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  // A link from an old email that ran out or was already used comes back with the reason after the #.
  const [err, setErr] = useState(() =>
    /(^|[#&])error=/.test(location.hash) ? "That email link didn't work. It may have run out or been used already." : "",
  );
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<api.InviteInfo | null>(null);
  const [general, setGeneral] = useState<api.PersonInviteInfo | null>(null);
  usePageTitle(mode === "create" ? "Create Account" : mode === "forgot" ? "Reset Password" : "Sign In");

  useEffect(() => {
    if (!join) return;
    api.inviteInfo(join)
      .then(async (i) => {
        setInvite(i);
        // Not a shift invite: maybe a general invite to Chowkitty.
        if (!i) setGeneral(await api.personInviteInfo(join));
      })
      .catch(() => setInvite(null));
  }, [join]);

  function go(m: Mode) {
    setMode(m);
    setErr("");
    setNote("");
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const to = email.trim();
    if (!EMAIL.test(to)) return setErr("Enter your email, like name@gmail.com.");
    if (mode !== "forgot" && password.length < api.MIN_PASSWORD) {
      return setErr(mode === "create" ? `Pick a password with at least ${api.MIN_PASSWORD} characters.` : "Enter your password.");
    }
    setErr("");
    setNote("");
    setBusy(true);
    try {
      if (mode === "signin") await api.signInWithPassword(to, password);
      else if (mode === "create") {
        const { signedIn } = await api.signUpWithPassword(to, password);
        if (!signedIn) setNote(`Almost there: open the email we sent to ${to} to confirm it, then sign in here.`);
      } else {
        await api.sendPasswordReset(to);
        setNote(`If ${to} has an account, a link to set a new password is on its way. Open it on this phone.`);
      }
    } catch (x) {
      setErr(api.friendly(x));
    } finally {
      setBusy(false);
    }
  }

  const joinWord = mode === "signin" ? "Sign in" : "Create an account";
  const inviteLine = invite && invite.status === "ok"
    ? `You're invited to join ${invite.station} ${invite.shiftName} as ${invite.memberName}. ${joinWord} to join.`
    : invite?.status === "used" ? "That invite link was already used. Sign in if it was you, or ask your treasurer for a new one."
    : invite?.status === "expired" ? "That invite link ran out. Ask your treasurer for a new one."
    : general?.status === "ok" ? `Hi ${general.personName.split(" ")[0]}. ${general.fromShift ?? "A treasurer"} invited you to Chowkitty, the meal kitty app. ${joinWord} to join.`
    : general?.status === "used" ? "That invite link was already used. Sign in if it was you."
    : general?.status === "expired" ? "That invite link ran out. Ask for a new one."
    : null;

  const title = mode === "create" ? "Create Account" : mode === "forgot" ? "Reset Password" : "Sign In";
  const lede = mode === "forgot"
    ? "Enter your email and we'll send a link to set a new password."
    : inviteLine ?? (mode === "create" ? "One account for your shift's meal kitty, on every phone on the crew." : "Your shift's meal kitty, on every phone on the crew.");

  return (
    <Frame>
      <HungryCat />
      <div>
        <h1>{title}</h1>
        <p className="lede">{lede}</p>
      </div>
      {mode !== "forgot" && (
        <>
          <button type="button" className="btn google" disabled={busy} onClick={() => {
              setBusy(true);
              setErr("");
              api.signInWithGoogle().catch((x) => { setErr(api.friendly(x)); setBusy(false); });
            }}>
            <GoogleG /> Continue with Google
          </button>
          <div className="or" aria-hidden="true"><span>or</span></div>
        </>
      )}
      <form className="stack" onSubmit={submit} noValidate style={{ gap: 12 }}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" inputMode="email" autoComplete={mode === "create" ? "email" : "username"}
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        {mode !== "forgot" && (
          <div className="field">
            <label htmlFor="password">Password{mode === "create" && <span className="hint"> at least {api.MIN_PASSWORD} characters</span>}</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="password" className="input" type={show ? "text" : "password"} style={{ flex: 1 }}
                autoComplete={mode === "create" ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn ghost" style={{ flex: "none" }} aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
            </div>
          </div>
        )}
        {err && <div className="error" role="alert">{err}</div>}
        {note && <div className="card" role="status" style={{ padding: 12 }}>{note}</div>}
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "One moment..." : mode === "create" ? "Create account" : mode === "forgot" ? "Email me a reset link" : "Sign in"}
        </button>
        {mode === "create" && (
          <div className="small">
            By creating an account you agree to the <a href="/terms">Terms of Service</a> and <a href="/privacy">Privacy Policy</a>.
          </div>
        )}
      </form>
      <div className="stack" style={{ gap: 6 }}>
        {mode === "signin" && (
          <>
            <button type="button" className="link-btn" onClick={() => go("create")}>New here? Create an account</button>
            <button type="button" className="link-btn muted" onClick={() => go("forgot")}>Forgot password?</button>
          </>
        )}
        {mode !== "signin" && <button type="button" className="link-btn" onClick={() => go("signin")}>Already have an account? Sign in</button>}
      </div>
      {!join && mode === "signin" && (
        <div className="stack" style={{ gap: 4 }}>
          <div className="small">Just looking? Try a sample station with a made-up crew. Nothing is shared.</div>
          <button type="button" className="btn ghost" onClick={trySample}>Try the sample station</button>
        </div>
      )}
    </Frame>
  );
}

function GoogleG() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.4 5.7c4.3-4 6.9-9.9 6.9-17.2z" />
      <path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.3.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z" />
    </svg>
  );
}

/** Opened from a reset email (or changing it from Your account): pick a new password. */
export function NewPassword({ onDone, inFrame = true }: { onDone: () => void; inFrame?: boolean }) {
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  usePageTitle("Set a Password");

  async function save(e: FormEvent) {
    e.preventDefault();
    if (password.length < api.MIN_PASSWORD) return setErr(`Use at least ${api.MIN_PASSWORD} characters.`);
    setErr("");
    setBusy(true);
    try {
      await api.setPassword(password);
      onDone();
    } catch (x) {
      setErr(api.friendly(x));
      setBusy(false);
    }
  }

  const body = (
    <>
      <div>
        <h1>Set a Password</h1>
        <p className="lede">From now on, sign in with your email and this password.</p>
      </div>
      <form className="stack" onSubmit={save} noValidate style={{ gap: 12 }}>
        <div className="field">
          <label htmlFor="new-password">New password <span className="hint">at least {api.MIN_PASSWORD} characters</span></label>
          <div style={{ display: "flex", gap: 8 }}>
            <input id="new-password" className="input" type={show ? "text" : "password"} style={{ flex: 1 }} autoComplete="new-password"
              value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="btn ghost" style={{ flex: "none" }} aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          </div>
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving..." : "Save password"}</button>
      </form>
    </>
  );
  return inFrame ? <Frame>{body}</Frame> : <div className="stack-lg">{body}</div>;
}

/** Signed in but on no shift yet: find your shift and join it, or start its kitty. */
export function StartShift({ problem, welcome = false, onCreated }: { problem: string; welcome?: boolean; onCreated: (id: string) => void }) {
  const { email, signOut, trySample } = useAccount();
  usePageTitle("Find Your Shift");
  return (
    <Frame>
      <div>
        <h1>Find Your Shift</h1>
        <p className="lede">Pick where you work. If your shift already has a kitty you join it; if not, you start it.</p>
      </div>
      {problem && <div className="error" role="alert">{problem}</div>}
      {welcome && (
        <div className="card" style={{ padding: 16 }} role="status">You're signed up. Now pick your station and shift.</div>
      )}
      <ShiftPicker onDone={onCreated} />
      <div className="stack" style={{ gap: 4 }}>
        <div className="small">Signed in as {email}.</div>
        <button type="button" className="btn ghost" onClick={trySample}>Try the sample station</button>
        <button type="button" className="link-btn" onClick={() => void signOut()}>Sign out</button>
      </div>
    </Frame>
  );
}

/**
 * Department, station, shift and your name (James, 2026-12-13: no invite needed; people join
 * the shift they pick, and can move to another station or shift later). Joins the kitty if
 * there is one, or starts it with you as treasurer.
 */
export function ShiftPicker({ onDone, skip = [] }: { onDone: (id: string) => void; skip?: string[] }) {
  const [depts, setDepts] = useState<{ id: string; name: string }[] | null>(null);
  const [dept, setDept] = useState("");
  const [station, setStation] = useState("");
  const [name, setName] = useState("");
  const [me, setMe] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Picked from the department's list, never typed (James, 2026-12-13), so a department recap
  // later lines up. The database holds the list and refuses anything else.
  const [options, setOptions] = useState<{ stations: string[]; shifts: string[] } | null>(null);
  const [taken, setTaken] = useState<Set<string>>(new Set());

  useEffect(() => {
    api.departmentOptions()
      .then((d) => {
        setDepts(d);
        if (d.length === 1) setDept(d[0].id);
      })
      .catch((x) => setErr(api.friendly(x)));
  }, []);

  useEffect(() => {
    setOptions(null);
    setStation("");
    setName("");
    if (!dept) return;
    api.startOptions(dept).then(setOptions).catch((x) => setErr(api.friendly(x)));
    api.kittiesIn(dept).then(setTaken).catch(() => setTaken(new Set()));
  }, [dept]);

  const exists = !!station && !!name && taken.has(`${station}|${name}`);
  const already = skip.includes(`${station}|${name}`);

  async function go(e: FormEvent) {
    e.preventDefault();
    if (!dept) return setErr("Pick your department.");
    if (!station) return setErr("Pick your station.");
    if (!name) return setErr("Pick your shift.");
    if (!me.trim()) return setErr("Enter your name the way the crew knows it, like Mike R.");
    if (already) return setErr(`You're already on ${station} ${name}.`);
    setErr("");
    setBusy(true);
    try {
      if (exists) onDone(await api.joinShift(dept, station, name, me.trim()));
      else onDone(await api.createShift(blankShift(station, name, me, undefined, dept)));
    } catch (x) {
      // Someone else started it a moment ago: join it instead.
      if ((x as { code?: string }).code === "23505") {
        try {
          onDone(await api.joinShift(dept, station, name, me.trim()));
          return;
        } catch (y) {
          setErr(api.friendly(y));
        }
      } else setErr(api.friendly(x));
      setBusy(false);
    }
  }

  return (
    <form className="card form-card" onSubmit={go} noValidate>
      <div className="field">
        <label htmlFor="dept">Department</label>
        <select id="dept" className="input" value={dept} onChange={(e) => setDept(e.target.value)} disabled={!depts}>
          <option value="">{depts ? "Pick your department" : "Loading..."}</option>
          {depts?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      </div>
      <div className="field">
        <label htmlFor="st">Station</label>
        <select id="st" className="input" value={station} onChange={(e) => setStation(e.target.value)} disabled={!options}>
          <option value="">{options ? "Pick your station" : dept ? "Loading..." : "Pick your department first"}</option>
          {options?.stations.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Shift</legend>
        <div className="seg">
          {options?.shifts.map((s) => (
            <button key={s} type="button" aria-pressed={name === s} onClick={() => setName(s)}>{s}</button>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="me">Your name</label>
        <input id="me" className="input" value={me} onChange={(e) => setMe(e.target.value)} autoComplete="name" />
      </div>
      {station && name && !already && (
        <div className="small">
          {exists
            ? `${station} ${name} already has a kitty. You'll join its crew.`
            : `${station} ${name} has no kitty yet. You'll start it and be its treasurer until you hand the job to someone (Settings, then Crew).`}
        </div>
      )}
      {err && <div className="error" role="alert">{err}</div>}
      <button type="submit" className="btn primary" disabled={busy}>
        {busy ? "One moment..." : station && name ? (exists ? `Join ${station} ${name}` : `Start ${station} ${name}`) : "Continue"}
      </button>
    </form>
  );
}
