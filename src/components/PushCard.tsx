import { useEffect, useState } from "react";
import { useCloud } from "../lib/cloudStore";
import { pushState, sendTest, turnOff, turnOn, type PushState } from "../lib/push";

const HIDE = "chowkitty:push-card-hidden";

/**
 * Pay reminders: turn them on, or on iPhone, the two steps to add Chowkitty to the Home Screen
 * first. `compact` is the Me tab version: only shown while reminders are off, and can be hidden.
 */
export function PushCard({ compact = false }: { compact?: boolean }) {
  const [state, setState] = useState<PushState | "checking">("checking");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [test, setTest] = useState<"" | "sending" | "sent" | "none">("");
  const cloud = useCloud();
  const [hidden, setHidden] = useState(() => {
    try {
      return compact && localStorage.getItem(HIDE) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let live = true;
    void pushState().then((s) => live && setState(s)).catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);

  if (state === "checking" || state === "unavailable" || hidden) return null;
  if (compact && (state === "on" || state === "unsupported" || state === "denied")) return null;

  const on = async () => {
    setBusy(true);
    setErr("");
    try {
      setState(await turnOn());
    } catch {
      setErr("Couldn't turn reminders on. Check your signal and try again.");
    } finally {
      setBusy(false);
    }
  };
  const hide = () => {
    try {
      localStorage.setItem(HIDE, "1");
    } catch {
      // Private mode: hidden for this visit only.
    }
    setHidden(true);
  };

  return (
    <section className="card" style={{ padding: 16 }} aria-label="Pay reminders">
      <div style={{ fontWeight: 700 }}>Pay reminders</div>
      {state === "ios-install" ? (
        <>
          <div className="small" style={{ marginTop: 4, color: "var(--ink)" }}>
            On iPhone, reminders work once Chowkitty is on your Home Screen:
          </div>
          <ol className="small" style={{ margin: "8px 0 0", paddingLeft: 20, color: "var(--ink)", lineHeight: 1.6 }}>
            <li>Tap the Share button at the bottom of Safari.</li>
            <li>Tap Add to Home Screen, then open Chowkitty from there.</li>
          </ol>
        </>
      ) : state === "on" ? (
        <div className="stack" style={{ gap: 6, marginTop: 4 }}>
          <div className="small" style={{ color: "var(--green-ink)", fontWeight: 700 }}>✓ On for this phone</div>
          {cloud && (
            <>
              <button type="button" className="btn" style={{ width: "100%", height: 44 }} disabled={test === "sending"}
                onClick={() => { setTest("sending"); void sendTest(cloud.shiftId).then((r) => setTest(r)); }}>
                {test === "sending" ? "Sending" : "Send a test"}
              </button>
              {test === "sent" && <div className="small" role="status">Sent to every phone where you turned reminders on. It can take a few seconds.</div>}
              {test === "none" && <div className="small" role="alert">Couldn't send a test. Check your signal and try again.</div>}
            </>
          )}
          <button type="button" className="link-btn muted" style={{ padding: 0, alignSelf: "flex-start" }}
            onClick={() => void turnOff().then(() => setState("off"))}>Turn off on this phone</button>
        </div>
      ) : state === "denied" ? (
        <div className="small" style={{ marginTop: 4 }}>Notifications are blocked for Chowkitty. Turn them on in your phone's settings, then come back.</div>
      ) : state === "unsupported" ? (
        <div className="small" style={{ marginTop: 4 }}>This browser can't show reminders. Try Chrome on Android, or Chowkitty from your iPhone's Home Screen.</div>
      ) : (
        <>
          <div className="small" style={{ marginTop: 4 }}>Get a notification when it's time to pay, and when someone says they paid you.</div>
          <button type="button" className="btn primary" style={{ width: "100%", marginTop: 10, height: 48 }} disabled={busy} onClick={() => void on()}>
            {busy ? "Turning on" : "Turn on reminders"}
          </button>
        </>
      )}
      {err && <div className="error" role="alert" style={{ marginTop: 6 }}>{err}</div>}
      {compact && (
        <button type="button" className="link-btn muted" style={{ padding: 0, marginTop: 4 }} onClick={hide}>Not now</button>
      )}
    </section>
  );
}
