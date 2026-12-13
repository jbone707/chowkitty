import { formatMoney } from "./format";
import { crewCheck, guestDues, mealNet, netBalances, type Due } from "./ledger";
import { dayDate, mealEaters, pennyOrder, pennyStart, receiptsTotal } from "./tour";
import type { Cents, Meal, MemberId, PlannedMeal, Settlement, Shift, Tour } from "./types";

/** A meal not closed out yet, as it would log today: its receipts split among who's eating. */
export function draftMeal(shift: Shift, tour: Tour, p: PlannedMeal): Meal {
  return {
    id: p.id, date: dayDate(tour, p.day), kind: p.kind, tourId: tour.id, day: p.day, title: p.menu ?? p.kind,
    total: receiptsTotal(p), payer: p.receipts[0]?.by ?? shift.treasurerId, cook: null,
    eaters: pennyOrder(mealEaters(shift, tour, p), pennyStart(shift, tour, p.id)), receipts: p.receipts, receipt: null,
    roundUp: shift.roundUp && shift.settleMode !== "kitty" && shift.costMode !== "set",
    ...(shift.costMode === "set" ? { setAmount: true } : {}),
    kittyReimbursed: shift.settleMode === "kitty" || shift.costMode === "set",
  };
}

/**
 * What each crew member owes for this shift so far. Positive: they owe. Negative: they're owed
 * (they bought food). Counts logged meals, meals with receipts not closed out yet (split by who's
 * eating), set amounts, the treasurer's changes, and payments made since the shift started.
 */
export function shiftOwed(shift: Shift): Map<MemberId, Cents> {
  const out = new Map<MemberId, Cents>(shift.members.map((m) => [m.id, 0]));
  const t = shift.tour;
  if (!t) return out;
  const isCrew = crewCheck(shift);
  const add = (id: MemberId, v: Cents) => { if (out.has(id)) out.set(id, out.get(id)! + v); };
  const meals = [
    ...shift.meals.filter((m) => m.tourId === t.id),
    ...t.meals.filter((p) => p.status === "open" && p.receipts.length).map((p) => draftMeal(shift, t, p)),
  ];
  for (const m of meals) for (const [id, v] of mealNet(m, isCrew)) add(id, -v);
  for (const c of shift.charges) {
    if (c.tourId !== t.id || !c.to) continue;
    // A regular owes their set amount. A cover pays the shopper, who then owes the kitty that much.
    if (isCrew(c.memberId)) add(c.memberId, c.amount);
    else if (c.to !== "kitty" && coverPaid(shift, c.id, c.memberId)) add(c.to, c.amount);
  }
  for (const a of shift.adjustments ?? []) if (a.tourId === t.id) add(a.memberId, a.amount);
  for (const s of shift.settlements) {
    // Money from covers to the shopper is already in mealNet.
    if (!inTour(s, t) || (!isCrew(s.from) && s.from !== "kitty")) continue;
    add(s.from, -s.amount);
    add(s.to, s.amount);
  }
  return out;
}

/** A cover's set amount counts against the shopper only once the cover has paid them. */
export const coverPaid = (shift: Shift, chargeId: string, from: MemberId) =>
  shift.settlements.some((s) => s.mealId === chargeId && s.from === from);

/** A payment belongs to this shift when it was marked on it, or (older ones) made since it started. */
const inTour = (s: Settlement, t: Tour) => (s.tourId ? s.tourId === t.id : s.date >= t.start);

/**
 * What each regular still owes from earlier shifts (positive), or is still owed (negative).
 * Regulars don't pay every shift, so this carries over until they pay. Everything before
 * this shift: its meals, charges, changes by hand and payments.
 */
export function priorOwed(shift: Shift): Map<MemberId, Cents> {
  const t = shift.tour;
  const out = new Map<MemberId, Cents>(shift.members.map((m) => [m.id, 0]));
  if (!t) {
    for (const [id, v] of netBalances(shift)) if (out.has(id)) out.set(id, -v || 0);
    return out;
  }
  const before = netBalances({
    ...shift,
    meals: shift.meals.filter((m) => m.tourId !== t.id),
    charges: shift.charges.filter((c) => c.tourId !== t.id),
    adjustments: (shift.adjustments ?? []).filter((a) => a.tourId !== t.id),
    settlements: shift.settlements.filter((s) => !inTour(s, t)),
  });
  for (const [id, v] of before) if (out.has(id)) out.set(id, -v || 0);
  return out;
}

