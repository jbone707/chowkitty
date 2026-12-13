import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import * as api from "../lib/cloud";
import { blankShift } from "../lib/blank";
import { useAccount } from "../lib/account";
import { usePageTitle } from "../lib/route";
import { HungryCat } from "../components/HungryCat";
import { More } from "../components/More";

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
const WAIT = 60;

export function SignIn({ join }: { join: string | null }) {
  const { trySample } = useAccount();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  // A sign-in link that ran out or was already used comes back with the reason after the #.
  const [err, setErr] = useState(() =>
    /(^|[#&])error=/.test(location.hash) ? "That sign-in link didn't work. It may have run out or been used already. Ask for a new one below." : "",
  );
  const [busy, setBusy] = useState(false);
  const [invite, setInvite] = useState<api.InviteInfo | null>(null);
  const [left, setLeft] = useState(0);
  const [code, setCode] = useState("");
  usePageTitle(sentTo ? "Check Your Email" : "Sign In");

  const [general, setGeneral] = useState<api.PersonInviteInfo | null>(null);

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

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    const to = (sentTo ?? email).trim();
    if (!EMAIL.test(to)) return setErr("Enter your email, like name@gmail.com.");
    setErr("");
    setBusy(true);
    try {
      await api.sendSignIn(to, join);
      setSentTo(to);
      setLeft(WAIT);
    } catch (x) {
      setErr(api.friendly(x));
    } finally {
      setBusy(false);
    }
  }

  async function useCode(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{6,10}$/.test(code.trim())) return setErr("Type the number from the email.");
    setErr("");
    setBusy(true);
    try {
      await api.verifyCode(sentTo!, code.trim());
    } catch (x) {
      setErr(api.friendly(x));
      setBusy(false);
    }
  }

  const inviteLine = invite && invite.status === "ok"
    ? `You're invited to join ${invite.station} ${invite.shiftName} as ${invite.memberName}.`
    : invite?.status === "used" ? "That invite link was already used. Sign in if it was you, or ask your treasurer for a new one."
    : invite?.status === "expired" ? "That invite link ran out. Ask your treasurer for a new one."
    : general?.status === "ok" ? `Hi ${general.personName.split(" ")[0]}. ${general.fromShift ?? "A treasurer"} invited you to Chowkitty, the meal kitty app. Sign in with your email to join.`
    : general?.status === "used" ? "That invite link was already used. Sign in if it was you."
    : general?.status === "expired" ? "That invite link ran out. Ask for a new one."
    : null;

  if (sentTo) {
    return (
      <Frame>
        <div>
          <h1>Check Your Email</h1>
          <p className="lede">We sent a sign-in link to <strong>{sentTo}</strong>. Open it on this phone and you're in. No password needed.</p>
        </div>
        <div className="stack" style={{ gap: 8 }}>
          <button type="button" className="btn ghost" disabled={left > 0 || busy} onClick={() => void send()}>
            {left > 0 ? `Send it again in ${left}s` : busy ? "Sending..." : "Send it again"}
          </button>
          <button type="button" className="link-btn" onClick={() => { setSentTo(null); setCode(""); setErr(""); }}>Use a different email</button>
        </div>
        <More label="The email has a number instead">
          <form className="card form-card" onSubmit={useCode} noValidate>
            <div className="field">
              <label htmlFor="code">Number from the email</label>
              <input id="code" className="input num" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <button type="submit" className="btn" disabled={busy}>{busy ? "Checking..." : "Sign in"}</button>
          </form>
        </More>
        {err && <div className="error" role="alert">{err}</div>}
      </Frame>
    );
  }

  return (
    <Frame>
      <HungryCat />
      <div>
        <h1>Sign In</h1>
        <p className="lede">{inviteLine ?? "Your shift's meal kitty, on every phone on the crew."}</p>
      </div>
      <form className="stack" onSubmit={send} noValidate style={{ gap: 12 }}>
        <div className="field">
          <label htmlFor="email">Email</label>
          <input id="email" className="input" type="email" inputMode="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
        </div>
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Sending..." : "Email me a sign-in link"}</button>
      </form>
      {!join && (
        <div className="stack" style={{ gap: 4 }}>
          <div className="small">Just looking? Try a sample station with a made-up crew. Nothing is shared.</div>
          <button type="button" className="btn ghost" onClick={trySample}>Try the sample station</button>
        </div>
      )}
    </Frame>
  );
}

/** Signed in but on no shift yet: start one as its treasurer. */
export function StartShift({ problem, welcome = false, onCreated }: { problem: string; welcome?: boolean; onCreated: (id: string) => void }) {
  const { email, signOut, trySample } = useAccount();
  const [station, setStation] = useState("");
  const [name, setName] = useState("");
  const [me, setMe] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Picked from the department's list, never typed (James, 2026-12-13), so a department recap
  // later lines up. The database holds the list and refuses anything else.
  const [options, setOptions] = useState<{ stations: string[]; shifts: string[] } | null>(null);
  usePageTitle("Start Your Shift");

  useEffect(() => {
    api.startOptions().then(setOptions).catch((x) => setErr(api.friendly(x)));
  }, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (!station) return setErr("Pick your station.");
    if (!name) return setErr("Pick your shift.");
    if (!me.trim()) return setErr("Enter your name the way the crew knows it, like Mike R.");
    setErr("");
    setBusy(true);
    try {
      onCreated(await api.createShift(blankShift(station, name, me)));
    } catch (x) {
      setErr(api.friendly(x));
      setBusy(false);
    }
  }

  return (
    <Frame>
      <div>
        <h1>Start Your Shift</h1>
        <p className="lede">You'll be the treasurer. Then add your crew and send each of them an invite link.</p>
      </div>
      {problem && <div className="error" role="alert">{problem}</div>}
      {welcome && (
        <div className="card" style={{ padding: 16 }} role="status">
          You're signed up. Treasurers can find you by name now. When your own shift's treasurer sends you an invite link, open it to see your crew's books. Or, if you run your shift's kitty, start it below.
        </div>
      )}
      <div className="small">Got an invite link from your treasurer? Open it on this phone to join your crew instead.</div>
      <form className="card form-card" onSubmit={create} noValidate>
        <div className="field">
          <label htmlFor="st">Station</label>
          <select id="st" className="input" value={station} onChange={(e) => setStation(e.target.value)} disabled={!options}>
            <option value="">{options ? "Pick your station" : "Loading..."}</option>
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
        {err && <div className="error" role="alert">{err}</div>}
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Starting..." : "Start the shift"}</button>
      </form>
      <div className="stack" style={{ gap: 4 }}>
        <div className="small">Signed in as {email}.</div>
        <button type="button" className="btn ghost" onClick={trySample}>Try the sample station</button>
        <button type="button" className="link-btn" onClick={() => void signOut()}>Sign out</button>
      </div>
    </Frame>
  );
}
