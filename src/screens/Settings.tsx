import { useState } from "react";
import { MEAL_KINDS, centsToInput, formatMoney, mealKindLabel, parseMoney } from "../lib/format";
import { href, usePageTitle } from "../lib/route";
import { useStore } from "../lib/store";
import type { MealKind, Shift } from "../lib/types";
import { chargesForDay } from "../lib/tour";
import { newId } from "../lib/ids";
import { Crew } from "./Crew";

function withCharges(s: Shift): Shift {
  const tour = s.tour;
  if (!tour) return s;
  const others = s.charges.filter((c) => c.tourId !== tour.id);
  if (s.costMode !== "set") return { ...s, charges: others };
  let acc: Shift = { ...s, charges: others };
  tour.days.forEach((_, day) => {
    acc = { ...acc, charges: [...acc.charges, ...chargesForDay({ ...acc, charges: [...acc.charges, ...s.charges.filter((c) => c.tourId === tour.id && c.day === day)] }, tour, day, () => newId("charge"))] };
  });
  return acc;
}

// One-time setup for the treasurer: the shift's usual meals and how it settles up.
export function Settings() {
  const { shift, isTreasurer, updateShift } = useStore();
  usePageTitle("Settings");
  // Changing set-amount rules redoes this shift's amounts from its roll calls (typed-in amounts stay).
  const set = (patch: Partial<Shift>) => updateShift((s) => withCharges({ ...s, ...patch }));
  const [duesText, setDuesText] = useState(centsToInput(shift.monthlyDues));
  const [duesErr, setDuesErr] = useState("");
  const [priceText, setPriceText] = useState(centsToInput(shift.setPrice));
  const [coverText, setCoverText] = useState(centsToInput(shift.coverPrice));
  const [mealsText, setMealsText] = useState(shift.coverMeals ? String(shift.coverMeals) : "");
  const [priceErr, setPriceErr] = useState("");
  function savePrice() {
    const v = parseMoney(priceText);
    const c = parseMoney(coverText);
    if (v === null || v <= 0) return setPriceErr("Enter the crew amount for a shift, like 25.00.");
    if (c === null || c <= 0) return setPriceErr("Enter the overtime and trade amount, like 20.00.");
    const n = mealsText.trim() ? Number(mealsText) : 0;
    if (!Number.isInteger(n) || n < 0 || n > 6) return setPriceErr("Enter how many meals that covers, like 2, or leave it empty for the whole shift.");
    setPriceErr("");
    set({ setPrice: v, coverPrice: c, coverMeals: n || undefined });
  }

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
        {shift.settleMode !== "kitty" && (
          <div>
            <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Usually, crew pay</div>
            <div className="seg">
              <button type="button" aria-pressed={(shift.payThrough ?? "kitty") === "kitty"} onClick={() => set({ payThrough: "kitty" })}>The kitty</button>
              <button type="button" aria-pressed={shift.payThrough === "shopper"} onClick={() => set({ payThrough: "shopper" })}>The cook</button>
            </div>
          </div>
        )}
        <div className="small">People not on the crew always pay their share the same day, straight to whoever bought the food.</div>
        {shift.settleMode !== "kitty" && (
          <div>
            <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>What each person pays</div>
            <div className="seg">
              <button type="button" aria-pressed={shift.costMode === "split"} onClick={() => set({ costMode: "split" })}>Split the receipts</button>
              <button type="button" aria-pressed={shift.costMode === "set"} onClick={() => set({ costMode: "set" })}>Set amount a shift</button>
            </div>
            {shift.costMode === "set" && (
              <div className="stack" style={{ gap: 10, marginTop: 8 }}>
                <div className="grid2">
                  <div className="field">
                    <label htmlFor="set-price">Crew, per shift (both days)</label>
                    <input id="set-price" className="input num" inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} />
                  </div>
                  <div className="field">
                    <label htmlFor="cover-price">Overtime and trades</label>
                    <input id="cover-price" className="input num" inputMode="decimal" value={coverText} onChange={(e) => setCoverText(e.target.value)} />
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="cover-meals">How many meals that covers <span className="hint">empty for the whole shift</span></label>
                  <input id="cover-meals" className="input num" style={{ width: 96 }} inputMode="numeric" placeholder="2" value={mealsText} onChange={(e) => setMealsText(e.target.value)} />
                  {Number(mealsText) > 0 && parseMoney(coverText) ? <div className="small">That's {formatMoney(Math.round(parseMoney(coverText)! / Number(mealsText)))} a meal for each meal they're here for.</div> : null}
                </div>
                {priceErr && <div className="error" role="alert">{priceErr}</div>}
                <button type="button" className="btn" onClick={savePrice}>Save amounts</button>
                <div>
                  <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>Here for only part of the shift</div>
                  <div className="seg">
                    <button type="button" aria-pressed={shift.partShift === "by-day"} onClick={() => set({ partShift: "by-day" })}>Pay by days worked</button>
                    <button type="button" aria-pressed={shift.partShift === "full"} onClick={() => set({ partShift: "full" })}>Full amount</button>
                  </div>
                </div>
                <div className="small">The kitty pays for the food. If the shift goes over, the kitty covers it. Anything under stays in the kitty. You can change one person's amount on This Shift.</div>
              </div>
            )}
          </div>
        )}
        {shift.settleMode !== "kitty" && shift.costMode === "split" && (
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

      {/* Crew list, adding people and co-treasurers moved here from More (James, 2026-12-13). */}
      <Crew part="people" />
    </div>
  );
}
