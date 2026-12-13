import { useState, type FormEvent } from "react";
import { mealKindLabel } from "../lib/format";
import { newId } from "../lib/ids";
import { nextMeal, peopleHere, resolveCooks } from "../lib/tour";
import { focusMeal, go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MemberId, PlannedMeal } from "../lib/types";

// Who's cooking this meal. Picking someone else never moves the person whose turn it was.
export function CookPick() {
  const { shift, isTreasurer, updateShift } = useStore();
  usePageTitle("Who's Cooking");
  const tour = shift.tour;
  const meal = tour && (tour.meals.find((m) => m.id === focusMeal() && m.status === "open") ?? nextMeal(tour));
  const [guest, setGuest] = useState("");
  const [err, setErr] = useState("");

  if (!tour || !meal || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Who's Cooking</h1>
        <div className="card" style={{ padding: 16 }}>{isTreasurer ? "There's no meal waiting for a cook." : "The treasurer sets who cooks."}</div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }

  const current = resolveCooks(shift, tour).get(meal.id) ?? null;
  // What the rotation says if nobody is picked by hand.
  const auto = resolveCooks(shift, { ...tour, meals: tour.meals.map((m) => (m.id === meal.id ? { ...m, cook: null, guestCook: false } : m)) }).get(meal.id) ?? null;
  const here = peopleHere(shift, tour, meal.day);
  const kind = meal.kind;

  function set(change: Partial<PlannedMeal>) {
    updateShift((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal!.id ? { ...m, ...change } : m)) } }));
    go("home");
  }
  const pick = (id: MemberId) => set({ cook: id === auto ? null : id, guestCook: false });

  function addGuest(e: FormEvent) {
    e.preventDefault();
    if (!guest.trim()) return setErr("Enter their name, like Alex P.");
    const id = newId("guest");
    updateShift((s) => ({ ...s, guests: [...s.guests, { id, name: guest.trim(), role: "Guest cook" }] }));
    set({ cook: id, guestCook: true });
  }

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Who's Cooking {mealKindLabel(kind)}?</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>
      <p className="lede" style={{ margin: 0 }}>
        The person whose turn it is stays on top if someone else cooks.
      </p>

      <div className="list">
        {here.map((id) => (
          <button type="button" key={id} className="row" onClick={() => pick(id)}
            style={{ padding: "12px 14px", width: "100%", textAlign: "left", background: current === id ? "var(--green-tint)" : "var(--card)", border: "none", borderBottom: "1px solid var(--line-soft)", font: "inherit", color: "inherit" }}>
            <span style={{ fontWeight: 600 }}>{memberName(shift, id)}</span>
            <span className="small">{id === auto ? "Up next" : !shift.rotation.includes(id) ? "Cover, doesn't count" : "Volunteer"}{current === id ? " · picked" : ""}</span>
          </button>
        ))}
      </div>

      <form className="card form-card" onSubmit={addGuest} noValidate>
        <div className="field">
          <label htmlFor="guest-cook">Guest cook (rideout, first day at the station)</label>
          <input id="guest-cook" className="input" value={guest} onChange={(e) => setGuest(e.target.value)} autoComplete="off" aria-describedby="guest-err" />
          {err && <div id="guest-err" className="error">{err}</div>}
        </div>
        <button className="btn" type="submit">They're cooking</button>
        <div className="small">A guest cook doesn't move the rotation.</div>
      </form>

      <button type="button" className="btn ghost" onClick={() => set({ status: "skipped" })}>No {kind} this time (training, call)</button>
    </div>
  );
}
