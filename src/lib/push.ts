import type { MemberId } from "./types";

// Pay reminders by push (filled in with web push in the next part).

/** Ask the server to remind one person to pay. "sent" when at least one of their phones got it. */
export async function sendNudge(_shiftId: string, _memberId: MemberId): Promise<"sent" | "none"> {
  return "none";
}
