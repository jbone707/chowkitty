import { formatDate, formatMoney } from "../lib/format";
import { More } from "../components/More";
import { newId } from "../lib/ids";
import { netBalances, suggestTransfers } from "../lib/ledger";
import { usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";

export function SettleUp() {
  const { shift, data, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Settle Up");
  const net = netBalances(shift);
  // Crew see only their own paybacks; the treasurer sees everyone's.
  const transfers = suggestTransfers(net).filter((t) => isTreasurer || t.from === data.meId || t.to === data.meId);
  const recent = shift.settlements.slice(-5).reverse();

  return (
    <div className="stack">
      <div>
        <h1>Settle Up</h1>
        <p className="lede">Pay back in cash or Venmo, then tap Mark paid.</p>
      </div>

      {transfers.length ? (
        <div className="stack" style={{ gap: 8 }}>
          {transfers.map((t) => (
            <div className="card" key={t.from + t.to} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px" }}>
              <div style={{ fontSize: 15, lineHeight: 1.35 }}>
                {t.from === data.meId ? <><strong>You</strong> pay </> : <><strong>{memberName(shift, t.from)}</strong> pays </>}
                <strong>{t.to === data.meId ? "you" : memberName(shift, t.to)}</strong>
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
