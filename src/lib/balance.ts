import { crewCheck, mealNet } from "./ledger";
import { dayDate, mealEaters, pennyOrder, pennyStart, receiptsTotal } from "./tour";
import type { Cents, Meal, MemberId, PlannedMeal, Shift, Tour } from "./types";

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
  for (const c of shift.charges) if (c.tourId === t.id && c.to) add(c.memberId, c.amount);
  for (const a of shift.adjustments ?? []) if (a.tourId === t.id) add(a.memberId, a.amount);
  for (const s of shift.settlements) {
    if (s.date < t.start) continue;
    add(s.from, -s.amount);
    add(s.to, s.amount);
  }
  return out;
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
    if (parts.length) out.set(m.id, parts.join(", "));
  }
  return out;
}
