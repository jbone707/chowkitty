import { useState, type FormEvent, type ReactNode } from "react";
import { ReceiptIcon, SpinnerIcon } from "../components/icons";
import { centsToInput, formatDate, formatMoney, parseMoney } from "../lib/format";
import { More } from "../components/More";
import { newId } from "../lib/ids";
import { receiptIsSample, scanReceipt } from "../lib/receipt";
import { afterCooked } from "../lib/rotation";
import { mealShares, roundUpToDollar } from "../lib/ledger";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Meal, MemberId, Payer, Receipt } from "../lib/types";

type Scan = { state: "none" } | { state: "reading" } | { state: "done"; receipt: Receipt } | { state: "failed"; message: string };

// Only the treasurer and active co-treasurers log meals, so crew can't change the books by accident.
export function LogMeal({ onSaved }: { onSaved: (msg: string) => void }) {
  const { isTreasurer, shift } = useStore();
  if (!isTreasurer) return <TreasurerOnly treasurer={memberName(shift, shift.treasurerId)} />;
  return <LogMealForm onSaved={onSaved} />;
}

function TreasurerOnly({ treasurer }: { treasurer: string }) {
  usePageTitle("Log a Meal");
  return (
    <div className="stack" style={{ gap: 16 }}>
      <h1>Log a Meal</h1>
      <div className="card" style={{ padding: 16 }}>
        Only the treasurer logs meals. If you bought groceries, give the receipt to {treasurer} and they'll add it.
      </div>
      <a className="btn" href={href("home")}>Back to the shift</a>
    </div>
  );
}

