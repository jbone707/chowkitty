import { useEffect, useState } from "react";
import { friendly, searchPeople, shareLink, type Person } from "../lib/cloud";
import { useCloud } from "../lib/cloudStore";
import { useStore } from "../lib/store";
import type { Member, MemberId } from "../lib/types";

// A name box that finds people as you type (James, 2026-12-13): first people this shift has
// had before, then anyone in the department by name with their home station and shift.
// Tapping one uses that person; typing a new name and adding it works as before, and the
// treasurer can then send that person a general invite.

export interface Picked {
  name: string;
  /** Someone this shift already knows (a past cover or guest): use their id again. */
  localId?: MemberId;
  /** Who they are in the department's list. */
  personId?: string;
}

const matches = (name: string, q: string) => {
  const n = name.toLowerCase();
  return n.startsWith(q) || n.includes(" " + q);
};

export function NameField({ id, label, value, onChange, onPick, known = [], describedBy, placeholder, autoFocus, hideLabel, picked }: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onPick: (p: Picked) => void;
  /** People this shift already has on file who could be picked again. */
  known?: Member[];
  describedBy?: string;
  placeholder?: string;
  autoFocus?: boolean;
  hideLabel?: boolean;
  /** Someone was picked and the box shows their name: no list needed. */
  picked?: boolean;
}) {
  const cloud = useCloud();
  const { shift } = useStore();
  const q = value.trim().toLowerCase();
  const [found, setFound] = useState<{ q: string; people: Person[] } | null>(null);

  useEffect(() => {
    if (!cloud || q.length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      searchPeople(q).then((people) => live && setFound({ q, people })).catch(() => live && setFound({ q, people: [] }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [cloud, q]);

  const local = q.length >= 2 ? known.filter((m) => matches(m.name, q)).slice(0, 4) : [];
  const localPeople = new Set(local.map((m) => m.personId).filter(Boolean));
  // This shift's own crew are picked from the crew list, never here.
  const here = `${shift.station} ${shift.name}`;
  const onCrew = (p: Person) => shift.members.some((m) => m.personId === p.id || (p.home === here && m.name === p.name));
  const people = found && found.q === q ? found.people.filter((p) => !localPeople.has(p.id) && !onCrew(p)) : [];
  const shown = !picked && q.length >= 2 && (local.length > 0 || people.length > 0);

  return (
    <div className="field">
      <label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>{label}</label>
      <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} autoComplete="off"
        aria-describedby={describedBy} placeholder={placeholder} autoFocus={autoFocus} />
      {shown && (
        <div className="list suggest" role="group" aria-label="People with that name">
          {local.map((m) => (
            <button type="button" className="row" key={m.id} onClick={() => onPick({ name: m.name, localId: m.id, personId: m.personId })}>
              <span style={{ fontWeight: 600 }}>{m.name}</span>
              <span className="small">Been here before</span>
            </button>
          ))}
          {people.map((p) => (
            <button type="button" className="row" key={p.id} onClick={() => {
                const same = known.find((m) => m.personId === p.id);
                onPick(same ? { name: same.name, localId: same.id, personId: p.id } : { name: p.name, personId: p.id });
              }}>
              <span style={{ fontWeight: 600 }}>{p.name}</span>
              <span className="small">{p.home ?? "On Chowkitty"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** For someone added by a new name: the treasurer can send them a general invite. */
export function InviteNew({ name, onLinked }: { name: string; onLinked: (personId: string) => void }) {
  const cloud = useCloud();
  const [link, setLink] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  if (!cloud) return null;
  const first = name.split(" ")[0];

  async function make() {
    setBusy(true);
    setErr("");
    try {
      const r = await cloud!.invitePerson(name);
      setLink(r.link);
      onLinked(r.personId);
    } catch (e) {
      setErr(friendly(e));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setErr("");
    try {
      setDone(await shareLink(link, "You're invited to Chowkitty, our meal kitty app:"));
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <div className="stack" style={{ gap: 6 }}>
      {link ? (
        <>
          <div className="small">Send this to {first}. It works once, for 30 days. It signs them up; it doesn't open this shift's books.</div>
          <input className="input" readOnly value={link} aria-label={`Invite link for ${name}`} onFocus={(e) => e.currentTarget.select()} />
          <button type="button" className="btn" onClick={() => void send()}>{done === "copied" ? "Link copied" : `Send to ${first}`}</button>
        </>
      ) : (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span className="small">Not on Chowkitty yet</span>
          <button type="button" className="link-btn" disabled={busy} onClick={() => void make()}>{busy ? "Making link..." : `Invite ${first}`}</button>
        </div>
      )}
      {err && <div className="error" role="alert">{err}</div>}
    </div>
  );
}
