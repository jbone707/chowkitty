import { ChevronIcon } from "../components/icons";
import { formatDate, formatLongDate, formatMoney, initials, plural, yearOf } from "../lib/format";
import { duesPaid, kittySummary, netBalances, paidFromKitty, sharePerPlate, suggestTransfers } from "../lib/ledger";
import { skipNext } from "../lib/rotation";
import { href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import { monthOf } from "../lib/format";
import type { Meal, Shift } from "../lib/types";

export function paidLine(shift: Shift, m: Meal): string {
  if (m.payer === "kitty") return "Paid from the kitty";
  if (m.kittyReimbursed) return "Kitty paid " + memberName(shift, m.payer) + " back";
  return memberName(shift, m.payer) + " fronted it";
}

export function Home() {
  const { shift, data, today, updateShift } = useStore();
  usePageTitle("Shift");

  const net = netBalances(shift);
  const mine = net.get(data.meId) ?? 0;
  const transfers = suggestTransfers(net);
  const owed = transfers.reduce((a, t) => a + t.amount, 0);
  const kitty = kittySummary(shift);
  const month = monthOf(today);
  const paid = duesPaid(shift, month).size;
  const last = shift.meals[0];
  const [next, after1, after2] = shift.rotation;
  const nextMember = shift.members.find((m) => m.id === next);

  const headline = mine > 0 ? "You're owed " + formatMoney(mine) : mine < 0 ? "You owe " + formatMoney(mine) : "You're Square";

  return (
    <div className="stack">
      <div>
        <div className="small" style={{ fontWeight: 500, fontSize: 13 }}>{formatLongDate(today)}</div>
        <h1 style={{ fontSize: 28, marginTop: 4 }}>{headline}</h1>
      </div>

      {last ? (
        <section className="card" aria-label="Last meal">
          <div className="section-head" style={{ margin: 0 }}>
            <div className="eyebrow">Last meal</div>
            <div className="small">{formatDate(last.date, today)}</div>
          </div>
          <div className="big" style={{ fontSize: 20, marginTop: 6, fontWeight: 700 }}>{last.title}</div>
          <div className="grid3" style={{ marginTop: 12 }}>
            <div><div className="stat num">{formatMoney(last.total)}</div><div className="small">total</div></div>
            <div><div className="stat num">{last.eaters.length}</div><div className="small">ate</div></div>
            <div><div className="stat num owes">{formatMoney(sharePerPlate(last))}</div><div className="small">each</div></div>
          </div>
          <div className="small" style={{ fontSize: 13, marginTop: 10 }}>
            {last.cook ? memberName(shift, last.cook) + " cooked" : "No cook set"} · {paidLine(shift, last)}
            {last.receipt ? " · receipt" : ""}
          </div>
        </section>
      ) : (
        <section className="card">
          <div className="title">No meals yet</div>
          <div className="small" style={{ marginTop: 4 }}>Log the first one and the kitty starts keeping track.</div>
        </section>
      )}

      <a className="btn primary" href={href("log")}>+ Log a meal</a>

      <div className="grid2">
        <a className="tile" href={href("kitty")}>
          <div className="small" style={{ fontWeight: 600 }}>Shift kitty</div>
          <div className="big num" style={{ fontSize: 24, marginTop: 4 }}>{formatMoney(kitty.balance)}</div>
          <div className="small" style={{ marginTop: 2 }}>
            {shift.funding === "dues" ? `${paid} of ${shift.members.length} paid dues` : "Chip in anytime"}
          </div>
        </a>
        <a className="tile" href={href("settle")}>
          <div className="small" style={{ fontWeight: 600 }}>Not settled</div>
          <div className="big num" style={{ fontSize: 24, marginTop: 4 }}>{formatMoney(owed)}</div>
          <div className="small" style={{ marginTop: 2 }}>{plural(transfers.length, "payment")} to make</div>
        </a>
      </div>

      {nextMember && (
        <section className="card" style={{ display: "flex", alignItems: "center", gap: 12 }} aria-label="Cook rotation">
          <div className="avatar" aria-hidden="true">{initials(nextMember.name)}</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="small" style={{ fontWeight: 600 }}>Cooking next shift</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{nextMember.name}</div>
            {after1 && (
              <div className="small">Then {[after1, after2].filter(Boolean).map((id) => memberName(shift, id!)).join(", ")}</div>
            )}
          </div>
          {shift.rotation.length > 1 && (
            <button className="btn ghost" onClick={() => updateShift((s) => ({ ...s, rotation: skipNext(s.rotation) }))}>
              Skip
            </button>
          )}
        </section>
      )}

      <a className="tile" href={href("wrap-up")} style={{ background: "var(--ink)", color: "#fff", border: "none", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div className="small" style={{ color: "#cfcac0", fontWeight: 600 }}>{shift.name}'s year in chow</div>
          <div className="big" style={{ fontSize: 18 }}>See the {yearOf(today)} Wrap-Up</div>
        </div>
        <ChevronIcon />
      </a>

      {shift.meals.length > 0 && (
        <section aria-labelledby="recent">
          <div className="section-head"><h2 id="recent" className="eyebrow" style={{ margin: 0 }}>Recent meals</h2></div>
          <div className="list">
            {shift.meals.slice(0, 6).map((m) => (
              <div className="row" key={m.id}>
                <div style={{ minWidth: 0 }}>
                  <div className="title">{m.title}</div>
                  <div className="small" style={{ marginTop: 2 }}>
                    {formatDate(m.date, today)} · {m.cook ? memberName(shift, m.cook) + " cooked" : "no cook set"} ·{" "}
                    {paidFromKitty(m) ? "kitty" : memberName(shift, m.payer) + " fronted"}
                  </div>
                </div>
                <div style={{ textAlign: "right", flexShrink: 0 }}>
                  <div className="num" style={{ fontWeight: 600 }}>{formatMoney(m.total)}</div>
                  <div className="small num">{formatMoney(sharePerPlate(m))} × {m.eaters.length}</div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
