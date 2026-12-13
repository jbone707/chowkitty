import { useMemo, useState, type FormEvent } from "react";
import { formatDate, formatMoney, mealKindLabel, monthOf, formatMonth, plural } from "../lib/format";
import { checkShifts, moveShiftDates, recordDates, shiftHistory, type ShiftCheck, type ShiftRecord, type ShiftStatus } from "../lib/history";
import { addDays } from "../lib/tour";
import { finish, focusMeal, go, href, usePageTitle } from "../lib/route";
import { memberName, useStore } from "../lib/store";
import type { CalendarDate, CalendarMonth } from "../lib/types";

// The treasurer's calendar: fix this shift's dates, and look back at past shifts.
// Each shift is marked green (done and paid), yellow (someone owes, or one thing to fix)
// or red (more than one thing to fix). Color always comes with a symbol and words.

export const STATUS: Record<ShiftStatus, { bg: string; ink: string; mark: string; word: string }> = {
  green: { bg: "var(--green-tint)", ink: "var(--green-ink)", mark: "✓", word: "Done and paid" },
  yellow: { bg: "#FFF3C4", ink: "#6B5000", mark: "!", word: "Payments missing" },
  red: { bg: "var(--red-tint)", ink: "var(--red-dark)", mark: "×", word: "Needs fixing" },
};

function summary(c: ShiftCheck): string {
  const parts = [...c.problems];
  if (c.owing.length) parts.push(`${plural(c.owing.length, "person", "people")} still owe${c.owing.length === 1 ? "s" : ""}`);
  if (c.unpaidGuests.length && !c.problems.some((p) => p.includes("cover"))) parts.push(`${plural(c.unpaidGuests.length, "cover")} still owe${c.unpaidGuests.length === 1 ? "s" : ""}`);
  return parts.length ? parts.join(", ") : "Everything closed out and paid";
}

