import { useState, type FormEvent } from "react";
import { ReceiptScan } from "../components/ReceiptScan";
import { centsToInput, formatMoney, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { nextMeal, receiptsTotal, resolveCooks } from "../lib/tour";
import { finish, focusMeal, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MemberId, Receipt } from "../lib/types";

/**
 * The cook adds the store receipt; anyone who picked up something forgotten adds
 * theirs too. Each receipt adds to the meal, and whoever paid gets it back.
 */
export function AddReceipt({ onSaved }: { onSaved: (msg: string) => void }) {
  const { shift, data, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Add a Receipt");
  const tour = shift.tour;
  const meal = tour && (tour.meals.find((m) => m.id === focusMeal() && m.status === "open") ?? nextMeal(tour));
  const cook = tour && meal ? resolveCooks(shift, tour).get(meal.id) ?? null : null;

  const [scanned, setScanned] = useState<Receipt | null>(null);
  const [amountText, setAmountText] = useState("");
  const [by, setBy] = useState<MemberId>(data.meId);
  const [pickBy, setPickBy] = useState(false);
  const [tried, setTried] = useState(false);

  if (!tour || !meal) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Add a Receipt</h1>
        <div className="card" style={{ padding: 16 }}>There's no meal open right now.</div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }

  const amount = parseMoney(amountText);
  const ok = amount !== null && amount > 0;
  const soFar = receiptsTotal(meal);
  const forWhat = `${cook ? memberName(shift, cook) + "'s" : "the"} ${meal.kind}`;

  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ok || !meal) return;
    const entry = { id: newId("receipt"), by, amount, receipt: scanned ? { ...scanned, total: amount } : null };
    updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal.id ? { ...m, receipts: [...m.receipts, entry] } : m)) } }));
    onSaved(`Receipt added. ${forWhat[0].toUpperCase() + forWhat.slice(1)} is ${formatMoney(soFar + amount)} so far.`);
    finish();
  }

  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Add a Receipt</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>
      <p className="lede" style={{ margin: 0 }}>
        For {forWhat}{meal.receipts.length ? `, ${formatMoney(soFar)} so far` : ""}.
      </p>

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
          {isTreasurer && <button type="button" className="link-btn" aria-expanded={pickBy} onClick={() => setPickBy(!pickBy)}>{pickBy ? "Done" : "Change"}</button>}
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
