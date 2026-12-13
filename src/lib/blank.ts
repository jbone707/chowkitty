import { newId } from "./ids";
import type { Shift } from "./types";

/**
 * A brand-new shift's books (shared crew accounts, 2026-12-13): just the treasurer on the
 * crew, the usual settings, nothing logged. The same defaults as the sample stations, so a
 * real shift starts where the samples do. Shared books are repaired against this, never
 * against the sample crew, so no made-up names can leak into a real shift.
 */
export function blankShift(station: string, name: string, treasurerName: string, id = newId("member"), departmentId?: string): Shift {
  return {
    id: newId("shift"),
    ...(departmentId ? { departmentId } : {}),
    station: station.trim(),
    name: name.trim(),
    treasurerId: id,
    coTreasurers: [],
    funding: "dues",
    monthlyDues: 2000,
    settleMode: "tab",
    costMode: "split",
    setPrice: 5000,
    coverPrice: 2000,
    coverMeals: 2,
    partShift: "by-day",
    charges: [],
    tabEvery: "shift",
    plan: [["lunch", "dinner"], ["breakfast", "lunch", "dinner"]],
    tour: null,
    pastTours: [],
    crewSeesKitty: false,
    adjustments: [],
    payThrough: "kitty",
    amountOverrides: {},
    roundUp: false,
    openingBalance: 0,
    members: [{ id, name: treasurerName.trim(), role: "Treasurer" }],
    rotation: [id],
    meals: [],
    favorites: [],
    guests: [],
    settlements: [],
    contributions: [],
  };
}
