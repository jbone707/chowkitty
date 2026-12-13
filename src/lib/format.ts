import type { CalendarDate, CalendarMonth, Cents } from "./types";

// One formatter per kind of value. Screens never format inline.

export function formatMoney(cents: Cents): string {
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100);
  const rest = String(abs % 100).padStart(2, "0");
  return "$" + dollars.toLocaleString("en-US") + "." + rest;
}

/** A balance with its sign: what someone owes shows as -$12.50 (James, 2026-12-13). */
// No minus where the words already say it is owed ("You owe", "Still owed"): James, 2026-12-13.
export function formatSigned(cents: Cents): string {
  return (cents < 0 ? "-" : "") + formatMoney(cents);
}

/** Whole dollars, for big yearly figures: "$13,980". */
export function formatMoneyRounded(cents: Cents): string {
  return "$" + Math.round(Math.abs(cents) / 100).toLocaleString("en-US");
}

/** Parse what a person typed ("12", "12.5", "$12.50") into cents, or null. */
export function parseMoney(text: string): Cents | null {
  const cleaned = text.replace(/[$,\s]/g, "");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole, frac = ""] = cleaned.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

/** Cents as an input value: 1234 -> "12.34". */
export function centsToInput(cents: Cents): string {
  return (cents / 100).toFixed(2);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function parts(date: CalendarDate): { y: number; m: number; d: number } {
  const [y, m, d] = date.split("-").map(Number);
  return { y, m, d };
}

/** "Dec 12" for this year, "Dec 12, 2025" otherwise. "Today" when it is today. */
export function formatDate(date: CalendarDate, today: CalendarDate): string {
  if (date === today) return "Today";
  const { y, m, d } = parts(date);
  const base = MONTHS[m - 1] + " " + d;
  return y === parts(today).y ? base : base + ", " + y;
}

/** "Saturday, Dec 12" */
export function formatLongDate(date: CalendarDate): string {
  const { y, m, d } = parts(date);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return DAYS[weekday] + ", " + MONTHS[m - 1] + " " + d;
}

/** "December" */
export function formatMonth(month: CalendarMonth): string {
  return MONTHS_LONG[Number(month.split("-")[1]) - 1];
}

/** Today's calendar date on this device. */
export function todayLocal(now: Date = new Date()): CalendarDate {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function monthOf(date: CalendarDate): CalendarMonth {
  return date.slice(0, 7);
}

export function yearOf(date: CalendarDate): number {
  return Number(date.slice(0, 4));
}

export function plural(n: number, one: string, many: string = one + "s"): string {
  return n + " " + (n === 1 ? one : many);
}

/** "James T." -> "JT" */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export const MEAL_KINDS = ["breakfast", "lunch", "dinner"] as const;

/** "Breakfast", "Lunch" or "Dinner". */
export function mealKindLabel(kind: (typeof MEAL_KINDS)[number]): string {
  return kind[0].toUpperCase() + kind.slice(1);
}

/** A sensible default for the meal being cooked at this hour. */
export function mealKindNow(hour: number = new Date().getHours()): (typeof MEAL_KINDS)[number] {
  return hour < 10 ? "breakfast" : hour < 15 ? "lunch" : "dinner";
}

/** Sort key for open meals: oldest day first, then breakfast, lunch, dinner. */
export function mealOrder(m: { date: string; kind: (typeof MEAL_KINDS)[number] }): string {
  return m.date + MEAL_KINDS.indexOf(m.kind);
}
