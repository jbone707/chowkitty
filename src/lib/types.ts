// All money is stored as whole cents. Floats never reach the screen:
// every amount goes through formatMoney in format.ts.
export type Cents = number;

/** Calendar date, "YYYY-MM-DD", no time zone. Compared as text. */
export type CalendarDate = string;

/** Calendar month, "YYYY-MM". */
export type CalendarMonth = string;

export type MemberId = string;

/** Who paid at the store: a crew member, or the kitty card. */
export type Payer = MemberId | "kitty";

export interface Member {
  id: MemberId;
  name: string;
  role: string;
  /** Who this is in the department's list of people, when picked from it or invited. */
  personId?: string;
  /** How this person likes to get paid (2026-12-13, James: pay with "a link of the users choice"). */
  pay?: PayHandles;
}

/** Free person-to-person apps Chowkitty opens with the payment filled in. Chowkitty never holds money. */
export type PayApp = "venmo" | "cashapp" | "paypal" | "zelle";

/** One person's usernames on the pay apps, and the one they'd rather get paid on. */
export interface PayHandles {
  venmo?: string;
  cashapp?: string;
  paypal?: string;
  /** Zelle has no payment link: a phone number or email the payer copies. */
  zelle?: string;
  prefer?: PayApp;
}

export interface LineItem {
  name: string;
  amount: Cents;
}

export interface Receipt {
  store: string;
  date: CalendarDate | null;
  items: LineItem[];
  total: Cents;
}

/** Which meal of the day. People can join for just one, so each is its own meal. */
export type MealKind = "breakfast" | "lunch" | "dinner";

export interface Meal {
  id: string;
  date: CalendarDate;
  kind?: MealKind;
  /** The shift (tour) and day it belonged to, when logged from This Shift. */
  tourId?: string;
  day?: number;
  title: string;
  total: Cents;
  payer: Payer;
  /** Who cooked. Null when nobody did, as with a vendored meal. */
  cook: MemberId | null;
  /** Bought at a restaurant instead of cooked. Nobody's turn in the rotation. */
  vendored?: boolean;
  /**
   * Shares were rounded up to the whole dollar, extra to the kitty. Fixed when
   * saved; only set when eaters pay the shopper back.
   */
  roundUp?: boolean;
  /** Logged under a set amount: the kitty pays the shopper; people pay their set amount instead of a share. */
  setAmount?: boolean;
  eaters: MemberId[];
  /**
   * True when the kitty paid the shopper back. Fixed when the meal is saved,
   * so changing the shift's setting later does not rewrite history.
   */
  kittyReimbursed: boolean;
  receipt: Receipt | null;
  /**
   * Every receipt for the meal, each with who paid for it. When present, each
   * shopper is paid back for their own receipt and total is their sum.
   */
  receipts?: ShopperReceipt[];
}

/** One receipt and who paid for it at the store. */
export interface ShopperReceipt {
  id: string;
  by: MemberId;
  /** This meal's part of the receipt. */
  amount: Cents;
  receipt: Receipt | null;
  /** One receipt for several meals: the same group id on each, split by plates. */
  group?: string;
  /** The whole receipt's total when it's split across meals. */
  full?: Cents;
}

/** A meal on this shift's plan: who cooks, receipts so far, and where it stands. */
export interface PlannedMeal {
  id: string;
  /** 0 for day 1, 1 for day 2. */
  day: number;
  kind: MealKind;
  /** Someone else cooking just this meal, or null for the shift's cook. */
  cook: MemberId | null;
  /** That one-meal cook is a guest (rideout, first day). */
  guestCook?: boolean;
  receipts: ShopperReceipt[];
  /** What's for chow, set by the cook so the crew can see it ahead of time. */
  menu?: string;
  /** Past meals by this cook that crew asked for again. */
  requests?: { by: MemberId; mealId: string }[];
  /** People working that day who are sitting this meal out. Everyone else here eats. */
  notEating?: MemberId[];
  /** Someone who popped in for just this meal (kept in shift.guests). Not on the crew or the roster. */
  guests?: MemberId[];
  status: "open" | "skipped" | "done";
  /** The logged Meal once the treasurer closes it out. */
  mealId?: string;
}

/**
 * What one person owes for one day under a set amount. Regulars owe the kitty.
 * Non-crew pay whoever bought that day's food (to is null until the first meal
 * of the day is logged).
 */
export interface Charge {
  id: string;
  tourId: string;
  day: number;
  date: CalendarDate;
  memberId: MemberId;
  amount: Cents;
  to: Payer | null;
  /** The treasurer typed this amount by hand; roll call won't change it. */
  manual?: boolean;
}

/** The treasurer typed a different amount for what someone owes on a shift. */
export interface Adjustment {
  id: string;
  tourId: string;
  date: CalendarDate;
  memberId: MemberId;
  /** Added to what they owe (negative lowers it). */
  amount: Cents;
}

/** Someone working overtime or a trade, maybe covering for a regular. */
export interface Cover {
  id: MemberId;
  forId: MemberId | null;
}

export interface TourDay {
  /** Regulars here today, or null until the roll call is done. */
  here: MemberId[] | null;
  covers: Cover[];
}

