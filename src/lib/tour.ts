import { MEAL_KINDS } from "./format";
import type { CalendarDate, Cents, Charge, MealKind, ShopperReceipt, MemberId, PlannedMeal, Shift, Tour, TourDay } from "./types";

// A "tour" is one shift on duty: a 24 or a 48. It holds the roll call for each
// day and the planned meals, in order. Everything here is pure, for testing.

export function addDays(date: CalendarDate, days: number): CalendarDate {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** A new shift from the treasurer's usual plan. Roll call comes first each day. */
export function startTour(shift: Shift, start: CalendarDate, id: string): Tour {
  const days: TourDay[] = shift.plan.map(() => ({ here: null, covers: [] }));
  const meals: PlannedMeal[] = shift.plan.flatMap((kinds, day) =>
    kinds.map((kind, i) => ({ id: `${id}_${day}_${i}`, day, kind, cook: null, receipts: [], status: "open" as const })),
  );
  return { id, start, days, meals, cooks: days.map(() => null), cookConfirmed: false };
}

export const dayDate = (tour: Tour, day: number): CalendarDate => addDays(tour.start, day);

/** Who is eating and cooking on a day: regulars here plus covers. Before roll call, every regular. */
export function peopleHere(shift: Shift, tour: Tour, day: number): MemberId[] {
  const d = tour.days[day];
  const regulars = d?.here ?? shift.members.map((m) => m.id);
  return [...regulars, ...(d?.covers ?? []).map((c) => c.id)];
}

/** Is this a regular who is in the rotation? Covers and guest cooks are not. */
export const inRotation = (shift: Shift, id: MemberId) => shift.rotation.includes(id);

/**
 * The shift's cook: the one picked, or else the first person in the rotation who
 * is here on day 1. A regular who is off keeps their place at the top, and the
 * cover working for them is never asked.
 */
export function shiftCook(shift: Shift, tour: Tour, day = 0): MemberId | null {
  const picked = tour.cooks[day];
  if (picked) return picked;
  if (day > 0) return shiftCook(shift, tour, 0);
  const here = new Set(peopleHere(shift, tour, 0));
  return shift.rotation.find((id) => here.has(id)) ?? null;
}

/** Who cooks each meal: the shift's cook, unless someone else is down for that one meal. */
export function resolveCooks(shift: Shift, tour: Tour): Map<string, MemberId | null> {
  return new Map(tour.meals.map((m) => [m.id, m.cook ?? shiftCook(shift, tour, m.day)]));
}

/** Can this person add the menu and receipts as the cook? Only once the cook is confirmed. */
export function isConfirmedCook(shift: Shift, tour: Tour, mealId: string, me: MemberId): boolean {
  return tour.cookConfirmed && resolveCooks(shift, tour).get(mealId) === me;
}

/** The first meal that still needs something. */
export const nextMeal = (tour: Tour): PlannedMeal | undefined => tour.meals.find((m) => m.status === "open");

/** The day the shift is on: the day of the next open meal, or the last day. */
export function currentDay(tour: Tour): number {
  return nextMeal(tour)?.day ?? tour.days.length - 1;
}

export const receiptsTotal = (m: PlannedMeal) => m.receipts.reduce((a, r) => a + r.amount, 0);

/**
 * Set-amount charges for one day after roll call. Regulars owe the kitty; covers
 * pay that day's shopper (filled in when the first meal of the day is logged).
 * Amounts the treasurer typed by hand are kept.
 */
export function chargesForDay(shift: Shift, tour: Tour, day: number, newId: () => string): Charge[] {
  const d = tour.days[day];
  if (!d?.here) return [];
  const days = tour.days.length;
  const old = shift.charges.filter((c) => c.tourId === tour.id && c.day === day);
  const earlier = new Set(shift.charges.filter((c) => c.tourId === tour.id && c.day < day).map((c) => c.memberId));
  const amount = (price: Cents, id: MemberId) =>
    shift.partShift === "by-day" ? Math.round(price / days) : earlier.has(id) ? 0 : price;
  const people: [MemberId, boolean][] = [...d.here.map((id): [MemberId, boolean] => [id, true]), ...d.covers.map((c): [MemberId, boolean] => [c.id, false])];
  // Overtime and trades priced per meal: the meals they're here for that day.
  const perMeal = shift.coverMeals ? shift.coverPrice / shift.coverMeals : 0;
  const coverAmount = (id: MemberId) => perMeal
    ? Math.round(perMeal * tour.meals.filter((m) => m.day === day && m.status !== "skipped" && !(m.notEating ?? []).includes(id)).length)
    : amount(shift.coverPrice, id);
  return people.map(([id, crew]) => {
    const prev = old.find((c) => c.memberId === id);
    if (prev?.manual) return prev;
    return {
      id: prev?.id ?? newId(),
      tourId: tour.id,
      day,
      date: dayDate(tour, day),
      memberId: id,
      amount: crew ? amount(shift.setPrice, id) : coverAmount(id),
      // Covers owe their set amount themselves, straight to the kitty (James, 2026-12-13): it never
      // lands on the cook's balance or on the regular they're covering for.
      to: "kitty",
    };
  }).filter((c) => c.amount > 0 || c.manual);
}

/** Move one person in a list to a new position (drag and drop). */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  const out = list.slice();
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(out.length, to)), 0, x);
  return out;
}

