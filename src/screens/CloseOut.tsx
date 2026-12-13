import { useState, type FormEvent, type ReactNode } from "react";
import { ReceiptScan } from "../components/ReceiptScan";
import { centsToInput, formatMoney, mealKindLabel, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { afterCooked } from "../lib/rotation";
import { crewCheck, mainShopper, mealShares } from "../lib/ledger";
import { addDays, mealEaters, nextMeal, peopleHere, receiptsTotal, resolveCooks, shiftCook } from "../lib/tour";
import { finish, focusMeal, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Meal, Member, MemberId, Receipt } from "../lib/types";

// The treasurer closes out a meal: check who ate, then save. Only treasurers log meals.
export function CloseOut({ onSaved }: { onSaved: (msg: string) => void }) {
  const { shift, isTreasurer } = useStore();
  usePageTitle("Close Out a Meal");
  const tour = shift.tour;
  const meal = tour && (tour.meals.find((m) => m.id === focusMeal() && m.status === "open") ?? nextMeal(tour));
  if (!isTreasurer || !tour || !meal) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Close Out a Meal</h1>
        <div className="card" style={{ padding: 16 }}>
          {isTreasurer ? "There's no meal open right now." : `Only the treasurer logs meals. Add your receipt from This Shift and ${memberName(shift, shift.treasurerId)} will close it out.`}
        </div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }
  return <CloseOutForm key={meal.id} mealId={meal.id} onSaved={onSaved} />;
}

