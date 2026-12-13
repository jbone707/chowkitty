import type { CalendarDate, MemberId, Shift } from "./types";

// Who can run a shift's books. Each shift is its own world: nothing here
// looks at any other shift or station.

/** Co-treasurers whose time has not run out. An end date is the last day they can act. */
export function activeCoTreasurers(shift: Shift, today: CalendarDate): MemberId[] {
  return shift.coTreasurers
    .filter((c) => c.until === null || today <= c.until)
    .map((c) => c.memberId)
    .filter((id) => shift.members.some((m) => m.id === id));
}

/** The main treasurer or an active co-treasurer. */
export function canRunBooks(shift: Shift, memberId: MemberId, today: CalendarDate): boolean {
  return memberId === shift.treasurerId || activeCoTreasurers(shift, today).includes(memberId);
}

/** Only the main treasurer adds or removes co-treasurers. */
export function isMainTreasurer(shift: Shift, memberId: MemberId): boolean {
  return memberId === shift.treasurerId;
}
