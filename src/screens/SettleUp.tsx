import { formatDate, formatMoney } from "../lib/format";
import { newId } from "../lib/ids";
import { netBalances, suggestTransfers } from "../lib/ledger";
import { usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";

export function SettleUp() {
  const { shift, today, updateShift } = useStore();
  usePageTitle("Settle Up");
  const net = netBalances(shift);
  const transfers = suggestTransfers(net);
  const recent = shift.settlements.slice(-5).reverse();

  return (
    <div className="stack">
      <div>
        <h1>Settle Up</h1>
        <p className="lede">Pay each other back however you like, cash or Venmo. Then mark it paid here so the books match.</p>
      </div>

      {transfers.length ? (
        <div className="stack" style={{ gap: 8 }}>
          {transfers.map((t) => (
            <div className="card" key={t.from + t.to} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px" }}>
              <div style={{ fontSize: 15, lineHeight: 1.35 }}>
                <strong>{memberName(shift, t.from)}</strong> pays <strong>{memberName(shift, t.to)}</strong>
                <div className="num owes" style={{ fontSize: 18, fontWeight: 700 }}>{formatMoney(t.amount)}</div>
              </div>
              <button className="btn" onClick={() =>
                updateShift((s) => ({ ...s, settlements: [...s.settlements, { id: newId("settle"), date: today, ...t }] }))}>
                Mark paid
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="card" style={{ textAlign: "center", fontWeight: 600, padding: 18 }}>Everyone's square.</div>
      )}

      <section aria-labelledby="balances">
        <div className="section-head"><h2 id="balances" className="eyebrow" style={{ margin: 0 }}>Crew balances</h2></div>
        <div className="list">
          {shift.members.map((m) => {
            const v = net.get(m.id) ?? 0;
            return (
              <div className="row" key={m.id} style={{ padding: "11px 14px" }}>
                <div style={{ fontWeight: 500 }}>{m.name}</div>
                <div className={"num " + (v > 0 ? "owed" : v < 0 ? "owes" : "muted")} style={{ fontSize: 14, fontWeight: 600 }}>
                  {v > 0 ? "is owed " + formatMoney(v) : v < 0 ? "owes " + formatMoney(v) : "square"}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {recent.length > 0 && (
        <section aria-labelledby="paid">
          <div className="section-head"><h2 id="paid" className="eyebrow" style={{ margin: 0 }}>Marked paid</h2></div>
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
    </div>
  );
}