function CloseOutForm({ mealId, onSaved }: { mealId: string; onSaved: (msg: string) => void }) {
  const { shift, updateShift, today } = useStore();
  const tour = shift.tour!;
  const planned = tour.meals.find((m) => m.id === mealId)!;
  const cook = resolveCooks(shift, tour).get(mealId) ?? null;
  const receipts = planned.receipts;
  const fromReceipts = receipts.length > 0;
  const isCrew = crewCheck(shift);
  const here = peopleHere(shift, tour, planned.day);
  const dayDate = tour.start;

  const [totalText, setTotalText] = useState("");
  const [scanned, setScanned] = useState<Receipt | null>(null);
  const [eaters, setEaters] = useState<MemberId[]>(() => mealEaters(shift, tour, planned));
  const [extras, setExtras] = useState<Member[]>([]);
  const [extraName, setExtraName] = useState("");
  const [extraErr, setExtraErr] = useState("");
  const [vendored, setVendored] = useState(false);
  const [kittyCard, setKittyCard] = useState(false);
  const [tried, setTried] = useState(false);
  const [open, setOpen] = useState<null | "eaters" | "more">(null);

  const total = fromReceipts ? receiptsTotal(planned) : parseMoney(totalText) ?? 0;
  const totalOk = total > 0;
  const canSave = totalOk && eaters.length > 0;
  const payer = kittyCard ? "kitty" : fromReceipts ? receipts[0].by : cook && isCrew(cook) ? cook : shift.treasurerId;
  const kittyPays = shift.settleMode === "kitty" && payer !== "kitty";
  // Set amount: the kitty pays the shopper back; people already owe their set amount from roll call.
  const setAmount = shift.costMode === "set";
  const kittyPaysBack = (kittyPays || setAmount) && payer !== "kitty";
  const roundUp = !setAmount && shift.roundUp && payer !== "kitty" && !kittyPays;
  const draft = { total, eaters, roundUp, setAmount, payer, receipts: fromReceipts ? receipts : undefined } as Pick<Meal, "total" | "eaters" | "roundUp" | "setAmount" | "payer" | "receipts">;
  const budget = setAmount ? shift.charges.filter((c) => c.tourId === tour.id).reduce((a, c) => a + c.amount, 0) : 0;
  const spent = setAmount ? shift.meals.filter((m) => m.tourId === tour.id).reduce((a, m) => a + m.total, 0) + total : 0;
  const { shares, extra } = canSave ? mealShares(draft, isCrew) : { shares: new Map<MemberId, number>(), extra: 0 };
  const crewShare = [...shares].find(([id]) => isCrew(id))?.[1] ?? 0;
  const nonCrew = eaters.filter((id) => !isCrew(id));
  const shopperTo = canSave ? mainShopper({ ...draft, id: "", date: "", title: "", cook, eaters, kittyReimbursed: kittyPaysBack, receipt: null } as Meal) : payer;
  const people = [...here.map((id) => ({ id, name: memberName(shift, id) })), ...extras];
  const shopperNames = fromReceipts ? [...new Set(receipts.map((r) => memberName(shift, r.by)))].join(" and ") : kittyCard ? "Kitty card" : memberName(shift, payer);

  function addExtra(e: FormEvent) {
    e.preventDefault();
    if (!extraName.trim()) return setExtraErr("Enter their name, like Alex P.");
    setExtraErr("");
    const g: Member = { id: newId("guest"), name: extraName.trim(), role: "Guest" };
    setExtras((l) => [...l, g]);
    setEaters((l) => [...l, g.id]);
    setExtraName("");
  }

  function save(e: FormEvent) {
    e.preventDefault();
    setTried(true);
    if (!canSave) return;
    const meal: Meal = {
      id: newId("meal"),
      date: addDays(dayDate, planned.day),
      kind: planned.kind,
      tourId: tour.id,
      day: planned.day,
      title: planned.menu || (vendored ? `${mealKindLabel(planned.kind)} out` : mealKindLabel(planned.kind)),
      total,
      payer,
      cook: vendored ? null : cook,
      vendored,
      eaters,
      kittyReimbursed: kittyPaysBack,
      roundUp,
      ...(setAmount ? { setAmount: true } : {}),
      receipt: fromReceipts ? receipts.find((r) => r.receipt)?.receipt ?? null : scanned ? { ...scanned, total } : null,
      ...(fromReceipts ? { receipts } : {}),
    };
    // The rotation moves once per shift, for the shift's cook. A one-meal fill-in, a cover
    // or a guest cook never moves it, so the person whose turn it was stays on top.
    const sc = shiftCook(shift, tour, planned.day);
    const counts = !planned.cook && sc && shift.rotation.includes(sc) && !(tour.rotated ?? []).includes(sc);
    updateShift((s) => ({
      ...s,
      meals: [meal, ...s.meals],
      guests: [...s.guests, ...extras.filter((g) => eaters.includes(g.id))],
      rotation: counts ? afterCooked(s.rotation, sc!) : s.rotation,
      // Covers on a set amount pay whoever bought the day's first meal.
      charges: s.charges.map((c) => (c.tourId === tour.id && c.day === planned.day && c.to === null ? { ...c, to: mainShopper(meal) } : c)),
      tour: s.tour && { ...s.tour, rotated: counts ? [...(s.tour.rotated ?? []), sc!] : s.tour.rotated, meals: s.tour.meals.map((m) => (m.id === mealId ? { ...m, status: "done" as const, mealId: meal.id } : m)) },
    }));
    const due = nonCrew.length ? ` ${nonCrew.length === 1 ? memberName({ ...shift, guests: [...shift.guests, ...extras] }, nonCrew[0]) + " pays" : nonCrew.length + " non-crew pay"} ${memberName(shift, shopperTo)} today.` : "";
    onSaved(`${mealKindLabel(planned.kind)} logged.${setAmount ? ` The kitty pays ${shopperNames} back.` : ` ${formatMoney(crewShare)} a plate.`}${due}`);
    finish();
  }

  const toggleEater = (id: MemberId) => setEaters((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));

  return (
    <form className="stack-lg" onSubmit={save} noValidate>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Close Out {mealKindLabel(planned.kind)}</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>
      <p className="lede" style={{ margin: 0 }}>
        {cook ? `${memberName(shift, cook)} cooked` : "Nobody cooked"}{planned.menu ? `: ${planned.menu}` : ""}. Check who ate and save.
      </p>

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
            <div className="num big" style={{ fontSize: 22 }}>{formatMoney(total)}</div>
          </div>
        </section>
      ) : (
        <>
          <ReceiptScan today={today} onChange={(r) => { setScanned(r); setTotalText(r ? centsToInput(r.total) : ""); }} />
          <div className="field">
            <label htmlFor="meal-total">Receipt total</label>
            <input id="meal-total" className="input money num" inputMode="decimal" value={totalText}
              onChange={(e) => setTotalText(e.target.value)} aria-invalid={tried && !totalOk} aria-describedby="total-error" />
            {tried && !totalOk && <div id="total-error" className="error">Enter the receipt total, like 84.50.</div>}
          </div>
        </>
      )}

      <div>
        <div className="pick"><div style={{ minWidth: 0 }}><div className="k">Paid at the store</div><div className="v">{shopperNames}</div></div></div>
        <Pick label="Who ate" value={eaters.length === people.length ? `Everyone here (${people.length})` : `${eaters.length} of ${people.length}`}
          open={open === "eaters"} onToggle={() => setOpen(open === "eaters" ? null : "eaters")}>
          {people.map((p) => (
            <button type="button" key={p.id} className="chip" aria-pressed={eaters.includes(p.id)} onClick={() => toggleEater(p.id)}>
              {p.name}{isCrew(p.id) ? "" : " (not crew)"}
            </button>
          ))}
          <div className="field" style={{ width: "100%", marginTop: 6 }}>
            <label htmlFor="extra">Someone else ate</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="extra" className="input" value={extraName} autoComplete="off" onChange={(e) => setExtraName(e.target.value)} aria-describedby="extra-error" />
              <button type="button" className="btn" onClick={addExtra}>Add</button>
            </div>
            {extraErr && <div id="extra-error" className="error">{extraErr}</div>}
          </div>
        </Pick>
        {tried && eaters.length === 0 && <div className="error" style={{ marginTop: 8 }}>Pick at least one person who ate.</div>}
        <Pick label="Anything else" value={vendored ? "Ate out (vendored)" : kittyCard ? "Paid with the kitty card" : "Cooked at the station"}
          open={open === "more"} onToggle={() => setOpen(open === "more" ? null : "more")}>
          <button type="button" className="chip" aria-pressed={vendored} onClick={() => setVendored(!vendored)}>Ate out (vendored)</button>
          {!fromReceipts && <button type="button" className="chip" aria-pressed={kittyCard} onClick={() => setKittyCard(!kittyCard)}>Paid with the kitty card</button>}
        </Pick>
      </div>

      {canSave && (
        <div className="small" style={{ fontSize: 14, textAlign: "center" }}>
          {!setAmount && <><strong className="num" style={{ color: "var(--ink)" }}>{formatMoney(crewShare)}</strong> a plate.{" "}</>}
          {payer === "kitty" ? "Paid from the kitty." : kittyPaysBack ? `The kitty pays ${shopperNames} back.` : `Crew pay ${shopperNames} back.`}
          {extra > 0 && ` Rounded up: ${formatMoney(extra)} to the kitty.`}
          {setAmount && budget > 0 && (spent > budget ? ` Shift is ${formatMoney(spent - budget)} over budget: the kitty covers it.` : ` Shift budget ${formatMoney(budget)}, ${formatMoney(spent)} spent.`)}
          {nonCrew.length > 0 && ` ${nonCrew.length === 1 ? "1 person not on the crew pays" : nonCrew.length + " people not on the crew pay"} ${memberName(shift, shopperTo)} today.`}
        </div>
      )}

      <button type="submit" className="btn primary" disabled={tried && !canSave}>Save {planned.kind}</button>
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
