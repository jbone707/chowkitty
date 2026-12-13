import { monthOf } from "./format";
import { addReceiptTo, chargesForDay, shiftCook, startTour } from "./tour";
import { draftMeal, shiftOwed, totalOwed } from "./balance";
import { crewCheck, mainShopper, mealShares } from "./ledger";
import type { AppData, CalendarDate, Contribution, Cents, Meal, Member, MemberId, Settlement, Shift, Tour } from "./types";

/** Bump when the demo changes enough that old preview saves should be replaced (3: a month of shifts). */
export const DEMO_VERSION = 6;

// Fictional demo crew. Every name here is made up.

const CREW: Member[] = [
  { id: "james", name: "James T.", role: "Treasurer" },
  { id: "mike", name: "Mike R.", role: "Captain" },
  { id: "dave", name: "Dave K.", role: "Engineer" },
  { id: "sofia", name: "Sofia L.", role: "Paramedic" },
  { id: "marcus", name: "Marcus B.", role: "Firefighter" },
  { id: "ray", name: "Ray P.", role: "Firefighter" },
  { id: "tina", name: "Tina W.", role: "Paramedic" },
  { id: "chris", name: "Chris O.", role: "Firefighter" },
  { id: "luis", name: "Luis G.", role: "Probie" },
];

const RESTAURANTS = ["Taqueria run", "Pizza night", "Burger stand", "Pho takeout", "BBQ takeout"];

const DISHES = [
  "Tri-tip and beans", "Chicken enchiladas", "Breakfast burritos", "Chili and cornbread",
  "Spaghetti and meatballs", "Pulled pork sandwiches", "Carne asada tacos", "Chicken fried steak",
  "Shrimp stir fry", "Pot roast", "Burgers and fries", "Lasagna", "Fish tacos", "Teriyaki chicken bowls",
];

