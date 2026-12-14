import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { AdminError, call, say, sb } from "./api";
import { Usage } from "./Usage";
import { People } from "./People";
import { Departments } from "./Departments";
import { Activity } from "./Activity";

// The admin dashboard (2026-12-14, James and Gary). Its own sign-in: email and password, then a
// code from an authenticator app every time (set up on the first sign-in). No Google, no sign-up:
// admin accounts are made in Supabase and put on the admin list in the SQL editor.

type Stage =
  | { at: "loading" }
  | { at: "signin"; note?: string }
  | { at: "forgot" }
  | { at: "enroll" }
  | { at: "verify" }
  | { at: "newPassword"; name?: string }
  | { at: "ready"; name: string; note?: string };

type Tab = "usage" | "people" | "departments" | "activity";
const TABS: { id: Tab; label: string }[] = [
  { id: "usage", label: "Usage" },
  { id: "people", label: "People" },
  { id: "departments", label: "Departments" },
  { id: "activity", label: "Activity" },
];

function useTitle(title: string) {
  useEffect(() => {
    document.title = title + " · Chowkitty Admin";
  }, [title]);
}

export function AdminApp() {
  const [stage, setStage] = useState<Stage>({ at: "loading" });
  const recovering = useRef(false);

  const decide = useCallback(async () => {
    if (!sb) return setStage({ at: "signin", note: "The admin dashboard isn't set up on this site yet." });
    const { data } = await sb.auth.getSession();
    if (!data.session) return setStage({ at: "signin" });
    try {
      const me = await call<{ name: string }>("whoami");
      setStage(recovering.current ? { at: "newPassword" } : { at: "ready", name: me.name });
    } catch (e) {
      if (e instanceof AdminError && e.status === 403 && /authenticator/.test(e.message)) {
        const { data: f } = await sb.auth.mfa.listFactors();
        setStage((f?.totp ?? []).some((x) => x.status === "verified") ? { at: "verify" } : { at: "enroll" });
        return;
      }
      await sb.auth.signOut({ scope: "local" });
      setStage({ at: "signin", note: say(e) });
    }
  }, []);

  useEffect(() => {
    if (!sb) {
      setStage({ at: "signin", note: "The admin dashboard isn't set up on this site yet." });
      return;
    }
    const { data } = sb.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") recovering.current = true;
      if (event === "SIGNED_OUT") setStage({ at: "signin" });
    });
    void decide();
    return () => data.subscription.unsubscribe();
  }, [decide]);

  const signOut = async () => {
    await sb?.auth.signOut({ scope: "local" });
    setStage({ at: "signin" });
  };

  switch (stage.at) {
    case "loading":
      return <Frame><p role="status" className="lede">Opening...</p></Frame>;
    case "signin":
      return <SignIn note={stage.note} onDone={decide} onForgot={() => setStage({ at: "forgot" })} />;
    case "forgot":
      return <Forgot onBack={() => setStage({ at: "signin" })} />;
    case "enroll":
      return <Enroll onDone={decide} onCancel={signOut} />;
    case "verify":
      return <Verify onDone={decide} onCancel={signOut} />;
    case "newPassword":
      return stage.name ? (
        <NewPassword onDone={() => setStage({ at: "ready", name: stage.name!, note: "Password changed." })} onCancel={() => setStage({ at: "ready", name: stage.name! })} />
      ) : (
        <NewPassword onDone={() => { recovering.current = false; void decide(); }} />
      );
    case "ready":
      return <Dashboard name={stage.name} note={stage.note} onSignOut={signOut} onChangePassword={() => setStage({ at: "newPassword", name: stage.name })} />;
  }
}

function Frame({ children, wide, right }: { children: ReactNode; wide?: boolean; right?: ReactNode }) {
  return (
    <div className={wide ? "admin wide" : "admin"}>
      <header className="admin-top">
        <span className="brand">
          <img src="/logo.svg" alt="" />
          Chowkitty <span className="admin-badge">Admin</span>
        </span>
        {right}
      </header>
      <main className="stack-lg">{children}</main>
    </div>
  );
}

