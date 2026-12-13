import { describe, expect, it } from "vitest";
import { buildPush } from "./push-message";

const doc = {
  station: "Station 7", name: "C Shift", treasurerId: "t",
  coTreasurers: [{ memberId: "co", until: "2026-12-01" }],
  members: [{ id: "t", name: "Tess A." }, { id: "c", name: "Cal B." }, { id: "co", name: "Cora D." }],
  guests: [{ id: "g", name: "Gus H." }],
  settlements: [
    { id: "s1", from: "c", to: "kitty", amount: 2500, claim: {} },
    { id: "s2", from: "c", to: "co", amount: 500, claim: { confirmed: true } },
    { id: "s3", from: "c", to: "t", amount: 500 },
  ],
};

describe("buildPush", () => {
  it("a claim goes to whoever got paid, with the amount from the books", () => {
    const p = buildPush(doc, "c", { kind: "claim", settlementId: "s1" }, "2026-12-13");
    expect(p).toMatchObject({ to: ["t"], message: { body: "Cal says they paid the kitty $25.00. Tap to say Got it.", url: "/#pay" } });
  });
  it("only the payer can announce their own unconfirmed claim", () => {
    expect(buildPush(doc, "t", { kind: "claim", settlementId: "s1" }, "2026-12-13")).toHaveProperty("refused");
    expect(buildPush(doc, "c", { kind: "claim", settlementId: "s2" }, "2026-12-13")).toHaveProperty("refused");
    expect(buildPush(doc, "c", { kind: "claim", settlementId: "s3" }, "2026-12-13")).toHaveProperty("refused");
  });
  it("only the treasurer (or an active co-treasurer) sends reminders", () => {
    expect(buildPush(doc, "c", { kind: "nudge", memberIds: ["t"] }, "2026-12-13")).toHaveProperty("refused");
    expect(buildPush(doc, "co", { kind: "nudge", memberIds: ["c"] }, "2026-12-13")).toHaveProperty("refused");
    expect(buildPush(doc, "co", { kind: "nudge", memberIds: ["c"] }, "2026-11-30")).toMatchObject({ to: ["c"] });
  });
  it("anyone on the shift can send a test, only to their own phones", () => {
    expect(buildPush(doc, "c", { kind: "test", memberIds: ["t"] }, "2026-12-13")).toMatchObject({ to: ["c"], message: { title: "Chowkitty test" } });
  });
  it("reminders go only to people on this shift, never to the sender", () => {
    const p = buildPush(doc, "t", { kind: "owe", memberIds: ["c", "g", "zz", "t", "c"] }, "2026-12-13");
    expect(p).toMatchObject({ to: ["c", "g"], message: { title: "C Shift totals are in" } });
    expect(buildPush(doc, "t", { kind: "nudge", memberIds: ["g", "c"] }, "2026-12-13")).toMatchObject({ to: ["g"] });
  });
});