/** Each regular's running total: earlier shifts carried over plus this shift so far. Positive: they owe. */
export function totalOwed(shift: Shift): Map<MemberId, Cents> {
  const prior = priorOwed(shift);
  const now = shiftOwed(shift);
  return new Map(shift.members.map((m) => [m.id, (prior.get(m.id) ?? 0) + (now.get(m.id) ?? 0)]));
}

/** The treasurer sets what someone owes for this shift. Saved as the difference; totals need confirming again. */
export function setOwed(shift: Shift, memberId: MemberId, target: Cents, id: string, today: string): Shift {
  const t = shift.tour;
  if (!t) return shift;
  const diff = target - (shiftOwed(shift).get(memberId) ?? 0);
  if (!diff) return shift;
  return {
    ...shift,
    adjustments: [...(shift.adjustments ?? []), { id, tourId: t.id, date: today, memberId, amount: diff }],
    tour: { ...t, totalsConfirmed: false },
  };
}

/** Money spent on food this shift so far: logged meals plus receipts on meals not closed out. */
export function shiftSpent(shift: Shift): Cents {
  const t = shift.tour;
  if (!t) return 0;
  return shift.meals.filter((m) => m.tourId === t.id).reduce((a, m) => a + m.total, 0)
    + t.meals.filter((p) => p.status === "open").reduce((a, p) => a + receiptsTotal(p), 0);
}

/** One person's position from this shift's meals that have receipts but aren't closed out yet. */
export function openMealsNet(shift: Shift, id: MemberId): Cents {
  const t = shift.tour;
  if (!t) return 0;
  const isCrew = crewCheck(shift);
  return t.meals.filter((p) => p.status === "open" && p.receipts.length)
    .reduce((a, p) => a + (mealNet(draftMeal(shift, t, p), isCrew).get(id) ?? 0), 0);
}

/**
 * Why someone's amount isn't the same as everyone else's, in a few words: they skipped
 * meals, were off a day, or the treasurer typed their amount.
 */
export function owedReasons(shift: Shift): Map<MemberId, string> {
  const out = new Map<MemberId, string>();
  const t = shift.tour;
  if (!t) return out;
  const logged = shift.meals.filter((m) => m.tourId === t.id);
  const open = t.meals.filter((p) => p.status === "open" && p.receipts.length).map((p) => draftMeal(shift, t, p));
  const meals = [...logged, ...open].filter((m) => !m.setAmount);
  for (const m of shift.members) {
    const parts: string[] = [];
    const ate = meals.filter((x) => x.eaters.includes(m.id)).length;
    if (meals.length && ate < meals.length) parts.push(`ate ${ate} of ${meals.length} meals`);
    if ((shift.adjustments ?? []).some((a) => a.tourId === t.id && a.memberId === m.id)) parts.push("amount changed by hand");
    // Set amount: covers pay the shopper, who turns that cash in to the kitty.
    const held = shift.charges.filter((c) => c.tourId === t.id && c.to === m.id && c.memberId !== m.id && coverPaid(shift, c.id, c.memberId)).reduce((a, c) => a + c.amount, 0);
    if (held) parts.push(`Includes ${formatMoney(held)} from covers to turn in`);
    if (parts.length) out.set(m.id, parts.join(", "));
  }
  return out;
}

/** One person not on this shift (overtime, trade, guest) and everything they still owe one payee. */
export interface CoverTab {
  from: MemberId;
  to: string;
  amount: Cents;
  dues: Due[];
  /** Their oldest unpaid day. */
  since: string;
}

/**
 * People who aren't regulars here, grouped by who they pay, oldest first. They pay the same
 * day, so anything here is late or due today.
 */
export function coverTabs(shift: Shift): CoverTab[] {
  const map = new Map<string, CoverTab>();
  for (const d of guestDues(shift)) {
    const k = d.from + "|" + d.to;
    const tab = map.get(k) ?? { from: d.from, to: d.to, amount: 0, dues: [], since: d.date };
    tab.amount += d.amount;
    tab.dues.push(d);
    if (d.date < tab.since) tab.since = d.date;
    map.set(k, tab);
  }
  return [...map.values()].sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : b.amount - a.amount));
}
