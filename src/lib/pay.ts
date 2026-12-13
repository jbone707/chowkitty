import { netBalances, suggestTransfers } from "./ledger";
import { coverTabs } from "./balance";
import { monthOf } from "./format";
import { canRunBooks } from "./roles";
import type { CalendarDate, CalendarMonth, Cents, Dispute, Member, MemberId, PayApp, PayHandles, Settlement, Shift } from "./types";

// Paying in the app without Chowkitty touching the money (2026-12-13, James: "how can we move
// money without these issues"). Settle-up is netted to one payment per person, the payment
// opens in the payer's free app already filled in, and "I paid" is confirmed by whoever got it.

export const PAY_APPS: PayApp[] = ["venmo", "cashapp", "paypal", "zelle"];

export const PAY_APP_NAMES: Record<PayApp, string> = {
  venmo: "Venmo",
  cashapp: "Cash App",
  paypal: "PayPal",
  zelle: "Zelle",
};

/** A username as people type it ("@Mike-R", "$mikeR", "paypal.me/mike") made plain. Empty: not set. */
export function cleanHandle(app: PayApp, text: string): string {
  let t = text.trim();
  if (app === "zelle") return t;
  t = t.replace(/^https?:\/\//i, "").replace(/^(www\.)?(venmo\.com\/(u\/)?|cash\.app\/|paypal\.me\/)/i, "");
  t = t.replace(/^[@$]+/, "").replace(/[/?#].*$/, "").replace(/\s+/g, "");
  return t;
}

/** Why a typed username won't work, or null when it's fine. */
export function handleProblem(app: PayApp, handle: string): string | null {
  if (!handle) return null;
  if (app === "zelle") {
    const digits = handle.replace(/\D/g, "");
    return /@/.test(handle) || digits.length >= 10 ? null : "Use the phone number or email your Zelle is under.";
  }
  return /^[A-Za-z0-9_.-]{2,40}$/.test(handle) ? null : `That doesn't look like a ${PAY_APP_NAMES[app]} username.`;
}

/** Dollars with two decimals for a link, like "42.50". */
const dollars = (c: Cents) => (c / 100).toFixed(2);

/**
 * A link that opens the app with the payment filled in, or null for Zelle (no links).
 * Venmo's format is not documented by Venmo, so the screen always shows the username
 * and amount with copy buttons as well.
 */
export function payLink(app: PayApp, handle: string, amount: Cents, note: string): string | null {
  const h = encodeURIComponent(handle);
  if (!handle || amount <= 0) return null;
  switch (app) {
    case "venmo":
      return `https://venmo.com/?txn=pay&recipients=${h}&amount=${dollars(amount)}&note=${encodeURIComponent(note)}`;
    case "cashapp":
      return `https://cash.app/$${h}/${dollars(amount)}`;
    case "paypal":
      return `https://www.paypal.me/${h}/${dollars(amount)}USD`;
    case "zelle":
      return null;
  }
}

/** The apps someone can be paid on, their favorite first. */
export function appsFor(handles: PayHandles | undefined): PayApp[] {
  if (!handles) return [];
  const set = PAY_APPS.filter((a) => !!handles[a]);
  const fav = handles.prefer && set.includes(handles.prefer) ? handles.prefer : null;
  return fav ? [fav, ...set.filter((a) => a !== fav)] : set;
}

/** Whoever holds the money for a payee: the treasurer holds the kitty. */
export function receiverOf(shift: Shift, to: MemberId): MemberId {
  return to === "kitty" ? shift.treasurerId : to;
}

/** The note that rides along on the payment, so both people know what it was for. */
export function payNote(shift: Shift): string {
  return `Chowkitty ${shift.station} ${shift.name} meals`;
}

/** One payment someone should make now. */
export interface PayLine {
  /** A crew member, or "kitty" (the treasurer holds it). */
  to: MemberId;
  amount: Cents;
}

/**
 * What this person should pay, netted to as few payments as possible. Crew pay the kitty,
 * or (Settings "Usually, crew pay: the cook") whoever is owed, fewest payments first.
 * Nothing until the treasurer confirms totals.
 */
export function myPayments(shift: Shift, me: MemberId): PayLine[] {
  if (shift.tour && !shift.tour.totalsConfirmed) return [];
  const net = netBalances(shift);
  const mine = net.get(me) ?? 0;
  if (mine >= 0) return [];
  if (shift.payThrough !== "shopper") return [{ to: "kitty", amount: -mine }];
  const lines = suggestTransfers(net).filter((t) => t.from === me).map((t) => ({ to: t.to, amount: t.amount }));
  return lines.length ? lines : [{ to: "kitty", amount: -mine }];
}

/** The payer says they paid. It counts right away, waiting for the person paid to confirm. */
export function claimPayment(
  shift: Shift,
  p: { id: string; from: MemberId; to: MemberId; amount: Cents; app?: PayApp },
  today: CalendarDate,
  now: string,
): Shift {
  if (p.amount <= 0) return shift;
  const s: Settlement = {
    id: p.id, date: today, from: p.from, to: p.to, amount: p.amount,
    ...(shift.tour ? { tourId: shift.tour.id } : {}),
    claim: { at: now, ...(p.app ? { app: p.app } : {}) },
  };
  return { ...shift, settlements: [...shift.settlements, s] };
}

/** Can this person say whether a claimed payment arrived? The one paid, or whoever runs the books for the kitty. */
export function canAnswer(shift: Shift, s: Settlement, me: MemberId, today: CalendarDate): boolean {
  if (!s.claim || s.claim.confirmed) return false;
  return s.to === "kitty" ? canRunBooks(shift, me, today) : s.to === me;
}

/** Claims waiting on this person's "Got it". */
export function waitingOnMe(shift: Shift, me: MemberId, today: CalendarDate): Settlement[] {
  return shift.settlements.filter((s) => canAnswer(shift, s, me, today));
}

/**
 * Got it: the payment is confirmed. Didn't get it: the payment comes back off (they owe again)
 * and a dispute is kept for the month-end check.
 */
export function answerClaim(shift: Shift, id: string, gotIt: boolean, today: CalendarDate, now: string, disputeId: string): Shift {
  const s = shift.settlements.find((x) => x.id === id);
  if (!s?.claim) return shift;
  if (gotIt) {
    return { ...shift, settlements: shift.settlements.map((x) => (x.id === id ? { ...x, claim: { ...s.claim!, confirmed: true, confirmedAt: now } } : x)) };
  }
  const d: Dispute = { id: disputeId, date: today, from: s.from, to: s.to, amount: s.amount };
  return { ...shift, settlements: shift.settlements.filter((x) => x.id !== id), disputes: [...(shift.disputes ?? []), d] };
}

/** Save someone's pay usernames. Blank ones are dropped; the favorite must be one they set. */
export function setHandles(shift: Shift, memberId: MemberId, h: PayHandles): Shift {
  const out: PayHandles = {};
  for (const a of PAY_APPS) {
    const v = cleanHandle(a, h[a] ?? "");
    if (v) out[a] = v;
  }
  if (h.prefer && out[h.prefer]) out.prefer = h.prefer;
  const set = (m: Member) => (m.id === memberId ? { ...m, pay: Object.keys(out).length ? out : undefined } : m);
  return { ...shift, members: shift.members.map(set), guests: shift.guests.map(set) };
}

/** One person on the month-end check. */
export interface CheckRow {
  from: MemberId;
  to: MemberId;
  amount: Cents;
  date: CalendarDate;
  /** Settlement or dispute id, so the treasurer can act on it. */
  id: string;
  /** Not on this shift (overtime, trade, guest). */
  visitor?: boolean;
}

export interface PaymentCheck {
  /** The person paid said they got it, or the treasurer marked it paid. */
  confirmed: CheckRow[];
  /** "I paid" with no answer yet, and ones the person paid said never came. */
  unconfirmed: CheckRow[];
  disputed: CheckRow[];
  /** Still owes and never said they paid. */
  never: CheckRow[];
}

/**
 * The treasurer's month-end check (2026-12-13, James: find "people who didnt later in the month
 * thru a check"). Every payment this month sorted into: confirmed, said they paid but not
 * confirmed, said they paid but the person paid says no, and still owes with no claim at all.
 */
export function paymentCheck(shift: Shift, month: CalendarMonth, today: CalendarDate): PaymentCheck {
  const inMonth = shift.settlements.filter((s) => monthOf(s.date) === month && s.from !== "kitty");
  const row = (s: { id: string; from: MemberId; to: MemberId; amount: Cents; date: CalendarDate }): CheckRow =>
    ({ id: s.id, from: s.from, to: s.to, amount: s.amount, date: s.date });
  const net = netBalances(shift);
  const never: CheckRow[] = shift.members
    .filter((m) => (net.get(m.id) ?? 0) < 0)
    .map((m) => ({ id: "owe:" + m.id, from: m.id, to: "kitty", amount: -(net.get(m.id) ?? 0), date: today }));
  for (const t of coverTabs(shift)) never.push({ id: `owe:${t.from}|${t.to}`, from: t.from, to: t.to, amount: t.amount, date: t.since, visitor: true });
  return {
    confirmed: inMonth.filter((s) => !s.claim || s.claim.confirmed).map(row),
    unconfirmed: inMonth.filter((s) => s.claim && !s.claim.confirmed).map(row),
    disputed: (shift.disputes ?? []).filter((d) => monthOf(d.date) === month).map(row),
    never: never.sort((a, b) => b.amount - a.amount),
  };
}
