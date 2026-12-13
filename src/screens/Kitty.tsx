import { useState, type FormEvent } from "react";
import { centsToInput, formatDate, formatMoney, formatMonth, monthOf, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { chipInsForMonth, duesPaid, kittySummary, paidFromKitty } from "../lib/ledger";
import { usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Shift } from "../lib/types";

export function Kitty() {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Kitty");
  const k = kittySummary(shift);
  const month = monthOf(today);
  const paid = duesPaid(shift, month);
  const chipIns = chipInsForMonth(shift, month);
  const isTreasurer = data.meId === shift.treasurerId;
  const set = (patch: Partial<Shift>) => updateShift((s) => ({ ...s, ...patch }));

  const [duesText, setDuesText] = useState(centsToInput(shift.monthlyDues));
  const [chipWho, setChipWho] = useState(shift.members[0]?.id ?? "");
  const [chipText, setChipText] = useState("");
  const [expTitle, setExpTitle] = useState("");
  const [expText, setExpText] = useState("");
  const [err, setErr] = useState<{ chip?: string; exp?: string; dues?: string }>({});

  function saveDues() {
    const v = parseMoney(duesText);
    if (v === null || v <= 0) return setErr({ dues: "Enter monthly dues, like 20.00." });
    setErr({});
    set({ monthlyDues: v });
  }

  function toggleDues(memberId: string) {
    updateShift((s) => {
      const has = s.contributions.find((c) => c.kind === "dues" && c.month === month && c.memberId === memberId);
      return has
        ? { ...s, contributions: s.contributions.filter((c) => c !== has) }
        : { ...s, contributions: [...s.contributions, { id: newId("dues"), date: today, memberId, amount: s.monthlyDues, kind: "dues", month }] };
    });
  }

  function addChipIn(e: FormEvent) {
    e.preventDefault();
    const v = parseMoney(chipText);
    if (v === null || v <= 0) return setErr({ chip: "Enter how much they put in, like 20.00." });
    setErr({});
    updateShift((s) => ({ ...s, contributions: [...s.contributions, { id: newId("chip"), date: today, memberId: chipWho, amount: v, kind: "chip-in", month: null }] }));
    setChipText("");
  }

  function addExpense(e: FormEvent) {
    e.preventDefault();
    const v = parseMoney(expText);
    if (!expTitle.trim()) return setErr({ exp: "Say what it was for, like coffee." });
    if (v === null || v <= 0) return setErr({ exp: "Enter what it cost, like 12.99." });
    setErr({});
    updateShift((s) => ({ ...s, expenses: [{ id: newId("exp"), date: today, title: expTitle.trim(), amount: v }, ...s.expenses] }));
    setExpTitle("");
    setExpText("");
  }

  const out = [
    ...shift.meals.filter(paidFromKitty).map((m) => ({
      id: m.id, date: m.date, amount: m.total,
      title: m.payer === "kitty" ? m.title : `Paid back ${memberName(shift, m.payer)}, ${m.title}`,
    })),
    ...shift.expenses.map((e) => ({ id: e.id, date: e.date, amount: e.amount, title: e.title })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 8);

  return (
    <div className="stack">
      <h1 className="sr-only">Kitty</h1>
      <section className="card dark" aria-label="Kitty balance">
        <div className="eyebrow">{shift.name} kitty</div>
        <div className="big num" style={{ fontSize: 40, marginTop: 6 }}>{formatMoney(k.balance)}</div>
        <div className="small" style={{ fontSize: 13, marginTop: 4 }}>
          {shift.funding === "dues" ? `Dues are ${formatMoney(shift.monthlyDues)} a month. ` : "Crew chips in whenever. "}
          {shift.reimburse === "kitty" ? "Shoppers get paid back from here." : "Shoppers get paid back by the eaters."}
        </div>
      </section>

      <section className="card form-card" aria-labelledby="funding">
        <h2 id="funding" style={{ margin: 0, fontSize: 15 }}>How This Shift Funds the Kitty</h2>
        {!isTreasurer && <div className="small">Only the treasurer, {memberName(shift, shift.treasurerId)}, can change these.</div>}
        <div>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Money in</div>
          <div className="seg">
            <button type="button" disabled={!isTreasurer} aria-pressed={shift.funding === "dues"} onClick={() => set({ funding: "dues" })}>Monthly dues</button>
            <button type="button" disabled={!isTreasurer} aria-pressed={shift.funding === "chip-in"} onClick={() => set({ funding: "chip-in" })}>Chip in anytime</button>
          </div>
        </div>
        {shift.funding === "dues" && isTreasurer && (
          <div className="field">
            <label htmlFor="dues">Monthly dues per person</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="dues" className="input num" inputMode="decimal" value={duesText} onChange={(e) => setDuesText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveDues()} />
              <button type="button" className="btn" onClick={saveDues}>Save</button>
            </div>
            {err.dues && <div className="error">{err.dues}</div>}
          </div>
        )}
        <div>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>When someone buys groceries</div>
          <div className="seg">
            <button type="button" disabled={!isTreasurer} aria-pressed={shift.reimburse === "kitty"} onClick={() => set({ reimburse: "kitty" })}>Kitty pays them back</button>
            <button type="button" disabled={!isTreasurer} aria-pressed={shift.reimburse === "eaters"} onClick={() => set({ reimburse: "eaters" })}>Eaters pay them back</button>
          </div>
        </div>
      </section>

      {shift.funding === "dues" ? (
        <section aria-labelledby="dues-h">
          <div className="section-head">
            <h2 id="dues-h" className="eyebrow" style={{ margin: 0 }}>{formatMonth(month)} dues</h2>
            <div className="small" style={{ fontSize: 13 }}>{paid.size} of {shift.members.length} paid</div>
          </div>
          <div className="list">
            {shift.members.map((m) => {
              const on = paid.has(m.id);
              return (
                <div className="row" key={m.id} style={{ padding: "6px 8px 6px 14px" }}>
                  <div>
                    <div style={{ fontWeight: 500 }}>{m.name}</div>
                    <div className="small num">{formatMoney(shift.monthlyDues)} {on ? "paid" : "due"}</div>
                  </div>
                  <button className={"btn " + (on ? "done" : "")} style={{ minWidth: 104, fontSize: 13 }} aria-pressed={on}
                    disabled={!isTreasurer} onClick={() => toggleDues(m.id)}>
                    {on ? "Paid" : "Mark paid"}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section aria-labelledby="chip-h" className="stack" style={{ gap: 8 }}>
          <div className="section-head" style={{ margin: 0 }}>
            <h2 id="chip-h" className="eyebrow" style={{ margin: 0 }}>Chipped in this month</h2>
            <div className="small num" style={{ fontSize: 13 }}>{formatMoney([...chipIns.values()].reduce((a, b) => a + b, 0))} total</div>
          </div>
          <form className="card form-card" onSubmit={addChipIn} noValidate>
            <div className="field">
              <label htmlFor="chip-who">Who put money in?</label>
              <select id="chip-who" className="input" value={chipWho} onChange={(e) => setChipWho(e.target.value)}>
                {shift.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="chip-amt">How much?</label>
              <input id="chip-amt" className="input num" inputMode="decimal" value={chipText} onChange={(e) => setChipText(e.target.value)} />
            </div>
            {err.chip && <div className="error">{err.chip}</div>}
            <button type="submit" className="btn">Add to the kitty</button>
          </form>
          <div className="list">
            {shift.members.map((m) => (
              <div className="row" key={m.id} style={{ padding: "11px 14px" }}>
                <div style={{ fontWeight: 500 }}>{m.name}</div>
                <div className="small num" style={{ fontSize: 14 }}>{formatMoney(chipIns.get(m.id) ?? 0)}</div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="out-h" className="stack" style={{ gap: 8 }}>
        <div className="section-head" style={{ margin: 0 }}><h2 id="out-h" className="eyebrow" style={{ margin: 0 }}>Money out</h2></div>
        <form className="card form-card" onSubmit={addExpense} noValidate>
          <div className="field">
            <label htmlFor="exp-title">Other house costs</label>
            <input id="exp-title" className="input" value={expTitle} onChange={(e) => setExpTitle(e.target.value)} autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="exp-amt">Cost</label>
            <input id="exp-amt" className="input num" inputMode="decimal" value={expText} onChange={(e) => setExpText(e.target.value)} />
          </div>
          {err.exp && <div className="error">{err.exp}</div>}
          <button type="submit" className="btn">Add cost</button>
        </form>
        {out.length > 0 && (
          <div className="list">
            {out.map((e) => (
              <div className="row" key={e.id}>
                <div><div style={{ fontWeight: 500 }}>{e.title}</div><div className="small">{formatDate(e.date, today)}</div></div>
                <div className="num" style={{ fontWeight: 600, flexShrink: 0 }}>-{formatMoney(e.amount)}</div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
