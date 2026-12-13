import { useState } from "react";
import { formatDate, formatMoney, formatMonth, monthOf } from "../lib/format";
import { newId } from "../lib/ids";
import { answerClaim, paymentCheck, type CheckRow } from "../lib/pay";
import { usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import { sendNudge } from "../lib/push";
import { useCloud } from "../lib/cloudStore";
import type { MemberId } from "../lib/types";

// Check payments (2026-12-13, James: the treasurer "can find people who didnt later in the month
// thru a check"). Every payment this month in four groups, worst first, with a Nudge for anyone
// who still has to act.
export function PaymentCheck() {
  const { shift, today, updateShift } = useStore();
  const cloud = useCloud();
  usePageTitle("Check Payments");
  const month = monthOf(today);
  const c = paymentCheck(shift, month, today);
  const [showOk, setShowOk] = useState(false);
  const [sent, setSent] = useState<string>("");
  const name = (id: MemberId) => (id === "kitty" ? "the kitty" : memberName(shift, id));
  const first = (id: MemberId) => (id === "kitty" ? "the kitty" : memberName(shift, id).split(" ")[0]);
  const nudged = (id: MemberId) => shift.nudges?.[id];

  const nudge = async (who: MemberId, text: string) => {
    updateShift((s) => ({ ...s, nudges: { ...(s.nudges ?? {}), [who]: today } }));
    const how = cloud ? await sendNudge(cloud.shiftId, who) : "none";
    setSent(how === "sent" ? `Reminder sent to ${first(who)}.` : `${first(who)} doesn't have reminders on. ${text}`);
  };

  const NudgeBtn = ({ who, text }: { who: MemberId; text: string }) => (
    <button type="button" className="btn" style={{ minHeight: 40, padding: "0 12px" }} onClick={() => void nudge(who, text)}>
      {nudged(who) === today ? "Nudge again" : "Nudge"}
    </button>
  );
  const when = (r: CheckRow) => (r.date === today ? "today" : formatDate(r.date, today));
  const total = (rows: CheckRow[]) => formatMoney(rows.reduce((a, r) => a + r.amount, 0));
  const allClear = !c.unconfirmed.length && !c.disputed.length && !c.never.length;

  return (
    <div className="stack-lg">
      <div>
        <h1>Check Payments</h1>
        <div className="small" style={{ marginTop: 4 }}>{formatMonth(month)}. Payments people said they made, and who still owes.</div>
      </div>
      {sent && <div role="status" className="toast">{sent}</div>}
      {allClear && (
        <div className="card" style={{ padding: 16, background: "var(--green-tint)", borderColor: "transparent", color: "var(--green-ink)", fontWeight: 700 }}>
          ✓ Everyone's paid and every payment is confirmed.
        </div>
      )}

      {c.disputed.length > 0 && (
        <Group title="Said they paid, but it never came" sum={total(c.disputed)}>
          {c.disputed.map((r) => (
            <div key={r.id} className="row" style={{ flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{name(r.from)} <span className="num">{formatMoney(r.amount)}</span></div>
                <div className="small">{first(r.to === "kitty" ? shift.treasurerId : r.to)} said it never came, {when(r)}. They owe it again.</div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <NudgeBtn who={r.from} text={`Ask ${first(r.from)} in person.`} />
                <button type="button" className="link-btn muted" onClick={() => updateShift((s) => ({ ...s, disputes: (s.disputes ?? []).filter((d) => d.id !== r.id) }))}>Sorted out</button>
              </div>
            </div>
          ))}
        </Group>
      )}

      {c.never.length > 0 && (
        <Group title="Still owes, never said they paid" sum={total(c.never)}>
          {c.never.map((r) => (
            <div key={r.id} className={r.visitor ? "row visitor" : "row"}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{name(r.from)} <span className="num" style={{ color: "var(--red)" }}>{formatMoney(r.amount)}</span></div>
                <div className="small">{r.visitor ? `Not on ${shift.name} · since ${when(r)}` : "Hasn't paid"}{nudged(r.from) ? ` · reminded ${nudged(r.from) === today ? "today" : formatDate(nudged(r.from)!, today)}` : ""}</div>
              </div>
              <NudgeBtn who={r.from} text={`Ask ${first(r.from)} in person.`} />
            </div>
          ))}
        </Group>
      )}

      {c.unconfirmed.length > 0 && (
        <Group title="Said they paid, not confirmed yet" sum={total(c.unconfirmed)}>
          {c.unconfirmed.map((r) => (
            <div key={r.id} className="row" style={{ flexWrap: "wrap" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{name(r.from)} paid {first(r.to)} <span className="num">{formatMoney(r.amount)}</span></div>
                <div className="small">Said so {when(r)}. Waiting for {r.to === "kitty" ? "you" : first(r.to)} to confirm.</div>
              </div>
              {r.to === "kitty" ? (
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="btn" style={{ minHeight: 40, padding: "0 12px" }}
                    onClick={() => updateShift((s) => answerClaim(s, r.id, true, today, new Date().toISOString(), newId("dispute")))}>Got it</button>
                  <button type="button" className="link-btn muted"
                    onClick={() => updateShift((s) => answerClaim(s, r.id, false, today, new Date().toISOString(), newId("dispute")))}>Didn't get it</button>
                </div>
              ) : (
                <NudgeBtn who={r.to} text={`Ask ${first(r.to)} whether it came.`} />
              )}
            </div>
          ))}
        </Group>
      )}

      {c.confirmed.length > 0 && (
        <section className="stack" style={{ gap: 6 }}>
          <button type="button" className="quiet-link link-btn" aria-expanded={showOk} onClick={() => setShowOk(!showOk)}
            style={{ color: "var(--ink)", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", width: "100%" }}>
            <span>✓ Confirmed this month</span>
            <span className="small">{c.confirmed.length} · {total(c.confirmed)}</span>
          </button>
          {showOk && (
            <div className="list">
              {c.confirmed.map((r) => (
                <div key={r.id} className="row">
                  <span>{name(r.from)} paid {first(r.to)}</span>
                  <span className="small num">{formatMoney(r.amount)} · {when(r)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Group({ title, sum, children }: { title: string; sum: string; children: React.ReactNode }) {
  return (
    <section className="stack" style={{ gap: 6 }} aria-label={title}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <h2 className="eyebrow" style={{ margin: 0 }}>{title}</h2>
        <span className="small num">{sum}</span>
      </div>
      <div className="list">{children}</div>
    </section>
  );
}
