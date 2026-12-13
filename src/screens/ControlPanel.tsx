import { useRef, useState, type PointerEvent } from "react";
import { formatDate, formatLongDate, formatMoney, mealKindLabel, plural } from "../lib/format";
import { guestDues } from "../lib/ledger";
import { newId } from "../lib/ids";
import { addMeal, canRemoveMeal, currentDay, dayDate, mealEaters, missingMeals, nextMeal, receiptsTotal, shiftCook, startTour, nextShift } from "../lib/tour";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MealKind, PlannedMeal } from "../lib/types";
import { ShiftAmounts } from "./Home";
import { CalendarIcon } from "../components/icons";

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
  const add = (d: number, k: MealKind) => {
    updateShift((s) => ({ ...s, tour: s.tour && addMeal(s.tour, d, k, `${s.tour.id}_${d}_${k}_${Date.now().toString(36)}`) }));
  };
  const remove = (m: PlannedMeal) => {
    if (!canRemoveMeal(m)) return;
    updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.filter((x) => x.id !== m.id) } }));
  };

  return (
    <div className="stack-lg" style={{ gap: 22 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <div className="eyebrow">{shift.station} · {shift.name}</div>
          <h1>{next ? `Day ${day + 1} of ${tour.days.length}` : "Shift Done"}</h1>
          <div className="small">{formatLongDate(dayDate(tour, day))}</div>
        </div>
        <button type="button" className="link-btn" onClick={() => go("calendar")} aria-label="Calendar: change this shift's dates or look back at past shifts"
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2, minHeight: 44, fontSize: 12, padding: "4px 6px" }}>
          <CalendarIcon />
          Calendar
        </button>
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
          <div className="list">
            {tour.days.map((d, i) => {
              const offI = d.here ? shift.members.filter((m) => !d.here!.includes(m.id)) : [];
              return (
                <button type="button" key={i} className="row" onClick={() => go("here", `day:${i}`)}
                  aria-label={`Day ${i + 1} crew. Open to change`}
                  style={{ display: "block", width: "100%", textAlign: "left", padding: "12px 14px", border: "none", borderBottom: "1px solid var(--line-soft)", background: "var(--card)", font: "inherit", color: "inherit", cursor: "pointer" }}>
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
                </button>
              );
            })}
          </div>
        ) : (
          <button className="btn primary" onClick={() => go("here", "day:0")}>Take roll call</button>
        )}
      </section>

      <section aria-labelledby="meals-h" className="stack" style={{ gap: 8 }}>
        <h2 id="meals-h" className="eyebrow" style={{ margin: 0 }}>Meals</h2>
        <div className="small" style={{ marginTop: -4 }}>Tap a meal to pick who's eating. Swipe left to delete it.</div>
        {tour.days.map((_, d) => (
          <div key={d} className="stack" style={{ gap: 6 }}>
            <h3 style={{ margin: "6px 0 0", fontSize: 15 }}>
              Day {d + 1} <span className="small" style={{ fontWeight: 400 }}>· {formatDate(dayDate(tour, d), today)}</span>
            </h3>
            {tour.meals.some((m) => m.day === d) && (
              <div className="list">
                {tour.meals.filter((m) => m.day === d).map((m) => <MealLine key={m.id} meal={m} isNext={m.id === next?.id} onRemove={() => remove(m)} />)}
              </div>
            )}
            {missingMeals(tour, d).length > 0 && (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {missingMeals(tour, d).map((k) => (
                  <button key={k} type="button" className="link-btn" style={{ minHeight: 40, paddingLeft: 0, paddingRight: 12 }} onClick={() => add(d, k)}
                    aria-label={`Add day ${d + 1} ${k}`}>+ {missingMeals(tour, d).length === 1 ? `Add ${k}` : mealKindLabel(k)}</button>
                ))}
              </div>
            )}
          </div>
        ))}
        {next && next.receipts.length > 0 && (
          <button className="btn primary" onClick={() => go("close", next.id)}>Close out day {next.day + 1} {next.kind}</button>
        )}
        {!next && (
          <button className="btn primary" onClick={() => updateShift((s) => nextShift(s, today, newId("tour")))}>Start the next shift</button>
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

const SWIPE_OPEN = 88;

// A meal row. Tap it to pick who's eating; swipe it left to show Delete (like iOS Mail).
// The swipe goes left only, so it never fights the back swipe from the left edge.
function MealLine({ meal, isNext, onRemove }: { meal: PlannedMeal; isNext: boolean; onRemove: () => void }) {
  const { shift } = useStore();
  const tour = shift.tour!;
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; x0: number; y0: number; base: number; dir: "" | "x" | "y" } | null>(null);
  const moved = useRef(false);
  const logged = meal.mealId ? shift.meals.find((m) => m.id === meal.mealId) : undefined;
  const so = receiptsTotal(meal);
  const open = meal.status === "open";
  const swipeable = canRemoveMeal(meal);
  const eating = open ? mealEaters(shift, tour, meal).length : logged?.eaters.length ?? 0;
  const right = meal.status === "done" ? `${formatMoney(logged?.total ?? so)} logged` : meal.status === "skipped" ? "Skipped" : so ? formatMoney(so) : "";
  const label = mealKindLabel(meal.kind);

  const onDown = (e: PointerEvent) => {
    if (!swipeable || e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, base: x, dir: "" };
    moved.current = false;
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
    if (!d.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      d.dir = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (d.dir === "x") { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); setDragging(true); }
    }
    if (d.dir !== "x") return;
    moved.current = true;
    setX(Math.max(-SWIPE_OPEN - 40, Math.min(0, d.base + dx)));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setDragging(false);
    if (!d || d.dir !== "x") return;
    setX((cur) => (cur < -SWIPE_OPEN / 2 ? -SWIPE_OPEN : 0));
  };

  return (
    <div className="row" style={{ padding: 0, gap: 0, position: "relative", overflow: "hidden", opacity: meal.status === "skipped" ? 0.55 : 1 }}>
      {swipeable && (
        <button type="button" onClick={onRemove} tabIndex={x ? 0 : -1} aria-hidden={x ? undefined : true}
          aria-label={`Delete day ${meal.day + 1} ${meal.kind}`}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, width: SWIPE_OPEN, border: "none", background: "var(--red, #B3261E)", color: "#fff", font: "inherit", fontWeight: 700, cursor: "pointer" }}>
          Delete
        </button>
      )}
      <button type="button" disabled={!open}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
        onClick={() => {
          if (moved.current) { moved.current = false; return; }
          if (x) return setX(0);
          go("eat", meal.id);
        }}
        aria-label={open ? `${label}, ${eating} eating. Pick who's eating` : undefined}
        style={{
          flex: 1, minWidth: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, padding: "12px 14px",
          border: "none", font: "inherit", color: "inherit", textAlign: "left", cursor: open ? "pointer" : "default",
          background: isNext ? "var(--green-tint)" : "var(--card)", position: "relative",
          transform: `translateX(${x}px)`, transition: dragging ? "none" : "transform 0.2s ease", touchAction: "pan-y",
        }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700 }}>{label}</div>
          <div className="small">
            {meal.status !== "skipped" ? `${eating} eating` : "Not happening"}
            {meal.menu ? ` · ${meal.menu}` : ""}
          </div>
        </div>
        <div className="small num" style={{ fontWeight: 600, textAlign: "right", flexShrink: 0, color: meal.status === "done" ? "var(--green-ink)" : undefined }}>
          {right}{open && <span aria-hidden="true" style={{ marginLeft: 6, color: "var(--muted, #888)" }}>›</span>}
        </div>
      </button>
    </div>
  );
}
