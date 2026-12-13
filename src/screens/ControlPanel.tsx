import { formatDate, formatLongDate, formatMoney, mealKindLabel, plural } from "../lib/format";
import { guestDues } from "../lib/ledger";
import { newId } from "../lib/ids";
import { currentDay, dayDate, nextMeal, receiptsTotal, resolveCooks, startTour } from "../lib/tour";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import { ShiftAmounts } from "./Home";

// Run the Shift: the treasurer's control panel. Only what running the shift needs,
// in the order it happens: who's cooking, who's working, then the meals.
// Nothing personal here (dues, what you owe, favorites): that's on Me.
export function ControlPanel() {
  const { shift, today, updateShift } = useStore();
  usePageTitle("Run the Shift");
  const tour = shift.tour;

  if (!tour) {
    return (
      <div className="stack-lg">
        <div>
          <div className="eyebrow">{shift.station} · {shift.name}</div>
          <h1>Run the Shift</h1>
        </div>
        <button className="btn primary" onClick={() => updateShift((s) => ({ ...s, tour: startTour(s, today, newId("tour")) }))}>Start the shift</button>
      </div>
    );
  }

  const day = currentDay(tour);
  const cooks = resolveCooks(shift, tour);
  const next = nextMeal(tour);
  const todays = tour.meals.filter((m) => m.day === day);
  const roll = tour.days[day];
  const off = roll.here ? shift.members.filter((m) => !roll.here!.includes(m.id)) : [];
  const dues = guestDues(shift).filter((d) => d.date === dayDate(tour, day));
  const later = tour.meals.filter((m) => m.day > day);

  return (
    <div className="stack-lg" style={{ gap: 22 }}>
      <div>
        <div className="eyebrow">{shift.station} · {shift.name}</div>
        <h1>{next ? `Day ${day + 1} of ${tour.days.length}` : "Shift Done"}</h1>
        <div className="small">{formatLongDate(dayDate(tour, day))}</div>
      </div>

      <section aria-labelledby="cook-h" className="stack" style={{ gap: 8 }}>
        <h2 id="cook-h" className="eyebrow" style={{ margin: 0 }}>Who's cooking</h2>
        <div className="list">
          {todays.map((m) => {
            const cook = m.status === "open" ? cooks.get(m.id) ?? null : m.mealId ? shift.meals.find((x) => x.id === m.mealId)?.cook ?? null : null;
            return (
              <div className="row" key={m.id} style={{ padding: "6px 8px 6px 14px" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700 }}>{mealKindLabel(m.kind)}</div>
                  <div className="small">
                    {m.status === "skipped" ? "Skipped" : cook ? memberName(shift, cook) + (m.guestCook ? " (guest cook)" : "") : "No cook yet"}
                    {m.status === "done" ? " · logged" : ""}
                  </div>
                </div>
                {m.status === "open" && <button type="button" className="link-btn" onClick={() => go("cook", m.id)}>Change</button>}
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="work-h" className="stack" style={{ gap: 8 }}>
        <h2 id="work-h" className="eyebrow" style={{ margin: 0 }}>Who's working</h2>
        {roll.here ? (
          <div className="card" style={{ padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ fontWeight: 600 }}>{roll.here.length} crew{roll.covers.length ? ` + ${plural(roll.covers.length, "cover")}` : ""}</div>
              <button type="button" className="link-btn" onClick={() => go("here")}>Change</button>
            </div>
            {off.length > 0 && (
              <div className="small" style={{ marginTop: 4 }}>
                Off: {off.map((m) => {
                  const cover = roll.covers.find((c) => c.forId === m.id);
                  return m.name + (cover ? ` (${memberName(shift, cover.id)} covering)` : "");
                }).join(", ")}
              </div>
            )}
            {roll.covers.filter((c) => !c.forId).length > 0 && (
              <div className="small">Extra: {roll.covers.filter((c) => !c.forId).map((c) => memberName(shift, c.id)).join(", ")}</div>
            )}
          </div>
        ) : (
          <button className="btn primary" onClick={() => go("here")}>Take roll call</button>
        )}
      </section>

      <section aria-labelledby="meals-h" className="stack" style={{ gap: 8 }}>
        <h2 id="meals-h" className="eyebrow" style={{ margin: 0 }}>Meals</h2>
        {next && roll.here && next.day === day ? (
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 700 }}>{mealKindLabel(next.kind)}{next.menu ? `: ${next.menu}` : ""}</div>
            <div className="small num" style={{ marginTop: 2 }}>
              {next.receipts.length ? `${plural(next.receipts.length, "receipt")}, ${formatMoney(receiptsTotal(next))}` : "No receipts yet"}
            </div>
            {next.receipts.length > 0 && (
              <button className="btn primary" style={{ width: "100%", marginTop: 10 }} onClick={() => go("close", next.id)}>Close out {next.kind}</button>
            )}
            <button type="button" className="link-btn" style={{ paddingLeft: 0 }} onClick={() => go("receipt", next.id)}>Add a receipt</button>
          </div>
        ) : !next ? (
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontWeight: 600 }}>Every meal is logged.</div>
            <button className="btn primary" style={{ width: "100%", marginTop: 10 }}
              onClick={() => updateShift((s) => ({ ...s, tour: startTour(s, today, newId("tour")) }))}>Start the next shift</button>
          </div>
        ) : (
          <div className="small">Take roll call first.</div>
        )}
        {dues.length > 0 && (
          <a className="quiet-link" href={href("settle")} style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
            <span>{plural(dues.length, "cover")} still owe{dues.length === 1 ? "s" : ""} for today</span>
            <span className="link-btn" style={{ padding: 0, minHeight: 0 }}>See</span>
          </a>
        )}
      </section>

      {later.length > 0 && (
        <section aria-labelledby="later-h" className="stack" style={{ gap: 8 }}>
          <h2 id="later-h" className="eyebrow" style={{ margin: 0 }}>Coming up</h2>
          <div className="list">
            {later.map((m) => (
              <div className="row" key={m.id} style={{ padding: "6px 8px 6px 14px" }}>
                <div>
                  <div style={{ fontWeight: 600 }}>Day {m.day + 1} {m.kind}</div>
                  <div className="small">{formatDate(dayDate(tour, m.day), today)} · {cooks.get(m.id) ? memberName(shift, cooks.get(m.id)!) : "No cook yet"}</div>
                </div>
                <button type="button" className="link-btn" onClick={() => go("cook", m.id)}>Change</button>
              </div>
            ))}
          </div>
        </section>
      )}

      {shift.costMode === "set" && <ShiftAmounts />}
    </div>
  );
}
