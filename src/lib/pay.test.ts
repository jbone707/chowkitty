import { describe, expect, it } from "vitest";
import { answerClaim, appsFor, canAnswer, claimPayment, cleanHandle, handleProblem, myPayments, payLink, paymentCheck, setHandles, waitingOnMe } from "./pay";
import { netBalances } from "./ledger";
import type { Meal, Shift } from "./types";

function shift(meals: Meal[], extra: Partial<Shift> = {}): Shift {
  return {
    id: "s", station: "Station 1", name: "A Shift", treasurerId: "a", coTreasurers: [],
    funding: "dues", monthlyDues: 2000, settleMode: "tab", costMode: "split", setPrice: 2500, coverPrice: 3000, partShift: "by-day", charges: [], tabEvery: "shift", plan: [["dinner"]], tour: null, crewSeesKitty: false, roundUp: false, openingBalance: 10000, guests: [], favorites: [],
    members: ["a", "b", "c", "d"].map((id) => ({ id, name: id.toUpperCase(), role: "" })),
    rotation: ["a", "b", "c", "d"], meals, settlements: [], contributions: [],
    ...extra,
  };
}

const meal = (p: Partial<Meal>): Meal => ({
  id: "m" + Math.random(), date: "2026-12-01", title: "Chili", total: 4000, payer: "b",
  cook: "b", eaters: ["a", "b", "c", "d"], kittyReimbursed: false, receipt: null, ...p,
});

describe("handles and links", () => {
  it("cleans what people paste", () => {
    expect(cleanHandle("venmo", " @Mike-R ")).toBe("Mike-R");
    expect(cleanHandle("venmo", "https://venmo.com/u/Mike-R")).toBe("Mike-R");
    expect(cleanHandle("cashapp", "$mikeR")).toBe("mikeR");
    expect(cleanHandle("paypal", "paypal.me/mike/10")).toBe("mike");
    expect(cleanHandle("zelle", " 555-123-4567 ")).toBe("555-123-4567");
  });
  it("flags usernames that can't work", () => {
    expect(handleProblem("venmo", "Mike R!")).not.toBeNull();
    expect(handleProblem("venmo", "Mike-R")).toBeNull();
    expect(handleProblem("zelle", "555")).not.toBeNull();
    expect(handleProblem("zelle", "mike@example.com")).toBeNull();
  });
  it("fills in the amount and note", () => {
    expect(payLink("venmo", "Mike-R", 4250, "Chowkitty meals")).toBe("https://venmo.com/?txn=pay&recipients=Mike-R&amount=42.50&note=Chowkitty%20meals");
    expect(payLink("cashapp", "mikeR", 1000, "x")).toBe("https://cash.app/$mikeR/10.00");
    expect(payLink("paypal", "mike", 1999, "x")).toBe("https://www.paypal.me/mike/19.99USD");
    expect(payLink("zelle", "555-123-4567", 1000, "x")).toBeNull();
    expect(payLink("venmo", "Mike-R", 0, "x")).toBeNull();
  });
  it("puts the favorite app first", () => {
    expect(appsFor({ venmo: "a", zelle: "b", prefer: "zelle" })).toEqual(["zelle", "venmo"]);
    expect(appsFor({ venmo: "a", prefer: "cashapp" })).toEqual(["venmo"]);
    expect(appsFor(undefined)).toEqual([]);
  });
  it("saves only what was typed, and a favorite that exists", () => {
    const s = setHandles(shift([]), "b", { venmo: "@bee", cashapp: " ", prefer: "cashapp" });
    expect(s.members.find((m) => m.id === "b")!.pay).toEqual({ venmo: "bee" });
    expect(setHandles(s, "b", {}).members.find((m) => m.id === "b")!.pay).toBeUndefined();
  });
});

