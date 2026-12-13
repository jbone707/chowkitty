import { useState } from "react";
import { useAccount } from "../lib/account";
import { NewPassword } from "./SignIn";
import { usePageTitle } from "../lib/route";

// More > Your account (shared crew accounts, 2026-12-13): who's signed in, which shift,
// sign out, and the sample stations. On a sample station it's the way back to sign-in.
export function AccountScreen() {
  const a = useAccount();
  const [pw, setPw] = useState<"closed" | "open" | "saved">("closed");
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
      {a.shifts.length > 1 && (
        <section className="stack" style={{ gap: 8 }} aria-labelledby="your-shifts">
          <h2 id="your-shifts" className="eyebrow" style={{ margin: 0 }}>Your shifts</h2>
          <div className="list">
            {a.shifts.map((s) => (
              <div className="row" key={s.id} style={{ padding: "6px 8px 6px 14px" }}>
                <div style={{ fontWeight: 500 }}>{s.station} · {s.name}</div>
                {s.id === a.shiftId ? (
                  <span className="small" style={{ fontWeight: 600 }}>Open now</span>
                ) : (
                  <button type="button" className="link-btn" onClick={() => a.switchShift(s.id)}>Open</button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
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
