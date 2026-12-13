import { useState, type FormEvent } from "react";
import { InviteNew, NameField, type Picked } from "../components/NameField";
import { RotationList } from "../components/RotationList";
import { newId } from "../lib/ids";
import { peopleHere, rotationView, shiftCook } from "../lib/tour";
import { finish, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { MemberId, Shift } from "../lib/types";

// Who's cooking: Day 1 and Day 2 tabs so the treasurer sets the whole shift in one
// visit. The list is the cook rotation, this shift's cook on top until the shift is done,
// then next up; drag to reorder.
export function CookPick() {
  const { shift, isTreasurer, updateShift } = useStore();
  usePageTitle("Who's Cooking");
  const tour = shift.tour;
  const [tab, setTab] = useState(0);
  const [guest, setGuest] = useState("");
  const [newName, setNewName] = useState("");
  const [atTop, setAtTop] = useState(true);
  const [err, setErr] = useState<{ guest?: string; add?: string }>({});

  if (!tour || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Who's Cooking</h1>
        <div className="card" style={{ padding: 16 }}>{isTreasurer ? "Start the shift first." : "The treasurer sets who cooks."}</div>
        <a className="btn" href={href("run")}>Back to the shift</a>
      </div>
    );
  }

  const days = tour.days.length;
  const day = tab;
  const here = new Set(peopleHere(shift, tour, day));
  const rollDone = tour.days[day].here !== null;
  const covers = [...here].filter((id) => !shift.rotation.includes(id));
  const current = shiftCook(shift, tour, day);
  const guestCook = shift.guests.find((g) => g.id === current);
  const sameAsDay1 = day > 0 && tour.cooks[day] === null;
  const upNext = shift.rotation.find((id) => here.has(id));

  const editTour = (change: (t: NonNullable<Shift["tour"]>) => NonNullable<Shift["tour"]>) =>
    updateShift((s) => ({ ...s, tour: s.tour && change(s.tour) }));
  function pick(id: MemberId | null) {
    editTour((t) => ({ ...t, cooks: t.cooks.map((c, i) => (i === day ? id : c)) }));
  }

  function addGuest(e: FormEvent) {
    e.preventDefault();
    if (!guest.trim()) return setErr({ guest: "Enter their name, like Alex P." });
    addGuestFrom({ name: guest.trim() });
  }

  // Picked from the suggestions: the same person as before, or someone in the department.
  function addGuestFrom(p: Picked) {
    const crew = p.personId ? shift.members.find((m) => m.personId === p.personId) : undefined;
    if (crew) return setErr({ guest: `${crew.name} is on this crew. Pick them in the list above instead.` });
    setErr({});
    let id = p.localId;
    if (!id) {
      const g = { id: newId("guest"), name: p.name, role: "Guest cook", ...(p.personId ? { personId: p.personId } : {}) };
      id = g.id;
      updateShift((s) => ({ ...s, guests: [...s.guests, g] }));
    }
    pick(id);
    setGuest("");
  }

  // First day at the station: they join the rotation (usually on top) until taken off.
  function addNew(e: FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return setErr({ add: "Enter their name, like Alex P." });
    setErr({});
    const id = newId("member");
    updateShift((s) => ({
      ...s,
      members: [...s.members, { id, name: newName.trim(), role: "First day" }],
      rotation: atTop ? [id, ...s.rotation] : [...s.rotation, id],
      tour: s.tour && { ...s.tour, days: s.tour.days.map((d) => (d.here ? { ...d, here: [...d.here, id] } : d)) },
    }));
    setNewName("");
  }

  function takeOff(id: MemberId) {
    updateShift((s) => {
      const m = s.members.find((x) => x.id === id);
      return {
        ...s,
        members: s.members.filter((x) => x.id !== id),
        rotation: s.rotation.filter((x) => x !== id),
        // Keep their name for meals they were part of.
        guests: m ? [...s.guests, { ...m, role: "Former crew" }] : s.guests,
        tour: s.tour && { ...s.tour, cooks: s.tour.cooks.map((c) => (c === id ? null : c)), days: s.tour.days.map((d) => (d.here ? { ...d, here: d.here.filter((x) => x !== id) } : d)) },
      };
    });
  }

  const nameRow = (id: MemberId) => {
    const isHere = here.has(id);
    const picked = !sameAsDay1 && current === id;
    const role = shift.members.find((m) => m.id === id)?.role;
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, paddingRight: 8 }}>
        <button type="button" onClick={() => pick(id)} disabled={!isHere && rollDone}
          style={{ flex: 1, minHeight: 52, textAlign: "left", border: "none", background: picked ? "var(--green-tint)" : "none", font: "inherit", color: "inherit", padding: "8px 6px", borderRadius: 8, opacity: !isHere && rollDone ? 0.5 : 1 }}>
          <span style={{ fontWeight: 600 }}>{memberName(shift, id)}</span>
          <span className="small" style={{ display: "block" }}>
            {[id === upNext ? "Up next" : null, !isHere && rollDone ? "Off today" : null, role === "First day" ? "First day" : null, picked ? "Cooking" : null].filter(Boolean).join(" · ")}
          </span>
        </button>
        {role === "First day" && <button type="button" className="link-btn muted" onClick={() => takeOff(id)}>Take off</button>}
      </div>
    );
  };

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <h1>Who's Cooking?</h1>
        <a href={href("run")} className="link-btn muted" style={{ textDecoration: "none" }}>Close</a>
      </div>

      {days > 1 && (
        <div className="seg" role="tablist" aria-label="Day">
          {tour.days.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={tab === i} aria-pressed={tab === i} onClick={() => setTab(i)}>
              Day {i + 1}: {shiftCook(shift, tour, i) ? memberName(shift, shiftCook(shift, tour, i)!).split(" ")[0] : "nobody"}
            </button>
          ))}
        </div>
      )}

      {day > 0 ? (
        <button type="button" className="chip" aria-pressed={sameAsDay1} onClick={() => pick(null)}>Same as day 1</button>
      ) : null}

      <section aria-labelledby="rot-h" className="stack" style={{ gap: 6 }}>
        <h2 id="rot-h" className="eyebrow" style={{ margin: 0 }}>Cook rotation</h2>
        <div className="small">Tap a name to pick the cook. The cook stays on top until the shift is done. Drag the handle to change the order.</div>
        <RotationList items={rotationView(shift)} label={(id) => memberName(shift, id)}
          onMove={(next) => updateShift((s) => ({ ...s, rotation: next }))} row={(id) => nameRow(id)} />
      </section>

      {covers.length > 0 && (
        <section aria-labelledby="cov-h" className="stack" style={{ gap: 6 }}>
          <h2 id="cov-h" className="eyebrow" style={{ margin: 0 }}>Covers (don't count)</h2>
          <div className="list">{covers.map((id) => <div key={id} style={{ paddingLeft: 12 }}>{nameRow(id)}</div>)}</div>
        </section>
      )}

      <form className="card form-card" onSubmit={addNew} noValidate>
        <div className="field">
          <label htmlFor="new-cook">First day at the station? Add them to the rotation</label>
          <input id="new-cook" className="input" value={newName} onChange={(e) => setNewName(e.target.value)} autoComplete="off" aria-describedby="new-err" />
          {err.add && <div id="new-err" className="error">{err.add}</div>}
        </div>
        <label style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44 }}>
          <input type="checkbox" checked={atTop} onChange={(e) => setAtTop(e.target.checked)} style={{ width: 22, height: 22 }} />
          Put them at the top
        </label>
        <button className="btn" type="submit">Add to the rotation</button>
        <div className="small">They stay in the rotation until you take them off.</div>
      </form>

      <form className="card form-card" onSubmit={addGuest} noValidate>
        <NameField id="guest-cook" label={`Guest cook for day ${day + 1} (rideout, visitor)`} value={guest} onChange={setGuest}
          describedBy="guest-err" known={shift.guests} onPick={addGuestFrom} />
        {err.guest && <div id="guest-err" className="error">{err.guest}</div>}
        <button className="btn" type="submit">They're cooking</button>
        <div className="small">A guest cook doesn't join or move the rotation.</div>
        {guestCook && !guestCook.personId && (
          <InviteNew name={guestCook.name} onLinked={(pid) => updateShift((s) => ({ ...s, guests: s.guests.map((g) => (g.id === guestCook.id ? { ...g, personId: pid } : g)) }))} />
        )}
      </form>

      <button className="btn primary" onClick={() => {
          // Confirming locks in the suggested cook too, so the rotation can't shift under them.
          editTour((t) => ({ ...t, cooks: t.cooks.map((c, i) => (i === 0 ? c ?? shiftCook(shift, tour, 0) : c)), cookConfirmed: true }));
          finish();
        }}>Confirm the cook{days > 1 ? "s" : ""}</button>
    </div>
  );
}