describe("myPayments: one payment per person", () => {
  it("pays the kitty by default", () => {
    const s = shift([meal({})]);
    expect(myPayments(s, "c")).toEqual([{ to: "kitty", amount: 1000 }]);
    expect(myPayments(s, "b")).toEqual([]);
  });
  it("pays whoever is owed when the shift pays shoppers directly, netted", () => {
    // B bought $40 for four, C bought $20 for four: A owes 15, D owes 15, B is owed 30, C is owed 5... nets to few payments.
    const s = shift([meal({}), meal({ payer: "c", cook: "c", total: 2000 })], { payThrough: "shopper" });
    const net = netBalances(s);
    const all = ["a", "b", "c", "d"].flatMap((id) => myPayments(s, id).map((p) => ({ from: id, ...p })));
    expect(all.length).toBeLessThanOrEqual(3);
    for (const p of all) expect(net.get(p.from)! < 0).toBe(true);
    expect(all.reduce((x, p) => x + p.amount, 0)).toBe(-[...net.values()].filter((v) => v < 0).reduce((x, v) => x + v, 0));
  });
  it("waits for the treasurer to confirm totals", () => {
    const tour = { id: "t", start: "2026-12-01", cooks: [], cookConfirmed: true, days: [], meals: [], totalsConfirmed: false };
    expect(myPayments(shift([meal({})], { tour }), "c")).toEqual([]);
    expect(myPayments(shift([meal({})], { tour: { ...tour, totalsConfirmed: true } }), "c")).toEqual([{ to: "kitty", amount: 1000 }]);
  });
});

describe("I paid", () => {
  const base = shift([meal({})], { payThrough: "shopper" });
  const claimed = claimPayment(base, { id: "p1", from: "c", to: "b", amount: 1000, app: "venmo" }, "2026-12-02", "2026-12-02T18:00:00Z");
  it("counts right away", () => {
    expect(netBalances(claimed).get("c")).toBe(0);
    expect(myPayments(claimed, "c")).toEqual([]);
  });
  it("asks the person paid, or the treasurer for the kitty", () => {
    expect(waitingOnMe(claimed, "b", "2026-12-02").map((s) => s.id)).toEqual(["p1"]);
    expect(waitingOnMe(claimed, "a", "2026-12-02")).toEqual([]);
    const toKitty = claimPayment(base, { id: "p2", from: "d", to: "kitty", amount: 1000 }, "2026-12-02", "x");
    expect(canAnswer(toKitty, toKitty.settlements[0], "a", "2026-12-02")).toBe(true);
    expect(canAnswer(toKitty, toKitty.settlements[0], "b", "2026-12-02")).toBe(false);
  });
  it("Got it confirms; Didn't get it puts the debt back and keeps a dispute", () => {
    const ok = answerClaim(claimed, "p1", true, "2026-12-02", "now", "d1");
    expect(ok.settlements[0].claim?.confirmed).toBe(true);
    expect(waitingOnMe(ok, "b", "2026-12-02")).toEqual([]);
    const no = answerClaim(claimed, "p1", false, "2026-12-02", "now", "d1");
    expect(no.settlements).toEqual([]);
    expect(no.disputes).toEqual([{ id: "d1", date: "2026-12-02", from: "c", to: "b", amount: 1000 }]);
    expect(netBalances(no).get("c")).toBe(-1000);
  });
});

describe("month-end check", () => {
  it("sorts everyone into confirmed, said they paid, disputed and never paid", () => {
    let s = shift([meal({})]);
    s = claimPayment(s, { id: "p1", from: "a", to: "kitty", amount: 1000 }, "2026-12-03", "x");
    s = claimPayment(s, { id: "p2", from: "c", to: "kitty", amount: 1000 }, "2026-12-03", "x");
    s = answerClaim(s, "p1", true, "2026-12-03", "x", "d0");
    s = { ...s, settlements: [...s.settlements, { id: "p3", date: "2026-11-30", from: "d", to: "kitty", amount: 500 }] };
    s = claimPayment(s, { id: "p4", from: "d", to: "kitty", amount: 500 }, "2026-12-04", "x");
    s = answerClaim(s, "p4", false, "2026-12-04", "x", "d1");
    const c = paymentCheck(s, "2026-12", "2026-12-05");
    expect(c.confirmed.map((r) => r.id)).toEqual(["p1"]);
    expect(c.unconfirmed.map((r) => r.id)).toEqual(["p2"]);
    expect(c.disputed.map((r) => r.id)).toEqual(["d1"]);
    expect(c.never.map((r) => [r.from, r.amount])).toEqual([["d", 500]]);
  });
});
