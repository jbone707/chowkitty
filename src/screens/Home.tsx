import { useState } from "react";
import { ChevronIcon } from "../components/icons";
import { MEAL_KINDS, formatLongDate, formatMoney, mealKindLabel, mealOrder, monthOf, plural, yearOf } from "../lib/format";
import { duesPaid, kittySummary, netBalances } from "../lib/ledger";
import { afterCooked, skipNext } from "../lib/rotation";
import { newId } from "../lib/ids";
import type { MealKind } from "../lib/types";
import { cookCounts } from "../lib/wrapup";
import { href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";

// The Shift screen answers one question: what do I need to do today?
export function Home() {
  const { shift, data, today, isTreasurer, seesKitty, updateShift } = useStore();
  const [showRotation, setShowRotation] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const cooked = cookCounts(shift, yearOf(today));
  usePageTitle("Shift");

  const mine = netBalances(shift).get(data.meId) ?? 0;
  const kitty = kittySummary(shift);
  const next = shift.rotation[0];
  const paid = duesPaid(shift, monthOf(today));
  const owingDues = shift.funding === "dues" ? shift.members.length - paid.size : 0;
  const myDuesDue = shift.funding === "dues" && !paid.has(data.meId);
  const openMeals = [...shift.openMeals].sort((a, b) => mealOrder(a).localeCompare(mealOrder(b)));
  const todays = openMeals.filter((m) => m.date === today);
  const taken = new Set(todays.map((m) => m.kind));
  const free = MEAL_KINDS.filter((k) => !taken.has(k));
  const waiting = openMeals[0];

  // "I'm cooking": claims that meal today and moves this person to the bottom of the rotation.
  function claim(kind: MealKind) {
    updateShift((s) => ({
      ...s,
      openMeals: [...s.openMeals, { id: newId("open"), date: today, kind, cook: data.meId, receipts: [] }],
      rotation: afterCooked(s.rotation, data.meId),
    }));
    setClaiming(false);
  }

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
              <div className="small" style={{ fontWeight: 600 }}>Up next to cook</div>
              <div className="big" style={{ fontSize: 22 }}>{memberName(shift, next)}{next === data.meId ? " (you)" : ""}</div>
            </div>
            {isTreasurer && shift.rotation.length > 1 && (
              <button className="btn ghost" onClick={() => updateShift((s) => ({ ...s, rotation: skipNext(s.rotation) }))}>Skip</button>
            )}
          </div>
          {todays.length > 0 && (
            <div style={{ marginTop: 10 }}>
              {todays.map((m) => {
                const sum = m.receipts.reduce((a, r) => a + r.amount, 0);
                return (
                  <div key={m.id} style={{ display: "flex", gap: 8, padding: "8px 0", borderTop: "1px solid var(--line-soft)" }}>
                    <span style={{ fontWeight: 600, flex: 1 }}>{mealKindLabel(m.kind)}: {memberName(shift, m.cook)}{m.cook === data.meId ? " (you)" : ""}</span>
                    <span className="small num">{m.receipts.length ? `${plural(m.receipts.length, "receipt")}, ${formatMoney(sum)}` : "No receipts yet"}</span>
                  </div>
                );
              })}
              <a className="btn" href={href("receipt")} style={{ width: "100%", marginTop: 6 }}>Add a receipt</a>
            </div>
          )}
          {free.length > 0 && (claiming ? (
            <div style={{ marginTop: 10 }}>
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Which meal are you cooking?</div>
              <div className="chips">
                {free.map((k) => <button type="button" key={k} className="chip" onClick={() => claim(k)}>{mealKindLabel(k)}</button>)}
                <button type="button" className="link-btn muted" onClick={() => setClaiming(false)}>Cancel</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn ghost" style={{ width: "100%", marginTop: 10 }}
              onClick={() => setClaiming(true)}>
              I'm cooking
            </button>
          ))}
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
        <a className="btn primary" href={href("log")} style={{ height: 60, fontSize: 18 }}>
          {waiting ? `Finish ${memberName(shift, waiting.cook)}'s ${waiting.kind}` : "+ Log a meal"}
        </a>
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
