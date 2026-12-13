import { useState, type FormEvent } from "react";
import { mealKindLabel } from "../lib/format";
import { newId } from "../lib/ids";
import { peopleHere, shiftCook } from "../lib/tour";
import { focusMeal, go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MemberId, Shift } from "../lib/types";

// Pick the shift's cook (picking confirms it), or someone else for one meal.
// The person whose turn it was stays on top of the rotation either way.
export function CookPick() {
  const { shift, isTreasurer, updateShift } = useStore();
  usePageTitle("Who's Cooking");
  const tour = shift.tour;
  const focus = focusMeal();
  const meal = tour?.meals.find((m) => m.id === focus && m.status === "open");
  const [guest, setGuest] = useState("");
  const [err, setErr] = useState("");

  if (!tour || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Who's Cooking</h1>
        <div className="card" style={{ padding: 16 }}>{isTreasurer ? "Start the shift first." : "The treasurer sets who cooks."}</div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }

  const sc = shiftCook(shift, tour);
  const auto = shiftCook(shift, { ...tour, cook: null });
  const day = meal?.day ?? 0;
  const here = peopleHere(shift, tour, day);
  const current = meal ? meal.cook ?? sc : sc;

  function apply(change: (s: Shift) => Shift) {
    updateShift(change);
    go("home");
  }
  const setShiftCook = (id: MemberId, guestCook = false) =>
    apply((s) => ({ ...s, tour: s.tour && { ...s.tour, cook: id, cookConfirmed: true, guestCook } }));
  const setMealCook = (id: MemberId | null, guestCook = false) =>
    apply((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal!.id ? { ...m, cook: id, guestCook } : m)) } }));
  const pick = (id: MemberId) => (meal ? setMealCook(id === sc ? null : id) : setShiftCook(id));

  function addGuest(e: FormEvent) {
    e.preventDefault();
    if (!guest.trim()) return setErr("Enter their name, like Alex P.");
    const id = newId("guest");
    updateShift((s) => ({ ...s, guests: [...s.guests, { id, name: guest.trim(), role: "Guest cook" }] }));
    if (meal) setMealCook(id, true);
    else setShiftCook(id, true);
  }

  const note = (id: MemberId) =>
    meal ? (id === sc ? "Shift's cook" : "Just this meal")
    : id === auto ? "Up next in the rotation" : !shift.rotation.includes(id) ? "Cover, doesn't count" : "Volunteer";

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h1>{meal ? `Who's Cooking Day ${meal.day + 1} ${mealKindLabel(meal.kind)}?` : "Who's Cooking This Shift?"}</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>
      <p className="lede" style={{ margin: 0 }}>
        {meal ? "Pick someone for just this meal. Everything else stays with the shift's cook." : "Tap to pick and confirm. The person whose turn it was stays on top if someone else cooks."}
      </p>

      <div className="list">
        {here.map((id) => (
          <button type="button" key={id} className="row" onClick={() => pick(id)}
            style={{ padding: "12px 14px", width: "100%", textAlign: "left", background: current === id ? "var(--green-tint)" : "var(--card)", border: "none", borderBottom: "1px solid var(--line-soft)", font: "inherit", color: "inherit" }}>
            <span style={{ fontWeight: 600 }}>{memberName(shift, id)}</span>
            <span className="small">{note(id)}{current === id ? " · picked" : ""}</span>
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

      {meal && (
        <button type="button" className="link-btn muted" onClick={() => apply((s) => ({ ...s, tour: s.tour && { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal.id ? { ...m, status: "skipped" as const } : m)) } }))}>
          No {meal.kind} this time (training, call)
        </button>
      )}
    </div>
  );
}
