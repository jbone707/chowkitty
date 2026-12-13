// Vercel Function: POST /api/scan-receipt
// Body: { data: base64 JPEG, mediaType: "image/jpeg" }
// Reads a grocery receipt with Claude and returns { receipt } or { message }.
// The API key lives only on the server (ANTHROPIC_API_KEY in Vercel settings).

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { normalizeReceipt } from "../src/lib/receiptNormalize.js";

const ReceiptSchema = z.object({
  store: z.string().describe("Store name as printed, with the store number if shown. Empty if not visible."),
  date: z.string().nullable().describe("Purchase date as YYYY-MM-DD, or null if not visible."),
  items: z
    .array(
      z.object({
        name: z.string().describe("Item as a person would say it, e.g. 'Shredded cheese 2 lb'. Plain text."),
        amount_cents: z.number().int().describe("Line price in cents, after any line discount."),
      }),
    )
    .describe("Every purchased line. Leave out subtotal, tax, payment and change lines."),
  total_cents: z.number().int().describe("The final total paid, including tax, in cents."),
});

const PROMPT =
  "This is a photo of a grocery receipt from a fire house crew's shopping trip. " +
  "Read the store, the date, every purchased line item with its price, and the final total paid. " +
  "Write item names as plain words a person would say, not store codes. Use no Markdown. " +
  "If the photo is not a receipt or is unreadable, return an empty store, no items and a total of 0.";

const MAX_BYTES = 6 * 1024 * 1024;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

export async function POST(request: Request): Promise<Response> {
  let body: { data?: unknown; mediaType?: unknown };
  try {
    body = await request.json();
  } catch {
    return reply(400, { message: "That photo didn't come through. Try again." });
  }
  const data = typeof body.data === "string" ? body.data : "";
  const mediaType = body.mediaType;
  if (!data || (mediaType !== "image/jpeg" && mediaType !== "image/png" && mediaType !== "image/webp")) {
    return reply(400, { message: "That photo didn't come through. Try again." });
  }
  if (data.length * 0.75 > MAX_BYTES) {
    return reply(413, { message: "That photo is too big. Try again a little farther from the receipt." });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return reply(503, { message: "Receipt reading isn't switched on yet. Type the total in below." });
  }

  const client = new Anthropic();
  try {
    const response = await client.beta.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 8000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: zodOutputFormat(ReceiptSchema) },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data } },
            { type: "text", text: PROMPT },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return reply(422, { message: "We couldn't read that receipt. Type the total in below." });
    }
    const receipt = normalizeReceipt(response.parsed_output);
    if (!receipt) {
      return reply(422, { message: "We couldn't find a total on that photo. Retake it flat and in good light, or type it in below." });
    }
    return reply(200, { receipt });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      return reply(429, { message: "The receipt reader is busy. Wait a minute and try again, or type it in below." });
    }
    if (error instanceof Anthropic.APIError) {
      console.error("scan-receipt API error", error.status, error.message);
    } else {
      console.error("scan-receipt failed", error);
    }
    return reply(502, { message: "We couldn't read that receipt. Type the total in below." });
  }
}
