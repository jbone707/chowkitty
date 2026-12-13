import { describe, expect, it } from "vitest";
import { guestDues, kittySummary, perDay, mealShares, mealTransfers, netBalances, splitShares, suggestTransfers } from "./ledger";
import { addMeal, addReceiptTo, canRemoveMeal, resplitReceipts, splitByWeight, chargesForDay, rotationView, settleRotation, isConfirmedCook, mealEaters, missingMeals, moveTo, resolveCooks, shiftCook, startTour } from "./tour";
import { afterCooked, makeNext, skipNext, syncRotation } from "./rotation";
import { formatMoney, parseMoney } from "./format";
import { checkShifts, moveShiftDates } from "./history";
import { coverTabs, priorOwed, setOwed, shiftOwed, totalOwed } from "./balance";
import { demoData } from "./seed";
import { nextShift } from "./tour";
import { cookCounts, yearWrapUp } from "./wrapup";
import { activeCoTreasurers, canRunBooks, isMainTreasurer } from "./roles";
import type { Meal, Shift } from "./types";

function shift(meals: Meal[], extra: Partial<Shift> = {}): Shift {
  return {
    id: "s", station: "Station 1", name: "A Shift", treasurerId: "a", coTreasurers: [],
    funding: "dues", monthlyDues: 2000, settleMode: "tab", costMode: "split", setPrice: 2500, coverPrice: 3000, partShift: "by-day", charges: [], tabEvery: "shift", plan: [["dinner"]], tour: null, crewSeesKitty: false, roundUp: false, openingBalance: 10000, guests: [], favorites: [],
    members: ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), role: "" })),
    rotation: ["a", "b", "c"], meals, settlements: [], contributions: [],
    ...extra,
  };
}

function meal(p: Partial<Meal>): Meal {
  return {
    id: "m" + Math.random(), date: "2026-12-01", title: "Chili", total: 3000, payer: "a",
    cook: "a", eaters: ["a", "b", "c"], kittyReimbursed: false, receipt: null, ...p,
  };
}

describe("splitShares", () => {
  it("adds up to the total, extra pennies to the first eaters", () => {
    const s = splitShares(1000, ["a", "b", "c"]);
    expect([...s.values()]).toEqual([334, 333, 333]);
    expect([...s.values()].reduce((x, y) => x + y)).toBe(1000);
  });
  it("handles nobody eating", () => {
    expect(splitShares(1000, []).size).toBe(0);
  });
});

describe("netBalances and transfers", () => {
  it("the shopper is owed by the other eaters", () => {
    const net = netBalances(shift([meal({ total: 3000, payer: "a" })]));
    expect(net.get("a")).toBe(2000);
    expect(net.get("b")).toBe(-1000);
    expect(net.get("c")).toBe(-1000);
    expect(suggestTransfers(net)).toEqual([
      { from: "b", to: "a", amount: 1000 },
      { from: "c", to: "a", amount: 1000 },
    ]);
  });
  it("kitty meals create no debts", () => {
    const net = netBalances(shift([meal({ payer: "kitty" }), meal({ payer: "b", kittyReimbursed: true })]));
    expect([...net.values()].every((v) => v === 0)).toBe(true);
  });
  it("marking a transfer paid squares it", () => {
    const s = shift([meal({ total: 3000, payer: "a" })]);
    s.settlements.push({ id: "x", date: "2026-12-02", from: "b", to: "a", amount: 1000 });
    const net = netBalances(s);
    expect(net.get("b")).toBe(0);
    expect(suggestTransfers(net)).toEqual([{ from: "c", to: "a", amount: 1000 }]);
  });
  it("nets always sum to zero", () => {
    const s = shift([
      meal({ total: 1001, payer: "a" }),
      meal({ total: 2999, payer: "b", eaters: ["b", "c"] }),
      meal({ total: 777, payer: "c", eaters: ["a"] }),
    ]);
    const total = [...netBalances(s).values()].reduce((x, y) => x + y, 0);
    expect(total).toBe(0);
  });
});

describe("kittySummary", () => {
  it("counts money in and out", () => {
    const s = shift([meal({ payer: "kitty", total: 4000 }), meal({ payer: "b", kittyReimbursed: true, total: 1500 })], {
      contributions: [{ id: "c1", date: "2026-12-01", memberId: "a", amount: 2000, kind: "dues", month: "2026-12" }],
    });
    expect(kittySummary(s)).toEqual({ balance: 10000 + 2000 - 5500, moneyIn: 2000, mealsOut: 5500 });
  });
});

