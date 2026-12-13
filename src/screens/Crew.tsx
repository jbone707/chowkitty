import { useState, type FormEvent } from "react";
import { formatDate, initials } from "../lib/format";
import { activeCoTreasurers } from "../lib/roles";
import { newId } from "../lib/ids";
import { syncRotation } from "../lib/rotation";
import { usePageTitle } from "../lib/route";
import { More } from "../components/More";
import { memberName, useStore } from "../lib/store";

/**
 * The crew list, adding people and co-treasurers: on Settings now (James, 2026-12-13).
 * The cook rotation lives on Run Shift and Me. Preview-only tools have their own page.
 */
export function Crew({ part }: { part: "people" | "preview" }) {
  const { shift, data, today, isTreasurer, isMain, updateShift, setData, resetDemo } = useStore();
  usePageTitle(part === "preview" ? "Preview tools" : "Settings");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [coWho, setCoWho] = useState("");
  const [coEnds, setCoEnds] = useState<"never" | "date">("never");
  const [coUntil, setCoUntil] = useState("");
  const [coErr, setCoErr] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);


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

  const co = activeCoTreasurers(shift, today);
  const coEntry = (id: string) => shift.coTreasurers.find((c) => c.memberId === id);
  const roleOf = (id: string, fallback: string) => {
    if (id === shift.treasurerId) return "Treasurer";
    if (co.includes(id)) {
      const until = coEntry(id)?.until;
      return until ? `Co-treasurer until ${formatDate(until, today)}` : "Co-treasurer";
    }
    return fallback;
  };
  const coCandidates = shift.members.filter((m) => m.id !== shift.treasurerId && !co.includes(m.id));

  function addCo(e: FormEvent) {
    e.preventDefault();
    if (!coWho) return setCoErr("Pick who should help run the books.");
    if (coEnds === "date" && (!coUntil || coUntil < today)) return setCoErr("Pick an end date that's today or later.");
    setCoErr("");
    const entry = { memberId: coWho, until: coEnds === "date" ? coUntil : null };
    updateShift((s) => ({ ...s, coTreasurers: [...s.coTreasurers.filter((c) => c.memberId !== coWho), entry] }));
    setCoWho("");
    setCoUntil("");
    setCoEnds("never");
  }

  if (part === "people") {
    return (
      <section aria-labelledby="crew-h" className="stack" style={{ gap: 10 }}>
        <h2 id="crew-h" className="eyebrow" style={{ margin: 0 }}>Crew</h2>
        <div>
        <More label={`Everyone on ${shift.name} (${shift.members.length})`}>
          <div className="list">
            {shift.members.map((m) => (
              <div className="row" key={m.id} style={{ padding: "10px 14px", justifyContent: "flex-start" }}>
                <div className="avatar plain" aria-hidden="true">{initials(m.name)}</div>
                <div style={{ flex: 1, fontWeight: 500 }}>{m.name}{m.id === data.meId ? " (you)" : ""}</div>
                <div className="small" style={{ fontWeight: 600, textAlign: "right" }}>{roleOf(m.id, m.role)}</div>
              </div>
            ))}
          </div>
        </More>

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

        {isMain && (
          <More label="Co-treasurers">
            <div className="stack" style={{ gap: 10 }}>
              <div className="small">
                A co-treasurer can do everything you can for {shift.name}, except add or remove co-treasurers. Give them an end
                date to cover a vacation, or none to share the job.
              </div>
              {shift.coTreasurers.length > 0 && (
                <div className="list">
                  {shift.coTreasurers.map((c) => (
                    <div className="row" key={c.memberId} style={{ padding: "6px 8px 6px 14px" }}>
                      <div>
                        <div style={{ fontWeight: 500 }}>{memberName(shift, c.memberId)}</div>
                        <div className="small">
                          {c.until === null ? "No end date" : c.until < today ? `Ended ${formatDate(c.until, today)}` : `Until ${formatDate(c.until, today)}`}
                        </div>
                      </div>
                      <button className="link-btn" onClick={() =>
                        updateShift((s) => ({ ...s, coTreasurers: s.coTreasurers.filter((x) => x.memberId !== c.memberId) }))}>
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              {coCandidates.length > 0 && (
                <form className="card form-card" onSubmit={addCo} noValidate>
                  <div className="field">
                    <label htmlFor="co-who">Who</label>
                    <select id="co-who" className="input" value={coWho} onChange={(e) => setCoWho(e.target.value)}>
                      <option value="">Pick someone</option>
                      {coCandidates.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                    <legend className="label" style={{ marginBottom: 6 }}>How long</legend>
                    <div className="seg">
                      <button type="button" aria-pressed={coEnds === "never"} onClick={() => setCoEnds("never")}>No end date</button>
                      <button type="button" aria-pressed={coEnds === "date"} onClick={() => setCoEnds("date")}>Until a date</button>
                    </div>
                  </fieldset>
                  {coEnds === "date" && (
                    <div className="field">
                      <label htmlFor="co-until">Last day</label>
                      <input id="co-until" type="date" className="input" min={today} value={coUntil} onChange={(e) => setCoUntil(e.target.value)} />
                    </div>
                  )}
                  {coErr && <div className="error">{coErr}</div>}
                  <button type="submit" className="btn">Add co-treasurer</button>
                </form>
              )}
            </div>
          </More>
        )}

        </div>
      </section>
    );
  }

  return (
    <div className="stack" style={{ gap: 20 }}>
      <div>
        <h1>Preview Tools</h1>
        <p className="lede">Only for trying out the app before crew accounts.</p>
      </div>
      <div>
        <More label="Try another view">
          <div className="card form-card">
            <div className="small">
              Until crew accounts arrive, this phone can show the app as anyone on the crew. You're seeing it as{" "}
              <strong>{memberName(shift, data.meId)}</strong> ({isMain ? "treasurer" : isTreasurer ? "co-treasurer" : "crew"}).
            </div>
            <div className="field">
              <label htmlFor="view-as">View as</label>
              <select id="view-as" className="input" value={data.meId} onChange={(e) => setData((d) => ({ ...d, meId: e.target.value }))}>
                {shift.members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.id === shift.treasurerId ? "treasurer" : co.includes(m.id) ? "co-treasurer" : "crew"})
                  </option>
                ))}
              </select>
            </div>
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
            {/* Two sample stations to compare (James, 2026-12-13). Switching erases this phone's data. */}
            <div className="small" style={{ fontWeight: 600, marginTop: 4 }}>Sample station</div>
            <div className="seg">
              <button type="button" aria-pressed={(data.demoKind ?? "split") === "split"} onClick={() => resetDemo("split")}>Split the receipts</button>
              <button type="button" aria-pressed={data.demoKind === "set"} onClick={() => resetDemo("set")}>$50 a shift</button>
            </div>
            <div className="small">Switching puts that sample station back and erases changes on this phone.</div>
          </div>
        </More>
      </div>
    </div>
  );
}
