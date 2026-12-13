import { monthOf } from "./format";
import { startTour } from "./tour";
import type { AppData, CalendarDate, Contribution, Meal, Member, MemberId, Shift, Tour } from "./types";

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

export function demoData(today: CalendarDate): AppData {
  const r = rng(7);
  const ids = CREW.map((m) => m.id);
  const meals: Meal[] = [];
  const contributions: Contribution[] = [];
  const year = today.slice(0, 4);
  const jan1 = `${year}-01-01`;

  // A meal every third day (one shift's rotation), from Jan 1 up to today.
  let rot: MemberId[] = ids.slice();
  let n = 0;
  for (let d = jan1; d < today; d = addDays(d, 3)) {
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

  // The last three meals settle into "eaters pay them back" so Settle Up has something on it.
  for (const m of meals.slice(-3)) {
    if (m.payer !== "kitty") m.kittyReimbursed = false;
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
    id: "station7-c",
    station: "Station 7",
    name: "C Shift",
    treasurerId: "james",
    coTreasurers: [],
    funding: "dues",
    monthlyDues: 2000,
    settleMode: "tab",
    costMode: "split",
    setPrice: 2500,
    coverPrice: 3000,
    partShift: "by-day",
    charges: [],
    tabEvery: "shift",
    plan: [["lunch", "dinner"], ["breakfast", "lunch", "dinner"]],
    tour: null,
    pastTours,
    crewSeesKitty: false,
    roundUp: false,
    openingBalance: 61240,
    members: CREW,
    rotation: rot,
    meals: meals.reverse(),
    guests: [],
    favorites: [],
    settlements: [],
    contributions,
  };

  // James liked a few things Tina and Mike cooked, so the favorites show up.
  for (const cook of ["tina", "mike"]) {
    for (const m of cShift.meals.filter((x) => x.cook === cook).slice(0, 2)) cShift.favorites.push({ by: "james", mealId: m.id });
  }

  // The demo starts on day 1 of a 48, before roll call.
  cShift.tour = startTour(cShift, today, "seed_tour");

  return { version: 2, meId: "james", activeShiftId: cShift.id, shifts: [cShift] };
}
