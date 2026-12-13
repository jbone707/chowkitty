import { monthOf } from "./format";
import type { CalendarMonth, Cents, Meal, MemberId, Payer, Shift } from "./types";

/**
 * Split a total into equal shares, in whole cents. Leftover pennies go to the
 * first eaters in the list, so the shares always add up to the total.
 */
export function splitShares(total: Cents, eaters: MemberId[]): Map<MemberId, Cents> {
  const out = new Map<MemberId, Cents>();
  if (eaters.length === 0) return out;
  const base = Math.floor(total / eaters.length);
  let extra = total - base * eaters.length;
  for (const id of eaters) {
    out.set(id, base + (extra > 0 ? 1 : 0));
    if (extra > 0) extra--;
  }
  return out;
}

/** Round a share up to the next whole dollar. */
export function roundUpToDollar(c: Cents): Cents {
  return Math.ceil(c / 100) * 100;
}

/**
 * What each eater owes for a meal, and any round-up extra that goes to the kitty.
 * Without round-up, shares add up exactly to the total and extra is 0.
 * Pass isCrew to leave non-crew shares exact: round-up is a crew thing.
 */
export function mealShares(
  meal: Pick<Meal, "total" | "eaters" | "roundUp" | "setAmount">,
  isCrew: (id: MemberId) => boolean = () => true,
): { shares: Map<MemberId, Cents>; extra: Cents } {
  // Set amount: nobody pays a share of the meal; they pay their set amount (see charges).
  if (meal.setAmount) return { shares: new Map(), extra: 0 };
  const exact = splitShares(meal.total, meal.eaters);
  if (!meal.roundUp) return { shares: exact, extra: 0 };
  const shares = new Map<MemberId, Cents>();
  let extra = 0;
  for (const [id, v] of exact) {
    const r = isCrew(id) ? roundUpToDollar(v) : v;
    shares.set(id, r);
    extra += r - v;
  }
  return { shares, extra };
}

/** What one plate cost, rounded to the cent, for display. */
export function sharePerPlate(meal: Pick<Meal, "total" | "eaters">): Cents {
  return meal.eaters.length ? Math.round(meal.total / meal.eaters.length) : 0;
}

/** Does this meal come out of the kitty (paid by the kitty card, or kitty paid the shopper back)? */
export function paidFromKitty(meal: Meal): boolean {
  return meal.payer === "kitty" || meal.kittyReimbursed;
}

export const crewCheck = (shift: Shift) => {
  const ids = new Set(shift.members.map((m) => m.id));
  return (id: MemberId) => ids.has(id);
};

/** Who gets non-crew money for a meal: the kitty card, or whoever paid the most at the store. */
export function mainShopper(meal: Meal): Payer {
  if (meal.payer === "kitty") return "kitty";
  if (!meal.receipts?.length) return meal.payer;
  return [...meal.receipts].sort((a, b) => b.amount - a.amount)[0].by;
}

export interface Due {
  mealId: string;
  date: string;
  from: MemberId;
  to: Payer;
  amount: Cents;
}

/**
 * Non-crew (covers, trades, guests) pay their share the same day, straight to
 * whoever paid for the food. Never netted, never on the tab. Paid ones drop off.
 */
export function guestDues(shift: Shift): Due[] {
  const isCrew = crewCheck(shift);
  const paid = new Set(shift.settlements.filter((s) => s.mealId && !isCrew(s.from)).map((s) => s.mealId + "|" + s.from));
  const out: Due[] = [];
  for (const meal of shift.meals) {
    const { shares } = mealShares(meal, isCrew);
    for (const [id, amount] of shares) {
      if (isCrew(id) || paid.has(meal.id + "|" + id)) continue;
      out.push({ mealId: meal.id, date: meal.date, from: id, to: mainShopper(meal), amount });
    }
  }
  // Set amount: a cover's day amount, once that day's shopper is known. Keyed by the charge id.
  for (const c of shift.charges) {
    if (isCrew(c.memberId) || !c.to || paid.has(c.id + "|" + c.memberId)) continue;
    out.push({ mealId: c.id, date: c.date, from: c.memberId, to: c.to, amount: c.amount });
  }
  return out;
}

/** Sum of non-crew shares on a meal: that part never touches the kitty or the tab. */
function guestTotal(meal: Meal, isCrew: (id: MemberId) => boolean): Cents {
  let t = 0;
  for (const [id, v] of mealShares(meal, isCrew).shares) if (!isCrew(id)) t += v;
  return t;
}

/** Crew-only position from one meal: shoppers are owed, crew eaters owe. */
export function mealNet(meal: Meal, isCrew: (id: MemberId) => boolean): Map<MemberId, Cents> {
  const net = new Map<MemberId, Cents>();
  const add = (id: MemberId, v: Cents) => net.set(id, (net.get(id) ?? 0) + v);
  if (paidFromKitty(meal)) return net;
  const { shares, extra } = mealShares(meal, isCrew);
  // Each shopper gets back what their own receipt cost.
  if (meal.receipts?.length) for (const r of meal.receipts) add(r.by, r.amount);
  else add(meal.payer, meal.total);
  // Non-crew money goes straight to the main shopper, so the crew owes that much less.
  add(mainShopper(meal), -guestTotal(meal, isCrew));
  for (const [id, share] of shares) if (isCrew(id)) add(id, -share);
  if (extra) add("kitty", extra);
  return net;
}

