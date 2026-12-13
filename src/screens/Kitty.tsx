import { useState, type FormEvent } from "react";
import { centsToInput, formatDate, formatMoney, formatMonth, monthOf, parseMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { chipInsForMonth, duesPaid, kittySummary, paidFromKitty } from "../lib/ledger";
import { usePageTitle } from "../lib/route";
import { More } from "../components/More";
import { memberName, useStore } from "../lib/store";
import type { Shift } from "../lib/types";

export function Kitty() {
  const { shift, data, today, seesKitty, updateShift } = useStore();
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

  const unpaid = shift.members.filter((m) => !paid.has(m.id));

  if (!seesKitty) {
    return (
      <div className="stack">
        <h1>Kitty</h1>
        <p className="lede">Only the treasurer, {memberName(shift, shift.treasurerId)}, can see the kitty right now.</p>
      </div>
    );
  }

  if (!isTreasurer) {
    // Crew reach this screen only when the treasurer lets them see the balance.
    const mineDue = shift.funding === "dues" && !paid.has(data.meId);
    return (
      <div className="stack" style={{ gap: 20 }}>
        <div className="hero">
          <div className="label">{shift.name} kitty</div>
          <h1 className="amount num">{formatMoney(k.balance)}</h1>
        </div>
        {shift.funding === "dues" && (
          <div className="card">
            <div style={{ fontWeight: 600 }}>{mineDue ? `Your ${formatMonth(month)} dues are due` : `Your ${formatMonth(month)} dues are paid`}</div>
            <div className="small" style={{ marginTop: 2 }}>
              {formatMoney(shift.monthlyDues)} a month. Pay {memberName(shift, shift.treasurerId)}, who marks it here.
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div className="hero">
        <div className="label">{shift.name} kitty</div>
        <h1 className="amount num">{formatMoney(k.balance)}</h1>
      </div>

      {shift.funding === "dues" ? (
        <section className="card" aria-labelledby="dues-h">
          <h2 id="dues-h" style={{ margin: 0, fontSize: 16 }}>
            {unpaid.length === 0 ? `Everyone Paid ${formatMonth(month)} Dues` : `${unpaid.length} Still Owe ${formatMonth(month)} Dues`}
          </h2>
          <div className="small" style={{ marginTop: 2 }}>{formatMoney(shift.monthlyDues)} each · {paid.size} of {shift.members.length} paid</div>
          {unpaid.length > 0 && (
            <div style={{ marginTop: 8 }}>
              {unpaid.map((m) => (
                <div className="row" key={m.id} style={{ padding: "6px 0" }}>
                  <div style={{ fontWeight: 500 }}>{m.name}</div>
                  <button className="btn" style={{ fontSize: 13 }} disabled={!isTreasurer} onClick={() => toggleDues(m.id)}>Mark paid</button>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <form className="card form-card" onSubmit={addChipIn} noValidate aria-labelledby="chip-h">
          <h2 id="chip-h" style={{ margin: 0, fontSize: 16 }}>Someone Chipped In?</h2>
          <div className="grid2">
            <div className="field">
              <label htmlFor="chip-who">Who</label>
              <select id="chip-who" className="input" value={chipWho} onChange={(e) => setChipWho(e.target.value)}>
                {shift.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="chip-amt">How much</label>
              <input id="chip-amt" className="input num" inputMode="decimal" value={chipText} onChange={(e) => setChipText(e.target.value)} />
            </div>
          </div>
          {err.chip && <div className="error">{err.chip}</div>}
          <button type="submit" className="btn">Add to the kitty</button>
        </form>
      )}

      <div>
        {shift.funding === "dues" && paid.size > 0 && (
          <More label={`Who's paid (${paid.size})`}>
            <div className="list">
              {shift.members.filter((m) => paid.has(m.id)).map((m) => (
                <div className="row" key={m.id} style={{ padding: "6px 8px 6px 14px" }}>
                  <div style={{ fontWeight: 500 }}>{m.name}</div>
                  <button className="btn done" style={{ fontSize: 13 }} aria-pressed="true" disabled={!isTreasurer}
                    onClick={() => toggleDues(m.id)}>Paid</button>
                </div>
              ))}
            </div>
          </More>
        )}
        {shift.funding === "chip-in" && (
          <More label="Chipped in this month">
            <div className="list">
              {shift.members.map((m) => (
                <div className="row" key={m.id} style={{ padding: "11px 14px" }}>
                  <div style={{ fontWeight: 500 }}>{m.name}</div>
                  <div className="small num" style={{ fontSize: 14 }}>{formatMoney(chipIns.get(m.id) ?? 0)}</div>
                </div>
              ))}
            </div>
          </More>
        )}

        <More label="Spending">
          <div className="stack" style={{ gap: 10 }}>
            {out.length > 0 && (
              <div className="list">
                {out.map((e) => (
                  <div className="row" key={e.id}>
                    <div><div style={{ fontWeight: 500 }}>{e.title}</div><div className="small">{formatDate(e.date, today)}</div></div>
                    <div className="num" style={{ fontWeight: 600, flexShrink: 0 }}>−{formatMoney(e.amount)}</div>
                  </div>
                ))}
              </div>
            )}
            <form className="card form-card" onSubmit={addExpense} noValidate>
              <div className="field">
                <label htmlFor="exp-title">Add a house cost</label>
                <input id="exp-title" className="input" value={expTitle} onChange={(e) => setExpTitle(e.target.value)} autoComplete="off" />
              </div>
              <div className="field">
                <label htmlFor="exp-amt">Cost</label>
                <input id="exp-amt" className="input num" inputMode="decimal" value={expText} onChange={(e) => setExpText(e.target.value)} />
              </div>
              {err.exp && <div className="error">{err.exp}</div>}
              <button type="submit" className="btn">Add cost</button>
            </form>
          </div>
        </More>

        <More label="Kitty settings">
          <div className="stack" style={{ gap: 14 }}>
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
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Crew can see the kitty balance</div>
              <div className="seg">
                <button type="button" aria-pressed={shift.crewSeesKitty} onClick={() => set({ crewSeesKitty: true })}>Yes</button>
                <button type="button" aria-pressed={!shift.crewSeesKitty} onClick={() => set({ crewSeesKitty: false })}>No, just me</button>
              </div>
            </div>
            <div>
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>When someone buys groceries</div>
              <div className="seg">
                <button type="button" disabled={!isTreasurer} aria-pressed={shift.reimburse === "kitty"} onClick={() => set({ reimburse: "kitty" })}>Kitty pays them back</button>
                <button type="button" disabled={!isTreasurer} aria-pressed={shift.reimburse === "eaters"} onClick={() => set({ reimburse: "eaters" })}>Eaters pay them back</button>
              </div>
            </div>
            {shift.reimburse === "eaters" && (
              <div>
                <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Round each share up to the dollar, extra to the kitty</div>
                <div className="seg">
                  <button type="button" aria-pressed={shift.roundUp} onClick={() => set({ roundUp: true })}>Round up</button>
                  <button type="button" aria-pressed={!shift.roundUp} onClick={() => set({ roundUp: false })}>Exact shares</button>
                </div>
              </div>
            )}
          </div>
        </More>
      </div>
    </div>
  );
}
