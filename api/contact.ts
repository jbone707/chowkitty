// Vercel Function: POST /api/contact (public contact form on /contact, 2026-12-14).
// Emails the message to support@chowkitty.com through Resend, with Reply-To set to the sender.
// Works with JavaScript (answers JSON) and without it (answers a plain thank-you page).
// Spam guards: a hidden field people never fill, a minimum time on the page, length limits, and
// a few messages per address per 10 minutes on each server instance.
// Needs RESEND_API_KEY (server only). Without it, the form says to email support@ instead.
import { parseContact, type ContactResult } from "./_lib/contact.js";

const RECENT = new Map<string, number[]>();
const WINDOW_MS = 10 * 60_000;
const PER_WINDOW = 5;

function limited(ip: string): boolean {
  if (!ip) return false;
  const now = Date.now();
  const hits = (RECENT.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  hits.push(now);
  RECENT.set(ip, hits);
  if (RECENT.size > 5000) RECENT.clear();
  return hits.length > PER_WINDOW;
}

function reply(request: Request, result: ContactResult): Response {
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json");
  if (wantsJson) {
    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : 400,
      headers: { "content-type": "application/json", "cache-control": "no-store" },
    });
  }
  const text = result.ok ? "Thanks, we got your message. We'll reply to the email you gave within 3 business days." : result.message;
  const html =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>Contact Us · Chowkitty</title><link rel="stylesheet" href="/legal.css"></head><body><main>` +
    `<h1>${result.ok ? "Message Sent" : "Message Not Sent"}</h1><p>${text}</p><p><a href="/contact">Back to Contact Us</a></p>` +
    `</main></body></html>`;
  return new Response(html, { status: result.ok ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } });
}

export async function POST(request: Request): Promise<Response> {
  let form: URLSearchParams;
  try {
    const body = await request.text();
    if (body.length > 20_000) return reply(request, { ok: false, message: "That message is too long. Keep it under 5,000 characters." });
    form = new URLSearchParams(body);
  } catch {
    return reply(request, { ok: false, message: "That didn't send. Try again, or email support@chowkitty.com." });
  }
  const parsed = parseContact(form, Date.now());
  if (!parsed.ok) return reply(request, parsed);
  // A filled hidden field or an instant send is a bot: say thanks and drop it.
  if (parsed.bot) return reply(request, { ok: true });

  const ip = (request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  if (limited(ip)) return reply(request, { ok: false, message: "You've sent a few messages already. Try again in 10 minutes, or email support@chowkitty.com." });

  const key = process.env.RESEND_API_KEY;
  if (!key) return reply(request, { ok: false, message: "The form isn't working right now. Please email support@chowkitty.com." });

  const m = parsed.message;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: "Chowkitty Contact Form <noreply@mail.chowkitty.com>",
      to: [m.to],
      reply_to: m.email,
      subject: m.subject,
      text: m.text,
    }),
  }).catch(() => null);
  if (!res || !res.ok) {
    console.error("contact", res?.status, res ? await res.text().catch(() => "") : "no response");
    return reply(request, { ok: false, message: "That didn't send. Try again in a minute, or email support@chowkitty.com." });
  }
  return reply(request, { ok: true });
}