describe("rotation", () => {
  it("skip sends the next cook to the bottom", () => {
    expect(skipNext(["a", "b", "c"])).toEqual(["b", "c", "a"]);
  });
  it("whoever cooked goes to the bottom", () => {
    expect(afterCooked(["a", "b", "c"], "b")).toEqual(["a", "c", "b"]);
  });
  it("make next moves one person to the top, the rest keep their order", () => {
    expect(makeNext(["a", "b", "c", "d"], "c")).toEqual(["c", "a", "b", "d"]);
  });
  it("new members join at the bottom, gone members drop out", () => {
    expect(syncRotation(["a", "b", "c"], ["a", "c", "d"])).toEqual(["a", "c", "d"]);
  });
});

describe("money format", () => {
  it("formats and parses", () => {
    expect(formatMoney(123456)).toBe("$1,234.56");
    expect(formatMoney(-5)).toBe("$0.05");
    expect(parseMoney("$12.5")).toBe(1250);
    expect(parseMoney("12")).toBe(1200);
    expect(parseMoney("1.234")).toBeNull();
    expect(parseMoney("abc")).toBeNull();
  });
});

describe("yearWrapUp", () => {
  it("ranks cooks and shoppers for the year only", () => {
    const w = yearWrapUp(
      shift([
        meal({ cook: "b", payer: "b", total: 5000, title: "Tacos" }),
        meal({ cook: "b", payer: "a", total: 2000, title: "tacos " }),
        meal({ cook: "a", payer: "kitty", total: 9000, title: "Ribs" }),
        meal({ date: "2025-12-31", cook: "c", payer: "c", total: 99999 }),
      ]),
      2026,
    );
    expect(w.meals).toBe(3);
    expect(w.spent).toBe(16000);
    expect(w.topCooks).toEqual([{ memberId: "b", value: 2 }, { memberId: "a", value: 1 }]);
    expect(w.topSpenders[0]).toEqual({ memberId: "b", value: 5000 });
    expect(w.mostCooked).toEqual({ title: "Tacos", times: 2 });
    expect(w.biggestReceipt?.total).toBe(9000);
  });
});

describe("cookCounts", () => {
  it("counts this year's cooks and ignores vendored meals", () => {
    const c = cookCounts(
      shift([
        meal({ cook: "a" }),
        meal({ cook: "a" }),
        meal({ cook: null, vendored: true }),
        meal({ cook: "b", vendored: true }),
        meal({ cook: "c", date: "2025-06-01" }),
      ]),
      2026,
    );
    expect([...c]).toEqual([["a", 2]]);
  });
});

describe("round up", () => {
  it("rounds each share up to the dollar, extra owed to the kitty", () => {
    const m = meal({ total: 3410, payer: "a", eaters: ["a", "b", "c"], roundUp: true });
    const { shares, extra } = mealShares(m);
    expect([...shares.values()]).toEqual([1200, 1200, 1200]);
    expect(extra).toBe(190);
    const net = netBalances(shift([m]));
    expect(net.get("a")).toBe(3410 - 1200);
    expect(net.get("b")).toBe(-1200);
    expect(net.get("kitty")).toBe(190);
    expect([...net.values()].reduce((x, y) => x + y, 0)).toBe(0);
  });
  it("paying the kitty its extra squares it and adds to the balance", () => {
    const s = shift([meal({ total: 3410, payer: "a", eaters: ["a", "b", "c"], roundUp: true })]);
    s.settlements.push({ id: "k", date: "2026-12-02", from: "b", to: "kitty", amount: 190 });
    expect(netBalances(s).has("kitty")).toBe(false);
    expect(kittySummary(s).moneyIn).toBe(190);
  });
  it("whole-dollar shares add nothing", () => {
    expect(mealShares(meal({ total: 3000, eaters: ["a", "b", "c"], roundUp: true })).extra).toBe(0);
  });
});

describe("co-treasurers", () => {
  it("run the books until their end date, then go back to crew", () => {
    const s = shift([], { coTreasurers: [{ memberId: "b", until: "2026-12-31" }, { memberId: "c", until: null }] });
    expect(canRunBooks(s, "a", "2026-12-15")).toBe(true);
    expect(canRunBooks(s, "b", "2026-12-31")).toBe(true);
    expect(canRunBooks(s, "b", "2027-01-01")).toBe(false);
    expect(canRunBooks(s, "c", "2030-01-01")).toBe(true);
    expect(activeCoTreasurers(s, "2027-01-01")).toEqual(["c"]);
  });
  it("only the main treasurer is main", () => {
    const s = shift([], { coTreasurers: [{ memberId: "b", until: null }] });
    expect(isMainTreasurer(s, "a")).toBe(true);
    expect(isMainTreasurer(s, "b")).toBe(false);
  });
  it("a removed crew member loses co-treasurer powers", () => {
    const s = shift([], { coTreasurers: [{ memberId: "z", until: null }] });
    expect(canRunBooks(s, "z", "2026-12-15")).toBe(false);
  });
});

