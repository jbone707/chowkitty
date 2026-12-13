import { yearOf } from "./format";
import type { Cents, Meal, MemberId, Shift } from "./types";

export interface Ranked {
  memberId: MemberId;
  value: number;
}

export interface WrapUp {
  year: number;
  meals: number;
  spent: Cents;
  plates: number;
  perPlate: Cents;
  topCooks: Ranked[];
  topSpenders: Ranked[];
  mostCooked: { title: string; times: number } | null;
  vendored: number;
  biggestReceipt: Meal | null;
}

/** How many times each member cooked in a year. Vendored meals count for nobody. */
export function cookCounts(shift: Shift, year: number): Map<MemberId, number> {
  const out = new Map<MemberId, number>();
  for (const m of shift.meals) {
    if (!m.cook || m.vendored || yearOf(m.date) !== year) continue;
    out.set(m.cook, (out.get(m.cook) ?? 0) + 1);
  }
  return out;
}

function top(counts: Map<MemberId, number>, order: MemberId[], n: number): Ranked[] {
  return [...counts]
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
    .slice(0, n)
    .map(([memberId, value]) => ({ memberId, value }));
}

export function yearWrapUp(shift: Shift, year: number): WrapUp {
  const meals = shift.meals.filter((m) => yearOf(m.date) === year);
  const order = shift.members.map((m) => m.id);
  const cooked = cookCounts(shift, year);
  const fronted = new Map<MemberId, number>();
  const titles = new Map<string, { title: string; times: number }>();
  let spent = 0;
  let plates = 0;
  let biggest: Meal | null = null;

  for (const m of meals) {
    spent += m.total;
    plates += m.eaters.length;
    if (m.payer !== "kitty") fronted.set(m.payer, (fronted.get(m.payer) ?? 0) + m.total);
    const key = m.title.trim().toLowerCase();
    const t = titles.get(key) ?? { title: m.title.trim(), times: 0 };
    t.times++;
    titles.set(key, t);
    if (!biggest || m.total > biggest.total) biggest = m;
  }

  const mostCooked = [...titles.values()].sort((a, b) => b.times - a.times)[0] ?? null;

  return {
    year,
    meals: meals.length,
    spent,
    plates,
    perPlate: plates ? Math.round(spent / plates) : 0,
    topCooks: top(cooked, order, 3),
    topSpenders: top(fronted, order, 3),
    mostCooked: mostCooked && mostCooked.times > 1 ? mostCooked : null,
    vendored: meals.filter((m) => m.vendored).length,
    biggestReceipt: biggest,
  };
}