/** One shift on duty (a 24 or a 48): its days and its planned meals. */
export interface Tour {
  id: string;
  start: CalendarDate;
  /**
   * The cook for each day. Day 1 null: the rotation suggests someone. A later
   * day null: same cook as day 1. Guest cooks and covers aren't in the rotation.
   */
  cooks: (MemberId | null)[];
  /** The treasurer confirmed the cooks, or the cook tapped "I'm cooking". Unlocks menus and receipts. */
  cookConfirmed: boolean;
  /** Who the rotation already moved for this shift. Each cook moves once, at their first logged meal. */
  rotated?: MemberId[];
  days: TourDay[];
  meals: PlannedMeal[];
  /**
   * The treasurer checked this shift's totals on Balance. Until then nobody can pay what
   * they owe (covers' same-day dues aren't held). Changing an amount clears it.
   */
  totalsConfirmed?: boolean;
}

/** A person-to-person payment made outside the app and marked paid here. */
export interface Settlement {
  id: string;
  date: CalendarDate;
  from: MemberId;
  /** A crew member, or "kitty" for round-up extra paid into the kitty. */
  to: MemberId;
  amount: Cents;
  /** Set when paying the cook back for one meal. */
  mealId?: string;
  /** Marked paid on the Balance tab for this shift. */
  tourId?: string;
  /**
   * The payer said "I paid" in the app. It counts right away; the person paid (the treasurer
   * for the kitty) confirms they got it. Unconfirmed ones show on the month-end check.
   */
  claim?: { at: string; app?: PayApp; confirmed?: boolean; confirmedAt?: string };
}

/** Someone said they paid, and the person they paid said they didn't get it. Shown on the month-end check. */
export interface Dispute {
  id: string;
  date: CalendarDate;
  from: MemberId;
  to: MemberId;
  amount: Cents;
}

/** Money a member put into the kitty: monthly dues or a chip-in. */
export interface Contribution {
  id: string;
  date: CalendarDate;
  memberId: MemberId;
  amount: Cents;
  kind: "dues" | "chip-in";
  /** For dues, the month it covers. */
  month: CalendarMonth | null;
}

/** Someone the treasurer lets run the books too: a co-host (no end date) or a temp treasurer. */
export interface CoTreasurer {
  memberId: MemberId;
  /** Last day they can act, or null for no end date. */
  until: CalendarDate | null;
}

export type FundingMode = "dues" | "chip-in";
/**
 * How the shift pays for meals: eaters pay the cook back after each meal,
 * a running tab settled later, or the kitty pays.
 */
export type SettleMode = "cook" | "tab" | "kitty";

export interface Shift {
  id: string;
  /** Which department's list the station and shift come from (shared accounts; 'main' is Santa Rosa Fire). */
  departmentId?: string;
  station: string;
  name: string;
  treasurerId: MemberId;
  coTreasurers: CoTreasurer[];
  funding: FundingMode;
  monthlyDues: Cents;
  settleMode: SettleMode;
  /**
   * "split": eaters split the real receipts. "set": each person pays a set
   * amount for the shift (covers a different rate); the kitty pays for the food,
   * covers any overage and keeps anything under.
   */
  costMode: "split" | "set";
  /** Set amount for a whole shift, per regular. Someone here one day of a 48 pays half. */
  setPrice: Cents;
  /** Set amount for overtime and trades; the extra goes to the kitty. For coverMeals meals, or the whole shift. */
  coverPrice: Cents;
  /**
   * The overtime and trade amount is for this many meals ("$20 for two meals", James 2026-12-13),
   * so each meal they're here for is coverPrice / coverMeals. Unset: coverPrice is for the whole shift.
   */
  coverMeals?: number;
  /** Someone here only part of the shift: pay by days worked, or the full amount. Each station differs. */
  partShift: "by-day" | "full";
  /** Set-amount charges from roll call. */
  charges: Charge[];
  /** For a running tab: settle at the end of each shift or each month. */
  tabEvery: "shift" | "month";
  /** Usual meals for each day of a shift, e.g. [[lunch, dinner], [breakfast, lunch, dinner]]. */
  plan: MealKind[][];
  /** The shift on duty now, or null between shifts. */
  tour: Tour | null;
  /** Treasurer's choice: can regular crew see the kitty balance? */
  crewSeesKitty: boolean;
  /** The treasurer changed what someone owes for a shift. The difference is owed to (or by) the kitty. */
  adjustments?: Adjustment[];
  /** Where crew payments go: into the kitty (it pays shoppers back) or straight to the shopper. Default kitty. */
  payThrough?: "kitty" | "shopper";
  /** Monthly dues or cover amounts the treasurer typed for one person, keyed "month|id" or "tourId|id". */
  amountOverrides?: Record<string, Cents>;
  /** Finished shifts, oldest first, so the treasurer can look back at them on the calendar. */
  pastTours?: Tour[];
  /** Treasurer's choice: round each eater's share up to the dollar, extra to the kitty. */
  roundUp: boolean;
  /** Kitty balance before anything recorded here. */
  openingBalance: Cents;
  members: Member[];
  /** Cook rotation: first is up next. */
  rotation: MemberId[];
  meals: Meal[];
  /** Meals people liked, so they can ask that cook for it again. */
  favorites: { by: MemberId; mealId: string }[];
  /** Cover people and guest cooks. Not crew: no rotation, no dues. */
  guests: Member[];
  settlements: Settlement[];
  /** "I paid" claims the person paid said they never got. */
  disputes?: Dispute[];
  /** Last pay reminder the treasurer sent each person, so the check can say "Reminded today". */
  nudges?: Record<MemberId, string>;
  contributions: Contribution[];
}

export interface AppData {
  version: 2;
  /** Which demo this save started from. An older demo is swapped for the new one on load. */
  demo?: number;
  /** Which sample station: split the receipts, or a set amount a shift. */
  demoKind?: "split" | "set";
  /** The person using this device. */
  meId: MemberId;
  activeShiftId: string;
  shifts: Shift[];
}
