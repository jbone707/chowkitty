import { useState } from "react";
import { MEAL_KINDS, formatDate, mealKindLabel, plural } from "../lib/format";
import { dayDate } from "../lib/tour";
import { href, usePageTitle } from "../lib/route";
import { useStore } from "../lib/store";
import type { MealKind, PlannedMeal } from "../lib/types";

// Add or remove a meal for this shift only (training kills lunch, an extra breakfast).
// The usual meals in Settings stay as they are.
export function ShiftMeals() {
  const { shift, today, isTreasurer, updateShift } = useStore();
  usePageTitle("This Shift's Meals");
  const tour = shift.tour;
  const [tab, setTab] = useState(0);
  const [err, setErr] = useState("");

  if (!tour || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>This Shift's Meals</h1>
        <div className="card" style={{ padding: 16 }}>{tour ? "The treasurer sets the meals." : "Start the shift first."}</div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }

  const meals = tour.meals.filter((m) => m.day === tab && m.status !== "skipped");
  const has = (k: MealKind) => meals.find((m) => m.kind === k);

  function toggle(k: MealKind) {
    const existing = has(k);
    if (existing && (existing.status === "done" || existing.receipts.length)) {
      return setErr(`Day ${tab + 1} ${k} already has receipts, so it stays.`);
    }
    setErr("");
    updateShift((s) => {
      if (!s.tour) return s;
      let list: PlannedMeal[];
      if (existing) list = s.tour.meals.filter((m) => m.id !== existing.id);
      else {
        const add: PlannedMeal = { id: `${s.tour.id}_${tab}_${k}_${Date.now().toString(36)}`, day: tab, kind: k, cook: null, receipts: [], status: "open" };
        // Keep meals in order: by day, then breakfast, lunch, dinner.
        list = [...s.tour.meals.filter((m) => !(m.day === tab && m.kind === k && m.status === "skipped")), add]
          .sort((a, b) => a.day - b.day || MEAL_KINDS.indexOf(a.kind) - MEAL_KINDS.indexOf(b.kind));
      }
      return { ...s, tour: { ...s.tour, meals: list } };
    });
  }

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>This Shift's Meals</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Done</a>
      </div>
      {tour.days.length > 1 && (
        <div className="seg" role="tablist" aria-label="Day">
          {tour.days.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={tab === i} aria-pressed={tab === i} onClick={() => { setTab(i); setErr(""); }}>
              Day {i + 1}: {plural(tour.meals.filter((m) => m.day === i && m.status !== "skipped").length, "meal")}
            </button>
          ))}
        </div>
      )}
      <p className="lede" style={{ margin: 0 }}>
        {formatDate(dayDate(tour, tab), today)}. Tap to add or remove a meal for this shift. Your usual meals in Settings don't change.
      </p>
      <div className="chips" role="group" aria-label={`Meals on day ${tab + 1}`}>
        {MEAL_KINDS.map((k) => (
          <button key={k} type="button" className="chip" aria-pressed={!!has(k)} onClick={() => toggle(k)}>{mealKindLabel(k)}</button>
        ))}
      </div>
      {err && <div className="error" role="alert">{err}</div>}
    </div>
  );
}
