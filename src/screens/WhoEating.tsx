import { useState, type FormEvent } from "react";
import { NameField, type Picked } from "../components/NameField";
import { newId } from "../lib/ids";
import { formatDate, mealKindLabel } from "../lib/format";
import { dayDate, peopleHere } from "../lib/tour";
import { finish, focusMeal, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Member, MemberId, PlannedMeal } from "../lib/types";

// Who's eating one meal. Everyone working that day is ticked; tap a name to take
// them off (or put them back). Saves on every tap, nothing to confirm.
export function WhoEating() {
  const { shift, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Who's Eating");
  const tour = shift.tour;
  const meal = tour?.meals.find((m) => m.id === focusMeal());

  if (!tour || !meal || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Who's Eating?</h1>
        <div className="card" style={{ padding: 16 }}>{isTreasurer ? "That meal isn't on this shift anymore." : "The treasurer sets who's eating."}</div>
        <a className="btn" href={href("run")}>Back to the shift</a>
      </div>
    );
  }

  const here = [...peopleHere(shift, tour, meal.day), ...(meal.guests ?? [])];
  const out = new Set(meal.notEating ?? []);
  const eating = here.filter((id) => !out.has(id)).length;
  const isCover = (id: MemberId) => tour.days[meal.day]?.covers.some((c) => c.id === id);
  const isGuest = (id: MemberId) => (meal.guests ?? []).includes(id);

  function toggle(id: MemberId) {
    if (isGuest(id)) return removeGuest(id);
    updateShift((s) => {
      if (!s.tour) return s;
      const meals = s.tour.meals.map((m) => {
        if (m.id !== meal!.id) return m;
        const cur = m.notEating ?? [];
        return { ...m, notEating: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
      });
      return { ...s, tour: { ...s.tour, meals } };
    });
  }

  function setMeal(fn: (m: PlannedMeal) => PlannedMeal, guest?: Member) {
    updateShift((s) => s.tour ? {
      ...s,
      guests: guest ? [...s.guests, guest] : s.guests,
      tour: { ...s.tour, meals: s.tour.meals.map((m) => (m.id === meal!.id ? fn(m) : m)) },
    } : s);
  }
  function removeGuest(id: MemberId) {
    setMeal((m) => ({ ...m, guests: (m.guests ?? []).filter((g) => g !== id) }));
  }

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <div className="eyebrow">Day {meal.day + 1} {mealKindLabel(meal.kind)} · {formatDate(dayDate(tour, meal.day), today)}</div>
          <h1>Who's Eating?</h1>
        </div>
        <button type="button" className="link-btn" style={{ minHeight: 44 }} onClick={() => finish()}>Done</button>
      </div>
      <p className="lede" style={{ margin: 0 }} aria-live="polite">
        {eating} of {here.length} eating. Tap anyone who's skipping this meal.
      </p>
      <div className="list" role="group" aria-label={`Who's eating day ${meal.day + 1} ${meal.kind}`}>
        {here.map((id) => {
          const on = !out.has(id);
          return (
            <button key={id} type="button" className="row" aria-pressed={on} onClick={() => toggle(id)}
              style={{ width: "100%", minHeight: 52, border: "none", background: "none", font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer" }}>
              <span style={{ fontWeight: 600, opacity: on ? 1 : 0.45, textDecoration: on ? undefined : "line-through" }}>
                {memberName(shift, id)}
                {isCover(id) && <span className="small" style={{ fontWeight: 400 }}> · cover</span>}
                {isGuest(id) && <span className="small" style={{ fontWeight: 400 }}> · guest, tap to remove</span>}
              </span>
              <span aria-hidden="true" style={{
                width: 26, height: 26, borderRadius: 999, flexShrink: 0, display: "grid", placeItems: "center", fontSize: 15, fontWeight: 700,
                background: on ? "var(--green-ink)" : "transparent", color: "#fff", border: on ? "none" : "2px solid var(--field)",
              }}>{on ? "✓" : ""}</span>
            </button>
          );
        })}
      </div>
      <AddGuest count={(meal.guests ?? []).length} known={shift.guests.filter((g) => !here.includes(g.id))} onAdd={(p) => {
        if (p.localId) return setMeal((m) => ({ ...m, guests: [...(m.guests ?? []), p.localId!] }));
        const g: Member = { id: newId("guest"), name: p.name, role: "Guest", ...(p.personId ? { personId: p.personId } : {}) };
        setMeal((m) => ({ ...m, guests: [...(m.guests ?? []), g.id] }), g);
      }} />
      <div className="small">Guests eat this meal only. They pay their share that day to whoever bought the food. Not working that day? Change it in Who's Working.</div>
    </div>
  );
}

function AddGuest({ count, known, onAdd }: { count: number; known: Member[]; onAdd: (p: Picked) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open) {
    return <button type="button" className="btn" onClick={() => setOpen(true)}>+ Add a guest</button>;
  }
  const add = (p: Picked) => {
    onAdd(p);
    setName("");
    setOpen(false);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add({ name: name.trim() || (count ? `Guest ${count + 1}` : "Guest") });
  };
  return (
    <form onSubmit={submit} className="stack" style={{ gap: 8 }}>
      <NameField id="guest-name" label="Guest's name (optional)" hideLabel placeholder="Name (optional)" value={name} onChange={setName}
        known={known} onPick={add} autoFocus />
      <button className="btn primary" type="submit">Add</button>
    </form>
  );
}
