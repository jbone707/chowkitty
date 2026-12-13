import { useState, type FormEvent } from "react";
import { centsToInput, formatMoney, formatMonth, monthOf, parseMoney } from "../lib/format";
import { duesPaid, guestDues, kittySummary } from "../lib/ledger";
import { setOwed, shiftOwed, shiftSpent } from "../lib/balance";
import { newId } from "../lib/ids";
import { go, usePageTitle } from "../lib/route";
import { CalendarIcon } from "../components/icons";
import { memberName, useStore } from "../lib/store";
import type { MemberId } from "../lib/types";

// The treasurer's Balance tab. Up top: the kitty (overall) and this shift. Below, either
// what each person owes for the shift, or (kitty-pays shifts) the month: dues owed vs
// what's in the kitty. The treasurer confirms totals here, which lets the crew pay.
export function Balance() {
  const { shift, isTreasurer, updateShift } = useStore();
  usePageTitle("Balance");
  const tour = shift.tour;
  // Two views by a toggle up top; it starts on whichever fits how this shift settles up.
  const [monthly, setMonthly] = useState(shift.settleMode === "kitty");
  const kitty = kittySummary(shift).balance;

  if (!isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Balance</h1>
        <div className="card" style={{ padding: 16 }}>Only the treasurer sees the balance.</div>
      </div>
    );
  }

  const confirmed = !!tour?.totalsConfirmed;
  const confirm = (v: boolean) => updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, totalsConfirmed: v } }));

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <h1>Balance</h1>
        <button type="button" className="link-btn" onClick={() => go("calendar")} aria-label="Calendar: see another shift"
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minHeight: 44, fontSize: 12, padding: "4px 6px" }}>
          <CalendarIcon />
          Calendar
        </button>
      </div>
      <div className="seg" role="tablist" aria-label="Which balance">
        <button type="button" role="tab" aria-selected={!monthly} aria-pressed={!monthly} onClick={() => setMonthly(false)}>Current shift</button>
        <button type="button" role="tab" aria-selected={monthly} aria-pressed={monthly} onClick={() => setMonthly(true)}>Monthly dues</button>
      </div>

      <section className="card" style={{ padding: 16, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }} aria-label="Balances">
        <div>
          <div className="eyebrow">Kitty, overall</div>
          <div className="big num" style={{ fontSize: 26 }}>{formatMoney(kitty)}</div>
        </div>
        {monthly ? <MonthTop /> : (
          <div>
            <div className="eyebrow">This shift</div>
            <div className="big num" style={{ fontSize: 26 }}>{formatMoney(shiftSpent(shift))}</div>
            <div className="small">spent on food</div>
          </div>
        )}
      </section>

      {monthly ? <MonthList /> : <ShiftList />}

      {tour && (
        confirmed ? (
          <div className="card" style={{ padding: 14, background: "var(--green-tint)", borderColor: "transparent" }} role="status">
            <div style={{ fontWeight: 700, color: "var(--green-ink)" }}>✓ Totals confirmed. The crew can pay.</div>
            <button type="button" className="link-btn" style={{ padding: 0 }} onClick={() => confirm(false)}>Undo</button>
          </div>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            <button className="btn primary" onClick={() => confirm(true)}>Confirm totals</button>
            <div className="small" style={{ textAlign: "center" }}>Until you confirm, the crew sees "so far" and can't pay yet.</div>
          </div>
        )
      )}

      <button type="button" className="quiet-link" onClick={() => go("settle")}
        style={{ width: "100%", border: "none", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", background: "none", font: "inherit", color: "inherit", cursor: "pointer" }}>
        <span>Record a payment</span>
        <span className="link-btn" style={{ padding: 0, minHeight: 0 }}>Settle Up</span>
      </button>
    </div>
  );
}