function SignIn({ note, onDone, onForgot }: { note?: string; onDone: () => Promise<void>; onForgot: () => void }) {
  useTitle("Sign In");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(note ?? "");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sb) return;
    if (!email.trim() || !password) return setErr("Enter your admin email and password.");
    setBusy(true);
    setErr("");
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
    if (error) {
      setErr(say(error));
      setBusy(false);
      return;
    }
    await onDone();
  };
  return (
    <Frame>
      <div>
        <h1>Admin Sign In</h1>
        <p className="lede">For Chowkitty admins only. This is a separate account from the one you use in the app.</p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="a-email">Admin email</label>
          <input id="a-email" className="input" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="a-password">Password</label>
          <div className="pw">
            <input id="a-password" className="input" type={show ? "text" : "password"} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="pw-toggle" aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          </div>
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Signing in..." : "Sign in"}</button>
      </form>
      <button type="button" className="link-btn muted" style={{ alignSelf: "flex-start" }} onClick={onForgot}>Forgot password?</button>
    </Frame>
  );
}

function Forgot({ onBack }: { onBack: () => void }) {
  useTitle("Reset Your Password");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sb) return;
    if (!email.includes("@")) return setErr("Enter your admin email.");
    setBusy(true);
    setErr("");
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + "/admin" });
    setBusy(false);
    if (error) return setErr(say(error));
    setSent(email.trim());
  };
  return (
    <Frame>
      <h1>Reset Your Password</h1>
      {sent ? (
        <div className="card" role="status">
          If {sent} is an admin account, a reset link is on its way. Open it on this computer. You'll still need your authenticator code. No email after a few minutes? Check spam, then try again in an hour.
        </div>
      ) : (
        <form className="stack" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="f-email">Admin email</label>
            <input id="f-email" className="input" type="email" autoComplete="username" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {err && <div className="error" role="alert">{err}</div>}
          <button type="submit" className="btn primary" disabled={busy}>{busy ? "Sending..." : "Email me a reset link"}</button>
        </form>
      )}
      <button type="button" className="link-btn" style={{ alignSelf: "flex-start" }} onClick={onBack}>Back to sign in</button>
    </Frame>
  );
}

function CodeField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="field">
      <label htmlFor="code">6-digit code</label>
      <input id="code" className="input code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6}
        value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />
    </div>
  );
}

function Enroll({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  useTitle("Set Up 2FA");
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !sb) return;
    started.current = true;
    (async () => {
      // A setup that was started and never finished is cleared first.
      const { data: f } = await sb.auth.mfa.listFactors();
      for (const old of f?.all ?? []) if (old.status === "unverified") await sb.auth.mfa.unenroll({ factorId: old.id });
      const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "Chowkitty admin" });
      if (error || !data) return setErr(say(error));
      setFactor({ id: data.id, qr: qrSrc(data.totp.qr_code), secret: data.totp.secret });
    })();
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sb || !factor) return;
    if (code.length !== 6) return setErr("Enter the 6-digit code from your authenticator app.");
    setBusy(true);
    setErr("");
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) {
      setErr(say(error));
      setBusy(false);
      return;
    }
    await onDone();
  };
  return (
    <Frame>
      <div>
        <h1>Set Up 2FA</h1>
        <p className="lede">Admins sign in with a password and a code from an authenticator app (Google Authenticator, 1Password, Authy). You only set this up once.</p>
      </div>
      <ol className="steps">
        <li>Open your authenticator app and add an account by scanning this code.</li>
        <li>Type the 6-digit code it shows.</li>
      </ol>
      {factor ? (
        <div className="qr-card card">
          <img src={factor.qr} alt="QR code to scan with your authenticator app" width={180} height={180} />
          <div className="small">Can't scan? Type this key into the app instead:</div>
          <code className="secret">{factor.secret}</code>
        </div>
      ) : (
        !err && <p role="status" className="lede">Getting your code ready...</p>
      )}
      <form className="stack" onSubmit={submit} noValidate>
        <CodeField value={code} onChange={setCode} />
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy || !factor}>{busy ? "Checking..." : "Turn on 2FA"}</button>
      </form>
      <button type="button" className="link-btn muted" style={{ alignSelf: "flex-start" }} onClick={onCancel}>Sign out</button>
    </Frame>
  );
}

