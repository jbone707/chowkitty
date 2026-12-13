import { useState, type FormEvent } from "react";
import { ReceiptScan } from "../components/ReceiptScan";
import { centsToInput, formatMoney, mealKindLabel, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { addReceiptTo, nextMeal } from "../lib/tour";
import { finish, focusMeal, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MemberId, Receipt } from "../lib/types";

/**
 * The cook adds the store receipt; anyone who picked up something forgotten adds
 * theirs too. A receipt is for all of the shift's open meals unless you pick some;
 * several meals share it by plates. Scanning is optional: typing the total is enough.
 */
export function AddReceipt({ onSaved }: { onSaved: (msg: string) => void }) {
  const { shift, data, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Add a Receipt");
  const tour = shift.tour;
  const meal = tour && (tour.meals.find((m) => m.id === focusMeal() && m.status === "open") ?? nextMeal(tour));
  const open = tour ? tour.meals.filter((m) => m.status === "open") : [];

  const [scanned, setScanned] = useState<Receipt | null>(null);
  const [amountText, setAmountText] = useState("");
  const [by, setBy] = useState<MemberId>(data.meId);
  const [pickBy, setPickBy] = useState(false);
  const [tried, setTried] = useState(false);
  // null = all of the shift's open meals.
  const [picked, setPicked] = useState<string[] | null>(null);
  const [pickMeals, setPickMeals] = useState(false);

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
  const multiDay = tour.days.length > 1;
  const mealName = (id: string) => {
    const m = open.find((x) => x.id === id)!;
    return `${multiDay ? `Day ${m.day + 1} ` : ""}${multiDay ? m.kind : mealKindLabel(m.kind)}`;
  };
  const chosen = picked ?? open.map((m) => m.id);
  const forLabel = picked === null ? "All meals" : picked.map(mealName).join(", ");
  function toggle(id: string) {
    const cur = picked ?? [];
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    // Picking every meal, or none, is the same as all meals.
    setPicked(next.length === 0 || next.length === open.length ? null : open.map((m) => m.id).filter((x) => next.includes(x)));
  }

  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!ok) return;
    const entry = { id: newId("receipt"), by, amount, receipt: scanned ? { ...scanned, total: amount } : null };
    updateShift((s) => addReceiptTo(s, chosen, entry));
    onSaved(`Receipt added: ${formatMoney(amount)} for ${picked === null ? "all of this shift's meals" : forLabel}.`);
    finish();
  }

  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Add a Receipt</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>
      <div className="field">
        <label htmlFor="receipt-amount">Receipt total {scanned && <span className="hint">from the receipt, tap to fix</span>}</label>
        <input id="receipt-amount" className="input money num" inputMode="decimal" value={amountText}
          onChange={(e) => setAmountText(e.target.value)} aria-invalid={tried && !ok} aria-describedby="amount-error" />
        {tried && !ok && <div id="amount-error" className="error">Enter the receipt total, like 42.10.</div>}
      </div>

      <ReceiptScan today={today} onChange={(r) => { setScanned(r); setAmountText(r ? centsToInput(r.total) : ""); }} />

      <div style={{ borderBottom: "1px solid var(--line)" }}>
        <button type="button" className="pick" aria-expanded={pickMeals} onClick={() => setPickMeals(!pickMeals)}
          style={{ width: "100%", borderBottom: "none", background: "none", border: "none", font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer" }}>
          <div style={{ minWidth: 0 }}>
            <div className="k">For</div>
            <div className="v">{forLabel}</div>
          </div>
          <span className="link-btn" style={{ padding: 0, minHeight: 0 }}>{pickMeals ? "Done" : "Pick meals"}</span>
        </button>
        {pickMeals && (
          <div className="stack" style={{ gap: 8, paddingBottom: 14 }}>
            {tour.days.map((_, d) => open.some((m) => m.day === d) && (
              <div key={d}>
                {multiDay && <div className="small" style={{ fontWeight: 700, marginBottom: 4 }}>Day {d + 1}</div>}
                <div className="chips" role="group" aria-label={`Day ${d + 1} meals`}>
                  {open.filter((m) => m.day === d).map((m) => (
                    <button type="button" key={m.id} className="chip" aria-pressed={picked !== null && picked.includes(m.id)} onClick={() => toggle(m.id)}>{mealKindLabel(m.kind)}</button>
                  ))}
                </div>
              </div>
            ))}
            <div className="small">Tap the meals this receipt is for. None picked means all meals. A receipt for several meals is shared by how many eat each one.</div>
          </div>
        )}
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