/** Who eats this meal: everyone working that day, minus anyone unticked. */
export function mealEaters(shift: Shift, tour: Tour, meal: PlannedMeal): MemberId[] {
  const out = new Set(meal.notEating ?? []);
  return [...peopleHere(shift, tour, meal.day), ...(meal.guests ?? [])].filter((id) => !out.has(id));
}

/** Meals a day can still add. There is never a second lunch, so only the missing ones. */
export function missingMeals(tour: Tour, day: number): MealKind[] {
  const has = new Set(tour.meals.filter((m) => m.day === day && m.status !== "skipped").map((m) => m.kind));
  return MEAL_KINDS.filter((k) => !has.has(k));
}

/** Add a meal to one day of this shift, kept in breakfast, lunch, dinner order. */
export function addMeal(tour: Tour, day: number, kind: MealKind, id: string): Tour {
  if (!missingMeals(tour, day).includes(kind)) return tour;
  const add: PlannedMeal = { id, day, kind, cook: null, receipts: [], status: "open" };
  const meals = [...tour.meals.filter((m) => !(m.day === day && m.kind === kind)), add]
    .sort((a, b) => a.day - b.day || MEAL_KINDS.indexOf(a.kind) - MEAL_KINDS.indexOf(b.kind));
  return { ...tour, meals };
}

/** A meal can be removed until someone has bought food for it. */
export const canRemoveMeal = (m: PlannedMeal) => m.status === "open" && m.receipts.length === 0;

/** Every planned meal is logged or skipped. */
export const tourComplete = (tour: Tour) => tour.meals.every((m) => m.status !== "open");

/** This shift's cooks who are in the rotation, day 1's first. */
export function tourCooks(shift: Shift, tour: Tour): MemberId[] {
  const out: MemberId[] = [];
  tour.days.forEach((_, d) => {
    const c = shiftCook(shift, tour, d);
    if (c && shift.rotation.includes(c) && !out.includes(c)) out.push(c);
  });
  return out;
}

/**
 * The rotation as people see it: whoever is cooking this shift stays on top until the
 * shift is done, so nobody hunts for the current cook at the bottom.
 */
export function rotationView(shift: Shift): MemberId[] {
  const t = shift.tour;
  if (!t || tourComplete(t)) return shift.rotation;
  const top = tourCooks(shift, t).filter((id) => !(t.rotated ?? []).includes(id));
  return [...top, ...shift.rotation.filter((id) => !top.includes(id))];
}

/**
 * Once the shift is done, each day's cook who actually cooked a logged meal moves to the
 * bottom of the rotation. A vendored meal or a one-meal fill-in doesn't count. Runs once.
 */
export function settleRotation(shift: Shift): Shift {
  const t = shift.tour;
  if (!t || !tourComplete(t) || !t.meals.some((m) => m.status === "done")) return shift;
  const done = new Set(t.rotated ?? []);
  const cooked: MemberId[] = [];
  t.days.forEach((_, d) => {
    const c = shiftCook(shift, t, d);
    if (!c || done.has(c) || cooked.includes(c) || !shift.rotation.includes(c)) return;
    const did = t.meals.some((m) => {
      if (m.day !== d || m.status !== "done" || m.cook) return false;
      const logged = shift.meals.find((x) => x.id === m.mealId);
      return !!logged && !logged.vendored && logged.cook === c;
    });
    if (did) cooked.push(c);
  });
  if (!cooked.length) return shift;
  return {
    ...shift,
    rotation: [...shift.rotation.filter((id) => !cooked.includes(id)), ...cooked],
    // Pin who cooked, so the finished shift still shows them after the list moves.
    tour: { ...t, cooks: t.days.map((_, d) => shiftCook(shift, t, d)), rotated: [...done, ...cooked] },
  };
}

