import { describe, expect, it } from "vitest";
import { normalizeReceipt } from "./receiptNormalize";

describe("normalizeReceipt", () => {
  it("cleans names, drops bad rows, keeps the printed total", () => {
    const r = normalizeReceipt({
      store: "**WinCo Foods**  #112",
      date: "2026-12-12",
      items: [{ name: "Tri-tip — 2 pk", amount_cents: 5418.4 }, { name: "", amount_cents: 100 }, { name: "Coupon", amount_cents: -200 }],
      total_cents: 5850,
    });
    expect(r).toEqual({ store: "WinCo Foods #112", date: "2026-12-12", items: [{ name: "Tri-tip - 2 pk", amount: 5418 }], total: 5850 });
  });
  it("falls back to the item sum, and rejects a bad date", () => {
    const r = normalizeReceipt({ store: "", date: "12/12/26", items: [{ name: "Milk", amount_cents: 399 }], total_cents: 0 });
    expect(r?.total).toBe(399);
    expect(r?.date).toBeNull();
  });
  it("returns null when nothing was read", () => {
    expect(normalizeReceipt({ store: "", date: null, items: [], total_cents: 0 })).toBeNull();
  });
});
