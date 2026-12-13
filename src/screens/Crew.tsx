import { useState, type FormEvent } from "react";
import { initials, yearOf } from "../lib/format";
import { newId } from "../lib/ids";
import { makeNext, skipNext, syncRotation } from "../lib/rotation";
import { cookCounts } from "../lib/wrapup";
import { emptyShift } from "../lib/seed";
import { usePageTitle } from "../lib/route";
import { More } from "../components/More";
import { memberName, useStore } from "../lib/store";

export function Crew() {
  const { shift, data, today, isTreasurer, seesRotation, updateShift, setData, resetDemo } = useStore();
  usePageTitle("Crew");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [station, setStation] = useState(shift.station);
  const [shiftName, setShiftName] = useState("");
  const [shiftErr, setShiftErr] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const cooked = cookCounts(shift, yearOf(today));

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

  const crewMember = shift.members.find((m) => m.id !== shift.treasurerId);
  const rotationRow = (id: string, i: number) => (
    <div className="row" key={id} style={{ padding: "10px 14px", justifyContent: "flex-start" }}>
      <div className="num small" style={{ width: 20, fontWeight: 700, fontSize: 13 }}>{i + 1}</div>
      <div style={{ flex: 1, fontWeight: 500 }}>{memberName(shift, id)}{id === data.meId ? " (you)" : ""}</div>
      <div className="small num">{cooked.get(id) ?? 0} cooked</div>
      {i === 0 ? <span className="badge">Up next</span> : isTreasurer && (
        <button className="link-btn" style={{ fontSize: 13 }} onClick={() => updateShift((s) => ({ ...s, rotation: makeNext(s.rotation, id) }))}>
          Make next
        </button>
      )}
    </div>
  );

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <h1>{shift.name} Crew</h1>
        <p className="lede">{shift.station} · Treasurer: {memberName(shift, shift.treasurerId)}</p>
      </div>

      <section aria-labelledby="rot-h">
        <div className="section-head">
          <h2 id="rot-h" className="eyebrow" style={{ margin: 0 }}>Who cooks next</h2>
          {isTreasurer && shift.rotation.length > 1 && (
            <button className="link-btn" onClick={() => updateShift((s) => ({ ...s, rotation: skipNext(s.rotation) }))}>Skip</button>
          )}
        </div>
        <div className="list">{shift.rotation.slice(0, seesRotation ? 3 : 1).map(rotationRow)}</div>
      </section>

      <div>
        {seesRotation && shift.rotation.length > 3 && (
          <More label="Full cook rotation">
            <div className="list">{shift.rotation.map(rotationRow).slice(3)}</div>
            <div className="small" style={{ marginTop: 6 }}>
              Times cooked this year. Logging a meal moves that cook to the bottom. Vendored meals leave the rotation alone.
            </div>
          </More>
        )}
        <More label={`Everyone on ${shift.name} (${shift.members.length})`}>
          <div className="list">
            {shift.members.map((m) => (
              <div className="row" key={m.id} style={{ padding: "10px 14px", justifyContent: "flex-start" }}>
                <div className="avatar plain" aria-hidden="true">{initials(m.name)}</div>
                <div style={{ flex: 1, fontWeight: 500 }}>{m.name}{m.id === data.meId ? " (you)" : ""}</div>
                <div className="small" style={{ fontWeight: 600 }}>{m.id === shift.treasurerId ? "Treasurer" : m.role}</div>
              </div>
            ))}
          </div>
        </More>

        {isTreasurer && (
          <More label="Crew settings">
            <div>
              <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Crew can see the full cook rotation</div>
              <div className="seg">
                <button type="button" aria-pressed={shift.crewSeesRotation} onClick={() => updateShift((s) => ({ ...s, crewSeesRotation: true }))}>Yes</button>
                <button type="button" aria-pressed={!shift.crewSeesRotation} onClick={() => updateShift((s) => ({ ...s, crewSeesRotation: false }))}>No, just who's next</button>
              </div>
            </div>
          </More>
        )}

        {isTreasurer && (
          <More label="Add someone to the crew">
            <form className="card form-card" onSubmit={addMember} noValidate>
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
          </More>
        )}

        {isTreasurer && (
          <More label="Other shift kitties">
            <div className="stack" style={{ gap: 10 }}>
              {others.length > 0 && (
                <div className="list">
                  {others.map((s) => (
                    <div className="row" key={s.id} style={{ padding: "6px 8px 6px 14px" }}>
                      <div>
                        <div style={{ fontWeight: 500 }}>{s.station} · {s.name}</div>
                        <div className="small">Treasurer: {memberName(s, s.treasurerId)}</div>
                      </div>
                      <button className="btn ghost" onClick={() => setData((d) => ({ ...d, activeShiftId: s.id, meId: s.treasurerId }))}>Switch</button>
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
            </div>
          </More>
        )}

        <More label="Try the other view">
          <div className="card form-card">
            <div className="small">
              Until crew accounts arrive, this phone can show either view. You're seeing it as{" "}
              <strong>{memberName(shift, data.meId)}</strong> ({isTreasurer ? "treasurer" : "crew"}).
            </div>
            {isTreasurer && crewMember && (
              <button className="btn" onClick={() => setData((d) => ({ ...d, meId: crewMember.id }))}>View as {crewMember.name} (crew)</button>
            )}
            {!isTreasurer && (
              <button className="btn" onClick={() => setData((d) => ({ ...d, meId: shift.treasurerId }))}>
                View as {memberName(shift, shift.treasurerId)} (treasurer)
              </button>
            )}
          </div>
        </More>

        <More label="Saved on this phone">
          <div className="card form-card">
            <div className="small">For now the books live on this phone only. Shared crew accounts come next.</div>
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
          </div>
        </More>
      </div>
    </div>
  );
}
