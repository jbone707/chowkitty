import { useState, type FormEvent } from "react";
import { ReceiptIcon, SpinnerIcon } from "../components/icons";
import { centsToInput, formatDate, formatMoney, parseMoney, plural } from "../lib/format";
import { newId } from "../lib/ids";
import { receiptIsSample, scanReceipt } from "../lib/receipt";
import { afterCooked } from "../lib/rotation";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Meal, MemberId, Payer, Receipt } from "../lib/types";

type Scan = { state: "none" } | { state: "reading" } | { state: "done"; receipt: Receipt } | { state: "failed"; message: string };

export function LogMeal({ onSaved }: { onSaved: (msg: string) => void }) {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Log a Meal");
  const everyone = shift.members.map((m) => m.id);
  const defaultPayer: Payer = everyone.includes(data.meId) ? data.meId : everyone[0];

  const [title, setTitle] = useState("");
  const [totalText, setTotalText] = useState("");
  const [cook, setCook] = useState<MemberId | null>(shift.rotation[0] ?? null);
  const [payer, setPayer] = useState<Payer>(defaultPayer);
  const [eaters, setEaters] = useState<MemberId[]>(everyone);
  const [scan, setScan] = useState<Scan>({ state: "none" });
  const [tried, setTried] = useState(false);

  const total = parseMoney(totalText);
  const totalOk = total !== null && total > 0;
  const canSave = totalOk && eaters.length > 0;
  const reimbursed = payer !== "kitty" && shift.reimburse === "kitty";
  const share = canSave ? Math.round(total / eaters.length) : 0;

  async function onPhoto(file: File | undefined) {
    if (!file) return;
    setScan({ state: "reading" });
    const res = await scanReceipt(file, today);
    if (!res.ok) {
      setScan({ state: "failed", message: res.message });
      return;
    }
    setScan({ state: "done", receipt: res.receipt });
    setTotalText(centsToInput(res.receipt.total));
  }

  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!canSave) return;
    const meal: Meal = {
      id: newId("meal"),
      date: today,
      title: title.trim() || "Shift meal",
      total,
      payer,
      cook,
      eaters,
      kittyReimbursed: reimbursed,
      receipt: scan.state === "done" ? { ...scan.receipt, total } : null,
    };
    updateShift((s) => ({
      ...s,
      meals: [meal, ...s.meals],
      rotation: cook ? afterCooked(s.rotation, cook) : s.rotation,
    }));
    onSaved(
      `Saved. ${formatMoney(share)} a plate.` +
        (reimbursed ? ` The kitty pays ${memberName(shift, payer)} back.` : payer === "kitty" ? "" : ` Eaters pay ${memberName(shift, payer)} back.`),
    );
    go("home");
  }

  const toggleEater = (id: MemberId) =>
    setEaters((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));

  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Log a Meal</h1>
        <a href={href("home")} className="link-btn muted" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Cancel</a>
      </div>

      {(scan.state === "none" || scan.state === "failed") && (
        <div className="stack" style={{ gap: 8 }}>
          <label className="scan">
            <input type="file" accept="image/*" capture="environment" onChange={(e) => onPhoto(e.target.files?.[0])} />
            <ReceiptIcon />
            <span>
              <span style={{ display: "block", fontSize: 16, fontWeight: 700 }}>Scan the receipt</span>
              <span className="small" style={{ display: "block", fontSize: 13, marginTop: 2 }}>
                Snap a photo and we'll fill in the store, items and total. Or type it in below.
                {receiptIsSample && " In this preview, any photo shows a sample receipt."}
              </span>
            </span>
          </label>
          {scan.state === "failed" && <div className="error" role="alert">{scan.message}</div>}
        </div>
      )}

      {scan.state === "reading" && (
        <div className="scan-busy" role="status">
          <SpinnerIcon />
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Reading your receipt…</div>
            <div className="small" style={{ fontSize: 13, color: "#cfcac0", marginTop: 2 }}>Finding the store, items and total</div>
          </div>
        </div>
      )}

      {scan.state === "done" && (
        <div className="receipt">
          <div className="receipt-head">
            <span>Read from your receipt. Check it before you save.</span>
            <button type="button" className="link-btn" style={{ color: "var(--green-ink)", fontSize: 13, flexShrink: 0 }}
              onClick={() => { setScan({ state: "none" }); setTotalText(""); }}>
              Retake
            </button>
          </div>
          <div className="row" style={{ borderBottom: "1px solid var(--line-soft)" }}>
            <div>
              <div style={{ fontWeight: 700 }}>{scan.receipt.store || "Store not found"}</div>
              {scan.receipt.date && <div className="small">{formatDate(scan.receipt.date, today)}</div>}
            </div>
            <div className="small">{plural(scan.receipt.items.length, "item")}</div>
          </div>
          {scan.receipt.items.map((it, i) => (
            <div className="item" key={i}><span>{it.name}</span><span className="num muted">{formatMoney(it.amount)}</span></div>
          ))}
          <div className="item" style={{ borderTop: "1px solid var(--line-soft)", fontWeight: 700, padding: "10px 14px 12px" }}>
            <span>Total on receipt</span><span className="num">{formatMoney(scan.receipt.total)}</span>
          </div>
        </div>
      )}

      <div className="field">
        <label htmlFor="meal-title">What's for chow?</label>
        <input id="meal-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      </div>

      <div className="field">
        <label htmlFor="meal-total">
          Receipt total <span className="hint">{scan.state === "done" ? "filled from the receipt, tap to fix" : "in dollars"}</span>
        </label>
        <input id="meal-total" className="input money num" inputMode="decimal" value={totalText}
          onChange={(e) => setTotalText(e.target.value)} aria-invalid={tried && !totalOk} aria-describedby="total-error" />
        {tried && !totalOk && <div id="total-error" className="error">Enter the receipt total, like 84.50.</div>}
      </div>

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 8 }}>Who cooked? <span className="hint">Next in the rotation is picked</span></legend>
        <div className="chips">
          {shift.rotation.map((id) => (
            <button type="button" key={id} className="chip" aria-pressed={cook === id} onClick={() => setCook(cook === id ? null : id)}>
              {memberName(shift, id)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 8 }}>Who paid at the store?</legend>
        <div className="chips">
          {[...everyone, "kitty" as const].map((id) => (
            <button type="button" key={id} className="chip" aria-pressed={payer === id} onClick={() => setPayer(id)}>
              {id === "kitty" ? "Kitty card" : memberName(shift, id)}
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="section-head" style={{ margin: "0 0 8px" }}>
          <legend className="label" style={{ float: "left" }}>Who ate? <span className="hint">{eaters.length} of {everyone.length}</span></legend>
          <button type="button" className="link-btn" onClick={() => setEaters(eaters.length === everyone.length ? [] : everyone)}>
            {eaters.length === everyone.length ? "Clear" : "Everyone"}
          </button>
        </div>
        <div className="chips">
          {shift.members.map((m) => (
            <button type="button" key={m.id} className="chip" aria-pressed={eaters.includes(m.id)} onClick={() => toggleEater(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
        {tried && eaters.length === 0 && <div className="error" style={{ marginTop: 8 }}>Pick at least one person who ate.</div>}
      </fieldset>

      <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <div className="small" style={{ fontWeight: 600 }}>Each person's share</div>
          <div className="small" style={{ marginTop: 2 }}>
            {payer === "kitty" ? "Paid from the kitty, nobody owes" : reimbursed ? `Kitty pays ${memberName(shift, payer)} back` : `Eaters pay ${memberName(shift, payer)} back`}
          </div>
        </div>
        <div className="big num owes" style={{ fontSize: 26 }}>{formatMoney(share)}</div>
      </div>

      <button type="submit" className="btn primary" disabled={tried && !canSave}>Save meal</button>
    </form>
  );
}
