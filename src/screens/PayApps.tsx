import { useState, type FormEvent } from "react";
import { PAY_APPS, PAY_APP_NAMES, cleanHandle, handleProblem, setHandles } from "../lib/pay";
import { back, usePageTitle } from "../lib/route";
import { useStore } from "../lib/store";
import { PushCard } from "../components/PushCard";
import type { PayApp, PayHandles } from "../lib/types";

const HINTS: Record<PayApp, string> = {
  venmo: "Your Venmo username, like @Mike-R",
  cashapp: "Your $Cashtag, like $MikeR",
  paypal: "Your PayPal.Me name",
  zelle: "The phone number or email your Zelle is under",
};

// How you get paid (2026-12-13, James: pay "with a link of the users choice"). Each person adds
// their usernames once; when someone owes them, the payment opens in that app already filled in.
export function PayApps() {
  const { shift, data, updateShift } = useStore();
  usePageTitle("How You Get Paid");
  const me = data.meId;
  const mine: PayHandles = shift.members.find((m) => m.id === me)?.pay ?? shift.guests.find((g) => g.id === me)?.pay ?? {};
  const [form, setForm] = useState<PayHandles>(mine);
  const [errors, setErrors] = useState<Partial<Record<PayApp, string>>>({});
  const [saved, setSaved] = useState(false);

  function save(e: FormEvent) {
    e.preventDefault();
    const errs: Partial<Record<PayApp, string>> = {};
    for (const a of PAY_APPS) {
      const p = handleProblem(a, cleanHandle(a, form[a] ?? ""));
      if (p) errs[a] = p;
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    updateShift((s) => setHandles(s, me, form));
    setSaved(true);
  }

  const filled = PAY_APPS.filter((a) => cleanHandle(a, form[a] ?? ""));
  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div>
        <h1>How You Get Paid</h1>
        <div className="small" style={{ marginTop: 4 }}>
          When someone owes you, Chowkitty opens their app with your name and the amount filled in. Free, and Chowkitty never touches the money.
        </div>
      </div>
      {PAY_APPS.map((a) => (
        <div key={a} className="stack" style={{ gap: 4 }}>
          <label htmlFor={`pay-${a}`} style={{ fontWeight: 600 }}>{PAY_APP_NAMES[a]}</label>
          <input id={`pay-${a}`} className="input" autoCapitalize="none" autoCorrect="off" spellCheck={false}
            inputMode={a === "zelle" ? "email" : "text"} aria-describedby={`pay-${a}-hint`} aria-invalid={!!errors[a]}
            value={form[a] ?? ""} onChange={(e) => { setForm({ ...form, [a]: e.target.value }); setSaved(false); }} />
          <div id={`pay-${a}-hint`} className="small">{HINTS[a]}</div>
          {errors[a] && <div className="error" role="alert">{errors[a]}</div>}
        </div>
      ))}
      {filled.length > 1 && (
        <fieldset className="stack" style={{ gap: 6, border: 0, padding: 0, margin: 0 }}>
          <legend style={{ fontWeight: 600, marginBottom: 6 }}>Best way to pay you</legend>
          {filled.map((a) => (
            <label key={a} className="row card" style={{ padding: "8px 14px", minHeight: 44, cursor: "pointer", justifyContent: "flex-start" }}>
              <input type="radio" name="prefer" checked={(form.prefer ?? filled[0]) === a} onChange={() => { setForm({ ...form, prefer: a }); setSaved(false); }} />
              {PAY_APP_NAMES[a]}
            </label>
          ))}
        </fieldset>
      )}
      <button className="btn primary" type="submit">Save</button>
      <PushCard />
      {saved && (
        <div role="status" className="card" style={{ padding: 14, background: "var(--green-tint)", borderColor: "transparent", color: "var(--green-ink)", fontWeight: 700 }}>
          ✓ Saved.{" "}
          <button type="button" className="link-btn" style={{ padding: 0 }} onClick={back}>Done</button>
        </div>
      )}
    </form>
  );
}
