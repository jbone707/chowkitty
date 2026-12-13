import { useState, type FormEvent } from "react";
import { centsToInput, formatMoney, formatMonth, monthOf, parseMoney } from "../lib/format";
import { duesPaid, guestDues, kittySummary, suggestTransfers } from "../lib/ledger";
import { owedReasons, setOwed, shiftOwed, shiftSpent } from "../lib/balance";
import { newId } from "../lib/ids";
import { go, usePageTitle } from "../lib/route";
import { CalendarIcon } from "../components/icons";
import { memberName, useStore } from "../lib/store";
import type { Cents, MemberId } from "../lib/types";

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
  const stillOwed = tour ? [...shiftOwed(shift).values()].filter((v) => v > 0).reduce((a, v) => a + v, 0) : 0;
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
        <button type="button" role="tab" aria-selected={!monthly} aria-pressed={!monthly} onClick={() => setMonthly(false)}>This Shift</button>
        <button type="button" role="tab" aria-selected={monthly} aria-pressed={monthly} onClick={() => setMonthly(true)}>This Month</button>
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
        {!monthly && tour && (
          <div style={{ gridColumn: "1 / -1", borderTop: "1px solid var(--line-soft)", paddingTop: 10, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <div className="eyebrow">Still owed this shift</div>
            <div className="big num" style={{ fontSize: 22, color: stillOwed ? "var(--red)" : "var(--green-ink)" }}>{formatMoney(stillOwed)}</div>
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

    </div>
  );
}

/**
 * One person's line: the amount (tap to type a new one) and a button to mark it paid.
 * A paid line says so; tapping Undo takes the payment back off.
 */
function PayRow({ name, amount, owedBack, paid, paidAmount, onSave, onPaid, onUndo, noButton, note }: {
  name: string; amount: Cents; owedBack?: boolean; paid: boolean; paidAmount?: Cents; noButton?: boolean; note?: string;
  onSave?: (v: Cents) => void; onPaid: () => void; onUndo: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const id = "amt-" + name.replace(/\W/g, "");
  function save(e: FormEvent) {
    e.preventDefault();
    const v = parseMoney(text);
    if (v === null) return setErr("Type an amount, like 12.50.");
    onSave?.(v);
    setEditing(false);
    setErr("");
  }
  return (
    <div className="row" style={{ padding: "6px 8px 6px 14px", minHeight: 56, flexWrap: "wrap" }}>
      <div style={{ fontWeight: 600, flex: 1, minWidth: 0 }}>{name}{note && <div className="small" style={{ fontWeight: 400 }}>{note}</div>}</div>
      {paid ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="num" style={{ fontWeight: 700, color: "var(--green-ink)" }}>✓ {owedBack ? "Paid back" : "Paid"}{paidAmount ? ` ${formatMoney(paidAmount)}` : ""}</span>
          <button type="button" className="link-btn muted" style={{ minHeight: 44, fontSize: 13 }} onClick={onUndo} aria-label={`Undo ${name}'s payment`}>Undo</button>
        </div>
      ) : editing ? (
        <form onSubmit={save} style={{ display: "flex", gap: 6 }}>
          <label htmlFor={id} className="sr-only">Amount for {name}</label>
          <input id={id} className="input num" style={{ width: 96 }} inputMode="decimal" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
          <button className="btn" type="submit">Save</button>
        </form>
      ) : (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" className="link-btn num" disabled={!onSave}
            aria-label={`${name} ${owedBack ? "is owed" : "owes"} ${formatMoney(amount)}${onSave ? ". Change" : ""}`}
            onClick={() => { setEditing(true); setText(centsToInput(amount)); setErr(""); }}
            style={{ color: amount === 0 ? "var(--muted)" : owedBack ? "var(--green-ink)" : "var(--red)", fontWeight: 700, minHeight: 44 }}>
            {amount === 0 ? "even" : formatMoney(amount)}
          </button>
          {amount > 0 && !noButton && <button type="button" className="btn" style={{ minHeight: 40, padding: "0 12px" }} onClick={onPaid}>{owedBack ? "Paid back" : "Mark paid"}</button>}
        </div>
      )}
      {err && <div className="error" role="alert" style={{ width: "100%" }}>{err}</div>}
    </div>
  );
}

const rank = (v: Cents) => (v > 0 ? 0 : v < 0 ? 1 : 2);

/** Keep the order from when the screen opened; anyone new goes at the end. */
function stableOrder<T extends { id: string }>(list: T[], order: string[]): T[] {
  const at = (id: string) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  return [...list].sort((a, b) => at(a.id) - at(b.id));
}

/** Current shift: every crew member and what they owe for this shift, edit and mark paid in place. */
function ShiftList() {
  const { shift } = useStore();
  if (!shift.tour) return <div className="card" style={{ padding: 16 }}>Start the shift on Run Shift to see what people owe.</div>;
  return <ShiftRows />;
}

function ShiftRows() {
  const { shift, today, updateShift } = useStore();
  const tour = shift.tour!;
  const owed = shiftOwed(shift);
  const why = owedReasons(shift);
  // People who still owe (or are owed) on top, paid and even below. Sorted when the screen
  // opens, so rows don't jump while the treasurer taps down the list.
  const [order] = useState(() => [...shift.members].sort((a, b) => rank(owed.get(a.id) ?? 0) - rank(owed.get(b.id) ?? 0)).map((m) => m.id));
  // Shoppers waiting to be paid back get their own section on top (James: "needs reimbursement").
  const [backIds] = useState(() => new Set(shift.members.filter((m) => (owed.get(m.id) ?? 0) < 0).map((m) => m.id)));
  const paidBack = (id: MemberId) => (owed.get(id) ?? 0) === 0 && shift.settlements.some((x) => x.tourId === tour.id && x.to === id);
  const isBack = (id: MemberId) => backIds.has(id) || (owed.get(id) ?? 0) < 0 || paidBack(id);
  const ordered = stableOrder(shift.members, order).filter((m) => !isBack(m.id));
  const backList = stableOrder(shift.members, order).filter((m) => isBack(m.id));
  // Grouped when the screen opens: someone marked paid stays put (shown paid) until next time.
  const [owingIds] = useState(() => new Set(shift.members.filter((m) => (owed.get(m.id) ?? 0) > 0).map((m) => m.id)));
  const owingList = ordered.filter((m) => owingIds.has(m.id) || (owed.get(m.id) ?? 0) > 0);
  const settledList = ordered.filter((m) => !owingList.includes(m));
  const pays = (id: MemberId) => shift.settlements.filter((x) => x.tourId === tour.id && (x.from === id || x.to === id));
  const covers = guestDues(shift).filter((d) => d.date >= tour.start);
  // Straight to the cook: crew pay whoever bought the food, person to person.
  const direct = shift.payThrough === "shopper";
  const directPays = direct ? suggestTransfers(new Map([...owed].map(([id, v]) => [id, -v]))) : [];
  const coversPaid = shift.settlements.filter((x) => x.mealId && x.date >= tour.start && !shift.members.some((m) => m.id === x.from));

  // Crew pay the kitty; the kitty pays shoppers back. The treasurer holds the money in between.
  const markPaid = (id: MemberId, v: Cents) => updateShift((s) => ({
    ...s,
    settlements: [...s.settlements, v > 0
      ? { id: newId("pay"), date: today, from: id, to: "kitty", amount: v, tourId: tour.id }
      : { id: newId("pay"), date: today, from: "kitty", to: id, amount: -v, tourId: tour.id }],
  }));
  const undo = (id: MemberId) => updateShift((s) => {
    const last = [...s.settlements].reverse().find((x) => x.tourId === tour.id && (x.from === id || x.to === id));
    return last ? { ...s, settlements: s.settlements.filter((x) => x !== last) } : s;
  });

  const row = (m: (typeof shift.members)[number]) => {
          const v = owed.get(m.id) ?? 0;
          if (direct && v > 0) {
            const to = directPays.filter((t) => t.from === m.id);
            return to.map((t) => (
              <PayRow key={m.id + t.to} name={`${m.name} pays ${memberName(shift, t.to).split(" ")[0]}`} note={why.get(m.id)} amount={t.amount} paid={false}
                onSave={(n) => updateShift((s) => setOwed(s, m.id, n, newId("adjust"), today))}
                onPaid={() => updateShift((s) => ({ ...s, settlements: [...s.settlements, { id: newId("pay"), date: today, from: m.id, to: t.to, amount: t.amount, tourId: tour.id }] }))}
                onUndo={() => undo(m.id)} />
            ));
          }
          if (direct && v < 0) {
            return <PayRow key={m.id} name={m.name} amount={-v} owedBack paid={false} onPaid={() => undefined} onUndo={() => undefined} noButton note="the crew pays them directly" />;
          }
          const p = pays(m.id);
          const paid = v === 0 && p.length > 0;
          return (
            <PayRow key={m.id} name={m.name} note={why.get(m.id)} amount={Math.abs(v)} owedBack={v < 0 || (paid && p[p.length - 1].to === m.id)}
              paid={paid} paidAmount={p.reduce((a, x) => a + x.amount, 0)}
              onSave={(n) => updateShift((s) => setOwed(s, m.id, v < 0 ? -n : n, newId("adjust"), today))}
              onPaid={() => markPaid(m.id, v)} onUndo={() => undo(m.id)} />
          );
  };

  return (
    <section aria-label="Who owes for this shift" className="stack" style={{ gap: 8 }}>
      {backList.length > 0 && (
        <>
          <h2 className="eyebrow" style={{ margin: 0 }}>Needs reimbursement</h2>
          <div className="list">{backList.map(row)}</div>
          <div style={{ height: 4 }} />
        </>
      )}
      {direct && <div className="small" style={{ marginTop: -4 }}>Payments go straight to the cook. The kitty isn't touched.</div>}
      {owingList.length > 0 && (
        <>
          <h2 className="eyebrow" style={{ margin: 0 }}>Still owes</h2>
          <div className="list">{owingList.map(row)}</div>
        </>
      )}
      {settledList.length > 0 && (
        <>
          <h2 className="eyebrow" style={{ margin: owingList.length ? "10px 0 0" : 0 }}>Paid</h2>
          <div className="list">{settledList.map(row)}</div>
        </>
      )}
      <div className="small">Tap an amount to change it.</div>
      {(covers.length > 0 || coversPaid.length > 0) && (
        <>
          <h2 className="eyebrow" style={{ margin: "10px 0 0" }}>Overtime and trades (pay the shopper today)</h2>
          <div className="list">
            {covers.map((d, i) => (
              <PayRow key={d.mealId + d.from + i} name={`${memberName(shift, d.from)} to ${memberName(shift, d.to).split(" ")[0]}`} amount={d.amount} paid={false}
                onPaid={() => updateShift((s) => ({ ...s, settlements: [...s.settlements, { id: newId("pay"), date: today, from: d.from, to: d.to, amount: d.amount, mealId: d.mealId }] }))}
                onUndo={() => undefined} />
            ))}
            {coversPaid.map((x) => (
              <PayRow key={x.id} name={`${memberName(shift, x.from)} to ${memberName(shift, x.to).split(" ")[0]}`} amount={x.amount} paid paidAmount={x.amount}
                onPaid={() => undefined} onUndo={() => updateShift((s) => ({ ...s, settlements: s.settlements.filter((y) => y.id !== x.id) }))} />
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
  const amountFor = (id: MemberId) => shift.amountOverrides?.[`${month}|${id}`] ?? shift.monthlyDues;
  const unpaid = shift.members.filter((m) => !paid.has(m.id));
  const tourId = shift.tour?.id ?? "";
  const coverIds = [...new Set(shift.tour ? shift.tour.days.flatMap((d) => d.covers.map((c) => c.id)) : [])];
  const coverAmount = (id: MemberId) => shift.amountOverrides?.[`${tourId}|${id}`] ?? shift.coverPrice;
  const coverPaid = (id: MemberId) => shift.settlements.find((x) => x.tourId === tourId && x.from === id && x.to === "kitty");
  const owedTotal = unpaid.reduce((a, m) => a + amountFor(m.id), 0) + coverIds.filter((id) => !coverPaid(id)).reduce((a, id) => a + coverAmount(id), 0);
  return { month, paid, amountFor, coverIds, coverAmount, coverPaid, tourId, owedTotal };
}

/** Monthly dues: what's still owed for the month next to the kitty. */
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

/** Monthly dues: where everyone stands, edit and mark paid in place. Overtime and trades pay the cover rate. */
function MonthList() {
  const { shift, today, updateShift } = useStore();
  const { month, paid, amountFor, coverIds, coverAmount, coverPaid, tourId } = monthDues(shift, today);
  const setAmount = (key: string, v: Cents) => updateShift((s) => ({ ...s, amountOverrides: { ...(s.amountOverrides ?? {}), [key]: v } }));
  const [order] = useState(() => [...shift.members].sort((a, b) => Number(paid.has(a.id)) - Number(paid.has(b.id))).map((m) => m.id));
  const ordered = stableOrder(shift.members, order);
  const dues = (id: MemberId) => shift.contributions.find((c) => c.kind === "dues" && c.month === month && c.memberId === id);
  return (
    <section aria-labelledby="mon-h" className="stack" style={{ gap: 8 }}>
      <h2 id="mon-h" className="eyebrow" style={{ margin: 0 }}>Dues for {formatMonth(month)}</h2>
      <div className="list">
        {ordered.map((m) => (
          <PayRow key={m.id} name={m.name} amount={amountFor(m.id)} paid={paid.has(m.id)} paidAmount={dues(m.id)?.amount}
            onSave={(v) => setAmount(`${month}|${m.id}`, v)}
            onPaid={() => updateShift((s) => ({ ...s, contributions: [...s.contributions, { id: newId("dues"), date: today, memberId: m.id, amount: amountFor(m.id), kind: "dues", month }] }))}
            onUndo={() => updateShift((s) => ({ ...s, contributions: s.contributions.filter((c) => c !== dues(m.id)) }))} />
        ))}
      </div>
      {coverIds.length > 0 && (
        <>
          <h2 className="eyebrow" style={{ margin: "10px 0 0" }}>Overtime and trades this shift</h2>
          <div className="list">
            {coverIds.map((id) => {
              const p = coverPaid(id);
              return (
                <PayRow key={id} name={memberName(shift, id)} amount={coverAmount(id)} paid={!!p} paidAmount={p?.amount}
                  onSave={(v) => setAmount(`${tourId}|${id}`, v)}
                  onPaid={() => updateShift((s) => ({ ...s, settlements: [...s.settlements, { id: newId("pay"), date: today, from: id, to: "kitty", amount: coverAmount(id), tourId }] }))}
                  onUndo={() => updateShift((s) => ({ ...s, settlements: s.settlements.filter((x) => x !== p) }))} />
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
