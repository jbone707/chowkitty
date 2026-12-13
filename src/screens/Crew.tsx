import { NameField, type Picked } from "../components/NameField";
import { useState, type FormEvent } from "react";
import { formatDate, initials } from "../lib/format";
import { activeCoTreasurers } from "../lib/roles";
import { newId } from "../lib/ids";
import { syncRotation } from "../lib/rotation";
import { usePageTitle } from "../lib/route";
import { More } from "../components/More";
import { memberName, useStore } from "../lib/store";
import { useCloud } from "../lib/cloudStore";
import { friendly } from "../lib/cloud";

/**
 * The crew list, adding people and co-treasurers: on Settings now (James, 2026-12-13).
 * The cook rotation lives on Run Shift and Me. Preview-only tools have their own page.
 */
export function Crew({ part }: { part: "people" | "preview" }) {
  const { shift, data, today, isTreasurer, isMain, updateShift, setData, resetDemo } = useStore();
  usePageTitle(part === "preview" ? "Preview tools" : "Settings");
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const [role, setRole] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [coWho, setCoWho] = useState("");
  const [coEnds, setCoEnds] = useState<"never" | "date">("never");
  const [coUntil, setCoUntil] = useState("");
  const [coErr, setCoErr] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const cloud = useCloud();


  function addMember(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setNameErr("Enter their name, like Alex P.");
    addMemberFrom(picked ?? { name: name.trim() });
  }

  // Picked from the department's list: they're the same person everywhere.
  function addMemberFrom(p: Picked) {
    const already = p.personId ? shift.members.find((m) => m.personId === p.personId) : undefined;
    if (already) return setNameErr(`${already.name} is already on the crew.`);
    setNameErr("");
    const id = newId("member");
    updateShift((s) => {
      const members = [...s.members, { id, name: p.name, role: role.trim() || "Crew", ...(p.personId ? { personId: p.personId } : {}) }];
      return { ...s, members, rotation: syncRotation(s.rotation, members.map((m) => m.id)) };
    });
    setName("");
    setPicked(null);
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
              <div key={m.id}>
                <div className="row" style={{ padding: "10px 14px", justifyContent: "flex-start" }}>
                  <div className="avatar plain" aria-hidden="true">{initials(m.name)}</div>
                  <div style={{ flex: 1, fontWeight: 500 }}>{m.name}{m.id === data.meId ? " (you)" : ""}</div>
                  <div className="small" style={{ fontWeight: 600, textAlign: "right" }}>{roleOf(m.id, m.role)}</div>
                </div>
                {cloud && isTreasurer && m.id !== data.meId && <Access id={m.id} name={m.name} main={m.id === shift.treasurerId} />}
              </div>
            ))}
          </div>
        </More>

        {isTreasurer && (
          <More label="Add someone to the crew">
            <form className="card form-card" onSubmit={addMember} noValidate>
              <div className="small">{cloud ? "After you add them, open Everyone on the crew list and tap Invite next to their name." : "On a sample station, people are added by name only."}</div>
              <NameField id="m-name" label="Name" value={name} onChange={(v) => { setName(v); setPicked(null); }}
                picked={picked !== null} onPick={(p) => { setPicked(p); setName(p.name); setNameErr(""); }} />
              <div className="field">
                <label htmlFor="m-role">Role <span className="hint">optional</span></label>
                <input id="m-role" className="input" value={role} onChange={(e) => setRole(e.target.value)} autoComplete="off" />
              </div>
              {nameErr && <div className="error">{nameErr}</div>}
              <button type="submit" className="btn">Add to crew</button>
            </form>
          </More>
        )}

        {isMain && <Handoff />}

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
              On a sample station, this phone can show the app as anyone on the crew. You're seeing it as{" "}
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
            <div className="small">A sample station's books live on this phone only. Nothing here is shared.</div>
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

/**
 * Invite one person, or turn off their sign-in (shared crew accounts, 2026-12-13). A personal
 * link, used once, good for 14 days. The server checks that only a treasurer can do this.
 */