describe("several receipts and fill-ins", () => {
  it("pays each shopper back for their own receipt", () => {
    const m = meal({ total: 3000, payer: "a", receipts: [
      { id: "r1", by: "a", amount: 2000, receipt: null },
      { id: "r2", by: "b", amount: 1000, receipt: null },
    ] });
    const net = netBalances(shift([m]));
    expect(net.get("a")).toBe(1000);
    expect(net.get("b")).toBe(0);
    expect(net.get("c")).toBe(-1000);
  });
  it("non-crew pay the shopper the same day, outside the tab", () => {
    const m = meal({ total: 4000, eaters: ["a", "b", "c", "guest_x"] });
    const s = shift([m], { guests: [{ id: "guest_x", name: "X", role: "Cover" }] });
    const net = netBalances(s);
    expect(net.has("guest_x")).toBe(false);
    expect(net.get("a")).toBe(2000);
    expect(guestDues(s)).toEqual([{ mealId: m.id, date: m.date, from: "guest_x", to: "a", amount: 1000 }]);
    const paid = { ...s, settlements: [{ id: "p", date: m.date, from: "guest_x", to: "a", amount: 1000, mealId: m.id }] };
    expect(guestDues(paid)).toEqual([]);
    expect(netBalances(paid).get("a")).toBe(2000);
  });
  it("non-crew money cuts what the kitty pays back", () => {
    const s = shift([meal({ total: 4000, payer: "a", kittyReimbursed: true, eaters: ["a", "b", "c", "guest_x"] })]);
    expect(kittySummary(s).mealsOut).toBe(3000);
    expect(guestDues(s)[0]).toMatchObject({ from: "guest_x", to: "a", amount: 1000 });
  });
  it("pay-the-cook mode lists what each eater owes for one meal", () => {
    const m = meal({ total: 3000, payer: "a" });
    const s = shift([m], { settleMode: "cook" });
    expect(mealTransfers(s, m)).toEqual([{ from: "b", to: "a", amount: 1000 }, { from: "c", to: "a", amount: 1000 }]);
    const paid = { ...s, settlements: [{ id: "p", date: m.date, from: "b", to: "a", amount: 1000, mealId: m.id }] };
    expect(mealTransfers(paid, m)).toEqual([{ from: "c", to: "a", amount: 1000 }]);
  });
});

describe("this shift", () => {
  const base = () => shift([], { plan: [["lunch", "dinner"], ["dinner"]], rotation: ["a", "b", "c"] });
  it("plans the shift's meals in order", () => {
    const t = startTour(base(), "2026-12-12", "t");
    expect(t.meals.map((m) => [m.day, m.kind])).toEqual([[0, "lunch"], [0, "dinner"], [1, "dinner"]]);
  });
  it("everyone working that day eats unless unticked, covers included", () => {
    const s = base();
    const t = startTour(s, "2026-12-12", "t");
    t.days[0] = { here: ["a", "b"], covers: [{ id: "g", forId: "c" }] };
    expect(mealEaters(s, t, t.meals[0])).toEqual(["a", "b", "g"]);
    expect(mealEaters(s, t, { ...t.meals[0], notEating: ["b"] })).toEqual(["a", "g"]);
    expect(mealEaters(s, t, { ...t.meals[0], guests: ["v"] })).toEqual(["a", "b", "g", "v"]);
  });
  it("quick add only offers the missing meals and keeps them in order", () => {
    const t = startTour(base(), "2026-12-12", "t");
    expect(missingMeals(t, 0)).toEqual(["breakfast"]);
    expect(missingMeals(t, 1)).toEqual(["breakfast", "lunch"]);
    const t2 = addMeal(t, 0, "breakfast", "x");
    expect(t2.meals.map((m) => [m.day, m.kind])).toEqual([[0, "breakfast"], [0, "lunch"], [0, "dinner"], [1, "dinner"]]);
    expect(addMeal(t2, 0, "lunch", "y")).toBe(t2);
    expect(canRemoveMeal(t.meals[0])).toBe(true);
    expect(canRemoveMeal({ ...t.meals[0], receipts: [{ id: "r", by: "a", amount: 100 } as never] })).toBe(false);
  });
  it("the cook stays on top until the shift is done, then moves to the bottom", () => {
    const s0 = base();
    const t = startTour(s0, "2026-12-12", "t");
    t.cooks = ["b", null];
    let s: Shift = { ...s0, tour: t };
    expect(rotationView(s)).toEqual(["b", "a", "c"]);
    // One meal logged: nothing moves yet.
    const log = (sh: Shift, i: number, cook: string | null, vendored = false): Shift => ({
      ...sh,
      meals: [meal({ id: `m${i}`, cook, vendored }), ...sh.meals],
      tour: { ...sh.tour!, meals: sh.tour!.meals.map((m, j) => (j === i ? { ...m, status: "done" as const, mealId: `m${i}` } : m)) },
    });
    s = settleRotation(log(s, 0, "b"));
    expect(s.rotation).toEqual(["a", "b", "c"]);
    expect(rotationView(s)).toEqual(["b", "a", "c"]);
    s = settleRotation(log(log(s, 1, "b"), 2, "b"));
    expect(s.rotation).toEqual(["a", "c", "b"]);
    expect(rotationView(s)).toEqual(["a", "c", "b"]);
    expect(settleRotation(s)).toBe(s);
  });
  it("an all-vendored shift leaves the rotation alone", () => {
    const s0 = base();
    const t = startTour(s0, "2026-12-12", "t");
    const s = settleRotation({ ...s0, tour: { ...t, meals: t.meals.map((m) => ({ ...m, status: "skipped" as const })) } });
    expect(s.rotation).toEqual(["a", "b", "c"]);
  });
  it("one cook for the whole shift, from the rotation", () => {
    const s = base();
    const t = startTour(s, "2026-12-12", "t");
    expect([...resolveCooks(s, t).values()]).toEqual(["a", "a", "a"]);
  });
  it("a regular who is off stays on top; their cover is never asked", () => {
    const s = base();
    const t = startTour(s, "2026-12-12", "t");
    t.days[0] = { here: ["b", "c"], covers: [{ id: "g", forId: "a" }] };
    expect(shiftCook(s, t)).toBe("b");
  });
  it("someone else can take one meal without changing the shift's cook", () => {
    const s = base();
    const t = startTour(s, "2026-12-12", "t");
    t.meals[1].cook = "c";
    expect([...resolveCooks(s, t).values()]).toEqual(["a", "c", "a"]);
  });
  it("only a confirmed cook can add the menu and receipts", () => {
    const s = base();
    const t = startTour(s, "2026-12-12", "t");
    expect(isConfirmedCook(s, t, t.meals[0].id, "a")).toBe(false);
    expect(isConfirmedCook(s, { ...t, cookConfirmed: true }, t.meals[0].id, "a")).toBe(true);
  });
});

