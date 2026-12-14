import { useEffect, useRef, useState } from "react";
import { call, formatWhen, plural, say, signsInWith } from "./api";

// People: everyone with a sign-in, and a way to get someone back in (2026-12-14, James: "somewhere
// to manually reset people's passwords"). Names, emails and shifts only; nothing from the books.

interface Person {
  id: string;
  email: string;
  name: string | null;
  provider: string;
  createdAt: string;
  lastSignIn: string | null;
  lastSeen: string | null;
  shifts: string[];
  failed7: number;
  isAdmin: boolean;
}

export function People({ initialSearch }: { initialSearch: string }) {
  const [search, setSearch] = useState(initialSearch);
  const [people, setPeople] = useState<Person[] | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const n = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const out = await call<{ people: Person[] }>("people", { search });
        if (n === seq.current) {
          setPeople(out.people);
          setErr("");
        }
      } catch (e) {
        if (n === seq.current) setErr(say(e));
      }
    }, search ? 250 : 0);
    return () => clearTimeout(t);
  }, [search]);

  return (
    <div className="stack-lg">
      <div>
        <h1>People</h1>
        <p className="lede">Everyone with a Chowkitty sign-in, most recent sign-in first. Tap someone to reset their password.</p>
      </div>
      <div className="field">
        <label htmlFor="p-search">Search by name or email</label>
        <input id="p-search" className="input" type="search" autoComplete="off" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      {!people ? (
        <p role="status" className="lede">Loading people...</p>
      ) : people.length === 0 ? (
        <p className="small">Nobody matches "{search}".</p>
      ) : (
        <>
          <p className="small">{plural(people.length, "person", "people")}{people.length === 200 ? " (the first 200; search to narrow it down)" : ""}</p>
          <ul className="list people">
            {people.map((p) => (
              <li key={p.id}>
                <button type="button" className="person-row" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
                  <span className="who">
                    <span className="title">{p.name ?? (p.isAdmin ? "Admin account" : "No name yet")}{p.isAdmin && <span className="tag">Admin</span>}</span>
                    <span className="small">{p.email}</span>
                  </span>
                  <span className="meta small">
                    {p.failed7 > 0 && <span className="tag warn">{plural(p.failed7, "failed sign-in")}</span>}
                    Last sign-in {formatWhen(p.lastSignIn)}
                  </span>
                </button>
                {open === p.id && <PersonDetail p={p} />}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function PersonDetail({ p }: { p: Person }) {
  const [confirm, setConfirm] = useState<"email" | "temp" | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ text: string; password?: string } | null>(null);
  const [err, setErr] = useState("");

  const run = async (kind: "email" | "temp") => {
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      if (kind === "email") {
        const out = await call<{ sent: string }>("resetEmail", { userId: p.id });
        setDone({ text: `Reset link sent to ${out.sent}. It works for one hour. (Ref ${out.ref})` });
      } else {
        const out = await call<{ password: string; email: string }>("tempPassword", { userId: p.id });
        setDone({ text: `New password for ${out.email}. Read it to them, then have them change it in Your account. It won't be shown again. (Ref ${out.ref})`, password: out.password });
      }
      setConfirm(null);
    } catch (e) {
      setErr(say(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="person-detail stack">
      <dl className="facts">
        <div><dt>Shifts</dt><dd>{p.shifts.length ? p.shifts.join("; ") : "Not on a shift yet"}</dd></div>
        <div><dt>Signs in with</dt><dd>{signsInWith(p.provider)}</dd></div>
        <div><dt>Account made</dt><dd>{formatWhen(p.createdAt)}</dd></div>
        <div><dt>Last had the app open</dt><dd>{formatWhen(p.lastSeen)}</dd></div>
      </dl>
      {p.isAdmin ? (
        <p className="small">Admin accounts can't be reset from here. Use Forgot password on the admin sign-in.</p>
      ) : (
        <>
          {p.provider === "google" && <p className="small">They usually sign in with Google. Continue with Google still works; a password lets them sign in with their email too.</p>}
          {done ? (
            <div className="card done-card" role="status">
              <div>{done.text}</div>
              {done.password && <code className="secret big">{done.password}</code>}
            </div>
          ) : confirm ? (
            <div className="card confirm-card" role="group" aria-label="Confirm">
              <div>
                {confirm === "email"
                  ? `Email a reset link to ${p.email}? Their current password keeps working until they set a new one.`
                  : `Set a temporary password for ${p.email}? Their current password stops working right away.`}
              </div>
              <div className="row-btns">
                <button type="button" className="btn primary" disabled={busy} onClick={() => run(confirm)}>
                  {busy ? "One moment..." : confirm === "email" ? "Send reset link" : "Set temporary password"}
                </button>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="row-btns">
              <button type="button" className="btn" onClick={() => setConfirm("email")}>Email a reset link</button>
              <button type="button" className="btn ghost" onClick={() => setConfirm("temp")}>Set a temporary password</button>
            </div>
          )}
          {err && <div className="error" role="alert">{err}</div>}
        </>
      )}
    </div>
  );
}