function Access({ id, name, main }: { id: string; name: string; main: boolean }) {
  const cloud = useCloud()!;
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const first = name.split(" ")[0];
  const joined = cloud.joined.has(id);

  async function invite() {
    setBusy(true);
    setErr("");
    try {
      setLink(await cloud.invite(id));
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    const text = `Join our meal kitty on Chowkitty: ${link}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Chowkitty", text });
        return;
      } catch {
        // Closed the share sheet: fall through to copying.
      }
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setErr("Couldn't copy. Press and hold the link to copy it.");
    }
  }

  async function turnOff() {
    setBusy(true);
    setErr("");
    try {
      await cloud.removeAccess(id);
      setConfirmOff(false);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ gap: 6, padding: "0 14px 10px 62px" }}>
      {joined ? (
        main ? <div className="small">Joined</div> : confirmOff ? (
          <div className="stack" style={{ gap: 6 }}>
            <div className="error">{first} won't be able to open this shift on their phone until you invite them again. They stay on the crew list.</div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" disabled={busy} onClick={() => void turnOff()}>Turn off sign-in</button>
              <button type="button" className="btn ghost" onClick={() => setConfirmOff(false)}>Keep it</button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span className="small">Joined</span>
            <button type="button" className="link-btn muted" onClick={() => setConfirmOff(true)}>Turn off sign-in</button>
          </div>
        )
      ) : link ? (
        <div className="stack" style={{ gap: 6 }}>
          <div className="small">Send this to {first}. It works once, for 14 days.</div>
          <input className="input" readOnly value={link} aria-label={`Invite link for ${name}`} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn" onClick={() => void share()}>{copied ? "Link copied" : `Send to ${first}`}</button>
        </div>
      ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span className="small">Not joined yet</span>
          <button type="button" className="link-btn" disabled={busy} onClick={() => void invite()}>{busy ? "Making link..." : "Invite"}</button>
        </div>
      )}
      {err && <div className="error" role="alert">{err}</div>}
    </div>
  );
}

/**
 * Hand the treasurer job to someone else (James, 2026-12-13: "we need a way to set up
 * treasurers. not just the first to sign in"). Only the main treasurer sees it. On a shared
 * shift, only people who've signed in can take it, so the books always have someone to run them.
 */
function Handoff() {
  const { shift, data, updateShift } = useStore();
  const cloud = useCloud();
  const [who, setWho] = useState("");
  const [sure, setSure] = useState(false);
  const [done, setDone] = useState("");
  const candidates = shift.members.filter((m) => m.id !== data.meId && (!cloud || cloud.joined.has(m.id)));

  function handOver() {
    const name = memberName(shift, who);
    updateShift((s) => ({ ...s, treasurerId: who, coTreasurers: s.coTreasurers.filter((c) => c.memberId !== who) }));
    setDone(name);
    setSure(false);
    setWho("");
  }

  return (
    <More label="Make someone else treasurer">
      <div className="stack" style={{ gap: 10 }}>
        {done ? (
          <div className="small" role="status">{done} is the treasurer now.</div>
        ) : candidates.length === 0 ? (
          <div className="small">
            {cloud ? "Nobody else has signed in to this shift yet. Once they have, you can hand them the job here." : "Add someone to the crew first."}
          </div>
        ) : (
          <div className="card form-card">
            <div className="small">
              The new treasurer runs the books for {shift.name}. You stay on the crew, and only they can hand the job back.
            </div>
            <div className="field">
              <label htmlFor="ho-who">New treasurer</label>
              <select id="ho-who" className="input" value={who} onChange={(e) => { setWho(e.target.value); setSure(false); }}>
                <option value="">Pick someone</option>
                {candidates.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </select>
            </div>
            {!sure ? (
              <button type="button" className="btn" disabled={!who} onClick={() => setSure(true)}>Make treasurer</button>
            ) : (
              <div className="stack" style={{ gap: 8 }}>
                <div className="small" style={{ fontWeight: 600 }}>Make {memberName(shift, who)} the treasurer? You'll lose treasurer access right away.</div>
                <div className="row" style={{ gap: 8, justifyContent: "flex-start" }}>
                  <button type="button" className="btn primary" onClick={handOver}>Yes, hand it over</button>
                  <button type="button" className="btn ghost" onClick={() => setSure(false)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </More>
  );
}
