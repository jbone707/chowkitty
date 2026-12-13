import { useState, type FormEvent, type ReactNode } from "react";
import { ReceiptScan } from "../components/ReceiptScan";
import { MEAL_KINDS, centsToInput, formatDate, formatMoney, mealKindLabel, mealKindNow, mealOrder, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { afterCooked } from "../lib/rotation";
import { mealShares, roundUpToDollar } from "../lib/ledger";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Meal, MealKind, Member, MemberId, OpenMeal, Payer, Receipt } from "../lib/types";

// Only the treasurer and active co-treasurers log meals, so crew can't change the books by accident.
export function LogMeal({ onSaved }: { onSaved: (msg: string) => void }) {
  const { isTreasurer, shift } = useStore();
  if (!isTreasurer) return <TreasurerOnly treasurer={memberName(shift, shift.treasurerId)} />;
  // Finish the oldest waiting meal first (day 1 of a 48 before day 2).
  const open = [...shift.openMeals].sort((a, b) => mealOrder(a).localeCompare(mealOrder(b)))[0];
  return <LogMealForm key={open?.id ?? "new"} open={open} onSaved={onSaved} />;
}

function TreasurerOnly({ treasurer }: { treasurer: string }) {
  usePageTitle("Log a Meal");
  return (
    <div className="stack" style={{ gap: 16 }}>
      <h1>Log a Meal</h1>
      <div className="card" style={{ padding: 16 }}>
        Only the treasurer logs meals. If you bought groceries, add your receipt from the Shift screen, or give it to {treasurer}.
      </div>
      <a className="btn" href={href("home")}>Back to the shift</a>
    </div>
  );
}