/**
 * Each crew member's net position. Positive means the crew owes them; negative
 * means they owe. Kitty meals and non-crew money create no crew debts.
 * Round-up extra is owed to "kitty", which appears as a key only when non-zero.
 */
export function netBalances(shift: Shift): Map<MemberId, Cents> {
  const isCrew = crewCheck(shift);
  const net = new Map<MemberId, Cents>();
  const add = (id: MemberId, v: Cents) => net.set(id, (net.get(id) ?? 0) + v);
  for (const m of shift.members) net.set(m.id, 0);
  for (const meal of shift.meals) for (const [id, v] of mealNet(meal, isCrew)) add(id, v);
  for (const c of shift.charges) {
    if (!c.to) continue;
    // A regular owes the kitty. A cover pays the shopper, who then owes the kitty that much.
    if (isCrew(c.memberId)) add(c.memberId, -c.amount);
    else if (c.to !== "kitty" && shift.settlements.some((s) => s.mealId === c.id && s.from === c.memberId)) add(c.to, -c.amount);
    else continue;
    add("kitty", c.amount);
  }
  for (const a of shift.adjustments ?? []) {
    if (!isCrew(a.memberId)) continue;
    add(a.memberId, -a.amount);
    add("kitty", a.amount);
  }
  for (const s of shift.settlements) {
    if (!isCrew(s.from) && s.from !== "kitty") continue;
    add(s.from, s.amount);
    add(s.to, -s.amount);
  }
  if (net.get("kitty") === 0) net.delete("kitty");
  return net;
}

export interface Transfer {
  from: MemberId;
  to: MemberId;
  amount: Cents;
}

/**
 * The fewest simple payments that square everyone up: biggest debtor pays
 * biggest creditor, repeat. Ties break by member order so the list is stable.
 */
export function suggestTransfers(net: Map<MemberId, Cents>): Transfer[] {
  const order = [...net.keys()];
  const byAmount = (a: { id: MemberId; v: Cents }, b: { id: MemberId; v: Cents }) =>
    b.v - a.v || order.indexOf(a.id) - order.indexOf(b.id);
  const debtors = [...net].filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v })).sort(byAmount);
  const creditors = [...net].filter(([, v]) => v > 0).map(([id, v]) => ({ id, v })).sort(byAmount);

  const out: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].v, creditors[j].v);
    if (amount > 0) out.push({ from: debtors[i].id, to: creditors[j].id, amount });
    debtors[i].v -= amount;
    creditors[j].v -= amount;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return out;
}

export interface KittySummary {
  balance: Cents;
  moneyIn: Cents;
  mealsOut: Cents;
}

export function kittySummary(shift: Shift): KittySummary {
  const roundUps = shift.settlements.filter((s) => s.to === "kitty").reduce((a, s) => a + s.amount, 0);
  const moneyIn = shift.contributions.reduce((a, c) => a + c.amount, 0) + roundUps;
  const isCrew = crewCheck(shift);
  // When the kitty pays a shopper back, non-crew already paid the shopper their part.
  const mealsOut = shift.meals.filter(paidFromKitty).reduce((a, m) => a + m.total - (m.payer === "kitty" ? 0 : guestTotal(m, isCrew)), 0);
  // Set-amount overage the kitty paid a shopper back.
  const overage = shift.settlements.filter((s) => s.from === "kitty").reduce((a, s) => a + s.amount, 0);
  return {
    balance: shift.openingBalance + moneyIn - mealsOut - overage,
    moneyIn,
    mealsOut,
  };
}

/** Which members have paid dues for a month. */
export function duesPaid(shift: Shift, month: CalendarMonth): Set<MemberId> {
  return new Set(
    shift.contributions.filter((c) => c.kind === "dues" && c.month === month).map((c) => c.memberId),
  );
}

/** Chip-ins per member within a month. */
export function chipInsForMonth(shift: Shift, month: CalendarMonth): Map<MemberId, Cents> {
  const out = new Map<MemberId, Cents>();
  for (const c of shift.contributions) {
    if (c.kind !== "chip-in" || monthOf(c.date) !== month) continue;
    out.set(c.memberId, (out.get(c.memberId) ?? 0) + c.amount);
  }
  return out;
}

/**
 * "Pay the cook back" mode: what each crew eater still owes for one meal.
 * Marked-paid settlements carry the meal's id.
 */
export function mealTransfers(shift: Shift, meal: Meal): Transfer[] {
  const isCrew = crewCheck(shift);
  const net = mealNet(meal, isCrew);
  for (const s of shift.settlements) {
    if (s.mealId !== meal.id || (!isCrew(s.from) && s.from !== "kitty")) continue;
    net.set(s.from, (net.get(s.from) ?? 0) + s.amount);
    net.set(s.to, (net.get(s.to) ?? 0) - s.amount);
  }
  return suggestTransfers(net);
}


/** Prorate a whole-shift set amount: someone here one day of a 48 pays half. */
export function perDay(price: Cents, days: number): Cents {
  return Math.round(price / Math.max(1, days));
}