/** Pay-per-shift: every crew member and what they owe for this shift. Tap to change. */
function ShiftList() {
  const { shift, today, updateShift } = useStore();
  const [editing, setEditing] = useState<MemberId | null>(null);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const tour = shift.tour;
  if (!tour) return <div className="card" style={{ padding: 16 }}>Start the shift on Run Shift to see what people owe.</div>;
  const owed = shiftOwed(shift);
  const totalOwed = [...owed.values()].filter((v) => v > 0).reduce((a, v) => a + v, 0);
  const covers = guestDues(shift).filter((d) => d.date >= tour.start);

  function save(e: FormEvent, id: MemberId) {
    e.preventDefault();
    const v = parseMoney(text);
    if (v === null) return setErr("Type an amount, like 12.50.");
    updateShift((s) => setOwed(s, id, v, newId("adjust"), today));
    setEditing(null);
    setErr("");
  }

  return (
    <section aria-labelledby="owe-h" className="stack" style={{ gap: 8 }}>
      <div className="section-head">
        <h2 id="owe-h" className="eyebrow" style={{ margin: 0 }}>Owed for this shift</h2>
        <span className="small num" style={{ fontWeight: 700 }}>{formatMoney(totalOwed)} total</span>
      </div>
      <div className="list">
        {shift.members.map((m) => {
          const v = owed.get(m.id) ?? 0;
          return (
            <div className="row" key={m.id} style={{ padding: "6px 8px 6px 14px", minHeight: 52 }}>
              <div style={{ fontWeight: 600 }}>{m.name}</div>
              {editing === m.id ? (
                <form onSubmit={(e) => save(e, m.id)} style={{ display: "flex", gap: 6 }}>
                  <label htmlFor={"owe-" + m.id} className="sr-only">What {m.name} owes for this shift</label>
                  <input id={"owe-" + m.id} className="input num" style={{ width: 96 }} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
                  <button className="btn" type="submit">Save</button>
                </form>
              ) : (
                <button type="button" className="link-btn num" aria-label={`${m.name} ${v > 0 ? "owes" : v < 0 ? "is owed" : "owes"} ${formatMoney(Math.abs(v))}. Change`}
                  onClick={() => { setEditing(m.id); setText(centsToInput(Math.max(0, v))); setErr(""); }}
                  style={{ color: v > 0 ? "var(--red)" : v < 0 ? "var(--green-ink)" : "var(--muted)", fontWeight: 700 }}>
                  {v > 0 ? `owes ${formatMoney(v)}` : v < 0 ? `is owed ${formatMoney(-v)}` : "even"}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="small">Tap an amount to change it. Shoppers show what they're owed back.</div>
      {covers.length > 0 && (
        <>
          <h2 className="eyebrow" style={{ margin: "10px 0 0" }}>Overtime and trades (pay today)</h2>
          <div className="list">
            {covers.map((d, i) => (
              <div className="row" key={d.mealId + d.from + i}>
                <div style={{ fontWeight: 600 }}>{memberName(shift, d.from)}</div>
                <div className="small num" style={{ fontWeight: 700 }}>owes {memberName(shift, d.to)} {formatMoney(d.amount)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function monthDues(shift: ReturnType<typeof useStore>["shift"], today: string) {
  const month = monthOf(today);
  const paid = duesPaid(shift, month);
  const unpaid = shift.members.filter((m) => !paid.has(m.id));
  const covers = shift.tour ? shift.tour.days.flatMap((d) => d.covers.map((c) => c.id)) : [];
  const coverIds = [...new Set(covers)];
  return { month, paid, unpaid, coverIds, owedTotal: unpaid.length * shift.monthlyDues + coverIds.length * shift.coverPrice };
}

/** Monthly kitty: what's still owed for the month next to the kitty. */
function MonthTop() {
  const { shift, today } = useStore();
  const { month, owedTotal } = monthDues(shift, today);
  return (
    <div>
      <div className="eyebrow">Owed for {formatMonth(month).split(" ")[0]}</div>
      <div className="big num" style={{ fontSize: 26 }}>{formatMoney(owedTotal)}</div>
      <div className="small">still to come in</div>
    </div>
  );
}

/** Monthly kitty: where everyone stands on dues, plus overtime and trades at the cover rate. */
function MonthList() {
  const { shift, today } = useStore();
  const { month, paid, coverIds } = monthDues(shift, today);
  return (
    <section aria-labelledby="mon-h" className="stack" style={{ gap: 8 }}>
      <h2 id="mon-h" className="eyebrow" style={{ margin: 0 }}>{formatMonth(month)} dues, {formatMoney(shift.monthlyDues)} each</h2>
      <div className="list">
        {shift.members.map((m) => (
          <div className="row" key={m.id}>
            <div style={{ fontWeight: 600 }}>{m.name}</div>
            <div className="small num" style={{ fontWeight: 700, color: paid.has(m.id) ? "var(--green-ink)" : "var(--red)" }}>
              {paid.has(m.id) ? "✓ Paid" : `owes ${formatMoney(shift.monthlyDues)}`}
            </div>
          </div>
        ))}
      </div>
      {coverIds.length > 0 && (
        <>
          <h2 className="eyebrow" style={{ margin: "10px 0 0" }}>Overtime and trades, {formatMoney(shift.coverPrice)} each</h2>
          <div className="list">
            {coverIds.map((id) => (
              <div className="row" key={id}>
                <div style={{ fontWeight: 600 }}>{memberName(shift, id)}</div>
                <div className="small num" style={{ fontWeight: 700, color: "var(--red)" }}>owes {formatMoney(shift.coverPrice)}</div>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
