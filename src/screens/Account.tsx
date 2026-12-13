import { useState } from "react";
import { useAccount } from "../lib/account";
import { NewPassword, ShiftPicker } from "./SignIn";
import { friendly } from "../lib/cloud";
import { usePageTitle } from "../lib/route";

// More > Your account (shared crew accounts, 2026-12-13): who's signed in, which shift,
// sign out, and the sample stations. On a sample station it's the way back to sign-in.
export function AccountScreen() {
  const a = useAccount();
  const [pw, setPw] = useState<"closed" | "open" | "saved">("closed");
  const [joining, setJoining] = useState(false);
  const [leaving, setLeaving] = useState<string | null>(null);
  const [leaveErr, setLeaveErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function leave(id: string) {
    setBusy(true);
    setLeaveErr("");
    try {
      await a.leave(id);
      setLeaving(null);
    } catch (e) {
      setLeaveErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }
  usePageTitle(a.sample ? "Sign In" : "Your Account");

  if (a.sample) {
    return (
      <div className="stack-lg">
        <div>
          <h1>Sign In to Your Shift</h1>
          <p className="lede">You're on a sample station with a made-up crew. Sign in to see your own shift, shared with your crew.</p>
        </div>
        <button type="button" className="btn primary" onClick={a.leaveSample}>Sign in</button>
      </div>
    );
  }

  return (
    <div className="stack-lg">
      <div>
        <h1>Your Account</h1>
        <p className="lede">Signed in as <strong>{a.email}</strong>.</p>
      </div>
      <section className="stack" style={{ gap: 8 }} aria-labelledby="your-shifts">
        <h2 id="your-shifts" className="eyebrow" style={{ margin: 0 }}>Your shifts</h2>
        <div className="list">
          {a.shifts.map((s) => (
            <div key={s.id}>
              <div className="row" style={{ padding: "6px 8px 6px 14px" }}>
                <div style={{ fontWeight: 500, flex: 1 }}>{s.station} · {s.name}</div>
                {s.id === a.shiftId ? (
                  <span className="small" style={{ fontWeight: 600, marginRight: 8 }}>Open now</span>
                ) : (
                  <button type="button" className="link-btn" onClick={() => a.switchShift(s.id)}>Open</button>
                )}
                <button type="button" className="link-btn muted" onClick={() => { setLeaving(s.id); setLeaveErr(""); }}>Leave</button>
              </div>
              {leaving === s.id && (
                <div className="stack" style={{ gap: 8, padding: "4px 14px 12px" }}>
                  <div className="small" style={{ fontWeight: 600 }}>Leave {s.station} {s.name}? You won't see its books anymore. Its treasurer keeps your past meals.</div>
                  {leaveErr && <div className="error">{leaveErr}</div>}
                  <div className="row" style={{ gap: 8, justifyContent: "flex-start" }}>
                    <button type="button" className="btn" disabled={busy} onClick={() => void leave(s.id)}>Yes, leave</button>
                    <button type="button" className="btn ghost" onClick={() => setLeaving(null)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
        {joining ? (
          <div className="card" style={{ padding: 16 }}>
            <ShiftPicker skip={a.shifts.map((s) => `${s.station}|${s.name}`)} onDone={(id) => { setJoining(false); void a.joined(id); }} />
            <button type="button" className="link-btn muted" style={{ marginTop: 8 }} onClick={() => setJoining(false)}>Cancel</button>
          </div>
        ) : (
          <button type="button" className="btn ghost" onClick={() => setJoining(true)}>Join another station or shift</button>
        )}
      </section>
      {pw === "open" ? (
        <div className="card" style={{ padding: 16 }}>
          <NewPassword inFrame={false} onDone={() => setPw("saved")} />
          <button type="button" className="link-btn muted" style={{ marginTop: 8 }} onClick={() => setPw("closed")}>Cancel</button>
        </div>
      ) : (
        <div className="stack" style={{ gap: 6 }}>
          {pw === "saved" && <div className="small" role="status">Password saved. Use it with your email to sign in on any phone.</div>}
          <button type="button" className="btn ghost" onClick={() => setPw("open")}>Set or change your password</button>
        </div>
      )}
      <div className="stack" style={{ gap: 8 }}>
        <button type="button" className="btn ghost" onClick={a.trySample}>Try the sample station</button>
        <div className="small">The sample station has a made-up crew and stays on this phone. Your shift is waiting when you come back.</div>
      </div>
      <button type="button" className="btn" onClick={() => void a.signOut()}>Sign out on this phone</button>
    </div>
  );
}