function LogMealForm({ open: openMeal, onSaved }: { open: OpenMeal | undefined; onSaved: (msg: string) => void }) {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Log a Meal");
  const everyone = shift.members.map((m) => m.id);
  const defaultPayer: Payer = everyone.includes(data.meId) ? data.meId : everyone[0];
  const receipts = openMeal?.receipts ?? [];
  const fromReceipts = receipts.length > 0;
  const mealDate = openMeal?.date ?? today;

  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<MealKind>(openMeal?.kind ?? mealKindNow());
  const [totalText, setTotalText] = useState("");
  const [scanned, setScanned] = useState<Receipt | null>(null);
  const [cook, setCook] = useState<MemberId | null>(openMeal?.cook ?? shift.rotation[0] ?? null);
  const [vendored, setVendored] = useState(false);
  const [payer, setPayer] = useState<Payer>(fromReceipts ? receipts[0].by : defaultPayer);
  const [eaters, setEaters] = useState<MemberId[]>(everyone);
  const [fillIns, setFillIns] = useState<Member[]>([]);
  const [fillInName, setFillInName] = useState("");
  const [fillInErr, setFillInErr] = useState("");
  const [tried, setTried] = useState(false);
  const [confirmDrop, setConfirmDrop] = useState(false);
  const [open, setOpen] = useState<null | "kind" | "payer" | "eaters" | "cook" | "title">(null);
  const toggle = (k: NonNullable<typeof open>) => setOpen(open === k ? null : k);

  const total = fromReceipts ? receipts.reduce((a, r) => a + r.amount, 0) : parseMoney(totalText);
  const totalOk = total !== null && total > 0;
  const canSave = totalOk && eaters.length > 0;
  const reimbursed = payer !== "kitty" && shift.reimburse === "kitty";
  // Round-up only applies when eaters pay the shopper back.
  const roundUp = shift.roundUp && payer !== "kitty" && !reimbursed;
  const share = canSave ? (roundUp ? roundUpToDollar(Math.round(total / eaters.length)) : Math.round(total / eaters.length)) : 0;
  const extra = canSave && roundUp ? mealShares({ total, eaters, roundUp }).extra : 0;
  const shoppers = [...new Set(receipts.map((r) => r.by))];
  const shopperNames = fromReceipts ? shoppers.map((id) => memberName(shift, id)).join(" and ") : memberName(shift, payer);

  function addFillIn(e: FormEvent) {
    e.preventDefault();
    if (!fillInName.trim()) return setFillInErr("Enter the fill-in's name, like Alex P.");
    setFillInErr("");
    const g: Member = { id: newId("guest"), name: fillInName.trim(), role: "Fill-in" };
    setFillIns((l) => [...l, g]);
    setEaters((l) => [...l, g.id]);
    setFillInName("");
  }

  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!canSave) return;
    const meal: Meal = {
      id: newId("meal"),
      date: mealDate,
      kind,
      title: title.trim() || (vendored ? `${mealKindLabel(kind)} out` : mealKindLabel(kind)),
      total,
      payer,
      cook: vendored ? null : cook,
      vendored,
      eaters,
      kittyReimbursed: reimbursed,
      roundUp,
      receipt: fromReceipts ? receipts.find((r) => r.receipt)?.receipt ?? null : scanned ? { ...scanned, total } : null,
      ...(fromReceipts ? { receipts } : {}),
    };
    const usedFillIns = fillIns.filter((g) => eaters.includes(g.id));
    updateShift((s) => ({
      ...s,
      meals: [meal, ...s.meals],
      openMeals: openMeal ? s.openMeals.filter((m) => m.id !== openMeal.id) : s.openMeals,
      guests: [...s.guests, ...usedFillIns],
      // "I'm cooking" already moved the cook down. A vendored meal is nobody's turn.
      rotation: !openMeal && cook && !vendored ? afterCooked(s.rotation, cook) : s.rotation,
    }));
    const payBack = fromReceipts && shoppers.length > 1 ? "each shopper" : memberName(shift, payer);
    onSaved(
      `Saved. ${formatMoney(share)} a plate.` + (extra ? ` ${formatMoney(extra)} rounds up to the kitty.` : "") +
        (reimbursed ? ` The kitty pays ${payBack} back.` : payer === "kitty" ? "" : ` Eaters pay ${payBack} back.`),
    );
    go("home");
  }

  function drop() {
    if (!openMeal) return;
    updateShift((s) => ({ ...s, openMeals: s.openMeals.filter((m) => m.id !== openMeal.id) }));
    onSaved(`Dropped ${memberName(shift, openMeal.cook)}'s ${openMeal.kind}.`);
    go("home");
  }

  const toggleEater = (id: MemberId) =>
    setEaters((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  const people = [...shift.members, ...fillIns];

  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Log a Meal</h1>
        <a href={href("home")} className="link-btn muted" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Cancel</a>
      </div>

      {openMeal && (
        <p className="lede" style={{ margin: 0 }}>
          {memberName(shift, openMeal.cook)} cooked {openMeal.kind}, {openMeal.date === today ? "today" : formatDate(openMeal.date, today)}. Check who ate and save.
        </p>
      )}

      {fromReceipts ? (
        <section aria-label="Receipts" className="card" style={{ padding: 0 }}>
          {receipts.map((r) => (
            <div className="row" key={r.id} style={{ padding: "10px 14px", borderBottom: "1px solid var(--line-soft)" }}>
              <div>
                <div style={{ fontWeight: 600 }}>{memberName(shift, r.by)}</div>
                <div className="small">{r.receipt?.store || "Typed in"}</div>
              </div>
              <div className="num" style={{ fontWeight: 600 }}>{formatMoney(r.amount)}</div>
            </div>
          ))}
          <div className="row" style={{ padding: "12px 14px" }}>
            <div style={{ fontWeight: 700 }}>Total</div>
            <div className="num big" style={{ fontSize: 22 }}>{formatMoney(total ?? 0)}</div>
          </div>
        </section>
      ) : (
        <>
          <ReceiptScan today={today} onChange={(r) => { setScanned(r); setTotalText(r ? centsToInput(r.total) : ""); }} />
          <div className="field">
            <label htmlFor="meal-total">
              Receipt total {scanned && <span className="hint">from the receipt, tap to fix</span>}
            </label>
            <input id="meal-total" className="input money num" inputMode="decimal" value={totalText}
              onChange={(e) => setTotalText(e.target.value)} aria-invalid={tried && !totalOk} aria-describedby="total-error" />
            {tried && !totalOk && <div id="total-error" className="error">Enter the receipt total, like 84.50.</div>}
          </div>
        </>
      )}
      {openMeal && <a className="link-btn" href={href("receipt")} style={{ padding: 0, textDecoration: "none" }}>+ Add another receipt</a>}

      <div>
        <Pick label="Which meal" value={mealKindLabel(kind)} open={open === "kind"} onToggle={() => toggle("kind")}>
          {MEAL_KINDS.map((k) => (
            <button type="button" key={k} className="chip" aria-pressed={kind === k} onClick={() => { setKind(k); setOpen(null); }}>{mealKindLabel(k)}</button>
          ))}
        </Pick>
        {fromReceipts ? (
          <div className="pick"><div style={{ minWidth: 0 }}><div className="k">Paid at the store</div><div className="v">{shopperNames}</div></div></div>
        ) : (
          <Pick label="Paid at the store" value={payer === "kitty" ? "Kitty card" : memberName(shift, payer)} open={open === "payer"} onToggle={() => toggle("payer")}>
            {[...everyone, "kitty" as const].map((id) => (
              <button type="button" key={id} className="chip" aria-pressed={payer === id} onClick={() => { setPayer(id); setOpen(null); }}>
                {id === "kitty" ? "Kitty card" : memberName(shift, id)}
              </button>
            ))}
          </Pick>
        )}
        <Pick label="Who ate" value={eaters.length === people.length ? `Everyone (${people.length})` : `${eaters.length} of ${people.length}`}
          open={open === "eaters"} onToggle={() => toggle("eaters")}>
          {people.map((m) => (
            <button type="button" key={m.id} className="chip" aria-pressed={eaters.includes(m.id)} onClick={() => toggleEater(m.id)}>
              {m.name}{m.role === "Fill-in" ? " (fill-in)" : ""}
            </button>
          ))}
          <div className="field" style={{ width: "100%", marginTop: 6 }}>
            <label htmlFor="fill-in">Add a fill-in from another shift</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="fill-in" className="input" value={fillInName} autoComplete="off" onChange={(e) => setFillInName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addFillIn(e); }} aria-describedby="fill-in-error" />
              <button type="button" className="btn" onClick={addFillIn}>Add</button>
            </div>
            {fillInErr && <div id="fill-in-error" className="error">{fillInErr}</div>}
          </div>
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
        <Pick label="Name" value={title.trim() || "Add a name (optional)"} open={open === "title"} onToggle={() => toggle("title")}>
          <label htmlFor="meal-title" className="sr-only">What's for chow?</label>
          <input id="meal-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" autoFocus />
        </Pick>
      </div>

      {canSave && (
        <div className="small" style={{ fontSize: 14, textAlign: "center" }}>
          <strong className="num" style={{ color: "var(--ink)" }}>{formatMoney(share)}</strong> each.{" "}
          {payer === "kitty" ? "Paid from the kitty." : reimbursed ? `The kitty pays ${shopperNames} back.` : `Eaters pay ${shopperNames} back.`}
          {extra > 0 && ` Rounded up: ${formatMoney(extra)} to the kitty.`}
        </div>
      )}

      <button type="submit" className="btn primary" disabled={tried && !canSave}>Save meal</button>

      {openMeal && (
        confirmDrop ? (
          <div className="card" style={{ padding: 14 }} role="alert">
            <div style={{ marginBottom: 10 }}>Drop this meal and its receipts? The rotation stays as it is.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" style={{ borderColor: "var(--red)", color: "var(--red)" }} onClick={drop}>Drop meal</button>
              <button type="button" className="btn ghost" onClick={() => setConfirmDrop(false)}>Keep it</button>
            </div>
          </div>
        ) : (
          <button type="button" className="link-btn muted" onClick={() => setConfirmDrop(true)}>Nobody cooked this after all</button>
        )
      )}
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