/** Start the next shift. The one before goes into the history for the calendar. */
export function nextShift(shift: Shift, start: CalendarDate, id: string): Shift {
  const past = shift.tour ? [...(shift.pastTours ?? []), shift.tour] : shift.pastTours;
  return { ...shift, pastTours: past, tour: startTour(shift, start, id) };
}

/** Split an amount by weights (plates). Leftover pennies go to the first parts, so it adds up. */
export function splitByWeight(amount: Cents, weights: number[]): Cents[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length) return [];
  if (sum <= 0) return splitByWeight(amount, weights.map(() => 1));
  const parts = weights.map((w) => Math.floor((amount * w) / sum));
  let left = amount - parts.reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i = (i + 1) % parts.length) if (weights[i] > 0) { parts[i]++; left--; }
  return parts;
}

/**
 * Add one receipt to one or more of this shift's open meals. Several meals share it
 * by plates: each meal's part follows how many are eating it.
 */
export function addReceiptTo(shift: Shift, mealIds: string[], entry: Omit<ShopperReceipt, "group" | "full">): Shift {
  const t = shift.tour;
  if (!t || !mealIds.length) return shift;
  const meals = t.meals.filter((m) => mealIds.includes(m.id) && m.status === "open");
  if (!meals.length) return shift;
  const single = meals.length === 1;
  const parts = single ? [entry.amount] : splitByWeight(entry.amount, meals.map((m) => mealEaters(shift, t, m).length));
  const byId = new Map(meals.map((m, i) => [m.id, parts[i]]));
  return {
    ...shift,
    tour: {
      ...t,
      meals: t.meals.map((m) => byId.has(m.id)
        ? { ...m, receipts: [...m.receipts, single ? { ...entry } : { ...entry, id: `${entry.id}_${m.id}`, amount: byId.get(m.id)!, group: entry.id, full: entry.amount }] }
        : m),
    },
  };
}

/**
 * Keep shared receipts split by plates as who's eating changes. Only meals not closed
 * out yet move; a closed meal keeps the part it was logged with.
 */
export function resplitReceipts(shift: Shift): Shift {
  const t = shift.tour;
  if (!t) return shift;
  const groups = new Map<string, { full: Cents; open: string[] }>();
  for (const m of t.meals) for (const r of m.receipts) {
    if (!r.group || r.full == null) continue;
    const g = groups.get(r.group) ?? { full: r.full, open: [] };
    if (m.status === "open") g.open.push(m.id);
    else g.full -= r.amount;
    groups.set(r.group, g);
  }
  let changed = false;
  const want = new Map<string, Cents>();
  for (const [gid, g] of groups) {
    const open = t.meals.filter((m) => g.open.includes(m.id));
    const parts = splitByWeight(Math.max(0, g.full), open.map((m) => mealEaters(shift, t, m).length));
    open.forEach((m, i) => want.set(gid + "|" + m.id, parts[i]));
  }
  const meals = t.meals.map((m) => {
    if (m.status !== "open") return m;
    let touched = false;
    const receipts = m.receipts.map((r) => {
      const v = r.group ? want.get(r.group + "|" + m.id) : undefined;
      if (v == null || v === r.amount) return r;
      touched = changed = true;
      return { ...r, amount: v };
    });
    return touched ? { ...m, receipts } : m;
  });
  return changed ? { ...shift, tour: { ...t, meals } } : shift;
}

/**
 * Leftover pennies go to the first eaters, so each meal of the shift starts where the last
 * one's leftover pennies stopped. Over a shift that keeps everyone within a cent.
 */
export function pennyStart(shift: Shift, tour: Tour, mealId: string): number {
  let start = 0;
  for (const p of tour.meals) {
    if (p.id === mealId) break;
    const logged = p.mealId ? shift.meals.find((m) => m.id === p.mealId) : undefined;
    const total = logged?.total ?? receiptsTotal(p);
    const n = logged?.eaters.length ?? mealEaters(shift, tour, p).length;
    if (n) start += total % n;
  }
  return start;
}

export function pennyOrder<T>(eaters: T[], start: number): T[] {
  if (eaters.length < 2) return eaters.slice();
  const k = ((start % eaters.length) + eaters.length) % eaters.length;
  return [...eaters.slice(k), ...eaters.slice(0, k)];
}
