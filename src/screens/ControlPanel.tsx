import { formatDate, formatLongDate, formatMoney, mealKindLabel, plural } from "../lib/format";
import { guestDues } from "../lib/ledger";
import { newId } from "../lib/ids";
import { addDays, currentDay, dayDate, nextMeal, receiptsTotal, shiftCook, startTour } from "../lib/tour";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { PlannedMeal } from "../lib/types";
import { ShiftAmounts } from "./Home";

// Run the Shift: the treasurer's control panel. Only what running the shift needs,
// in the order it happens: who's cooking, who's working, then the meals.
// Nothing personal here (dues, what you owe, favorites): that's on Me.
const quiet = { padding: 0, minHeight: 0, font: "inherit", color: "inherit", background: "none", border: "none", textAlign: "left" as const, cursor: "pointer" };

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
  const cook = shiftCook(shift, tour);
  const next = nextMeal(tour);
  const roll = tour.days[day];
  const dues = guestDues(shift).filter((d) => d.date === dayDate(tour, day));
  const confirm = () => updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, cooks: s.tour.cooks.map((c, i) => (i === 0 ? c ?? cook : c)), cookConfirmed: true } }));
  const day2 = tour.days.length > 1 ? shiftCook(shift, tour, 1) : null;

  return (
    <div className="stack-lg" style={{ gap: 22 }}>
      <div>
        <div className="eyebrow">{shift.station} · {shift.name}</div>
        <h1>{next ? `Day ${day + 1} of ${tour.days.length}` : "Shift Done"}</h1>
        <div className="small">{formatLongDate(dayDate(tour, day))}</div>
      </div>

      <section className="card" style={{ padding: 16 }} aria-labelledby="cook-h">
        <h2 id="cook-h" className="eyebrow" style={{ margin: 0 }}>Cooking this shift</h2>
        <button type="button" style={{ ...quiet, display: "block", marginTop: 4 }} onClick={() => go("cook", "shift")} aria-label={`${cook ? memberName(shift, cook) : "Nobody"}. Pick someone else`}>
          <span className="big" style={{ fontSize: 24 }}>{cook ? memberName(shift, cook) : "Nobody yet"}</span>
        </button>
        {tour.days.length > 1 && (
          <div className="small" style={{ fontWeight: 600 }}>Day 1{day2 === cook ? " and day 2" : `, then ${day2 ? memberName(shift, day2) : "nobody"} on day 2`}</div>
        )}
        <div className="small" style={{ marginTop: 2 }}>
          {tour.cookConfirmed
            ? <span style={{ color: "var(--green-ink)", fontWeight: 600 }}>Confirmed. They can add menus and receipts.</span>
            : "Up next in the rotation. Tap the name to pick someone else."}
        </div>
        {!tour.cookConfirmed && cook && (
          <button className="btn primary" style={{ width: "100%", marginTop: 12 }} onClick={confirm}>Confirm {memberName(shift, cook).split(" ")[0]}</button>
        )}
      </section>

      <section aria-labelledby="work-h" className="stack" style={{ gap: 8 }}>
        <h2 id="work-h" className="eyebrow" style={{ margin: 0 }}>Who's working</h2>
        {roll.here ? (
          <button type="button" className="card" onClick={() => go("here")} style={{ padding: "12px 14px", width: "100%", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer" }}>
            {tour.days.map((d, i) => {
              const offI = d.here ? shift.members.filter((m) => !d.here!.includes(m.id)) : [];
              return (
                <div key={i} style={{ marginTop: i ? 8 : 0 }}>
                  <div style={{ fontWeight: 600 }}>
                    {tour.days.length > 1 ? `Day ${i + 1}: ` : ""}
                    {d.here ? `${d.here.length} crew${d.covers.length ? ` + ${plural(d.covers.length, "cover")}` : ""}` : "Not set yet"}
                  </div>
                  {offI.length > 0 && (
                    <div className="small">
                      Off: {offI.map((m) => {
                        const cover = d.covers.find((c) => c.forId === m.id);
                        return m.name + (cover ? ` (${memberName(shift, cover.id)} covering)` : "");
                      }).join(", ")}
                    </div>
                  )}
                  {d.covers.some((c) => !c.forId) && (
                    <div className="small">Extra: {d.covers.filter((c) => !c.forId).map((c) => memberName(shift, c.id)).join(", ")}</div>
                  )}
                </div>
              );
            })}
          </button>
        ) : (
          <button className="btn primary" onClick={() => go("here")}>Take roll call</button>
        )}
      </section>

      <section aria-labelledby="meals-h" className="stack" style={{ gap: 8 }}>
        <h2 id="meals-h" className="eyebrow" style={{ margin: 0 }}>Meals</h2>
        <div className="list">
          {tour.meals.map((m) => <MealLine key={m.id} meal={m} shiftCookId={cook} isNext={m.id === next?.id} />)}
        </div>
        {next && next.receipts.length > 0 && (
          <button className="btn primary" onClick={() => go("close", next.id)}>Close out day {next.day + 1} {next.kind}</button>
        )}
        {!next && (
          <button className="btn primary" onClick={() => updateShift((s) => ({ ...s, tour: startTour(s, today, newId("tour")) }))}>Start the next shift</button>
        )}
        {dues.length > 0 && (
          <a className="quiet-link" href={href("settle")} style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)" }}>
            <span>{plural(dues.length, "cover")} still owe{dues.length === 1 ? "s" : ""} for today</span>
            <span className="link-btn" style={{ padding: 0, minHeight: 0 }}>See</span>
          </a>
        )}
      </section>

      {shift.costMode === "set" && <ShiftAmounts />}
    </div>
  );
}

function MealLine({ meal, shiftCookId, isNext }: { meal: PlannedMeal; shiftCookId: string | null; isNext: boolean }) {
  const { shift, today } = useStore();
  const tour = shift.tour!;
  const logged = meal.mealId ? shift.meals.find((x) => x.id === meal.mealId) : undefined;
  const so = receiptsTotal(meal);
  const other = meal.cook && meal.cook !== shiftCookId ? memberName(shift, meal.cook) : null;
  const right = meal.status === "done" ? `${formatMoney(logged?.total ?? so)} logged` : meal.status === "skipped" ? "Skipped" : so ? formatMoney(so) : "";
  return (
    <div className="row" style={{ padding: "10px 14px", background: isNext ? "var(--green-tint)" : undefined, opacity: meal.status === "skipped" ? 0.55 : 1 }}>
      <div style={{ minWidth: 0 }}>
        {meal.status === "open" ? (
          <button type="button" style={quiet} onClick={() => go("cook", meal.id)} aria-label={`Day ${meal.day + 1} ${meal.kind}. Change who cooks this meal`}>
            <span style={{ fontWeight: 700 }}>Day {meal.day + 1} {mealKindLabel(meal.kind)}</span>
          </button>
        ) : (
          <span style={{ fontWeight: 700 }}>Day {meal.day + 1} {mealKindLabel(meal.kind)}</span>
        )}
        <div className="small">
          {formatDate(addDays(tour.start, meal.day), today)}
          {other ? ` · ${other} cooking this one` : ""}
          {meal.menu ? ` · ${meal.menu}` : ""}
        </div>
      </div>
      <div className="small num" style={{ fontWeight: 600, textAlign: "right", flexShrink: 0, color: meal.status === "done" ? "var(--green-ink)" : undefined }}>{right}</div>
    </div>
  );
}
