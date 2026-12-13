import { addDays } from "./tour";
import { crewCheck, guestDues, mealNet, netBalances } from "./ledger";
import type { CalendarDate, Cents, Meal, MemberId, Shift, Tour } from "./types";

/** One shift on the calendar: a saved tour, or older meals logged before tours existed. */
export interface ShiftRecord {
  id: string;
  start: CalendarDate;
  days: number;
  current: boolean;
  tour: Tour | null;
  meals: Meal[];
  /** Planned meals nobody closed out. */
  notClosed: number;
}

export type ShiftStatus = "green" | "yellow" | "red";

export interface ShiftCheck {
  status: ShiftStatus;
  /** Crew who still owe money from this shift, oldest debts paid first. */
  owing: { id: MemberId; amount: Cents }[];
  /** Covers and guests who never paid their same-day share. */
  unpaidGuests: { id: MemberId; amount: Cents }[];
  /** Things to fix, in plain words. */
  problems: string[];
}

export function shiftHistory(shift: Shift): ShiftRecord[] {
  const out: ShiftRecord[] = [];
  const tours = [...(shift.pastTours ?? []), ...(shift.tour ? [shift.tour] : [])];
  for (const t of tours) {
    out.push({
      id: t.id,
      start: t.start,
      days: t.days.length,
      current: t === shift.tour,
      tour: t,
      meals: shift.meals.filter((m) => m.tourId === t.id),
      notClosed: t === shift.tour ? 0 : t.meals.filter((m) => m.status === "open").length,
    });
  }
  // Meals from before tours were saved: one shift per day.
  const known = new Set(tours.map((t) => t.id));
  const byDate = new Map<CalendarDate, Meal[]>();
  for (const m of shift.meals) {
    if (m.tourId && known.has(m.tourId)) continue;
    byDate.set(m.date, [...(byDate.get(m.date) ?? []), m]);
  }
  for (const [date, meals] of byDate) out.push({ id: "day:" + date, start: date, days: 1, current: false, tour: null, meals, notClosed: 0 });
  return out.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
}

export const recordDates = (r: ShiftRecord): CalendarDate[] => Array.from({ length: r.days }, (_, i) => addDays(r.start, i));

/**
 * Green: everything closed out and everyone paid. Yellow: someone still owes, or one
 * thing to fix. Red: more than one thing to fix.
 * Payments count against the oldest debts first, so what someone owes now sits on their latest shifts.
 */
export function checkShifts(shift: Shift, records: ShiftRecord[] = shiftHistory(shift)): Map<string, ShiftCheck> {
  const isCrew = crewCheck(shift);
  const balances = netBalances(shift);
  const owedIn = new Map<string, Map<MemberId, Cents>>();
  for (const r of records) {
    const net = new Map<MemberId, Cents>();
    for (const m of r.meals) for (const [id, v] of mealNet(m, isCrew)) if (id !== "kitty") net.set(id, (net.get(id) ?? 0) + v);
    if (r.tour) for (const c of shift.charges) if (c.tourId === r.tour.id && isCrew(c.memberId)) net.set(c.memberId, (net.get(c.memberId) ?? 0) - c.amount);
    if (r.tour) for (const a of shift.adjustments ?? []) if (a.tourId === r.tour.id && isCrew(a.memberId)) net.set(a.memberId, (net.get(a.memberId) ?? 0) - a.amount);
    owedIn.set(r.id, net);
  }
  const owing = new Map<string, { id: MemberId; amount: Cents }[]>();
  for (const [id, bal] of balances) {
    if (id === "kitty" || bal >= 0) continue;
    let left = -bal;
    for (let i = records.length - 1; i >= 0 && left > 0; i--) {
      const here = -(owedIn.get(records[i].id)?.get(id) ?? 0);
      if (here <= 0) continue;
      const amount = Math.min(here, left);
      left -= amount;
      owing.set(records[i].id, [...(owing.get(records[i].id) ?? []), { id, amount }]);
    }
  }
  const dues = guestDues(shift);
  const out = new Map<string, ShiftCheck>();
  for (const r of records) {
    const mealIds = new Set(r.meals.map((m) => m.id));
    const chargeIds = new Set(r.tour ? shift.charges.filter((c) => c.tourId === r.tour!.id).map((c) => c.id) : []);
    const unpaidGuests = dues.filter((d) => mealIds.has(d.mealId) || chargeIds.has(d.mealId)).map((d) => ({ id: d.from, amount: d.amount }));
    const problems: string[] = [];
    if (r.notClosed) problems.push(`${r.notClosed} meal${r.notClosed === 1 ? "" : "s"} never closed out`);
    if (r.tour) {
      const noReceipt = r.meals.filter((m) => !m.vendored && !m.receipt && !m.receipts?.length).length;
      if (noReceipt) problems.push(`${noReceipt} meal${noReceipt === 1 ? "" : "s"} with no receipt`);
    }
    const unpaidPeople = new Set(unpaidGuests.map((g) => g.id)).size;
    if (unpaidPeople && !r.current) problems.push(`${unpaidPeople} cover${unpaidPeople === 1 ? "" : "s"} never paid`);
    const o = owing.get(r.id) ?? [];
    const status: ShiftStatus = problems.length > 1 ? "red" : problems.length || o.length || unpaidGuests.length ? "yellow" : "green";
    out.set(r.id, { status, owing: o, unpaidGuests, problems });
  }
  return out;
}

/**
 * Move this shift to new dates when it was started on the wrong day. Logged meals,
 * set-amount charges and the planned days all move together.
 */
export function moveShiftDates(shift: Shift, start: CalendarDate): Shift {
  const t = shift.tour;
  if (!t || t.start === start) return shift;
  const day = (d: CalendarDate) => Math.round((Date.parse(d) - Date.parse(t.start)) / 86400000);
  return {
    ...shift,
    tour: { ...t, start },
    meals: shift.meals.map((m) => (m.tourId === t.id ? { ...m, date: addDays(start, day(m.date)) } : m)),
    charges: shift.charges.map((c) => (c.tourId === t.id ? { ...c, date: addDays(start, c.day) } : c)),
  };
}
