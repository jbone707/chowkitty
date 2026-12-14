// Checks a contact form post and builds the email (pure, tested in contact.test.ts).

export type ContactResult = { ok: true } | { ok: false; message: string };

export type ContactMessage = { to: string; email: string; subject: string; text: string };

export type Parsed =
  | { ok: false; message: string }
  | { ok: true; bot: true }
  | { ok: true; bot: false; message: ContactMessage };

const TOPICS: Record<string, { label: string; to: string }> = {
  help: { label: "Help with the app", to: "support@chowkitty.com" },
  privacy: { label: "Privacy or my data", to: "privacy@chowkitty.com" },
  security: { label: "Security report", to: "security@chowkitty.com" },
  other: { label: "Something else", to: "support@chowkitty.com" },
};

/** Faster than this from page load to send is a bot, not a person typing. */
export const MIN_FILL_MS = 3000;

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;

/** One line, no control characters, so nothing can be smuggled into email headers. */
function line(s: string, max: number): string {
  return s.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
}

export function parseContact(form: URLSearchParams, now: number): Parsed {
  if ((form.get("website") ?? "").trim()) return { ok: true, bot: true };
  const started = Number(form.get("started"));
  if (Number.isFinite(started) && started > 0 && now - started < MIN_FILL_MS) return { ok: true, bot: true };

  const name = line(form.get("name") ?? "", 100);
  const email = line(form.get("email") ?? "", 200);
  const message = (form.get("message") ?? "").replace(/\r\n/g, "\n").trim();
  const topic = TOPICS[form.get("topic") ?? ""] ?? TOPICS.other;

  if (!name) return { ok: false, message: "Add your name so we know who to answer." };
  if (!EMAIL.test(email)) return { ok: false, message: "Add an email we can reply to, like the one you sign in with." };
  if (message.length < 5) return { ok: false, message: "Write a few words about what you need." };
  if (message.length > 5000) return { ok: false, message: "That message is too long. Keep it under 5,000 characters." };

  return {
    ok: true,
    bot: false,
    message: {
      to: topic.to,
      email,
      subject: `${topic.label}: ${name}`,
      text: `From: ${name} <${email}>\nTopic: ${topic.label}\n\n${message}\n\n(Sent from the contact form on www.chowkitty.com. Reply to answer them.)`,
    },
  };
}
