import { useState, type FormEvent } from "react";
import { formatDate } from "../lib/format";
import { newId } from "../lib/ids";
import { chargesForDay, dayDate, nextMeal } from "../lib/tour";
import { go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Cover, Member, MemberId } from "../lib/types";

// Start of each day: who's here. Regulars come pre-checked; covers are added by name.
export function RollCall() {
  const { shift, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Roll Call");
  const tour = shift.tour;
  const day = tour ? nextMeal(tour)?.day ?? 0 : 0;
  const existing = tour?.days[day];
  const [here, setHere] = useState<MemberId[]>(existing?.here ?? shift.members.map((m) => m.id));
  const [covers, setCovers] = useState<Cover[]>(existing?.covers ?? []);
  const [newGuests, setNewGuests] = useState<Member[]>([]);
  const [name, setName] = useState("");
  const [forId, setForId] = useState("");
  const [err, setErr] = useState("");

  if (!tour || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Roll Call</h1>
        <div className="card" style={{ padding: 16 }}>{tour ? "The treasurer takes roll call." : "Start the shift first."}</div>
        <a className="btn" href={href("home")}>Back to the shift</a>
      </div>
    );
  }

  const toggle = (id: MemberId) => setHere((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const off = shift.members.filter((m) => !here.includes(m.id));
  const nameOf = (id: MemberId) => newGuests.find((g) => g.id === id)?.name ?? memberName(shift, id);

  function addCover(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Enter their name, like Alex P.");
    setErr("");
    const g: Member = { id: newId("guest"), name: name.trim(), role: "Cover" };
    setNewGuests((l) => [...l, g]);
    setCovers((l) => [...l, { id: g.id, forId: forId || null }]);
    setName("");
    setForId("");
  }

  function save() {
    updateShift((s) => {
      if (!s.tour) return s;
      const days = s.tour.days.map((d, i) => (i === day ? { here, covers } : d));
      const keep = newGuests.filter((g) => covers.some((c) => c.id === g.id));
      const next = { ...s, tour: { ...s.tour, days }, guests: [...s.guests, ...keep] };
      if (s.costMode !== "set") return next;
      // Set amount: who's here today decides who owes what.
      const others = s.charges.filter((c) => !(c.tourId === s.tour!.id && c.day === day));
      return { ...next, charges: [...others, ...chargesForDay(next, next.tour, day, () => newId("charge"))] };
    });
    go("home");
  }

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Who's Here?</h1>
        <a href={href("home")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>
      <p className="lede" style={{ margin: 0 }}>Day {day + 1}, {formatDate(dayDate(tour, day), today)}. Tap anyone who's off.</p>

      <div className="chips" role="group" aria-label="Regular crew">
        {shift.members.map((m) => (
          <button type="button" key={m.id} className="chip" aria-pressed={here.includes(m.id)} onClick={() => toggle(m.id)}>{m.name}</button>
        ))}
      </div>

      <section aria-labelledby="covers-h" className="stack" style={{ gap: 10 }}>
        <h2 id="covers-h" className="eyebrow" style={{ margin: 0 }}>Overtime and trades</h2>
        {covers.length > 0 && (
          <div className="list">
            {covers.map((c) => (
              <div className="row" key={c.id} style={{ padding: "8px 8px 8px 14px" }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{nameOf(c.id)}</div>
                  <div className="small">{c.forId ? `Covering for ${memberName(shift, c.forId)}` : "Extra on the shift"}</div>
                </div>
                <button type="button" className="link-btn" onClick={() => setCovers((l) => l.filter((x) => x.id !== c.id))}>Remove</button>
              </div>
            ))}
          </div>
        )}
        <form className="card form-card" onSubmit={addCover} noValidate>
          <div className="field">
            <label htmlFor="cover-name">Name</label>
            <input id="cover-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" aria-describedby="cover-err" />
            {err && <div id="cover-err" className="error">{err}</div>}
          </div>
          <div className="field">
            <label htmlFor="cover-for">Covering for</label>
            <select id="cover-for" className="input" value={forId} onChange={(e) => setForId(e.target.value)}>
              <option value="">Nobody, extra on the shift</option>
              {off.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <button className="btn" type="submit">Add cover</button>
          <div className="small">Covers aren't asked to cook. They pay their share the same day, straight to whoever bought the food.</div>
        </form>
      </section>

      <button className="btn primary" onClick={save}>{here.length + covers.length} here, done</button>
    </div>
  );
}