const monthStep = (m: CalendarMonth, n: number): CalendarMonth => {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export function ShiftCalendar() {
  const { shift, today, updateShift } = useStore();
  usePageTitle("Shift Calendar");
  const records = useMemo(() => shiftHistory(shift), [shift]);
  const checks = useMemo(() => checkShifts(shift, records), [shift, records]);
  const [month, setMonth] = useState<CalendarMonth>(monthOf(shift.tour?.start ?? today));
  const [editing, setEditing] = useState(false);
  const [start, setStart] = useState(shift.tour?.start ?? today);
  const tour = shift.tour;

  const onDate = new Map<CalendarDate, ShiftRecord>();
  for (const r of records) for (const d of recordDates(r)) onDate.set(d, r);

  const first = `${month}-01`;
  const lead = new Date(first + "T12:00:00").getDay();
  const daysIn = new Date(Number(month.slice(0, 4)), Number(month.slice(5)), 0).getDate();
  const cells: (CalendarDate | null)[] = [...Array(lead).fill(null), ...Array.from({ length: daysIn }, (_, i) => addDays(first, i))];
  const inMonth = records.filter((r) => recordDates(r).some((d) => monthOf(d) === month)).reverse();

  function saveDates(e: FormEvent) {
    e.preventDefault();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) return;
    updateShift((s) => moveShiftDates(s, start));
    setEditing(false);
    setMonth(monthOf(start));
  }

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <h1>Shift Calendar</h1>
        <button type="button" className="link-btn" style={{ minHeight: 44 }} onClick={() => finish()}>Done</button>
      </div>

      {tour && (
        <section className="card" style={{ padding: 16 }} aria-labelledby="this-h">
          <h2 id="this-h" className="eyebrow" style={{ margin: 0 }}>This shift</h2>
          {editing ? (
            <form onSubmit={saveDates} className="stack" style={{ gap: 8, marginTop: 6 }}>
              <label htmlFor="shift-start" style={{ fontWeight: 600 }}>First day of this shift</label>
              <div style={{ display: "flex", gap: 8 }}>
                <input id="shift-start" type="date" className="input" value={start} onChange={(e) => setStart(e.target.value)} />
                <button className="btn primary" type="submit">Save</button>
              </div>
              <div className="small">Its meals and receipts move with it.</div>
            </form>
          ) : (
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div className="big" style={{ fontSize: 20 }}>
                {formatDate(tour.start, today)}{tour.days.length > 1 ? ` to ${formatDate(addDays(tour.start, tour.days.length - 1), today)}` : ""}
              </div>
              <button type="button" className="link-btn" style={{ minHeight: 44 }} onClick={() => { setStart(tour.start); setEditing(true); }}>Change dates</button>
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="cal-h" className="stack" style={{ gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <button type="button" className="link-btn" style={{ minHeight: 44, minWidth: 44 }} aria-label="Previous month" onClick={() => setMonth(monthStep(month, -1))}>‹</button>
          <h2 id="cal-h" style={{ margin: 0, fontSize: 17 }}>{formatMonth(month)}</h2>
          <button type="button" className="link-btn" style={{ minHeight: 44, minWidth: 44 }} aria-label="Next month" onClick={() => setMonth(monthStep(month, 1))}>›</button>
        </div>
        <div role="grid" aria-labelledby="cal-h" style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 4 }}>
          {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => <div key={i} className="small" style={{ textAlign: "center", fontWeight: 700 }} aria-hidden="true">{d}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={"x" + i} />;
            const r = onDate.get(d);
            const c = r && checks.get(r.id);
            const st = c && !r!.current ? STATUS[c.status] : null;
            const label = `${formatDate(d, today)}${r ? (r.current ? ", this shift" : `, ${st!.word}`) : ""}`;
            const inner = (
              <>
                <span>{Number(d.slice(8))}</span>
                {r && <span aria-hidden="true" style={{ fontSize: 11, fontWeight: 800, lineHeight: 1 }}>{r.current ? "now" : st!.mark}</span>}
              </>
            );
            const style = {
              minHeight: 44, borderRadius: 10, display: "flex", flexDirection: "column" as const, alignItems: "center", justifyContent: "center", gap: 1,
              font: "inherit", fontSize: 14, fontWeight: r ? 700 : 400,
              background: st ? st.bg : r ? "var(--card)" : "transparent", color: st ? st.ink : "inherit",
              border: r?.current ? "2px solid var(--ink)" : d === today ? "1px solid var(--line)" : "1px solid transparent",
            };
            return r ? (
              <button key={d} type="button" aria-label={label} style={{ ...style, cursor: "pointer" }} onClick={() => go(r.current ? "run" : "past", r.id)}>{inner}</button>
            ) : (
              <div key={d} aria-label={label} style={style}>{inner}</div>
            );
          })}
        </div>
        <div className="small" style={{ display: "flex", flexWrap: "wrap", gap: "4px 12px" }}>
          {(["green", "yellow", "red"] as const).map((k) => (
            <span key={k}><span style={{ display: "inline-block", minWidth: 18, textAlign: "center", borderRadius: 6, fontWeight: 800, background: STATUS[k].bg, color: STATUS[k].ink }}>{STATUS[k].mark}</span> {STATUS[k].word}</span>
          ))}
        </div>
      </section>

      {inMonth.length > 0 && (
        <section aria-labelledby="list-h" className="stack" style={{ gap: 8 }}>
          <h2 id="list-h" className="eyebrow" style={{ margin: 0 }}>Shifts in {formatMonth(month).split(" ")[0]}</h2>
          <div className="list">
            {inMonth.map((r) => {
              const c = checks.get(r.id)!;
              const st = STATUS[c.status];
              return (
                <button key={r.id} type="button" className="row" onClick={() => go(r.current ? "run" : "past", r.id)}
                  style={{ width: "100%", border: "none", background: "none", font: "inherit", color: "inherit", textAlign: "left", cursor: "pointer", justifyContent: "flex-start" }}>
                  <span aria-hidden="true" style={{ width: 26, height: 26, flexShrink: 0, borderRadius: 8, display: "grid", placeItems: "center", fontWeight: 800, background: r.current ? "var(--card)" : st.bg, color: r.current ? "inherit" : st.ink, border: r.current ? "2px solid var(--ink)" : "none" }}>{r.current ? "•" : st.mark}</span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ fontWeight: 600, display: "block" }}>{formatDate(r.start, today)}{r.current ? " · this shift" : ` · ${st.word}`}</span>
                    <span className="small" style={{ display: "block" }}>{r.current ? "Running now. Tap to go to Run Shift." : summary(c)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}

/** One past shift, read-only: what happened and what's still open. */
export function PastShift() {
  const { shift, today } = useStore();
  usePageTitle("Past Shift");
  const records = shiftHistory(shift);
  const r = records.find((x) => x.id === focusMeal());
  if (!r) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Past Shift</h1>
        <div className="card" style={{ padding: 16 }}>That shift isn't in the history.</div>
        <a className="btn" href={href("calendar")}>Back to the calendar</a>
      </div>
    );
  }
  const c = checkShifts(shift, records).get(r.id)!;
  const st = STATUS[c.status];
  const meals = [...r.meals].sort((a, b) => (a.date + (a.kind ?? "")).localeCompare(b.date + (b.kind ?? "")));

  return (
    <div className="stack-lg">
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between" }}>
        <div>
          <div className="eyebrow">{r.days > 1 ? `${plural(r.days, "day")} from ` : ""}{formatDate(r.start, today)}</div>
          <h1>Shift of {formatDate(r.start, today)}</h1>
        </div>
        <button type="button" className="link-btn" style={{ minHeight: 44 }} onClick={() => finish()}>Back</button>
      </div>

      <div role="status" className="card" style={{ padding: 14, background: st.bg, color: st.ink, borderColor: "transparent" }}>
        <div style={{ fontWeight: 800, fontSize: 17 }}><span aria-hidden="true">{st.mark} </span>{st.word}</div>
        <div style={{ marginTop: 2 }}>{summary(c)}</div>
      </div>

      {c.owing.length > 0 && (
        <section aria-labelledby="owe-h" className="stack" style={{ gap: 8 }}>
          <h2 id="owe-h" className="eyebrow" style={{ margin: 0 }}>Still owe from this shift</h2>
          <div className="list">
            {c.owing.map((o) => (
              <div className="row" key={o.id}><span style={{ fontWeight: 600 }}>{memberName(shift, o.id)}</span><span className="num owes" style={{ fontWeight: 700 }}>{formatMoney(o.amount)}</span></div>
            ))}
          </div>
        </section>
      )}
      {c.unpaidGuests.length > 0 && (
        <section aria-labelledby="g-h" className="stack" style={{ gap: 8 }}>
          <h2 id="g-h" className="eyebrow" style={{ margin: 0 }}>Covers who never paid</h2>
          <div className="list">
            {c.unpaidGuests.map((o, i) => (
              <div className="row" key={o.id + i}><span style={{ fontWeight: 600 }}>{memberName(shift, o.id)}</span><span className="num owes" style={{ fontWeight: 700 }}>{formatMoney(o.amount)}</span></div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="m-h" className="stack" style={{ gap: 8 }}>
        <h2 id="m-h" className="eyebrow" style={{ margin: 0 }}>Meals</h2>
        <div className="list">
          {meals.map((m) => (
            <div className="row" key={m.id}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600 }}>{m.kind ? `${mealKindLabel(m.kind)}: ` : ""}{m.title}</div>
                <div className="small">{m.vendored ? "Ate out" : m.cook ? `Cooked by ${memberName(shift, m.cook)}` : "No cook"} · {m.eaters.length} ate{r.days > 1 ? ` · ${formatDate(m.date, today)}` : ""}</div>
              </div>
              <div className="num" style={{ fontWeight: 600 }}>{formatMoney(m.total)}</div>
            </div>
          ))}
          {r.tour?.meals.filter((p) => p.status === "open").map((p) => (
            <div className="row" key={p.id}>
              <div>
                <div style={{ fontWeight: 600 }}>{mealKindLabel(p.kind)}, day {p.day + 1}</div>
                <div className="small owes">Never closed out</div>
              </div>
            </div>
          ))}
          {!meals.length && !r.tour?.meals.some((p) => p.status === "open") && <div className="row small">No meals logged.</div>}
        </div>
      </section>
    </div>
  );
}
