import { describe, expect, it } from "vitest";
import { MIN_FILL_MS, parseContact } from "./_lib/contact";

const NOW = 1_800_000_000_000;
const form = (o: Record<string, string>) =>
  new URLSearchParams({ name: "Tina", email: "tina@example.com", topic: "help", message: "How do I add a cover?", started: String(NOW - 60_000), ...o });

describe("contact form", () => {
  it("builds the email for a good message", () => {
    const r = parseContact(form({}), NOW);
    expect(r).toMatchObject({ ok: true, bot: false });
    if (r.ok && !r.bot) {
      expect(r.message.to).toBe("support@chowkitty.com");
      expect(r.message.subject).toBe("Help with the app: Tina");
      expect(r.message.text).toContain("How do I add a cover?");
    }
  });

  it("sends privacy and security topics to their own addresses", () => {
    const p = parseContact(form({ topic: "privacy" }), NOW);
    const s = parseContact(form({ topic: "security" }), NOW);
    expect(p.ok && !p.bot && p.message.to).toBe("privacy@chowkitty.com");
    expect(s.ok && !s.bot && s.message.to).toBe("security@chowkitty.com");
  });

  it("treats the hidden field or an instant send as a bot", () => {
    expect(parseContact(form({ website: "spam.example" }), NOW)).toEqual({ ok: true, bot: true });
    expect(parseContact(form({ started: String(NOW - MIN_FILL_MS + 1) }), NOW)).toEqual({ ok: true, bot: true });
  });

  it("refuses with a sentence a person can act on", () => {
    expect(parseContact(form({ name: " " }), NOW)).toEqual({ ok: false, message: "Add your name so we know who to answer." });
    expect(parseContact(form({ email: "tina" }), NOW)).toMatchObject({ ok: false });
    expect(parseContact(form({ message: "hi" }), NOW)).toMatchObject({ ok: false });
    expect(parseContact(form({ message: "x".repeat(5001) }), NOW)).toMatchObject({ ok: false });
  });

  it("keeps line breaks out of the subject", () => {
    const r = parseContact(form({ name: "Tina\r\nBcc: someone@example.com" }), NOW);
    expect(r.ok && !r.bot && r.message.subject).not.toMatch(/[\r\n]/);
  });
});
