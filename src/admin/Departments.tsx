import { useCallback, useEffect, useState, type FormEvent } from "react";
import { call, plural, say } from "./api";

// Departments: add a department, more stations, more shifts (2026-12-14, James). Stations are
// numbered Station 1 to N and shifts are letters, the same list the app's pickers read. A station
// or shift that already has a kitty can't be taken away (the database refuses it).

interface Dept {
  id: string;
  name: string;
  stationCount: number;
  shiftLetters: string[];
  kitties: number;
  people: number;
  highestStation: number | null;
  lettersInUse: string[];
}

const LETTERS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"];

export function Departments() {
  const [list, setList] = useState<Dept[] | null>(null);
  const [err, setErr] = useState("");
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [saved, setSaved] = useState("");

  const load = useCallback(async () => {
    try {
      const out = await call<{ departments: Dept[] }>("departments");
      setList(out.departments);
      setErr("");
    } catch (e) {
      setErr(say(e));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const onSaved = async (text: string) => {
    setEditing(null);
    setSaved(text);
    await load();
  };

  return (
    <div className="stack-lg">
      <div className="section-head">
        <div>
          <h1>Departments</h1>
          <p className="lede">The departments, stations and shifts people pick from when they find their shift.</p>
        </div>
        {editing !== "new" && <button type="button" className="btn" onClick={() => { setSaved(""); setEditing("new"); }}>Add a department</button>}
      </div>
      {saved && <div className="card done-card" role="status">{saved}</div>}
      {err && <div className="error" role="alert">{err}</div>}
      {editing === "new" && <DeptForm onCancel={() => setEditing(null)} onSaved={onSaved} />}
      {!list ? (
        !err && <p role="status" className="lede">Loading departments...</p>
      ) : (
        <ul className="dept-list">
          {list.map((d) => (
            <li key={d.id} className="card">
              {editing === d.id ? (
                <DeptForm dept={d} onCancel={() => setEditing(null)} onSaved={onSaved} />
              ) : (
                <div className="dept-row">
                  <div className="stack" style={{ gap: 4 }}>
                    <div className="title">{d.name}</div>
                    <div className="small">Stations 1 to {d.stationCount} · Shifts {d.shiftLetters.join(", ")}</div>
                    <div className="small">{plural(d.kitties, "kitty", "kitties")} started · {plural(d.people, "person", "people")}</div>
                  </div>
                  <button type="button" className="btn ghost" onClick={() => { setSaved(""); setEditing(d.id); }}>Change</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DeptForm({ dept, onCancel, onSaved }: { dept?: Dept; onCancel: () => void; onSaved: (text: string) => Promise<void> }) {
  const [name, setName] = useState(dept?.name ?? "");
  const [stations, setStations] = useState(String(dept?.stationCount ?? 1));
  const [letters, setLetters] = useState<string[]>(dept?.shiftLetters ?? ["A", "B", "C"]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const inUse = new Set(dept?.lettersInUse ?? []);
  const id = dept?.id ?? "new";

  const toggle = (l: string) => {
    if (letters.includes(l)) {
      if (inUse.has(l)) return setErr(`${l} Shift already has a kitty, so it has to stay.`);
      setLetters(letters.filter((x) => x !== l));
    } else setLetters([...letters, l].sort());
    setErr("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const n = Number(stations);
    if (name.trim().length < 2) return setErr("Give the department a name, like Santa Rosa Fire.");
    if (!Number.isInteger(n) || n < 1 || n > 200) return setErr("A department has between 1 and 200 stations.");
    if (dept?.highestStation && n < dept.highestStation) return setErr(`Station ${dept.highestStation} already has a kitty, so keep at least ${dept.highestStation} stations.`);
    if (!letters.length) return setErr("Pick at least one shift.");
    setBusy(true);
    setErr("");
    try {
      const out = await call<{ id: string }>("saveDepartment", { id: dept?.id ?? null, name: name.trim(), stationCount: n, letters });
      await onSaved(dept ? `Saved ${name.trim()}. (Ref ${out.ref})` : `Added ${name.trim()}. People can pick it now. (Ref ${out.ref})`);
    } catch (x) {
      setErr(say(x));
      setBusy(false);
    }
  };

  return (
    <form className="stack dept-form" onSubmit={submit} noValidate>
      <h2 className="eyebrow">{dept ? "Change " + dept.name : "New Department"}</h2>
      <div className="field">
        <label htmlFor={`d-name-${id}`}>Department name</label>
        <input id={`d-name-${id}`} className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor={`d-st-${id}`}>How many stations <span className="hint">numbered Station 1 and up{dept?.highestStation ? `; Station ${dept.highestStation} has a kitty` : ""}</span></label>
        <input id={`d-st-${id}`} className="input narrow" type="number" inputMode="numeric" min={dept?.highestStation ?? 1} max={200} value={stations} onChange={(e) => setStations(e.target.value)} />
      </div>
      <div className="field">
        <span className="label" id={`d-sh-${id}`}>Shifts</span>
        <div className="chips" role="group" aria-labelledby={`d-sh-${id}`}>
          {LETTERS.map((l) => (
            <button key={l} type="button" className="chip" aria-pressed={letters.includes(l)} onClick={() => toggle(l)}>{l} Shift</button>
          ))}
        </div>
      </div>
      {err && <div className="error" role="alert">{err}</div>}
      <div className="row-btns">
        <button type="submit" className="btn primary" disabled={busy}>{busy ? "Saving..." : dept ? "Save changes" : "Add department"}</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