/** Small seeded random, so the demo looks the same every time. */
function rng(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function addDays(date: CalendarDate, days: number): CalendarDate {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
}

function pick<T>(r: () => number, list: T[]): T {
  return list[Math.floor(r() * list.length)];
}

/** Two sample stations: one splits the real receipts, one pays a set amount a shift. */
export type DemoKind = "split" | "set";

/** The set-amount station has 11 regulars (James, 2026-12-13). */
const EXTRA_CREW: Member[] = [
  { id: "erin", name: "Erin S.", role: "Engineer" },
  { id: "tom", name: "Tom H.", role: "Firefighter" },
];

export function demoData(today: CalendarDate, kind: DemoKind = "split"): AppData {
  const r = rng(7);
  const setMode = kind === "set";
  const crew = setMode ? [...CREW, ...EXTRA_CREW] : CREW;
  const ids = crew.map((m) => m.id);
  const meals: Meal[] = [];
  const contributions: Contribution[] = [];
  const year = today.slice(0, 4);
  const jan1 = `${year}-01-01`;

  // Before the last month: a dinner every third day, from Jan 1. All settled long ago.
  const monthStart = addDays(today, -6 * MONTH_TOURS);
  let rot: MemberId[] = ids.slice();
  let n = 0;
  for (let d = jan1; d < addDays(monthStart, -1); d = addDays(d, 3)) {
    // About one meal in ten is vendored: bought at a restaurant, nobody's turn.
    const vendored = r() < 0.1;
    // Usually the rotation holds; sometimes someone trades a shift.
    const cook = vendored ? null : r() < 0.25 ? pick(r, ids) : rot[0];
    if (cook) rot = [...rot.filter((id) => id !== cook), cook];
    const eaters = ids.filter(() => r() > 0.12);
    if (eaters.length < 3) continue;
    const kittyCard = r() < 0.25;
    const total = Math.round((eaters.length * (9 + r() * 8)) * 100);
    meals.push({
      id: "seed_meal_" + n++,
      date: d,
      kind: "dinner",
      title: vendored ? pick(r, RESTAURANTS) : pick(r, DISHES),
      total,
      payer: kittyCard ? "kitty" : cook && r() < 0.7 ? cook : pick(r, ids),
      cook,
      vendored,
      eaters,
      kittyReimbursed: !kittyCard,
      receipt: null,
    });
  }

  // One past shift that needs fixing, for the calendar: lunch never closed out, dinner with no receipt.
  const redMeal = [...meals.slice(0, -3)].reverse().find((m) => !m.vendored && m.cook);
  const pastTours: Tour[] = [];
  if (redMeal) {
    const id = "seed_tour_red";
    redMeal.tourId = id;
    pastTours.push({
      id, start: redMeal.date, days: [{ here: null, covers: [] }], cooks: [redMeal.cook], cookConfirmed: true, rotated: [redMeal.cook!],
      meals: [
        { id: id + "_l", day: 0, kind: "lunch", cook: null, receipts: [], status: "open" },
        { id: id + "_d", day: 0, kind: "dinner", cook: null, receipts: [], status: "done", mealId: redMeal.id },
      ],
    });
  }

  // Dues: everyone paid every month so far this year, except a few this month.
  const thisMonth = monthOf(today);
  for (let mo = 1; mo <= Number(thisMonth.slice(5)); mo++) {
    const month = `${year}-${String(mo).padStart(2, "0")}`;
    for (const id of ids) {
      if (month === thisMonth && ["dave", "ray", "chris"].includes(id)) continue;
      contributions.push({ id: `seed_dues_${month}_${id}`, date: `${month}-01`, memberId: id, amount: 2000, kind: "dues", month });
    }
  }

  // Dues alone don't cover a year of shift meals; the rest came from a holiday raffle and chip-ins.
  contributions.push({ id: "seed_raffle", date: `${year}-01-02`, memberId: "james", amount: 1000000, kind: "chip-in", month: null });

  const cShift: Shift = {
    id: setMode ? "station12-b" : "station7-c",
    station: setMode ? "Station 12" : "Station 7",
    name: setMode ? "B Shift" : "C Shift",
    treasurerId: "james",
    coTreasurers: [],
    funding: "dues",
    monthlyDues: 2000,
    settleMode: "tab",
    costMode: setMode ? "set" : "split",
    // Set amount (James, 2026-12-13): $50 a shift for both days; overtime and trades $20 for two meals.
    setPrice: 5000,
    coverPrice: 2000,
    coverMeals: 2,
    partShift: "by-day",
    charges: [],
    tabEvery: "shift",
    plan: [["lunch", "dinner"], ["breakfast", "lunch", "dinner"]],
    tour: null,
    pastTours,
    crewSeesKitty: false,
    roundUp: false,
    openingBalance: 61240,
    members: crew,
    rotation: rot,
    meals: [],
    guests: [],
    favorites: [],
    settlements: [],
    contributions,
  };

  cShift.meals = meals.reverse();
  playMonth(cShift, today, r);

  // James liked a few things Tina and Mike cooked, so the favorites show up.
  for (const cook of ["tina", "mike"]) {
    for (const m of cShift.meals.filter((x) => x.cook === cook).slice(0, 2)) cShift.favorites.push({ by: "james", mealId: m.id });
  }

  // The demo starts on day 1 of a 48, before roll call.
  cShift.tour = startTour(cShift, today, "seed_tour");
  // The set-amount station has taken roll call, so This Shift shows who has paid their $50 and $20.
  if (setMode) {
    const t = cShift.tour;
    t.days = [
      { here: ids.filter((x) => x !== "marcus"), covers: [{ id: "cov_kyle", forId: "marcus" }] },
      { here: ids.filter((x) => x !== "marcus" && x !== "luis"), covers: [{ id: "cov_kyle", forId: "marcus" }, { id: "cov_ana", forId: "luis" }] },
    ];
    const cook = shiftCook(cShift, t) ?? cShift.treasurerId;
    t.days.forEach((_, d) => {
      let n = 0;
      cShift.charges.push(...chargesForDay(cShift, t, d, () => `seed_tour_charge_${d}_${n++}`).map((c) => (c.to === null ? { ...c, to: cook } : c)));
    });
    for (const who of ["mike", "sofia", "erin", "james"]) cShift.settlements.push({ id: `seed_now_${who}`, date: today, from: who, to: "kitty", amount: 5000, tourId: t.id });
    const kyle = cShift.charges.find((c) => c.tourId === t.id && c.day === 0 && c.memberId === "cov_kyle");
    if (kyle) cShift.settlements.push({ id: "seed_now_kyle", date: today, from: "cov_kyle", to: "kitty", amount: kyle.amount, mealId: kyle.id });
  }

  // Pay apps and "I paid" (2026-12-13): a few people have added how they get paid, one payment
  // to the kitty waits for James's "Got it", and one never arrived, so Check payments has rows.
  const handles: Record<string, Member["pay"]> = {
    james: { venmo: "James-T-Sample", zelle: "james@example.com", prefer: "venmo" },
    tina: { venmo: "Tina-W-Sample", cashapp: "TinaWSample" },
    mike: { cashapp: "MikeRSample", prefer: "cashapp" },
    dave: { zelle: "555-010-0199" },
  };
  cShift.members = cShift.members.map((m) => (handles[m.id] ? { ...m, pay: handles[m.id] } : m));
  const yesterday = addDays(today, -1);
  cShift.settlements.push({ id: "seed_claim_luis", date: yesterday, from: "luis", to: "kitty", amount: 2500, claim: { at: yesterday + "T19:10:00Z", app: "venmo" } });
  cShift.disputes = [{ id: "seed_dispute_ray", date: yesterday, from: "ray", to: "kitty", amount: 3000 }];

  return { version: 2, demo: DEMO_VERSION, demoKind: kind, meId: "james", activeShiftId: cShift.id, shifts: [cShift] };
}

// ---------------------------------------------------------------------------
// The last month, played out shift by shift (James, 2026-12-13): a 48 every sixth day,
// one or two regulars off most days with overtime or trades filling in, real-looking
// receipts (and a forgotten-item run now and then). Covers pay the shopper the same day,
// except two who didn't. Regulars don't all pay every shift, so their totals carry over.

const MONTH_TOURS = 5;

/** Overtime and trades from other stations and shifts. Made-up names. */
const COVERS: Member[] = [
  { id: "cov_kyle", name: "Kyle M.", role: "Overtime" },
  { id: "cov_ana", name: "Ana R.", role: "Trade" },
  { id: "cov_ben", name: "Ben S.", role: "Overtime" },
  { id: "cov_jordan", name: "Jordan F.", role: "Trade" },
  { id: "cov_pete", name: "Pete V.", role: "Overtime" },
  { id: "cov_nate", name: "Nate H.", role: "Overtime" },
];

/** How each regular pays: every shift, once mid-month, part of it, or not yet this month. */
const PAYS: Record<MemberId, "every" | "lump" | "part" | "never"> = {
  james: "every", mike: "every", sofia: "every", luis: "every",
  dave: "lump", marcus: "lump", tina: "part", ray: "never", chris: "never",
  erin: "every", tom: "lump",
};

/** Shifts (counting back from today) where one cover never paid: [shift, day]. */
const SKIPPED: [number, number][] = [[4, 1], [1, 0]];

const LUNCHES = ["Turkey clubs", "Chicken Caesar wraps", "Tortilla soup", "Cheesesteaks", "Taco salad", "BLTs and chips"];
const BREAKFASTS = ["Pancakes and bacon", "Chorizo and eggs", "Biscuits and gravy", "French toast", "Breakfast burritos"];

const cents = (r: () => number, lo: number, hi: number): Cents => Math.round((lo + r() * (hi - lo)) * 100);

export function playMonth(shift: Shift, today: CalendarDate, r: () => number): void {
  const ids = shift.members.map((m) => m.id);
  shift.guests.push(...COVERS);
  shift.pastTours = shift.pastTours ?? [];
  const isCrew = crewCheck(shift);
  const pay = (s: Omit<Settlement, "id">) => shift.settlements.push({ id: `seed_pay_${shift.settlements.length}`, ...s });
  let coverAt = 0;

  for (let k = MONTH_TOURS; k >= 1; k--) {
    const start = addDays(today, -6 * k);
    const id = `seed_tour_m${k}`;
    const t = startTour(shift, start, id);
    const cook = shift.rotation[0];
    // One or two regulars off each day (never the cook), a cover for each and sometimes an extra.
    t.days = t.days.map(() => {
      const pool = ids.filter((x) => x !== cook);
      const offCount = r() < 0.55 ? 1 : 2;
      const off: MemberId[] = [];
      while (off.length < offCount) {
        const x = pick(r, pool);
        if (!off.includes(x)) off.push(x);
      }
      const covers = off.map((forId) => ({ id: COVERS[coverAt++ % COVERS.length].id, forId }));
      if (offCount === 1 && r() < 0.35) covers.push({ id: COVERS[coverAt++ % COVERS.length].id, forId: null as unknown as MemberId });
      return { here: ids.filter((x) => !off.includes(x)), covers: covers.map((c) => ({ id: c.id, forId: c.forId ?? null })) };
    });
    t.cooks = [cook, null];
    t.cookConfirmed = true;
    t.totalsConfirmed = true;
    // Training knocked out a lunch on one shift.
    if (k === 3) t.meals = t.meals.map((m) => (m.day === 1 && m.kind === "lunch" ? { ...m, status: "skipped" as const } : m));
    // Someone sits out a meal now and then.
    t.meals = t.meals.map((m) => (m.status === "open" && r() < 0.3 ? { ...m, notEating: [pick(r, t.days[m.day].here!)] } : m));
    shift.tour = t;
    const skip = SKIPPED.find(([kk]) => kk === k);
    const skipper = skip ? t.days[skip[1]].covers[0]?.id : undefined;
    // Set amount: roll call makes each day's amounts. Covers pay the kitty directly.
    if (shift.costMode === "set") {
      t.days.forEach((_, d) => {
        let n = 0;
        const fresh = chargesForDay(shift, t, d, () => `${id}_charge_${d}_${n++}`);
        shift.charges.push(...fresh);
        for (const c of fresh) {
          if (isCrew(c.memberId)) continue;
          const date = addDays(start, d);
          if (c.memberId === skipper) continue;
          pay({ date, from: c.memberId, to: "kitty", amount: c.amount, mealId: c.id });
        }
      });
    }

    // Day 1 and day 2 shopping, by the cook, for each day's meals. Sometimes a forgotten item.
    for (let d = 0; d < 2; d++) {
      const dayMeals = t.meals.filter((m) => m.day === d && m.status === "open").map((m) => m.id);
      // A set-amount shift shops to its budget ($50 x the crew), sometimes over, sometimes under.
      const scale = shift.costMode === "set" ? 1.75 : 1;
      const total = Math.round((d === 0 ? cents(r, 96, 148) : cents(r, 128, 196)) * scale);
      Object.assign(shift, addReceiptTo(shift, dayMeals, { id: `${id}_rcpt${d}`, by: cook, amount: total, receipt: null }));
      if (r() < 0.45) {
        const by = pick(r, shift.tour!.days[d].here!.filter((x) => x !== cook));
        Object.assign(shift, addReceiptTo(shift, [dayMeals[dayMeals.length - 1]], { id: `${id}_extra${d}`, by, amount: cents(r, 6, 22), receipt: null }));
      }
    }

    // Close out every meal the way the treasurer would.
    const tour = shift.tour!;
    for (const p of tour.meals) {
      if (p.status !== "open") continue;
      const date = addDays(start, p.day);
      const meal: Meal = {
        ...draftMeal(shift, tour, p),
        id: `${id}_meal_${p.day}_${p.kind}`,
        cook,
        title: p.kind === "dinner" ? pick(r, DISHES) : p.kind === "lunch" ? pick(r, LUNCHES) : pick(r, BREAKFASTS),
      };
      shift.meals.unshift(meal);
      tour.meals = tour.meals.map((m) => (m.id === p.id ? { ...m, status: "done" as const, mealId: meal.id } : m));
      // Covers pay the shopper the same day, except the ones who skipped out.
      for (const [who, amount] of mealShares(meal, isCrew).shares) {
        if (isCrew(who) || who === skipper) continue;
        pay({ date, from: who, to: mainShopper(meal), amount, mealId: meal.id });
      }
    }

    // End of the shift: who pays now, and the kitty pays the shoppers back
    // (all but the last shift, still waiting to be paid back).
    const end = addDays(start, 1);
    const owed = shiftOwed(shift);
    for (const m of shift.members) {
      const v = owed.get(m.id) ?? 0;
      if (v > 0 && PAYS[m.id] === "every") pay({ date: end, from: m.id, to: "kitty", amount: v, tourId: id });
      if (v > 0 && PAYS[m.id] === "part") pay({ date: end, from: m.id, to: "kitty", amount: Math.round(v / 200) * 100, tourId: id });
    }
    if (k === 3) {
      // Mid-month, Dave and Marcus square up for everything so far.
      const all = totalOwed(shift);
      for (const who of ids.filter((x) => PAYS[x] === "lump")) {
        const due = all.get(who) ?? 0;
        if (due > 0) pay({ date: end, from: who, to: "kitty", amount: due, tourId: id });
      }
    }
    if (k > 1) for (const m of shift.members) {
      const v = owed.get(m.id) ?? 0;
      if (v < 0) pay({ date: end, from: "kitty", to: m.id, amount: -v, tourId: id });
    }

    shift.rotation = [...shift.rotation.filter((x) => x !== cook), cook];
    shift.pastTours.push({ ...tour, cooks: [cook, cook], rotated: [cook] });
    shift.tour = null;
  }
}