describe("set amount for the shift", () => {
  const charge = (memberId: string, amount: number, to: string | null) => ({ id: "c_" + memberId, tourId: "t", day: 0, date: "2026-12-01", memberId, amount, to });
  it("regulars owe the kitty; the kitty pays the shopper; under budget stays in the kitty", () => {
    const s = shift([meal({ total: 6000, payer: "a", kittyReimbursed: true, setAmount: true })], {
      costMode: "set", charges: [charge("a", 2500, "kitty"), charge("b", 2500, "kitty"), charge("c", 2500, "kitty")],
    });
    const net = netBalances(s);
    expect(net.get("b")).toBe(-2500);
    expect(net.get("kitty")).toBe(7500);
    // Everyone pays in, then the kitty is 7500 - 6000 = 1500 better off.
    const paid = { ...s, settlements: ["a", "b", "c"].map((id) => ({ id: "p" + id, date: "2026-12-01", from: id, to: "kitty", amount: 2500 })) };
    expect(kittySummary(paid).balance).toBe(10000 + 7500 - 6000);
  });
  it("over budget: the kitty eats the overage", () => {
    const s = shift([meal({ total: 9000, payer: "a", kittyReimbursed: true, setAmount: true })], {
      costMode: "set", charges: [charge("a", 2500, "kitty"), charge("b", 2500, "kitty"), charge("c", 2500, "kitty")],
    });
    const paid = { ...s, settlements: ["a", "b", "c"].map((id) => ({ id: "p" + id, date: "2026-12-01", from: id, to: "kitty", amount: 2500 })) };
    expect(kittySummary(paid).balance).toBe(10000 - 1500);
    expect(netBalances(paid).get("a")).toBe(0);
  });
  it("a cover pays the day's shopper at the cover rate; the shopper passes it to the kitty", () => {
    const s = shift([meal({ total: 6000, payer: "a", kittyReimbursed: true, setAmount: true })], {
      costMode: "set", charges: [charge("g", 1500, "a")],
    });
    expect(guestDues(s)).toEqual([{ mealId: "c_g", date: "2026-12-01", from: "g", to: "a", amount: 1500 }]);
    // Until the cover pays, the shopper has nothing to pass on.
    expect(netBalances(s).get("a")).toBe(0);
    const paid = { ...s, settlements: [{ id: "p", date: "2026-12-01", from: "g", to: "a", amount: 1500, mealId: "c_g" }] };
    expect(netBalances(paid).get("a")).toBe(-1500);
    expect(netBalances(paid).get("kitty")).toBe(1500);
  });
  it("someone here one day of a 48 pays half", () => {
    expect(perDay(5000, 2)).toBe(2500);
  });
});

