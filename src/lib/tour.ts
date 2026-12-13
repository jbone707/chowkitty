import { MEAL_KINDS } from "./format";
import type { CalendarDate, Cents, Charge, MealKind, MemberId, PlannedMeal, Shift, Tour, TourDay } from "./types";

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
  return people.map(([id, crew]) => {
    const prev = old.find((c) => c.memberId === id);
    if (prev?.manual) return prev;
    return {
      id: prev?.id ?? newId(),
      tourId: tour.id,
      day,
      date: dayDate(tour, day),
      memberId: id,
      amount: amount(crew ? shift.setPrice : shift.coverPrice, id),
      to: crew ? "kitty" : prev?.to ?? null,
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
  return peopleHere(shift, tour, meal.day).filter((id) => !out.has(id));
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
