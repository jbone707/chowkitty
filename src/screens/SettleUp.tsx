import { formatDate, formatMoney } from "../lib/format";
import { More } from "../components/More";
import { newId } from "../lib/ids";
import { guestDues, mealTransfers, netBalances, suggestTransfers, type Transfer } from "../lib/ledger";
import { mealKindLabel } from "../lib/format";
import { usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";

export function SettleUp() {
  const { shift, data, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Settle Up");
  const net = netBalances(shift);
  const mine = (t: { from: string; to: string }) => isTreasurer || t.from === data.meId || t.to === data.meId;
  // Crew see only their own paybacks; the treasurer sees everyone's.
  const dues = guestDues(shift).filter(mine);
  const byMeal = shift.settleMode === "cook" && shift.costMode === "split";
  const perMeal = byMeal
    ? shift.meals.slice(0, 30).map((m) => ({ meal: m, ts: mealTransfers(shift, m).filter(mine) })).filter((x) => x.ts.length)
    : [];
  // Through the kitty: crew pay the kitty and the kitty pays shoppers back. Otherwise person to person.
  const viaKitty = (shift.payThrough ?? "kitty") === "kitty" && shift.settleMode !== "kitty";
  const transfers = byMeal ? [] : viaKitty
    ? [...net].filter(([id, v]) => id !== "kitty" && v !== 0).map(([id, v]): Transfer => (v < 0 ? { from: id, to: "kitty", amount: -v } : { from: "kitty", to: id, amount: v })).filter(mine)
    : suggestTransfers(net).filter(mine);
  const recent = shift.settlements.slice(-5).reverse();
  const markPaid = (t: Transfer, mealId?: string) =>
    updateShift((s) => ({ ...s, settlements: [...s.settlements, { id: newId("settle"), date: today, ...t, ...(mealId ? { mealId } : {}) }] }));
  const who = (id: string, verb: string) => (id === data.meId ? <><strong>You</strong> {verb} </> : <><strong>{id === "kitty" ? "The kitty" : memberName(shift, id)}</strong> {verb}s </>);
  // Crew can't pay what they owe until the treasurer confirms the totals. Covers' same-day dues aren't held.
  const held = !shift.tour?.totalsConfirmed && !isTreasurer;
  const row = (t: Transfer, mealId?: string, note?: string, canPay = true) => (
    <div className="card" key={t.from + t.to + (mealId ?? "")} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px" }}>
      <div style={{ fontSize: 15, lineHeight: 1.35 }}>
        {who(t.from, "pay")}
        <strong>{t.to === data.meId ? "you" : t.to === "kitty" ? `the kitty (${memberName(shift, shift.treasurerId).split(" ")[0]})` : memberName(shift, t.to)}</strong>
        <div className="num owes" style={{ fontSize: 18, fontWeight: 700 }}>{formatMoney(t.amount)}</div>
        {note && <div className="small">{note}</div>}
      </div>
      {canPay && <button className="btn" onClick={() => markPaid(t, mealId)}>Mark paid</button>}
    </div>
  );
  const lede = shift.costMode === "set" ? "Set amount: crew pay their amount into the kitty, and the kitty pays back whoever bought the food."
    : shift.settleMode === "cook" ? "Pay the cook back for each meal, then tap Mark paid."
    : shift.settleMode === "tab" ? `Running tab, settled at the end of ${shift.tabEvery === "shift" ? "each shift" : "the month"}. These are the fewest payments that square everyone up.`
    : "The kitty pays for meals. Only people not on the crew pay, the same day.";
  const nothing = !dues.length && !perMeal.length && !transfers.length;

  return (
    <div className="stack">
      <div>
        <h1>Settle Up</h1>
        <p className="lede">{lede}</p>
      </div>

      {dues.length > 0 && (
        <section aria-labelledby="due-h" className="stack" style={{ gap: 8 }}>
          <h2 id="due-h" className="eyebrow" style={{ margin: 0 }}>Due today from people not on the crew</h2>
          {dues.map((d) => {
            const m = shift.meals.find((x) => x.id === d.mealId);
            return row(d, d.mealId, m ? `${m.kind ? mealKindLabel(m.kind) : m.title}, ${formatDate(m.date, today)}` : undefined);
          })}
        </section>
      )}

      {perMeal.map(({ meal, ts }) => (
        <section key={meal.id} aria-label={meal.title} className="stack" style={{ gap: 8 }}>
          <h2 className="eyebrow" style={{ margin: 0 }}>{meal.kind ? mealKindLabel(meal.kind) : meal.title}, {formatDate(meal.date, today)}</h2>
          {ts.map((t) => row(t, meal.id, undefined, !held))}
        </section>
      ))}

      {held && (perMeal.length > 0 || transfers.length > 0) && (
        <div className="card" style={{ padding: "12px 14px", fontWeight: 600 }}>
          Waiting for {memberName(shift, shift.treasurerId).split(" ")[0]} to confirm totals. You can pay once they do.
        </div>
      )}
      {transfers.length > 0 && <div className="stack" style={{ gap: 8 }}>{transfers.map((t) => row(t, undefined, undefined, !held))}</div>}

      {nothing && (
        <div className="card" style={{ textAlign: "center", fontWeight: 600, padding: 18 }}>{isTreasurer ? "Everyone's square." : "Nothing to pay back right now."}</div>
      )}

      {isTreasurer && <More label="See everyone's balance">
      <section aria-label="Crew balances">
                <div className="list">
          {[...shift.members, ...shift.guests.filter((g) => (net.get(g.id) ?? 0) !== 0)].map((m) => {
            const v = net.get(m.id) ?? 0;
            return (
              <div className="row" key={m.id} style={{ padding: "11px 14px" }}>
                <div style={{ fontWeight: 500 }}>{m.name}{m.role === "Fill-in" ? " (fill-in)" : ""}</div>
                <div className={"num " + (v > 0 ? "owed" : v < 0 ? "owes" : "muted")} style={{ fontSize: 14, fontWeight: 600 }}>
                  {v > 0 ? "is owed " + formatMoney(v) : v < 0 ? "owes " + formatMoney(v) : "square"}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {recent.length > 0 && (
        <section aria-label="Marked paid">
          <div className="small" style={{ fontWeight: 600, margin: "14px 0 6px" }}>Marked paid</div>
          <div className="list">
            {recent.map((s) => (
              <div className="row" key={s.id} style={{ padding: "6px 8px 6px 14px" }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{memberName(shift, s.from)} paid {memberName(shift, s.to)}</div>
                  <div className="small num">{formatMoney(s.amount)} · {formatDate(s.date, today)}</div>
                </div>
                <button className="link-btn" onClick={() =>
                  updateShift((sh) => ({ ...sh, settlements: sh.settlements.filter((x) => x.id !== s.id) }))}>
                  Undo
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
      </More>}
    </div>
  );
}