describe("set amount charges from roll call", () => {
  const setup = (partShift: "by-day" | "full") => {
    const s = shift([], { costMode: "set", setPrice: 5000, coverPrice: 6000, partShift, plan: [["dinner"], ["dinner"]] });
    const t = startTour(s, "2026-12-12", "t");
    t.days[0] = { here: ["a", "b"], covers: [{ id: "g", forId: "c" }] };
    t.days[1] = { here: ["a", "b", "c"], covers: [] };
    let n = 0;
    const day0 = chargesForDay(s, t, 0, () => "c" + n++);
    const day1 = chargesForDay({ ...s, charges: day0 }, t, 1, () => "c" + n++);
    return [...day0, ...day1];
  };
  it("by days worked: half a 48 each day, covers at their own rate", () => {
    const c = setup("by-day");
    expect(c.filter((x) => x.memberId === "a").map((x) => x.amount)).toEqual([2500, 2500]);
    expect(c.filter((x) => x.memberId === "c").map((x) => x.amount)).toEqual([2500]);
    expect(c.find((x) => x.memberId === "g")).toMatchObject({ amount: 3000, to: "kitty" });
  });
  it("full amount: once per shift, whatever days they work", () => {
    const c = setup("full");
    expect(c.filter((x) => x.memberId === "a").map((x) => x.amount)).toEqual([5000]);
    expect(c.filter((x) => x.memberId === "c").map((x) => x.amount)).toEqual([5000]);
  });
});

