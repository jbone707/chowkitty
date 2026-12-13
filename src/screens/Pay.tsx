import { useEffect, useState } from "react";
import { useCloud } from "../lib/cloudStore";
import { sendClaim } from "../lib/push";
import { formatMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { PAY_APP_NAMES, answerClaim, appsFor, claimPayment, myPayments, payLink, payNote, receiverOf, waitingOnMe, type PayLine } from "../lib/pay";
import { href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { PayApp, Settlement, Shift } from "../lib/types";

// Pay (2026-12-13, James): a push or the Me tab brings each person here. Up top, anything someone
// says they paid you ("Got it?"). Then what you owe, netted to one payment per person: open your
// app with it filled in, then tap "I paid". Chowkitty never touches the money.
export function Pay() {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Pay");
  const me = data.meId;
  const toAnswer = waitingOnMe(shift, me, today);
  const lines = myPayments(shift, me);
  const sent = shift.settlements.filter((s) => s.from === me && s.claim && !s.claim.confirmed);
  const first = (id: string) => (id === "kitty" ? "the kitty" : memberName(shift, id).split(" ")[0]);
  const waitingOnTotals = shift.tour && !shift.tour.totalsConfirmed;
  const cloud = useCloud();
  // "I paid" on an Android notification opens this screen with ?paid=1.
  const [fromPush] = useState(() => new URLSearchParams(location.search).get("paid") === "1");
  useEffect(() => {
    if (fromPush) history.replaceState(history.state, "", location.pathname + location.hash);
  }, [fromPush]);

  return (
    <div className="stack-lg">
      <h1>Pay</h1>
      {fromPush && lines.length > 0 && (
        <div role="status" className="toast">Tap I paid below to confirm, so they can check it came.</div>
      )}

      {toAnswer.length > 0 && (
        <section className="stack" style={{ gap: 8 }} aria-label="Did you get it?">
          {toAnswer.map((s) => <Answer key={s.id} s={s} name={memberName(shift, s.from)} kitty={s.to === "kitty"}
            onAnswer={(ok) => updateShift((x) => answerClaim(x, s.id, ok, today, new Date().toISOString(), newId("dispute")))} />)}
        </section>
      )}

      {lines.length > 0 ? (
        lines.map((l) => (
          <PayCard key={l.to} line={l} shift={shift} name={first(l.to)}
            onPaid={(app) => {
              const id = newId("pay");
              updateShift((x) => claimPayment(x, { id, from: me, to: l.to, amount: l.amount, app }, today, new Date().toISOString()));
              // Ask the person paid to confirm, once the payment has reached the server.
              if (cloud) void cloud.saved().then((ok) => { if (ok) void sendClaim(cloud.shiftId, id); });
            }} />
        ))
      ) : toAnswer.length === 0 && (
        <div className="card" style={{ padding: 16 }}>
          {waitingOnTotals ? `Nothing to pay yet. ${first(shift.treasurerId)} still has to confirm this shift's totals.` : "You're all paid up."}
        </div>
      )}

      {sent.length > 0 && (
        <section className="stack" style={{ gap: 6 }} aria-label="Waiting to be confirmed">
          <h2 className="eyebrow" style={{ margin: 0 }}>You said you paid</h2>
          <div className="list">
            {sent.map((s) => (
              <div key={s.id} className="row">
                <span>{s.to === "kitty" ? `The kitty (${first(shift.treasurerId)})` : memberName(shift, s.to)}</span>
                <span className="small">{formatMoney(s.amount)} · waiting for {s.to === "kitty" ? first(shift.treasurerId) : first(s.to)}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <a className="quiet-link" href={href("payapps")} style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
        How you get paid
        <span className="small">Venmo, Cash App, PayPal, Zelle</span>
      </a>
    </div>
  );
}

/** "Dave says he paid you $10. Got it?" */
function Answer({ s, name, kitty, onAnswer }: { s: Settlement; name: string; kitty: boolean; onAnswer: (ok: boolean) => void }) {
  const [asking, setAsking] = useState(false);
  return (
    <div className="card" style={{ padding: 16 }} role="group" aria-label={`${name} says they paid`}>
      <div style={{ fontWeight: 700, fontSize: 17 }}>
        {name.split(" ")[0]} says they paid {kitty ? "the kitty" : "you"} <span className="num">{formatMoney(s.amount)}</span>
        {s.claim?.app ? ` on ${PAY_APP_NAMES[s.claim.app]}` : ""}.
      </div>
      <div className="small" style={{ marginTop: 2 }}>Check your {s.claim?.app ? PAY_APP_NAMES[s.claim.app] : "app"}, then answer.</div>
      {asking ? (
        <div className="stack" style={{ gap: 8, marginTop: 12 }}>
          <div className="small" style={{ fontWeight: 600, color: "var(--ink)" }}>Their payment comes off and they'll owe it again. The treasurer sees it on the month-end check.</div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" style={{ flex: 1 }} onClick={() => onAnswer(false)}>Yes, I didn't get it</button>
            <button type="button" className="link-btn muted" onClick={() => setAsking(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
          <button type="button" className="btn primary" style={{ flex: 1, height: 48 }} onClick={() => onAnswer(true)}>Got it</button>
          <button type="button" className="btn" style={{ flex: 1 }} onClick={() => setAsking(true)}>Didn't get it</button>
        </div>
      )}
    </div>
  );
}

/** One payment: open the payee's app with it filled in, or copy the details, then "I paid". */
function PayCard({ line, shift, name, onPaid }: { line: PayLine; shift: Shift; name: string; onPaid: (app?: PayApp) => void }) {
  const who = receiverOf(shift, line.to);
  const person = shift.members.find((m) => m.id === who) ?? shift.guests.find((g) => g.id === who);
  const apps = appsFor(person?.pay);
  const [opened, setOpened] = useState<PayApp | undefined>();
  const [copied, setCopied] = useState("");
  const whoFirst = memberName(shift, who).split(" ")[0];
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
    } catch {
      setCopied("");
    }
  };
  return (
    <section className="card" style={{ padding: 16 }} aria-label={`Pay ${name}`}>
      <div className="eyebrow">{line.to === "kitty" ? `The kitty · ${whoFirst} holds it` : "Pays them back"}</div>
      <div className="big" style={{ fontSize: 22, marginTop: 2 }}>
        Pay {name} <span className="num">{formatMoney(line.amount)}</span>
      </div>
      {apps.length === 0 ? (
        <div className="small" style={{ marginTop: 6 }}>
          {whoFirst} hasn't added a pay app yet. Pay {whoFirst} the way you usually do, then tap I paid.
        </div>
      ) : (
        <div className="stack" style={{ gap: 8, marginTop: 12 }}>
          {apps.map((a, i) => {
            const handle = person!.pay![a]!;
            const link = payLink(a, handle, line.amount, payNote(shift));
            return link ? (
              <a key={a} className={i === 0 ? "btn primary" : "btn"} href={link} target="_blank" rel="noopener noreferrer"
                onClick={() => setOpened(a)} style={{ width: "100%" }}>
                Pay with {PAY_APP_NAMES[a]}
              </a>
            ) : (
              <div key={a} className="row card" style={{ padding: "8px 8px 8px 14px" }}>
                <span><strong>{PAY_APP_NAMES[a]}</strong> <span className="small">{handle}</span></span>
                <button type="button" className="btn" style={{ minHeight: 40 }} onClick={() => { setOpened(a); void copy(handle, a); }}>
                  {copied === a ? "Copied" : "Copy"}
                </button>
              </div>
            );
          })}
          <div className="small">
            To {whoFirst}{apps.includes("venmo") && person?.pay?.venmo ? ` (@${person.pay.venmo} on Venmo)` : ""}.{" "}
            <button type="button" className="link-btn" style={{ minHeight: 32, fontSize: 12, padding: 0 }}
              onClick={() => void copy((line.amount / 100).toFixed(2), "amount")}>{copied === "amount" ? "Amount copied" : "Copy the amount"}</button>
          </div>
        </div>
      )}
      <div style={{ borderTop: "1px solid var(--line-soft)", marginTop: 14, paddingTop: 12 }}>
        <div className="small" style={{ marginBottom: 8 }}>{opened ? "Done in the app?" : "Already paid?"}</div>
        <button type="button" className={opened ? "btn primary" : "btn"} style={{ width: "100%" }} onClick={() => onPaid(opened)}>
          I paid {name} {formatMoney(line.amount)}
        </button>
      </div>
    </section>
  );
}