/** Supabase sends the QR code as raw SVG after "data:image/svg+xml;utf-8,"; make it a URL every browser reads. */
function qrSrc(qr: string): string {
  const m = /^data:image\/svg\+xml;utf-8,(<[\s\S]*)$/.exec(qr);
  return m ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(m[1]) : qr;
}

function Verify({ onDone, onCancel }: { onDone: () => Promise<void>; onCancel: () => void }) {
  useTitle("Enter Your Code");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sb) return;
    if (code.length !== 6) return setErr("Enter the 6-digit code from your authenticator app.");
    setBusy(true);
    setErr("");
    const { data: f } = await sb.auth.mfa.listFactors();
    const factor = (f?.totp ?? []).find((x) => x.status === "verified");
    if (!factor) {
      setBusy(false);
      return setErr("2FA isn't set up on this account. Sign out and sign in again.");
    }
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
    if (error) {
      setErr(say(error));
      setBusy(false);
      return;
    }
    await onDone();
  };
  return (
    <Frame>
      <div>
        <h1>Enter Your Code</h1>
        <p className="lede">Open your authenticator app and type the 6-digit code for Chowkitty admin.</p>
      </div>
      <form className="stack" onSubmit={submit} noValidate>
        <CodeField value={code} onChange={setCode} />
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Checking..." : "Continue"}</button>
      </form>
      <p className="small">Lost your phone? Ask the other admin to remove your 2FA in Supabase, then set it up again.</p>
      <button type="button" className="link-btn muted" style={{ alignSelf: "flex-start" }} onClick={onCancel}>Sign out</button>
    </Frame>
  );
}

function NewPassword({ onDone, onCancel }: { onDone: () => void; onCancel?: () => void }) {
  useTitle(onCancel ? "Change Your Password" : "Set a New Password");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !sb) return;
    if (password.length < 12) return setErr("Use at least 12 characters for an admin password.");
    setBusy(true);
    setErr("");
    const { error } = await sb.auth.updateUser({ password });
    setBusy(false);
    if (error) return setErr(say(error));
    onDone();
  };
  return (
    <Frame>
      <h1>{onCancel ? "Change Your Password" : "Set a New Password"}</h1>
      <form className="stack" onSubmit={submit} noValidate>
        <div className="field">
          <label htmlFor="n-password">New password <span className="hint">at least 12 characters</span></label>
          <div className="pw">
            <input id="n-password" className="input" type={show ? "text" : "password"} autoComplete="new-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            <button type="button" className="pw-toggle" aria-pressed={show} onClick={() => setShow(!show)}>{show ? "Hide" : "Show"}</button>
          </div>
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving..." : "Save password"}</button>
      </form>
      {onCancel && <button type="button" className="link-btn muted" style={{ alignSelf: "flex-start" }} onClick={onCancel}>Cancel</button>}
    </Frame>
  );
}

function Dashboard({ name, note, onSignOut, onChangePassword }: { name: string; note?: string; onSignOut: () => void; onChangePassword: () => void }) {
  const [tab, setTab] = useState<Tab>(() => (TABS.find((t) => "#" + t.id === location.hash)?.id ?? "usage"));
  const [peopleSearch, setPeopleSearch] = useState("");
  useTitle(TABS.find((t) => t.id === tab)!.label);
  useEffect(() => {
    const on = () => setTab(TABS.find((t) => "#" + t.id === location.hash)?.id ?? "usage");
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const findPerson = (email: string) => {
    setPeopleSearch(email);
    location.hash = "people";
  };
  return (
    <Frame wide right={
      <div className="admin-me">
        <span className="small">Signed in as {name}</span>
        <button type="button" className="btn ghost" onClick={onChangePassword}>Change password</button>
        <button type="button" className="btn ghost" onClick={onSignOut}>Sign out</button>
      </div>
    }>
      {note && <div className="card done-card" role="status">{note}</div>}
      <nav className="admin-tabs" aria-label="Admin">
        {TABS.map((t) => (
          <a key={t.id} href={"#" + t.id} aria-current={tab === t.id ? "page" : undefined}>{t.label}</a>
        ))}
      </nav>
      {tab === "usage" && <Usage onFindPerson={findPerson} />}
      {tab === "people" && <People initialSearch={peopleSearch} />}
      {tab === "departments" && <Departments />}
      {tab === "activity" && <Activity />}
    </Frame>
  );
}
