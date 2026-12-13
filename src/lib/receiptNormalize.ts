import type { Receipt } from "./types";

/** What the model returns, before we trust it. */
export interface RawReceipt {
  store: string;
  date: string | null;
  items: { name: string; amount_cents: number }[];
  total_cents: number;
}

const clean = (s: string) => s.replace(/[*_`]/g, "").replace(/^#+\s*/, "").replace(/\u2014|\u2013/g, "-").replace(/\s+/g, " ").trim();
const cents = (n: number) => (Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0);

/**
 * Turn the model's reading into a Receipt the app can show. Strips Markdown
 * and long dashes (model text on screen follows the copy rules), drops
 * malformed rows, and falls back to the item sum when no total was read.
 */
export function normalizeReceipt(raw: RawReceipt): Receipt | null {
  const items = (raw.items ?? [])
    .map((i) => ({ name: clean(String(i.name ?? "")), amount: cents(i.amount_cents) }))
    .filter((i) => i.name && i.amount > 0)
    .slice(0, 80);
  const total = cents(raw.total_cents) || items.reduce((a, i) => a + i.amount, 0);
  if (!total) return null;
  const date = raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  return { store: clean(String(raw.store ?? "")).slice(0, 60), date, items, total };
}
