import { monthOf } from "./format";
import type { CalendarMonth, Cents, Meal, MemberId, Shift } from "./types";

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

/** What one plate cost, rounded to the cent, for display. */
export function sharePerPlate(meal: Pick<Meal, "total" | "eaters">): Cents {
  return meal.eaters.length ? Math.round(meal.total / meal.eaters.length) : 0;
}

/** Does this meal come out of the kitty (paid by the kitty card, or kitty paid the shopper back)? */
export function paidFromKitty(meal: Meal): boolean {
  return meal.payer === "kitty" || meal.kittyReimbursed;
}

/**
 * Each member's net position between crew members. Positive means the crew
 * owes them; negative means they owe. Kitty meals do not create debts.
 */
export function netBalances(shift: Shift): Map<MemberId, Cents> {
  const net = new Map<MemberId, Cents>();
  const add = (id: MemberId, v: Cents) => net.set(id, (net.get(id) ?? 0) + v);
  for (const m of shift.members) net.set(m.id, 0);

  for (const meal of shift.meals) {
    if (paidFromKitty(meal) || meal.payer === "kitty") continue;
    add(meal.payer, meal.total);
    for (const [id, share] of splitShares(meal.total, meal.eaters)) add(id, -share);
  }
  for (const s of shift.settlements) {
    add(s.from, s.amount);
    add(s.to, -s.amount);
  }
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
  expensesOut: Cents;
}

export function kittySummary(shift: Shift): KittySummary {
  const moneyIn = shift.contributions.reduce((a, c) => a + c.amount, 0);
  const mealsOut = shift.meals.filter(paidFromKitty).reduce((a, m) => a + m.total, 0);
  const expensesOut = shift.expenses.reduce((a, e) => a + e.amount, 0);
  return {
    balance: shift.openingBalance + moneyIn - mealsOut - expensesOut,
    moneyIn,
    mealsOut,
    expensesOut,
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
