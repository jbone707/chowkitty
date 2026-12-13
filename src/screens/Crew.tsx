import { useState, type FormEvent } from "react";
import { formatDate, initials } from "../lib/format";
import { newId } from "../lib/ids";
import { skipNext, syncRotation } from "../lib/rotation";
import { emptyShift } from "../lib/seed";
import { usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";

export function Crew() {
  const { shift, data, today, updateShift, setData, resetDemo } = useStore();
  usePageTitle("Crew");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [station, setStation] = useState(shift.station);
  const [shiftName, setShiftName] = useState("");
  const [shiftErr, setShiftErr] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const lastCooked = new Map<string, string>();
  for (const m of shift.meals) if (m.cook && !lastCooked.has(m.cook)) lastCooked.set(m.cook, m.date);

  function addMember(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setNameErr("Enter their name, like Alex P.");
    setNameErr("");
    const id = newId("member");
    updateShift((s) => {
      const members = [...s.members, { id, name: name.trim(), role: role.trim() || "Crew" }];
      return { ...s, members, rotation: syncRotation(s.rotation, members.map((m) => m.id)) };
    });
    setName("");
    setRole("");
  }

  function addShift(e: FormEvent) {
    e.preventDefault();
    if (!station.trim() || !shiftName.trim()) return setShiftErr("Enter the station and the shift, like Station 7 and B Shift.");
    setShiftErr("");
    const me = shift.members.find((m) => m.id === data.meId) ?? { id: data.meId, name: "You", role: "Treasurer" };
    const fresh = emptyShift(newId("shift"), station.trim(), shiftName.trim(), { ...me, role: "Treasurer" });
    setData((d) => ({ ...d, shifts: [...d.shifts, fresh], activeShiftId: fresh.id }));
    setShiftName("");
  }

  const others = data.shifts.filter((s) => s.id !== shift.id);

  return (
    <div className="stack">
      <div>
        <h1>{shift.name} Crew</h1>
        <p className="lede">
          {shift.station} · Treasurer: {memberName(shift, shift.treasurerId)}
          <br />
          Each shift runs its own kitty with its own treasurer.
        </p>
      </div>

      <section className="list" aria-label="Crew members">
        {shift.members.map((m) => (
          <div className="row" key={m.id} style={{ padding: "10px 14px", justifyContent: "flex-start" }}>
            <div className="avatar plain" aria-hidden="true">{initials(m.name)}</div>
            <div style={{ flex: 1, fontWeight: 500 }}>{m.name}{m.id === data.meId ? " (you)" : ""}</div>
            <div className="small" style={{ fontWeight: 600 }}>{m.id === shift.treasurerId ? "Treasurer" : m.role}</div>
          </div>
        ))}
      </section>

      <form className="card form-card" onSubmit={addMember} noValidate aria-labelledby="add-h">
        <h2 id="add-h" style={{ margin: 0, fontSize: 15 }}>Add Someone to the Crew</h2>
        <div className="small">Invite links come with shared crew accounts. For now, add people by name.</div>
        <div className="field">
          <label htmlFor="m-name">Name</label>
          <input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </div>
        <div className="field">
          <label htmlFor="m-role">Role <span className="hint">optional</span></label>
          <input id="m-role" className="input" value={role} onChange={(e) => setRole(e.target.value)} autoComplete="off" />
        </div>
        {nameErr && <div className="error">{nameErr}</div>}
        <button type="submit" className="btn">Add to crew</button>
      </form>

      <section aria-labelledby="rot-h">
        <div className="section-head">
          <h2 id="rot-h" className="eyebrow" style={{ margin: 0 }}>Cook rotation</h2>
          {shift.rotation.length > 1 && (
            <button className="link-btn" onClick={() => updateShift((s) => ({ ...s, rotation: skipNext(s.rotation) }))}>Skip next cook</button>
          )}
        </div>
        <div className="list">
          {shift.rotation.map((id, i) => (
            <div className="row" key={id} style={{ padding: "10px 14px", justifyContent: "flex-start" }}>
              <div className="num small" style={{ width: 20, fontWeight: 700, fontSize: 13 }}>{i + 1}</div>
              <div style={{ flex: 1, fontWeight: 500 }}>{memberName(shift, id)}</div>
              {i === 0 ? <span className="badge">Up next</span> : lastCooked.has(id) && (
                <div className="small">Cooked {formatDate(lastCooked.get(id)!, today)}</div>
              )}
            </div>
          ))}
        </div>
        <div className="small" style={{ marginTop: 6 }}>Logging a meal moves that cook to the bottom.</div>
      </section>

      <section aria-labelledby="shifts-h" className="stack" style={{ gap: 8 }}>
        <div className="section-head" style={{ margin: 0 }}><h2 id="shifts-h" className="eyebrow" style={{ margin: 0 }}>Other shift kitties</h2></div>
        {others.length > 0 && (
          <div className="list">
            {others.map((s) => (
              <div className="row" key={s.id} style={{ padding: "6px 8px 6px 14px" }}>
                <div>
                  <div style={{ fontWeight: 500 }}>{s.station} · {s.name}</div>
                  <div className="small">Treasurer: {memberName(s, s.treasurerId)}</div>
                </div>
                <button className="btn ghost" onClick={() => setData((d) => ({ ...d, activeShiftId: s.id }))}>Switch</button>
              </div>
            ))}
          </div>
        )}
        <form className="card form-card" onSubmit={addShift} noValidate>
          <div className="small">Start a kitty for another shift. You'll be its treasurer.</div>
          <div className="field">
            <label htmlFor="s-station">Station</label>
            <input id="s-station" className="input" value={station} onChange={(e) => setStation(e.target.value)} autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="s-name">Shift</label>
            <input id="s-name" className="input" value={shiftName} onChange={(e) => setShiftName(e.target.value)} autoComplete="off" />
          </div>
          {shiftErr && <div className="error">{shiftErr}</div>}
          <button type="submit" className="btn">Start shift kitty</button>
        </form>
      </section>

      <section className="card form-card" aria-labelledby="device-h">
        <h2 id="device-h" style={{ margin: 0, fontSize: 15 }}>Saved on This Phone</h2>
        <div className="small">
          For now the books live on this phone only. Shared crew accounts, so everyone sees the same kitty, come next.
        </div>
        {confirmReset ? (
          <div className="stack" style={{ gap: 8 }}>
            <div className="error">This erases everything on this phone and puts the sample Station 7 crew back. It can't be undone.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button className="btn" style={{ borderColor: "var(--red)", color: "var(--red)" }} onClick={() => { resetDemo(); setConfirmReset(false); }}>
                Erase and reset
              </button>
              <button className="btn ghost" onClick={() => setConfirmReset(false)}>Keep my data</button>
            </div>
          </div>
        ) : (
          <button className="btn ghost" onClick={() => setConfirmReset(true)}>Reset to sample data</button>
        )}
      </section>
    </div>
  );
}