function LogMealForm({ onSaved }: { onSaved: (msg: string) => void }) {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Log a Meal");
  const everyone = shift.members.map((m) => m.id);
  const defaultPayer: Payer = everyone.includes(data.meId) ? data.meId : everyone[0];

  const [title, setTitle] = useState("");
  const [totalText, setTotalText] = useState("");
  const [cook, setCook] = useState<MemberId | null>(shift.rotation[0] ?? null);
  const [vendored, setVendored] = useState(false);
  const [payer, setPayer] = useState<Payer>(defaultPayer);
  const [eaters, setEaters] = useState<MemberId[]>(everyone);
  const [scan, setScan] = useState<Scan>({ state: "none" });
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState<null | "payer" | "eaters" | "cook" | "title">(null);
  const toggle = (k: NonNullable<typeof open>) => setOpen(open === k ? null : k);

  const total = parseMoney(totalText);
  const totalOk = total !== null && total > 0;
  const canSave = totalOk && eaters.length > 0;
  const reimbursed = payer !== "kitty" && shift.reimburse === "kitty";
  // Round-up only applies when eaters pay the shopper back.
  const roundUp = shift.roundUp && payer !== "kitty" && !reimbursed;
  const share = canSave ? (roundUp ? roundUpToDollar(Math.round(total / eaters.length)) : Math.round(total / eaters.length)) : 0;
  const extra = canSave && roundUp ? mealShares({ total, eaters, roundUp }).extra : 0;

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
      title: title.trim() || (vendored ? "Restaurant meal" : "Shift meal"),
      total,
      payer,
      cook: vendored ? null : cook,
      vendored,
      eaters,
      kittyReimbursed: reimbursed,
      roundUp,
      receipt: scan.state === "done" ? { ...scan.receipt, total } : null,
    };
    updateShift((s) => ({
      ...s,
      meals: [meal, ...s.meals],
      // A vendored meal is nobody's turn, so the rotation stays put.
      rotation: cook && !vendored ? afterCooked(s.rotation, cook) : s.rotation,
    }));
    onSaved(
      `Saved. ${formatMoney(share)} a plate.` + (extra ? ` ${formatMoney(extra)} rounds up to the kitty.` : "") +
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
                We'll fill in the total for you.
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
            <div className="num" style={{ fontWeight: 700 }}>{formatMoney(scan.receipt.total)}</div>
          </div>
          {scan.receipt.items.length > 0 && (
            <div style={{ padding: "0 10px" }}>
              <More label="See items">
                {scan.receipt.items.map((it, i) => (
                  <div className="item" key={i} style={{ padding: "6px 4px" }}><span>{it.name}</span><span className="num muted">{formatMoney(it.amount)}</span></div>
                ))}
              </More>
            </div>
          )}
        </div>
      )}

      <div className="field">
        <label htmlFor="meal-total">
          Receipt total {scan.state === "done" && <span className="hint">from the receipt, tap to fix</span>}
        </label>
        <input id="meal-total" className="input money num" inputMode="decimal" value={totalText}
          onChange={(e) => setTotalText(e.target.value)} aria-invalid={tried && !totalOk} aria-describedby="total-error" />
        {tried && !totalOk && <div id="total-error" className="error">Enter the receipt total, like 84.50.</div>}
      </div>

      <div>
        <Pick label="Paid at the store" value={payer === "kitty" ? "Kitty card" : memberName(shift, payer)} open={open === "payer"} onToggle={() => toggle("payer")}>
          {[...everyone, "kitty" as const].map((id) => (
            <button type="button" key={id} className="chip" aria-pressed={payer === id} onClick={() => { setPayer(id); setOpen(null); }}>
              {id === "kitty" ? "Kitty card" : memberName(shift, id)}
            </button>
          ))}
        </Pick>
        <Pick label="Who ate" value={eaters.length === everyone.length ? `Everyone (${everyone.length})` : `${eaters.length} of ${everyone.length}`}
          open={open === "eaters"} onToggle={() => toggle("eaters")}>
          {shift.members.map((m) => (
            <button type="button" key={m.id} className="chip" aria-pressed={eaters.includes(m.id)} onClick={() => toggleEater(m.id)}>
              {m.name}
            </button>
          ))}
        </Pick>
        {tried && eaters.length === 0 && <div className="error" style={{ marginTop: 8 }}>Pick at least one person who ate.</div>}
        <Pick label="Cooked" value={vendored ? "Vendored (restaurant)" : cook ? memberName(shift, cook) : "Nobody picked"}
          open={open === "cook"} onToggle={() => toggle("cook")}>
          {shift.rotation.map((id) => (
            <button type="button" key={id} className="chip" aria-pressed={!vendored && cook === id}
              onClick={() => { setCook(id); setVendored(false); setOpen(null); }}>
              {memberName(shift, id)}
            </button>
          ))}
          <button type="button" className="chip" aria-pressed={vendored} onClick={() => { setVendored(true); setOpen(null); }}>
            Vendored (restaurant)
          </button>
        </Pick>
        <Pick label="Meal" value={title.trim() || "Add a name (optional)"} open={open === "title"} onToggle={() => toggle("title")}>
          <label htmlFor="meal-title" className="sr-only">What's for chow?</label>
          <input id="meal-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" autoFocus />
        </Pick>
      </div>

      {canSave && (
        <div className="small" style={{ fontSize: 14, textAlign: "center" }}>
          <strong className="num" style={{ color: "var(--ink)" }}>{formatMoney(share)}</strong> each.{" "}
          {payer === "kitty" ? "Paid from the kitty." : reimbursed ? `The kitty pays ${memberName(shift, payer)} back.` : `Eaters pay ${memberName(shift, payer)} back.`}
          {extra > 0 && ` Rounded up: ${formatMoney(extra)} to the kitty.`}
        </div>
      )}

      <button type="submit" className="btn primary" disabled={tried && !canSave}>Save meal</button>
    </form>
  );
}

function Pick({ label, value, open, onToggle, children }: { label: string; value: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <div style={{ borderBottom: "1px solid var(--line)" }}>
      <div className="pick" style={{ borderBottom: "none" }}>
        <div style={{ minWidth: 0 }}>
          <div className="k">{label}</div>
          <div className="v">{value}</div>
        </div>
        <button type="button" className="link-btn" aria-expanded={open} onClick={onToggle}>{open ? "Done" : "Change"}</button>
      </div>
      {open && <div className="chips" style={{ paddingBottom: 14 }}>{children}</div>}
    </div>
  );
}