describe("per-day cooks and reordering", () => {
  it("day 2 is the same cook unless the treasurer picks someone", () => {
    const s = shift([], { plan: [["dinner"], ["dinner"]] });
    const t = startTour(s, "2026-12-12", "t");
    expect(shiftCook(s, t, 1)).toBe("a");
    t.cooks[1] = "b";
    expect([...resolveCooks(s, t).values()]).toEqual(["a", "b"]);
  });
  it("drag and drop moves one person and keeps everyone else in order", () => {
    expect(moveTo(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveTo(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
  });
});

describe("old saves", () => {
  it("a save from an earlier build is repaired instead of crashing", async () => {
    const { repair } = await import("./store");
    const { demoData } = await import("./seed");
    const d = demoData("2026-12-13");
    const s = d.shifts[0] as unknown as Record<string, unknown>;
    const t = s.tour as Record<string, unknown>;
    delete t.cooks; t.cook = "mike"; t.rotated = false;
    delete s.charges; delete s.favorites;
    const fixed = repair(d);
    expect(fixed.shifts[0].tour!.cooks[0]).toBe("mike");
    expect(fixed.shifts[0].tour!.rotated).toEqual([]);
    expect(fixed.shifts[0].charges).toEqual([]);
  });
});

describe("shift calendar", () => {
  it("green when paid, yellow while someone owes, payments clear the oldest shift first", () => {
    const m1 = meal({ id: "m1", date: "2026-12-01", total: 3000, payer: "a", eaters: ["a", "b", "c"] });
    const m2 = meal({ id: "m2", date: "2026-12-04", total: 3000, payer: "a", eaters: ["a", "b", "c"] });
    // b paid for the first shift only.
    const s = shift([m2, m1], { settlements: [{ id: "p", date: "2026-12-02", from: "b", to: "a", amount: 1000 }] });
    const checks = checkShifts(s);
    expect(checks.get("day:2026-12-01")!.owing).toEqual([{ id: "c", amount: 1000 }]);
    expect(checks.get("day:2026-12-04")!.owing.map((o) => o.id).sort()).toEqual(["b", "c"]);
    const paid = { ...s, settlements: [...s.settlements, { id: "q", date: "2026-12-05", from: "b", to: "a", amount: 1000 }, { id: "r", date: "2026-12-05", from: "c", to: "a", amount: 2000 }] };
    expect([...checkShifts(paid).values()].map((c) => c.status)).toEqual(["green", "green"]);
  });
  it("red when a past shift has more than one thing to fix", () => {
    const m = meal({ id: "m1", date: "2026-12-01", tourId: "t", payer: "kitty" });
    const t = { ...startTour(shift([]), "2026-12-01", "t") };
    t.meals = [{ ...t.meals[0], status: "done" as const, mealId: "m1" }, { id: "x", day: 0, kind: "lunch" as const, cook: null, receipts: [], status: "open" as const }];
    const c = checkShifts(shift([m], { pastTours: [t] })).get("t")!;
    expect(c.problems).toEqual(["1 meal never closed out", "1 meal with no receipt"]);
    expect(c.status).toBe("red");
  });
  it("changing this shift's dates moves its logged meals too", () => {
    const t = startTour(shift([]), "2026-12-12", "t");
    const s = shift([meal({ id: "m", date: "2026-12-12", tourId: "t" }), meal({ id: "o", date: "2026-12-01" })], { tour: t });
    const moved = moveShiftDates(s, "2026-12-11");
    expect(moved.tour!.start).toBe("2026-12-11");
    expect(moved.meals.map((m) => m.date)).toEqual(["2026-12-11", "2026-12-01"]);
  });
});

describe("receipts for several meals", () => {
  it("splits by plates, pennies add up", () => {
    expect(splitByWeight(1000, [3, 3, 3])).toEqual([334, 333, 333]);
    expect(splitByWeight(9000, [8, 1])).toEqual([8000, 1000]);
    expect(splitByWeight(100, [0, 0])).toEqual([50, 50]);
  });
  it("one receipt for all meals is shared by how many eat each, and follows changes", () => {
    const base = shift([], { plan: [["lunch", "dinner"]] });
    const t = startTour(base, "2026-12-12", "t");
    t.meals[0].notEating = ["c"]; // 2 at lunch, 3 at dinner
    let s = addReceiptTo({ ...base, tour: t }, t.meals.map((m) => m.id), { id: "r", by: "a", amount: 5000, receipt: null });
    expect(s.tour!.meals.map((m) => m.receipts[0].amount)).toEqual([2000, 3000]);
    expect(s.tour!.meals[0].receipts[0]).toMatchObject({ group: "r", full: 5000 });
    // c joins lunch after all: now 3 and 3.
    s = resplitReceipts({ ...s, tour: { ...s.tour!, meals: s.tour!.meals.map((m, i) => (i === 0 ? { ...m, notEating: [] } : m)) } });
    expect(s.tour!.meals.map((m) => m.receipts[0].amount)).toEqual([2500, 2500]);
    // Once lunch is closed out it keeps its part; only open meals move.
    s = { ...s, tour: { ...s.tour!, meals: s.tour!.meals.map((m, i) => (i === 0 ? { ...m, status: "done" as const } : { ...m, notEating: ["c"] })) } };
    expect(resplitReceipts(s).tour!.meals.map((m) => m.receipts[0].amount)).toEqual([2500, 2500]);
  });
  it("one meal picked keeps the whole receipt on it", () => {
    const base = shift([], { plan: [["lunch", "dinner"]] });
    const t = startTour(base, "2026-12-12", "t");
    const s = addReceiptTo({ ...base, tour: t }, [t.meals[1].id], { id: "r", by: "a", amount: 4200, receipt: null });
    expect(s.tour!.meals.map((m) => m.receipts.length)).toEqual([0, 1]);
    expect(s.tour!.meals[1].receipts[0]).toEqual({ id: "r", by: "a", amount: 4200, receipt: null });
  });
});

describe("balance tab", () => {
  it("what each person owes for this shift, including receipts not closed out, and the treasurer's change", () => {
    const base = shift([], { plan: [["dinner"]] });
    const t = startTour(base, "2026-12-12", "t");
    let s = addReceiptTo({ ...base, tour: t }, [t.meals[0].id], { id: "r", by: "a", amount: 3000, receipt: null });
    expect([...shiftOwed(s)]).toEqual([["a", -2000], ["b", 1000], ["c", 1000]]);
    s = setOwed(s, "b", 500, "adj", "2026-12-12");
    expect(shiftOwed(s).get("b")).toBe(500);
    expect(s.tour!.totalsConfirmed).toBe(false);
    // The 5.00 taken off b is covered by the kitty in the running balances.
    expect(netBalances({ ...s, adjustments: s.adjustments }).get("kitty")).toBe(-500);
  });
});

describe("pennies across a shift", () => {
  it("one receipt over several meals leaves everyone within a cent", () => {
    const base = shift([], { plan: [["lunch", "dinner"], ["breakfast", "lunch", "dinner"]] });
    const t = startTour(base, "2026-12-12", "t");
    const s = addReceiptTo({ ...base, tour: t }, t.meals.map((m) => m.id), { id: "r", by: "a", amount: 14701, receipt: null });
    const owed = [...shiftOwed(s)].filter(([id]) => id !== "a").map(([, v]) => v);
    expect(Math.max(...owed) - Math.min(...owed)).toBeLessThanOrEqual(1);
  });
});

describe("marking paid: to the cook or to the kitty", () => {
  it("reimbursement drops when crew pay the cook; the kitty moves only for kitty payments", () => {
    const base = shift([], { plan: [["dinner"]] });
    const t = startTour(base, "2026-12-12", "t");
    let s = addReceiptTo({ ...base, tour: t }, [t.meals[0].id], { id: "r", by: "a", amount: 3000, receipt: null });
    const kitty0 = kittySummary(s).balance;
    const pay = (sh: Shift, from: string, to: string, amount: number): Shift =>
      ({ ...sh, settlements: [...sh.settlements, { id: from + to, date: "2026-12-12", from, to, amount, tourId: "t" }] });
    s = pay(s, "b", "a", 1000); // b pays the cook
    expect(shiftOwed(s).get("a")).toBe(-1000);
    expect(kittySummary(s).balance).toBe(kitty0);
    s = pay(s, "c", "kitty", 1000); // c pays the kitty
    expect(shiftOwed(s).get("a")).toBe(-1000);
    expect(kittySummary(s).balance).toBe(kitty0 + 1000);
    s = pay(s, "kitty", "a", 1000); // the kitty pays the cook back what's left
    expect([...shiftOwed(s).values()]).toEqual([0, 0, 0]);
    expect(kittySummary(s).balance).toBe(kitty0);
  });
});

describe("running totals: regulars who don't pay every shift", () => {
  const pay = (sh: Shift, from: string, to: string, amount: number, tourId: string, date = "2026-12-13"): Shift =>
    ({ ...sh, settlements: [...sh.settlements, { id: from + to + tourId + amount, date, from, to, amount, tourId }] });
  // Two shifts. a buys 30.00 each time, a/b/c eat.
  function twoShifts(payB: boolean): Shift {
    const base = shift([], { plan: [["dinner"]] });
    let s: Shift = { ...base, tour: startTour(base, "2026-12-07", "t1") };
    s = addReceiptTo(s, [s.tour!.meals[0].id], { id: "r1", by: "a", amount: 3000, receipt: null });
    s = { ...s, meals: [{ ...meal({ id: "m1", date: "2026-12-07", tourId: "t1", receipts: s.tour!.meals[0].receipts }) }], tour: { ...s.tour!, meals: s.tour!.meals.map((m) => ({ ...m, status: "done" as const, mealId: "m1" })) } };
    s = pay(s, "c", "kitty", 1000, "t1", "2026-12-08");
    if (payB) s = pay(s, "b", "kitty", 1000, "t1", "2026-12-08");
    s = pay(s, "kitty", "a", 2000, "t1", "2026-12-08");
    s = nextShift(s, "2026-12-13", "t2");
    return addReceiptTo(s, [s.tour!.meals[0].id], { id: "r2", by: "a", amount: 3000, receipt: null });
  }
  it("what b didn't pay last shift carries into this one", () => {
    const s = twoShifts(false);
    expect(priorOwed(s).get("b")).toBe(1000);
    expect(shiftOwed(s).get("b")).toBe(1000);
    expect(totalOwed(s).get("b")).toBe(2000);
    expect(totalOwed(s).get("c")).toBe(1000);
    expect(priorOwed(s).get("a")).toBe(0);
  });
  it("someone who paid every shift carries nothing", () => {
    const s = twoShifts(true);
    expect(priorOwed(s).get("b")).toBe(0);
    expect(totalOwed(s).get("b")).toBe(1000);
  });
  it("paying the whole running total this shift clears it, without making them owed money", () => {
    let s = twoShifts(false);
    s = pay(s, "b", "kitty", 2000, "t2");
    expect(totalOwed(s).get("b")).toBe(0);
    expect(shiftOwed(s).get("b")).toBe(-1000); // this shift alone looks overpaid; the total is what counts
  });
  it("totals match the all-time balances once meals are closed out", () => {
    const s = twoShifts(false);
    const closed: Shift = { ...s, meals: [...s.meals, meal({ id: "m2", date: "2026-12-13", tourId: "t2", receipts: s.tour!.meals[0].receipts })], tour: { ...s.tour!, meals: s.tour!.meals.map((m) => ({ ...m, status: "done" as const, mealId: "m2" })) } };
    const net = netBalances(closed);
    for (const id of ["a", "b", "c"]) expect(totalOwed(closed).get(id)).toBe(-(net.get(id) ?? 0));
  });
  it("the treasurer types this shift's amount; earlier shifts stay as they were", () => {
    const s = setOwed(twoShifts(false), "b", 1500, "adj", "2026-12-13");
    expect(shiftOwed(s).get("b")).toBe(1500);
    expect(priorOwed(s).get("b")).toBe(1000);
  });
  it("paying an earlier shift on the month tab lowers only what's carried", () => {
    let s = twoShifts(false);
    s = pay(s, "b", "kitty", 1000, "tab:2026-12");
    expect(priorOwed(s).get("b")).toBe(0);
    expect(shiftOwed(s).get("b")).toBe(1000);
  });
});

describe("people not on this shift", () => {
  it("their unpaid shares are grouped by who they pay, oldest first", () => {
    const s = shift([
      meal({ id: "x1", date: "2026-12-01", eaters: ["a", "b", "g1"] }),
      meal({ id: "x2", date: "2026-12-07", eaters: ["a", "b", "g1", "g2"], total: 4000 }),
    ], { guests: [{ id: "g1", name: "G1", role: "Overtime" }, { id: "g2", name: "G2", role: "Trade" }] });
    const tabs = coverTabs(s);
    expect(tabs.map((t) => [t.from, t.to, t.amount, t.since])).toEqual([["g1", "a", 2000, "2026-12-01"], ["g2", "a", 1000, "2026-12-07"]]);
  });
});

describe("the month-long demo", () => {
  const d = demoData("2026-12-13").shifts[0];
  it("has five past 48s with covers every day", () => {
    const month = (d.pastTours ?? []).filter((t) => t.id.startsWith("seed_tour_m"));
    expect(month).toHaveLength(5);
    for (const t of month) for (const day of t.days) expect(day.covers.length).toBeGreaterThanOrEqual(1);
  });
  it("regulars who never paid carry the most; two covers still owe", () => {
    const tot = totalOwed(d);
    expect(tot.get("ray")!).toBeGreaterThan(5000);
    expect(tot.get("chris")!).toBeGreaterThan(5000);
    expect(tot.get("mike")).toBe(0);
    expect(new Set(coverTabs(d).map((t) => t.from)).size).toBe(2);
  });
  it("adds up: what regulars owe, minus what they're owed, is what the kitty is out", () => {
    const tot = [...totalOwed(d).values()].reduce((a, b) => a + b, 0);
    expect(tot).toBe(netBalances(d).get("kitty") ?? 0);
  });
});

describe("set amount a shift (James: $50 a shift, overtime $20 for two meals)", () => {
  const d = demoData("2026-12-13", "set").shifts[0];
  it("has 11 regulars at $50 a shift, $25 a day", () => {
    expect(d.members).toHaveLength(11);
    const day = d.charges.filter((c) => c.tourId === "seed_tour_m1" && c.day === 0 && d.members.some((m) => m.id === c.memberId));
    expect(new Set(day.map((c) => c.amount))).toEqual(new Set([2500]));
  });
  it("overtime pays $10 a meal: $20 on a two-meal day, $30 on a three-meal day", () => {
    const cov = d.charges.filter((c) => c.tourId === "seed_tour_m5" && !d.members.some((m) => m.id === c.memberId));
    expect(cov.filter((c) => c.day === 0).every((c) => c.amount === 2000)).toBe(true);
    expect(cov.filter((c) => c.day === 1).every((c) => c.amount === 3000)).toBe(true);
  });
  it("a cover sitting out a meal pays for one less", () => {
    const base = shift([], { costMode: "set", coverPrice: 2000, coverMeals: 2, plan: [["lunch", "dinner"]] , guests: [{ id: "g", name: "G", role: "" }] });
    const t = startTour(base, "2026-12-13", "t");
    t.days[0] = { here: ["a", "b", "c"], covers: [{ id: "g", forId: "a" }] };
    t.meals[0] = { ...t.meals[0], notEating: ["g"] };
    const c = chargesForDay({ ...base, tour: t }, t, 0, () => "x").find((x) => x.memberId === "g");
    expect(c?.amount).toBe(1000);
  });
  it("adds up like the split demo: what everyone owes is what the kitty is owed", () => {
    expect([...totalOwed(d).values()].reduce((a, b) => a + b, 0)).toBe(netBalances(d).get("kitty") ?? 0);
  });
});

describe("a cover owes their own money (James, 2026-12-13)", () => {
  it("nothing a cover owes lands on the regular they cover for, or on the cook", () => {
    const base = shift([], { costMode: "set", setPrice: 5000, coverPrice: 2000, coverMeals: 2, plan: [["lunch", "dinner"], ["lunch", "dinner"]], guests: [{ id: "g", name: "G", role: "" }] });
    const t = startTour(base, "2026-12-13", "t");
    t.days = [{ here: ["a", "b"], covers: [{ id: "g", forId: "c" }] }, { here: ["a", "b", "c"], covers: [] }];
    let n = 0;
    const charges = [0, 1].flatMap((d) => chargesForDay({ ...base, tour: t }, t, d, () => "ch" + n++));
    const s: Shift = { ...base, tour: t, charges };
    const g = charges.find((c) => c.memberId === "g")!;
    expect(g).toMatchObject({ amount: 2000, to: "kitty" });
    // c was off day 1, covered by g: c pays only for the day they worked.
    expect(shiftOwed(s).get("c")).toBe(2500);
    expect(shiftOwed(s).get("a")).toBe(5000);
    expect(coverTabs(s).map((x) => [x.from, x.to, x.amount])).toEqual([["g", "kitty", 2000]]);
    // Once g pays, nobody's balance moves but the kitty's.
    const paid: Shift = { ...s, settlements: [{ id: "p", date: "2026-12-13", from: "g", to: "kitty", amount: 2000, mealId: g.id }] };
    expect([...shiftOwed(paid)]).toEqual([...shiftOwed(s)]);
    expect(coverTabs(paid)).toEqual([]);
  });
});
