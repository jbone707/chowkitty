import { useState, type FormEvent } from "react";
import { ReceiptScan } from "../components/ReceiptScan";
import { centsToInput, formatDate, formatMoney, mealKindLabel, mealOrder, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MemberId, Receipt } from "../lib/types";

/**
 * Anyone on the shift can add a receipt to the meal being cooked. Each receipt
 * adds to the meal's total. The treasurer still checks who ate and saves the meal.
 */
export function AddReceipt({ onSaved }: { onSaved: (msg: string) => void }) {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Add a Receipt");
  // Newest open meal first: that's usually the one being shopped for.
  const open = [...shift.openMeals].sort((a, b) => mealOrder(b).localeCompare(mealOrder(a)));
  const [mealId, setMealId] = useState(open[0]?.id ?? "");
  const meal = open.find((m) => m.id === mealId) ?? open[0];
  const mealName = (m: (typeof open)[number]) => `${memberName(shift, m.cook)}'s ${m.kind}` + (m.date === today ? "" : `, ${formatDate(m.date, today)}`);

  const [scanned, setScanned] = useState<Receipt | null>(null);
  const [amountText, setAmountText] = useState("");
  const [by, setBy] = useState<MemberId>(data.meId);
  const [pickBy, setPickBy] = useState(false);
  const [tried, setTried] = useState(false);

  if (!meal) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Add a Receipt</h1>
        <div className="card" style={{ padding: 16 }}>Nobody has said they're cooking yet. Tap "I'm cooking" on the Shift screen first.</div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }

  const amount = parseMoney(amountText);
  const ok = amount !== null && amount > 0;
  const soFar = meal.receipts.reduce((a, r) => a + r.amount, 0);

  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ok || !meal) return;
    const entry = { id: newId("receipt"), by, amount, receipt: scanned ? { ...scanned, total: amount } : null };
    updateShift((s) => ({ ...s, openMeals: s.openMeals.map((m) => (m.id === meal.id ? { ...m, receipts: [...m.receipts, entry] } : m)) }));
    onSaved(`Receipt added. ${mealName(meal)} is ${formatMoney(soFar + amount)} so far. The treasurer will finish it.`);
    go("home");
  }

  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Add a Receipt</h1>
        <a href={href("home")} className="link-btn muted" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Cancel</a>
      </div>
      <p className="lede" style={{ margin: 0 }}>
        For {mealName(meal)}{meal.receipts.length ? `, ${formatMoney(soFar)} so far` : ""}.
      </p>
      {open.length > 1 && (
        <div className="chips" role="group" aria-label="Which meal is this receipt for">
          {open.map((m) => (
            <button type="button" key={m.id} className="chip" aria-pressed={m.id === meal.id} onClick={() => setMealId(m.id)}>
              {mealKindLabel(m.kind)} ({memberName(shift, m.cook)})
            </button>
          ))}
        </div>
      )}

      <ReceiptScan today={today} onChange={(r) => { setScanned(r); setAmountText(r ? centsToInput(r.total) : ""); }} />

      <div className="field">
        <label htmlFor="receipt-amount">Receipt total {scanned && <span className="hint">from the receipt, tap to fix</span>}</label>
        <input id="receipt-amount" className="input money num" inputMode="decimal" value={amountText}
          onChange={(e) => setAmountText(e.target.value)} aria-invalid={tried && !ok} aria-describedby="amount-error" />
        {tried && !ok && <div id="amount-error" className="error">Enter the receipt total, like 42.10.</div>}
      </div>

      <div style={{ borderBottom: "1px solid var(--line)" }}>
        <div className="pick" style={{ borderBottom: "none" }}>
          <div style={{ minWidth: 0 }}>
            <div className="k">Paid at the store</div>
            <div className="v">{memberName(shift, by)}{by === data.meId ? " (you)" : ""}</div>
          </div>
          <button type="button" className="link-btn" aria-expanded={pickBy} onClick={() => setPickBy(!pickBy)}>{pickBy ? "Done" : "Change"}</button>
        </div>
        {pickBy && (
          <div className="chips" style={{ paddingBottom: 14 }}>
            {shift.members.map((m) => (
              <button type="button" key={m.id} className="chip" aria-pressed={by === m.id} onClick={() => { setBy(m.id); setPickBy(false); }}>{m.name}</button>
            ))}
          </div>
        )}
      </div>

      <button type="submit" className="btn primary" disabled={tried && !ok}>Add receipt</button>
    </form>
  );
}
