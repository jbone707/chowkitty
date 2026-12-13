import { useState, type FormEvent } from "react";
import { centsToInput, formatDate, formatMoney, formatMonth, formatSigned, monthOf, parseMoney } from "../lib/format";
import { crewCheck, duesPaid, kittySummary, mealShares, netBalances } from "../lib/ledger";
import { useCloud } from "../lib/cloudStore";
import { sendOwe } from "../lib/push";
import { coverTabs, owedReasons, priorOwed, setOwed, shiftOwed, shiftSpent, totalOwed } from "../lib/balance";
import { newId } from "../lib/ids";
import { go, href, usePageTitle } from "../lib/route";
import { paymentCheck } from "../lib/pay";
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
  // Still owed for this shift: regulars' shift amounts and anyone not on the shift.
  // Regulars' unpaid earlier shifts are on This Month (James, 2026-12-13).
  const coversOwe = coverTabs(shift).reduce((a, t) => a + t.amount, 0);
  const stillOwed = tour ? [...shiftOwed(shift).values()].filter((v) => v > 0).reduce((a, v) => a + v, 0) + coversOwe : 0;
  const cloud = useCloud();
  const [told, setTold] = useState("");
  const confirm = (v: boolean) => {
    updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, totalsConfirmed: v } }));
    setTold("");
    if (!v || !cloud) return;
    // Totals are in: a push to everyone who owes, to pay in one tap.
    const owe = [...netBalances(shift)].filter(([id, n]) => n < 0 && id !== "kitty").map(([id]) => id);
    const ids = [...new Set([...owe, ...coverTabs(shift).map((t) => t.from)])];
    if (ids.length) void cloud.saved().then((ok): Promise<"sent" | "none"> | "none" => (ok ? sendOwe(cloud.shiftId, ids) : "none")).then((r) => r === "sent" && setTold("Pay reminders sent."));
  };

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

      <CheckLink />

      {monthly ? <MonthList /> : <ShiftList />}

      {tour && (
        confirmed ? (
          <div className="card" style={{ padding: 14, background: "var(--green-tint)", borderColor: "transparent" }} role="status">
            <div style={{ fontWeight: 700, color: "var(--green-ink)" }}>✓ Totals confirmed. The crew can pay.{told ? ` ${told}` : ""}</div>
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
function PayRow({ name, amount, owedBack, paid, paidAmount, paidLabel, onSave, onPaid, onUndo, noButton, note, choices, split, visitor }: {
  name: string; amount: Cents; owedBack?: boolean; paid: boolean; paidAmount?: Cents; paidLabel?: string; noButton?: boolean; note?: string;
  /** Not a regular on this shift: highlighted, with a tag that says so. */
  visitor?: string;
  onSave?: (v: Cents) => void; onPaid: () => void; onUndo: () => void;
  /** Where the money went, picked when marking paid (a person owed money, or the kitty). */
  choices?: { label: string; run: () => void }[];
  /** Several people owed: split one payment across them and the kitty. Parts must add up to the amount. */
  split?: { targets: { id: string; label: string; start: Cents }[]; onSave: (parts: { id: string; amount: Cents }[]) => void };
}) {
  const [choosing, setChoosing] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const [parts, setParts] = useState<Record<string, string>>({});
  const [splitErr, setSplitErr] = useState("");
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
    <div className={visitor && !paid ? "row visitor" : "row"} style={{ padding: "6px 8px 6px 14px", minHeight: 56, flexWrap: "wrap" }}>
      <div style={{ fontWeight: 600, flex: 1, minWidth: 0 }}>{name}{visitor && <span className="tag-visitor">{visitor}</span>}{note && <div className="small" style={{ fontWeight: 400 }}>{note}</div>}</div>
      {paid ? (
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="num" style={{ fontWeight: 700, color: "var(--green-ink)" }}>✓ {paidLabel ?? (owedBack ? "Paid back" : "Paid")}{paidAmount ? ` ${formatMoney(paidAmount)}` : ""}</span>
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
            {amount === 0 ? "even" : owedBack ? formatMoney(amount) : formatSigned(-amount)}
          </button>
          {amount > 0 && !noButton && !choosing && !splitting && (
            <button type="button" className="btn" style={{ minHeight: 40, padding: "0 12px" }} aria-expanded={choices ? false : undefined}
              onClick={() => (choices?.length ? setChoosing(true) : onPaid())}>{owedBack ? "Paid back" : "Mark paid"}</button>
          )}
        </div>
      )}
      {choosing && choices && !paid && (
        <div role="group" aria-label={`Where ${name} paid`} style={{ width: "100%", display: "flex", gap: 8, justifyContent: "flex-end", paddingBottom: 6 }}>
          {choices.map((c) => (
            <button key={c.label} type="button" className="btn" style={{ minHeight: 40, padding: "0 12px" }} onClick={() => { c.run(); setChoosing(false); }}>{c.label}</button>
          ))}
          {split && (
            <button type="button" className="btn" style={{ minHeight: 40, padding: "0 12px" }}
              onClick={() => { setParts(Object.fromEntries(split.targets.map((t) => [t.id, t.start ? centsToInput(t.start) : ""]))); setSplitErr(""); setSplitting(true); setChoosing(false); }}>Split it</button>
          )}
          <button type="button" className="link-btn muted" style={{ minHeight: 40 }} onClick={() => setChoosing(false)}>Cancel</button>
        </div>
      )}
      {splitting && split && !paid && (
        <form style={{ width: "100%", paddingBottom: 8 }} className="stack" onSubmit={(e) => {
          e.preventDefault();
          const out = split.targets.map((t) => ({ id: t.id, amount: parts[t.id]?.trim() ? parseMoney(parts[t.id]) : 0 }));
          if (out.some((o) => o.amount === null)) return setSplitErr("Type amounts like 12.50.");
          const sum = out.reduce((a, o) => a + (o.amount ?? 0), 0);
          if (sum !== amount) return setSplitErr(`These add up to ${formatMoney(sum)}. They need to add up to ${formatMoney(amount)}.`);
          split.onSave(out.filter((o) => (o.amount ?? 0) > 0) as { id: string; amount: Cents }[]);
          setSplitting(false);
        }}>
          <div className="small" style={{ fontWeight: 600 }}>Who {name.split(" ")[0]} paid, and how much</div>
          {split.targets.map((t) => (
            <div key={t.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <label htmlFor={`split-${id}-${t.id}`}>{t.label}</label>
              <input id={`split-${id}-${t.id}`} className="input num" style={{ width: 96 }} inputMode="decimal" placeholder="0.00"
                value={parts[t.id] ?? ""} onChange={(e) => setParts({ ...parts, [t.id]: e.target.value })} />
            </div>
          ))}
          {splitErr && <div className="error" role="alert">{splitErr}</div>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button type="button" className="link-btn muted" onClick={() => setSplitting(false)}>Cancel</button>
            <button type="submit" className="btn primary" style={{ minHeight: 40 }}>Save</button>
          </div>
        </form>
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
  // This shift only. What regulars didn't pay on earlier shifts is on This Month.
  const owed = shiftOwed(shift);
  const why = owedReasons(shift);
  // Overall owed (earlier shifts too) shows as a note; marking it paid is on This Month.
  const overall = totalOwed(shift);
  const noteFor = (id: MemberId, back: boolean, extra?: string) => {
    const all = overall.get(id) ?? 0;
    const here = owed.get(id) ?? 0;
    const o = all !== here && (back ? all < 0 : all > 0) ? `Overall ${back ? formatMoney(all) : formatSigned(-all)}` : undefined;
    return [extra ?? why.get(id), o].filter(Boolean).join(" · ") || undefined;
  };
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
  // Not on this shift (overtime, trades, guests): they pay the same day, so they sit on top, highlighted.
  const tabs = coverTabs(shift);
  const visitorTag = `Not on ${shift.name}`;
  // Marking paid asks where the money went: straight to a cook (their reimbursement drops)
  // or to the kitty. Settings' "Where payments go" picks which choice comes first.
  const cookFirst = shift.payThrough === "shopper";
  const shoppers = shift.members.filter((m) => (owed.get(m.id) ?? 0) < 0);
  const pay = (from: MemberId, to: MemberId, amount: Cents) =>
    updateShift((s) => ({ ...s, settlements: [...s.settlements, { id: newId("pay"), date: today, from, to, amount, tourId: tour.id }] }));
  const isCrew = crewCheck(shift);
  const coversPaid = shift.settlements.filter((x) => x.mealId && x.date >= tour.start && !isCrew(x.from) && x.from !== "kitty");
  // Paid covers this shift, one line per person and who they paid.
  const paidCovers = [...coversPaid.reduce((map, x) => {
    const k = x.from + "|" + x.to;
    const g = map.get(k) ?? { from: x.from, to: x.to, amount: 0, ids: [] as string[] };
    g.amount += x.amount;
    g.ids.push(x.id);
    return map.set(k, g);
  }, new Map<string, { from: MemberId; to: MemberId; amount: Cents; ids: string[] }>()).values()]
    .filter((g) => !tabs.some((t) => t.from === g.from && t.to === g.to));

  // Undo takes back this person's own last payment: what they paid, or what the kitty paid them back.
  const undo = (id: MemberId, back: boolean) => updateShift((s) => {
    const last = [...s.settlements].reverse().find((x) => x.tourId === tour.id && (back ? x.from === "kitty" && x.to === id : x.from === id));
    if (!last) return s;
    // A split payment is one batch ("id~0", "id~1"): undo takes all of it back.
    const batchOf = (x: { id: string }) => x.id.split("~")[0];
    return { ...s, settlements: s.settlements.filter((x) => (last.id.includes("~") ? batchOf(x) !== batchOf(last) : x !== last)) };
  });
  const first = (id: MemberId) => memberName(shift, id).split(" ")[0];

  const row = (m: (typeof shift.members)[number]) => {
    const v = owed.get(m.id) ?? 0;
    const back = isBack(m.id);
    if (back) {
      // Needs reimbursement: what's left after crew paid them directly; "Paid back" is always from the kitty.
      const fromKitty = shift.settlements.filter((x) => x.tourId === tour.id && x.from === "kitty" && x.to === m.id);
      const direct = shift.settlements.filter((x) => x.tourId === tour.id && x.to === m.id && x.from !== "kitty").reduce((a, x) => a + x.amount, 0);
      return (
        <PayRow key={m.id} name={m.name} amount={Math.max(0, -v)} owedBack paid={v >= 0}
          note={noteFor(m.id, true, direct ? `${formatMoney(direct)} paid to them by the crew` : undefined)}
          paidLabel={fromKitty.length ? "Paid back by the kitty" : "Paid back"} paidAmount={fromKitty.reduce((a, x) => a + x.amount, 0) || undefined}
          onSave={(n) => updateShift((s) => setOwed(s, m.id, -n, newId("adjust"), today))}
          onPaid={() => pay("kitty", m.id, -v)} onUndo={() => undo(m.id, true)} />
      );
    }
    const mine = shift.settlements.filter((x) => x.tourId === tour.id && x.from === m.id);
    const last = mine[mine.length - 1];
    const batch = newId("pay");
    // One tap to a person owed money (or the kitty). With several people owed, "Split it"
    // lets the treasurer say who got how much.
    const owedTo = shoppers.filter((c) => c.id !== m.id);
    const toCook = owedTo.filter((c) => -(owed.get(c.id) ?? 0) >= v)
      .map((c) => ({ label: `To ${first(c.id)}`, run: () => pay(m.id, c.id, v) }));
    const toKitty = { label: "To kitty", run: () => pay(m.id, "kitty", v) };
    const split = owedTo.length > 1 || (owedTo.length === 1 && toCook.length === 0) ? {
      targets: [
        ...owedTo.map((c, i) => ({ id: c.id, label: `To ${first(c.id)} (owed ${formatMoney(-(owed.get(c.id) ?? 0))})`, start: i === 0 ? Math.min(v, -(owed.get(c.id) ?? 0)) : 0 })),
        { id: "kitty", label: "To kitty", start: 0 },
      ],
      onSave: (parts: { id: string; amount: Cents }[]) => updateShift((s) => ({
        ...s,
        settlements: [...s.settlements, ...parts.map((p, i) => ({ id: `${batch}~${i}`, date: today, from: m.id, to: p.id, amount: p.amount, tourId: tour.id }))],
      })),
    } : undefined;
    return (
      <PayRow key={m.id} name={m.name} note={noteFor(m.id, false)} amount={Math.max(0, v)}
        paid={v <= 0 && mine.length > 0} paidAmount={mine.reduce((a, x) => a + x.amount, 0)}
        paidLabel={mine.some((x) => x.claim && !x.claim.confirmed) ? "Says paid, not confirmed" : mine.length > 1 && new Set(mine.map((x) => x.to)).size > 1 ? `Paid ${[...new Set(mine.map((x) => (x.to === "kitty" ? "kitty" : first(x.to))))].join(" and ")}` : last ? (last.to === "kitty" ? "Paid to kitty" : `Paid ${first(last.to)}`) : undefined}
        onSave={(n) => updateShift((s) => setOwed(s, m.id, n, newId("adjust"), today))}
        choices={cookFirst ? [...toCook, toKitty] : [toKitty, ...toCook]} split={split}
        onPaid={toKitty.run} onUndo={() => undo(m.id, false)} />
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
      {(owingList.length > 0 || tabs.length > 0) && (
        <>
          <h2 className="eyebrow" style={{ margin: 0 }}>Still owes</h2>
          <div className="list">
            {tabs.map((t) => {
              // Two numbers (James, 2026-12-13): this shift's total and everything they owe overall.
              // Marking paid can cover just this shift or all of it.
              const nowDues = t.dues.filter((d) => d.date >= tour.start);
              const nowAmt = nowDues.reduce((a, d) => a + d.amount, 0);
              const payDues = (dues: typeof t.dues) => updateShift((s) => {
                const batch = newId("pay");
                return { ...s, settlements: [...s.settlements, ...dues.map((d, i) => ({ id: `${batch}~${i}`, date: today, from: d.from, to: d.to, amount: d.amount, mealId: d.mealId }))] };
              });
              const both = nowAmt > 0 && nowAmt < t.amount;
              return (
                <PayRow key={t.from + t.to} visitor={visitorTag} name={memberName(shift, t.from)} amount={t.amount} paid={false}
                  note={`${nowAmt ? `This shift ${formatSigned(-nowAmt)} · ` : ""}${nowAmt && nowAmt !== t.amount ? `overall ${formatSigned(-t.amount)} · ` : ""}Since ${t.since === today ? "today" : formatDate(t.since, today)}`}
                  choices={both ? [{ label: `This shift ${formatMoney(nowAmt)}`, run: () => payDues(nowDues) }, { label: `All ${formatMoney(t.amount)}`, run: () => payDues(t.dues) }] : undefined}
                  onPaid={() => payDues(t.dues)}
                  onUndo={() => undefined} />
              );
            })}
            {owingList.map(row)}
          </div>
        </>
      )}
      {(settledList.length > 0 || paidCovers.length > 0) && (
        <>
          <h2 className="eyebrow" style={{ margin: owingList.length || tabs.length ? "10px 0 0" : 0 }}>Paid for this shift</h2>
          <div className="list">
            {paidCovers.map((g) => (
              <PayRow key={g.from + g.to} visitor={visitorTag} name={memberName(shift, g.from)} amount={g.amount} paid paidAmount={g.amount}
                paidLabel="Paid"
                onPaid={() => undefined} onUndo={() => updateShift((s) => ({ ...s, settlements: s.settlements.filter((y) => !g.ids.includes(y.id)) }))} />
            ))}
            {settledList.map(row)}
          </div>
        </>
      )}
      <div className="small">Tap an amount to change it. Unpaid earlier shifts are on This Month.</div>
    </section>
  );
}

/** The month-end check, with how many need a look. */
function CheckLink() {
  const { shift, today } = useStore();
  const c = paymentCheck(shift, monthOf(today), today);
  const n = c.unconfirmed.length + c.disputed.length + c.never.length;
  return (
    <a className="quiet-link" href={href("check")} style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
      Check payments
      <span className="small" style={{ color: n ? "var(--red)" : "var(--green-ink)", fontWeight: 700 }}>{n ? `${n} to look at` : "✓ All clear"}</span>
    </a>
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
  const earlier = [...totalOwed(shift).values()].filter((v) => v > 0).reduce((a, v) => a + v, 0) + coverTabs(shift).reduce((a, t) => a + t.amount, 0);
  const owedTotal = earlier + unpaid.reduce((a, m) => a + amountFor(m.id), 0) + coverIds.filter((id) => !coverPaid(id)).reduce((a, id) => a + coverAmount(id), 0);
  return { month, paid, amountFor, coverIds, coverAmount, coverPaid, tourId, owedTotal };
}

/** Monthly dues: what's still owed for the month next to the kitty. */
function MonthTop() {
  const { shift, today } = useStore();
  const { month, owedTotal } = monthDues(shift, today);
  return (
    <div>
      <div className="eyebrow">Owed for {formatMonth(month).split(" ")[0]}</div>
      <div className="big num" style={{ fontSize: 26, color: owedTotal ? "var(--red)" : undefined }}>{formatMoney(owedTotal)}</div>
      <div className="small">meals and dues</div>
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
  // Everyone who owes, this shift and earlier ones (James, 2026-12-13), even if they're on This Shift too.
  // Marking paid here clears the oldest first: earlier shifts, then this shift, so both tabs agree.
  const isCrew = crewCheck(shift);
  const prior = priorOwed(shift);
  const totals = totalOwed(shift);
  const tabs = coverTabs(shift);
  const tour = shift.tour;
  // What their meals came to this month: shares of the receipts, or their set amounts.
  const ate = (id: MemberId) => shift.meals.filter((m) => monthOf(m.date) === month && !m.kittyReimbursed && m.payer !== "kitty")
    .reduce((a, m) => a + (mealShares(m, isCrew).shares.get(id) ?? 0), 0)
    + shift.charges.filter((c) => c.memberId === id && monthOf(c.date) === month).reduce((a, c) => a + c.amount, 0);
  const paidIn = (id: MemberId) => shift.settlements.filter((x) => x.from === id && monthOf(x.date) === month).reduce((a, x) => a + x.amount, 0);
  const tabId = `tab:${month}`;
  const [tabOrder] = useState(() => [...shift.members].sort((a, b) => (totals.get(b.id) ?? 0) - (totals.get(a.id) ?? 0)).map((m) => m.id));
  const payAll = (id: MemberId, v: Cents) => updateShift((s) => {
    const batch = newId("pay");
    const back = v < 0;
    const amt = Math.abs(v);
    const old = Math.min(amt, Math.max(0, back ? -(prior.get(id) ?? 0) : prior.get(id) ?? 0));
    const parts = [{ amount: old, tourId: tabId }, { amount: amt - old, tourId: tour?.id ?? tabId }].filter((x) => x.amount > 0);
    return { ...s, settlements: [...s.settlements, ...parts.map((x, i) => ({ id: `${batch}~${i}`, date: today, from: back ? "kitty" : id, to: back ? id : "kitty", amount: x.amount, tourId: x.tourId }))] };
  });
  const mine = (id: MemberId) => shift.settlements.filter((x) => x.date === today && (x.tourId === tabId || (tour && x.tourId === tour.id)) && (x.from === id || x.to === id));
  const undoAll = (id: MemberId) => updateShift((s) => {
    const last = [...s.settlements].reverse().find((x) => (x.tourId === tabId || (tour && x.tourId === tour.id)) && (x.from === id || x.to === id));
    if (!last) return s;
    const batchOf = (x: { id: string }) => x.id.split("~")[0];
    return { ...s, settlements: s.settlements.filter((x) => (last.id.includes("~") ? batchOf(x) !== batchOf(last) : x !== last)) };
  });
  const payDues = (dues: { mealId: string; from: MemberId; to: string; amount: Cents }[]) => updateShift((s) => {
    const batch = newId("pay");
    return { ...s, settlements: [...s.settlements, ...dues.map((d, i) => ({ id: `${batch}~${i}`, date: today, from: d.from, to: d.to, amount: d.amount, mealId: d.mealId }))] };
  });
  return (
    <section aria-labelledby="mon-h" className="stack" style={{ gap: 8 }}>
      <h2 className="eyebrow" style={{ margin: 0 }}>Who owes, all shifts</h2>
      <div className="list">
        {tabs.map((t) => {
          const nowAmt = tour ? t.dues.filter((d) => d.date >= tour.start).reduce((a, d) => a + d.amount, 0) : 0;
          return (
            <PayRow key={t.from + t.to} visitor={`Not on ${shift.name}`} name={memberName(shift, t.from)} amount={t.amount} paid={false}
              note={`${nowAmt ? `This shift ${formatSigned(-nowAmt)} · ` : ""}${nowAmt && nowAmt !== t.amount ? `overall ${formatSigned(-t.amount)} · ` : ""}Since ${t.since === today ? "today" : formatDate(t.since, today)}`}
              onPaid={() => payDues(t.dues)} onUndo={() => undefined} />
          );
        })}
        {stableOrder(shift.members, tabOrder).map((m) => {
          const v = totals.get(m.id) ?? 0;
          const here = v - (prior.get(m.id) ?? 0);
          const done = mine(m.id);
          return (
            <PayRow key={m.id} name={m.name} amount={Math.abs(v)} owedBack={v < 0}
              paid={v === 0 && done.length > 0} paidAmount={done.reduce((a, x) => a + x.amount, 0)}
              note={`${here ? `This shift ${here > 0 ? formatSigned(-here) : "+" + formatMoney(here)} · ` : ""}meals ${formatMoney(ate(m.id))}, paid ${formatMoney(paidIn(m.id))} in ${formatMonth(month).split(" ")[0]}`}
              onPaid={() => payAll(m.id, v)} onUndo={() => undoAll(m.id)} />
          );
        })}
      </div>
      <div style={{ height: 4 }} />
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
