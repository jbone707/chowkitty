import { useState, type FormEvent } from "react";
import { InviteNew, NameField, type Picked } from "../components/NameField";
import { formatDate } from "../lib/format";
import { newId } from "../lib/ids";
import { chargesForDay, dayDate } from "../lib/tour";
import { finish, focusMeal, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { Cover, Member, MemberId } from "../lib/types";

interface Draft { here: MemberId[]; covers: Cover[] }

// Who's working: Day 1 and Day 2 tabs so the treasurer sets the whole shift in one
// visit. Day 2 starts as a copy of Day 1 until it's changed.
export function RollCall() {
  const { shift, today, isTreasurer, updateShift } = useStore();
  usePageTitle("Who's Working");
  const tour = shift.tour;
  const everyone = shift.members.map((m) => m.id);
  const [drafts, setDrafts] = useState<(Draft | null)[]>(() =>
    (tour?.days ?? []).map((d, i) => (d.here ? { here: d.here, covers: d.covers } : i === 0 ? { here: everyone, covers: [] } : null)),
  );
  const [tab, setTab] = useState(() => {
    const f = focusMeal();
    const n = f?.startsWith("day:") ? Number(f.slice(4)) : 0;
    return n >= 0 && n < (tour?.days.length ?? 1) ? n : 0;
  });
  const [newGuests, setNewGuests] = useState<Member[]>([]);
  const [name, setName] = useState("");
  // Picked from the suggestions; typing again forgets it.
  const [picked, setPicked] = useState<Picked | null>(null);
  const [forId, setForId] = useState("");
  const [err, setErr] = useState("");

  if (!tour || !isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Who's Working</h1>
        <div className="card" style={{ padding: 16 }}>{tour ? "The treasurer takes roll call." : "Start the shift first."}</div>
        <a className="btn" href={href("run")}>Back to the shift</a>
      </div>
    );
  }

  // A day nobody has touched follows day 1.
  const draftFor = (i: number): Draft => drafts[i] ?? draftFor(0);
  const cur = draftFor(tab);
  const copying = tab > 0 && drafts[tab] === null;
  const edit = (change: (d: Draft) => Draft) => setDrafts((all) => all.map((d, i) => (i === tab ? change(draftFor(tab)) : d)));

  const toggle = (id: MemberId) => edit((d) => ({ ...d, here: d.here.includes(id) ? d.here.filter((x) => x !== id) : [...d.here, id] }));
  const off = shift.members.filter((m) => !cur.here.includes(m.id));
  const nameOf = (id: MemberId) => newGuests.find((g) => g.id === id)?.name ?? memberName(shift, id);

  function addCover(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setErr("Enter their name, like Alex P.");
    addCoverFrom(picked ?? { name: name.trim() });
  }

  // Someone picked from the suggestions keeps who they are, so what they owe adds up.
  function addCoverFrom(p: Picked) {
    const crew = p.personId ? shift.members.find((m) => m.personId === p.personId) : undefined;
    if (crew) return setErr(`${crew.name} is on this crew. Tap their name above instead.`);
    if (p.localId && cur.covers.some((c) => c.id === p.localId)) return setErr(`${p.name} is already on day ${tab + 1}.`);
    setErr("");
    let id = p.localId;
    if (!id) {
      const g: Member = { id: newId("guest"), name: p.name, role: "Cover", ...(p.personId ? { personId: p.personId } : {}) };
      setNewGuests((l) => [...l, g]);
      id = g.id;
    }
    edit((d) => ({ ...d, covers: [...d.covers, { id: id!, forId: forId || null }] }));
    setName("");
    setPicked(null);
    setForId("");
  }

  const guestOf = (id: MemberId) => newGuests.find((g) => g.id === id) ?? shift.guests.find((g) => g.id === id);
  function linkGuest(id: MemberId, personId: string) {
    if (newGuests.some((g) => g.id === id)) setNewGuests((l) => l.map((g) => (g.id === id ? { ...g, personId } : g)));
    else updateShift((s) => ({ ...s, guests: s.guests.map((g) => (g.id === id ? { ...g, personId } : g)) }));
  }

  function save() {
    updateShift((s) => {
      if (!s.tour) return s;
      const days = s.tour.days.map((_, i) => draftFor(i));
      const used = new Set(days.flatMap((d) => d.covers.map((c) => c.id)));
      let next = { ...s, tour: { ...s.tour, days }, guests: [...s.guests, ...newGuests.filter((g) => used.has(g.id))] };
      if (s.costMode === "set") {
        // Set amount: who's here each day decides who owes what.
        let charges = s.charges.filter((c) => c.tourId !== s.tour!.id || c.manual);
        days.forEach((_, i) => {
          const fresh = chargesForDay({ ...next, charges: [...charges, ...s.charges.filter((c) => c.tourId === s.tour!.id && c.day === i)] }, next.tour, i, () => newId("charge"));
          charges = [...charges.filter((c) => !(c.tourId === s.tour!.id && c.day === i)), ...fresh];
        });
        next = { ...next, charges };
      }
      return next;
    });
    finish();
  }

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Who's Working?</h1>
        <a href={href("run")} className="link-btn muted" style={{ textDecoration: "none" }}>Cancel</a>
      </div>

      {tour.days.length > 1 && (
        <div className="seg" role="tablist" aria-label="Day">
          {tour.days.map((_, i) => (
            <button key={i} type="button" role="tab" aria-selected={tab === i} aria-pressed={tab === i} onClick={() => setTab(i)}>
              Day {i + 1}: {draftFor(i).here.length + draftFor(i).covers.length} here
            </button>
          ))}
        </div>
      )}
      <p className="lede" style={{ margin: 0 }}>
        {formatDate(dayDate(tour, tab), today)}. Tap anyone who's off.{copying ? " Same as day 1 until you change it." : ""}
      </p>

      <div className="chips" role="group" aria-label={`Regular crew, day ${tab + 1}`}>
        {shift.members.map((m) => (
          <button type="button" key={m.id} className="chip" aria-pressed={cur.here.includes(m.id)} onClick={() => toggle(m.id)}>{m.name}</button>
        ))}
      </div>

      <section aria-labelledby="covers-h" className="stack" style={{ gap: 10 }}>
        <h2 id="covers-h" className="eyebrow" style={{ margin: 0 }}>Overtime and trades, day {tab + 1}</h2>
        {cur.covers.length > 0 && (
          <div className="list">
            {cur.covers.map((c) => (
              <div className="row" key={c.id} style={{ padding: "8px 8px 8px 14px", alignItems: "flex-start" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600 }}>{nameOf(c.id)}</div>
                  <div className="small">{c.forId ? `Covering for ${memberName(shift, c.forId)}` : "Extra on the shift"}</div>
                  {!guestOf(c.id)?.personId && <InviteNew name={nameOf(c.id)} onLinked={(pid) => linkGuest(c.id, pid)} />}
                </div>
                <button type="button" className="link-btn" onClick={() => edit((d) => ({ ...d, covers: d.covers.filter((x) => x.id !== c.id) }))}>Remove</button>
              </div>
            ))}

          </div>
        )}
        <form className="card form-card" onSubmit={addCover} noValidate>
          <NameField id="cover-name" label="Name" value={name} onChange={(v) => { setName(v); setPicked(null); }} describedBy="cover-err"
            known={[...shift.guests, ...newGuests].filter((g) => !cur.covers.some((c) => c.id === g.id))}
            picked={picked !== null} onPick={(p) => { setPicked(p); setName(p.name); setErr(""); }} />
          {err && <div id="cover-err" className="error">{err}</div>}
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

      <button className="btn primary" onClick={save}>Save {tour.days.length > 1 ? "both days" : "roll call"}</button>
    </div>
  );
}
