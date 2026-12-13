import { useState } from "react";
import { MEAL_KINDS, centsToInput, mealKindLabel, parseMoney } from "../lib/format";
import { href, usePageTitle } from "../lib/route";
import { useStore } from "../lib/store";
import type { MealKind, Shift } from "../lib/types";

// One-time setup for the treasurer: the shift's usual meals and how it settles up.
export function Settings() {
  const { shift, isTreasurer, updateShift } = useStore();
  usePageTitle("Settings");
  const set = (patch: Partial<Shift>) => updateShift((s) => ({ ...s, ...patch }));
  const [duesText, setDuesText] = useState(centsToInput(shift.monthlyDues));
  const [duesErr, setDuesErr] = useState("");

  if (!isTreasurer) {
    return (
      <div className="stack" style={{ gap: 16 }}>
        <h1>Settings</h1>
        <div className="card" style={{ padding: 16 }}>The treasurer sets these up.</div>
        <a className="btn" href={href("more")}>Back</a>
      </div>
    );
  }

  const toggleKind = (day: number, k: MealKind) =>
    set({ plan: shift.plan.map((kinds, i) => (i !== day ? kinds : kinds.includes(k) ? kinds.filter((x) => x !== k) : MEAL_KINDS.filter((x) => x === k || kinds.includes(x)))) });

  function saveDues() {
    const v = parseMoney(duesText);
    if (v === null || v <= 0) return setDuesErr("Enter monthly dues, like 20.00.");
    setDuesErr("");
    set({ monthlyDues: v });
  }

  return (
    <div className="stack-lg">
      <h1>Settings</h1>

      <section aria-labelledby="plan-h" className="stack" style={{ gap: 10 }}>
        <h2 id="plan-h" className="eyebrow" style={{ margin: 0 }}>Usual meals</h2>
        <div className="small">Each new shift starts with these. You can still skip one on the day.</div>
        {shift.plan.map((kinds, day) => (
          <div key={day}>
            <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Day {day + 1}</div>
            <div className="chips">
              {MEAL_KINDS.map((k) => (
                <button type="button" key={k} className="chip" aria-pressed={kinds.includes(k)} onClick={() => toggleKind(day, k)}>{mealKindLabel(k)}</button>
              ))}
            </div>
          </div>
        ))}
        <div className="seg">
          <button type="button" aria-pressed={shift.plan.length === 1} onClick={() => set({ plan: shift.plan.slice(0, 1) })}>24-hour shift</button>
          <button type="button" aria-pressed={shift.plan.length === 2} onClick={() => set({ plan: [shift.plan[0], shift.plan[1] ?? ["dinner"]] })}>48-hour shift</button>
        </div>
      </section>

      <section aria-labelledby="settle-h" className="stack" style={{ gap: 10 }}>
        <h2 id="settle-h" className="eyebrow" style={{ margin: 0 }}>How the crew settles up</h2>
        <div className="seg" style={{ flexDirection: "column" }}>
          <button type="button" aria-pressed={shift.settleMode === "cook"} onClick={() => set({ settleMode: "cook" })}>Pay the cook back after each meal</button>
          <button type="button" aria-pressed={shift.settleMode === "tab"} onClick={() => set({ settleMode: "tab" })}>Running tab, settle up later</button>
          <button type="button" aria-pressed={shift.settleMode === "kitty"} onClick={() => set({ settleMode: "kitty" })}>The kitty pays for meals</button>
        </div>
        {shift.settleMode === "tab" && (
          <div className="seg">
            <button type="button" aria-pressed={shift.tabEvery === "shift"} onClick={() => set({ tabEvery: "shift" })}>End of each shift</button>
            <button type="button" aria-pressed={shift.tabEvery === "month"} onClick={() => set({ tabEvery: "month" })}>End of the month</button>
          </div>
        )}
        <div className="small">People not on the crew always pay their share the same day, straight to whoever bought the food.</div>
        {shift.settleMode !== "kitty" && (
          <div>
            <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Round each crew share up to the dollar, extra to the kitty</div>
            <div className="seg">
              <button type="button" aria-pressed={shift.roundUp} onClick={() => set({ roundUp: true })}>Round up</button>
              <button type="button" aria-pressed={!shift.roundUp} onClick={() => set({ roundUp: false })}>Exact shares</button>
            </div>
          </div>
        )}
      </section>

      <section aria-labelledby="kitty-h" className="stack" style={{ gap: 10 }}>
        <h2 id="kitty-h" className="eyebrow" style={{ margin: 0 }}>Kitty</h2>
        <div>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Money in</div>
          <div className="seg">
            <button type="button" aria-pressed={shift.funding === "dues"} onClick={() => set({ funding: "dues" })}>Monthly dues</button>
            <button type="button" aria-pressed={shift.funding === "chip-in"} onClick={() => set({ funding: "chip-in" })}>Chip in anytime</button>
          </div>
        </div>
        {shift.funding === "dues" && (
          <div className="field">
            <label htmlFor="dues">Monthly dues per person</label>
            <div style={{ display: "flex", gap: 8 }}>
              <input id="dues" className="input num" inputMode="decimal" value={duesText} onChange={(e) => setDuesText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveDues()} aria-describedby="dues-err" />
              <button type="button" className="btn" onClick={saveDues}>Save</button>
            </div>
            {duesErr && <div id="dues-err" className="error">{duesErr}</div>}
          </div>
        )}
        <div>
          <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Crew can see the kitty balance</div>
          <div className="seg">
            <button type="button" aria-pressed={shift.crewSeesKitty} onClick={() => set({ crewSeesKitty: true })}>Yes</button>
            <button type="button" aria-pressed={!shift.crewSeesKitty} onClick={() => set({ crewSeesKitty: false })}>No, just me</button>
          </div>
        </div>
      </section>
    </div>
  );
}
