import { describe, expect, it } from "vitest";
import { POST } from "./scan-receipt";

const req = (body: unknown) => new Request("http://x/api/scan-receipt", { method: "POST", body: JSON.stringify(body) });

describe("POST /api/scan-receipt", () => {
  it("refuses a missing photo with a sentence a person can act on", async () => {
    const res = await POST(req({}));
    expect(res.status).toBe(400);
    expect((await res.json()).message).toMatch(/Try again/);
  });
  it("says reading is off when no key is set", async () => {
    const saved = process.env.ANTHROPIC_API_KEY;
    delete process.env.ANTHROPIC_API_KEY;
    const res = await POST(req({ data: "aGVsbG8=", mediaType: "image/jpeg" }));
    expect(res.status).toBe(503);
    if (saved) process.env.ANTHROPIC_API_KEY = saved;
  });
});
