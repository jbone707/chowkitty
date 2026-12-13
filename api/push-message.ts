// Which pay reminder goes to whom, worked out from the shift's own books. Pure, so it can be
// tested without a server. The sender (push.ts) never takes message text from the phone: a
// phone can only ask for one of these kinds, and the books decide the words.

export type PushKind = "owe" | "claim" | "nudge" | "test";

export interface PushRequest {
  kind: PushKind;
  /** owe: who owes (the treasurer's phone worked it out). nudge: the one person. */
  memberIds?: string[];
  /** claim: the payment the asker just said they made. */
  settlementId?: string;
}

export interface PushMessage {
  title: string;
  body: string;
  /** Where a tap opens. */
  url: string;
  /** Android shows these as buttons on the notification. iPhone web push shows none. */
  actions: { action: string; title: string }[];
}

interface Doc {
  station?: string;
  name?: string;
  treasurerId?: string;
  coTreasurers?: { memberId: string; until: string | null }[];
  members?: { id: string; name?: string }[];
  guests?: { id: string; name?: string }[];
  settlements?: { id: string; from: string; to: string; amount: number; claim?: { confirmed?: boolean } }[];
}

const money = (c: number) => "$" + (c / 100).toFixed(2);
const first = (doc: Doc, id: string) =>
  ((doc.members ?? []).find((m) => m.id === id)?.name ?? (doc.guests ?? []).find((g) => g.id === id)?.name ?? "Someone").split(" ")[0];

/** The treasurer, or a co-treasurer whose last day hasn't passed. */
export function runsBooks(doc: Doc, me: string, today: string): boolean {
  if (doc.treasurerId === me) return true;
  return (doc.coTreasurers ?? []).some((c) => c.memberId === me && (c.until === null || c.until >= today))
    && (doc.members ?? []).some((m) => m.id === me);
}

/** Who gets what, or a refusal in plain words. */
export function buildPush(doc: Doc, me: string, req: PushRequest, today: string):
  { to: string[]; message: PushMessage } | { refused: string } {
  const shiftName = `${doc.name ?? "your shift"}`;
  const onShift = new Set([...(doc.members ?? []), ...(doc.guests ?? [])].map((m) => m.id));
  const payActions = [{ action: "pay", title: "Pay now" }, { action: "paid", title: "I paid" }];
  if (req.kind === "claim") {
    const s = (doc.settlements ?? []).find((x) => x.id === req.settlementId);
    if (!s || !s.claim || s.claim.confirmed || s.from !== me) return { refused: "That payment isn't yours to send." };
    const to = s.to === "kitty" ? [doc.treasurerId ?? ""] : [s.to];
    return {
      to: to.filter((id) => id && id !== me),
      message: {
        title: "Did it come?",
        body: `${first(doc, me)} says they paid ${s.to === "kitty" ? "the kitty" : "you"} ${money(s.amount)}. Tap to say Got it.`,
        url: "/#pay",
        actions: [{ action: "open", title: "Check it" }],
      },
    };
  }
  if (req.kind === "test") {
    // Anyone on the shift: a test to their own phones only, so one person can check push alone.
    return {
      to: [me],
      message: { title: "Chowkitty test", body: "Pay reminders work on this phone. Tap to open Chowkitty.", url: "/#payapps", actions: [] },
    };
  }
  if (!runsBooks(doc, me, today)) return { refused: "Only the treasurer can send pay reminders." };
  const ids = (req.memberIds ?? []).filter((id) => onShift.has(id) && id !== me);
  if (req.kind === "owe") {
    return {
      to: [...new Set(ids)],
      message: { title: `${shiftName} totals are in`, body: "Tap to see what you owe and pay in one tap.", url: "/#pay", actions: payActions },
    };
  }
  return {
    to: ids.slice(0, 1),
    message: { title: "Reminder from " + first(doc, me), body: `You still owe for ${shiftName} meals. Tap to pay.`, url: "/#pay", actions: payActions },
  };
}
