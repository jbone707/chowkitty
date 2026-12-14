import { describe, expect, it } from "vitest";
import { adminGate, needsSignIn, newRef, parseEvent, readClaims, tempPassword } from "./admin-gate";

const token = (claims: object) => "x." + Buffer.from(JSON.stringify(claims)).toString("base64url") + ".sig";
const me = "00000000-0000-0000-0000-0000000000ad";

describe("adminGate", () => {
  it("lets in a verified admin whose session finished 2FA", () => {
    expect(adminGate(me, readClaims(token({ sub: me, aal: "aal2" })), "James")).toEqual({ ok: true, userId: me, name: "James" });
  });
  it("refuses an admin who has only typed their password", () => {
    expect(adminGate(me, readClaims(token({ sub: me, aal: "aal1" })), "James")).toMatchObject({ ok: false, status: 403 });
  });
  it("refuses someone not on the admin list, even with 2FA", () => {
    expect(adminGate(me, readClaims(token({ sub: me, aal: "aal2" })), null)).toMatchObject({ ok: false, status: 403, error: "This account isn't an admin." });
  });
  it("refuses a token the auth server did not accept", () => {
    expect(adminGate(null, readClaims(token({ sub: me, aal: "aal2" })), "James")).toMatchObject({ ok: false, status: 401 });
  });
  it("refuses claims for a different person than the verified one", () => {
    expect(adminGate(me, readClaims(token({ sub: "someone-else", aal: "aal2" })), "James")).toMatchObject({ ok: false, status: 401 });
  });
  it("refuses a token that isn't one", () => {
    expect(readClaims("nonsense")).toBeNull();
    expect(adminGate(me, readClaims("a.%%%.b"), "James")).toMatchObject({ ok: false, status: 401 });
  });
});

describe("parseEvent", () => {
  it("keeps our kinds and trims the text", () => {
    expect(parseEvent({ kind: "sign_in_failed", device: "dev-12345678", email: " cal@example.com ", detail: "x".repeat(900) }))
      .toMatchObject({ kind: "sign_in_failed", email: "cal@example.com", detail: "x".repeat(500), path: null });
  });
  it("drops anything else", () => {
    expect(parseEvent({ kind: "drop_table" })).toBeNull();
    expect(parseEvent({ kind: "heartbeat", device: "bad device id!" })).toBeNull();
    expect(parseEvent("heartbeat")).toBeNull();
  });
  it("sign-ins need the new session's token, failures can't have one", () => {
    expect(needsSignIn("sign_in")).toBe(true);
    expect(needsSignIn("sign_in_failed")).toBe(false);
  });
});

describe("temporary passwords and references", () => {
  it("are readable and long enough for the sign-in rules", () => {
    const p = tempPassword((n) => n - 1);
    expect(p).toBe("maple-maple-maple-9999");
    expect(p.length).toBeGreaterThanOrEqual(8);
    expect(newRef(() => 0)).toBe("AAAAAA");
  });
});
