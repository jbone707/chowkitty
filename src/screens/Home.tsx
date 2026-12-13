import { useState } from "react";
import { ChevronIcon } from "../components/icons";
import { formatLongDate, formatMoney, monthOf, yearOf } from "../lib/format";
import { duesPaid, kittySummary, netBalances } from "../lib/ledger";
import { skipNext } from "../lib/rotation";
import { cookCounts } from "../lib/wrapup";
import { href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";

// The Shift screen answers one question: what do I need to do today?
export function Home() {
  const { shift, data, today, isTreasurer, seesKitty, updateShift } = useStore();
  const [showRotation, setShowRotation] = useState(false);
  const cooked = cookCounts(shift, yearOf(today));
  usePageTitle("Shift");

  const mine = netBalances(shift).get(data.meId) ?? 0;
  const kitty = kittySummary(shift);
  const next = shift.rotation[0];
  const paid = duesPaid(shift, monthOf(today));
  const owingDues = shift.funding === "dues" ? shift.members.length - paid.size : 0;
  const myDuesDue = shift.funding === "dues" && !paid.has(data.meId);

  return (
    <div className="stack-lg" style={{ gap: 24 }}>
      <div className="hero">
        <div className="label">{formatLongDate(today)}</div>
        <h1 className="sr-only">Shift</h1>
        <div className="amount num">{mine < 0 ? "You owe " + formatMoney(mine) : mine > 0 ? "You're owed " + formatMoney(mine) : "You're all square"}</div>
        {mine !== 0 && (isTreasurer || mine > 0) && <a href={href("settle")} className="link-btn" style={{ padding: 0, display: "inline-flex", alignItems: "center", textDecoration: "none" }}>Settle up</a>}
      </div>

      {next && (
        <section className="card" style={{ padding: 16 }} aria-label="Who cooks next">
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ flex: 1 }}>
              <div className="small" style={{ fontWeight: 600 }}>Cooking next shift</div>
              <div className="big" style={{ fontSize: 22 }}>{memberName(shift, next)}{next === data.meId ? " (you)" : ""}</div>
            </div>
            {isTreasurer && shift.rotation.length > 1 && (
              <button className="btn ghost" onClick={() => updateShift((s) => ({ ...s, rotation: skipNext(s.rotation) }))}>Skip</button>
            )}
          </div>
          {shift.rotation.length > 1 && (
            <>
              <button type="button" className="link-btn" style={{ padding: 0, marginTop: 4 }} aria-expanded={showRotation}
                onClick={() => setShowRotation(!showRotation)}>
                {showRotation ? "Hide the rotation" : "See the full rotation"}
              </button>
              {showRotation && (
                <ol style={{ margin: "4px 0 0", padding: 0, listStyle: "none" }}>
                  {shift.rotation.slice(1).map((id, i) => (
                    <li key={id} style={{ display: "flex", gap: 12, padding: "8px 0", borderTop: "1px solid var(--line-soft)" }}>
                      <span className="num small" style={{ width: 18, fontWeight: 700 }}>{i + 2}</span>
                      <span style={{ fontWeight: 500, flex: 1 }}>{memberName(shift, id)}{id === data.meId ? " (you)" : ""}</span>
                      <span className="small num">{cooked.get(id) ?? 0} cooked</span>
                    </li>
                  ))}
                </ol>
              )}
            </>
          )}
        </section>
      )}

      {isTreasurer ? (
        <a className="btn primary" href={href("log")} style={{ height: 60, fontSize: 18 }}>+ Log a meal</a>
      ) : mine < 0 ? (
        <a className="btn primary" href={href("settle")} style={{ height: 60, fontSize: 18 }}>Pay back {formatMoney(mine)}</a>
      ) : null}

      <div>
        {isTreasurer && owingDues > 0 && (
          <a className="quiet-link" href={href("kitty")} style={{ borderTop: "1px solid var(--line)" }}>
            <span>{owingDues} still owe dues</span>
            <ChevronIcon />
          </a>
        )}
        {!isTreasurer && myDuesDue && (
          <div className="quiet-link" style={{ borderTop: "1px solid var(--line)" }}>
            <span>Your dues are due <span className="muted num">{formatMoney(shift.monthlyDues)}</span></span>
          </div>
        )}
        {seesKitty && (
          <a className="quiet-link" href={href("kitty")} style={{ borderTop: "1px solid var(--line)" }}>
            <span>Kitty <span className="muted num">{formatMoney(kitty.balance)}</span></span>
            <ChevronIcon />
          </a>
        )}
        <a className="quiet-link" href={href("wrap-up")} style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
          <span>{yearOf(today)} Wrap-Up</span>
          <ChevronIcon />
        </a>
      </div>
    </div>
  );
}
