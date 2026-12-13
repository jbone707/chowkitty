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

export interface Meal {
  id: string;
  date: CalendarDate;
  title: string;
  total: Cents;
  payer: Payer;
  cook: MemberId | null;
  eaters: MemberId[];
  /**
   * True when the kitty paid the shopper back. Fixed when the meal is saved,
   * so changing the shift's setting later does not rewrite history.
   */
  kittyReimbursed: boolean;
  receipt: Receipt | null;
}

/** A person-to-person payment made outside the app and marked paid here. */
export interface Settlement {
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

/** Money out of the kitty that is not a meal (coffee, soap, foil). */
export interface Expense {
  id: string;
  date: CalendarDate;
  title: string;
  amount: Cents;
}

export type FundingMode = "dues" | "chip-in";
export type ReimburseMode = "kitty" | "eaters";

export interface Shift {
  id: string;
  station: string;
  name: string;
  treasurerId: MemberId;
  funding: FundingMode;
  monthlyDues: Cents;
  reimburse: ReimburseMode;
  /** Treasurer's choice: can regular crew see the kitty balance? */
  crewSeesKitty: boolean;
  /** Treasurer's choice: can regular crew see the whole cook rotation, or only who is next? */
  crewSeesRotation: boolean;
  /** Kitty balance before anything recorded here. */
  openingBalance: Cents;
  members: Member[];
  /** Cook rotation: first is up next. */
  rotation: MemberId[];
  meals: Meal[];
  settlements: Settlement[];
  contributions: Contribution[];
  expenses: Expense[];
}

export interface AppData {
  version: 1;
  /** The person using this device. */
  meId: MemberId;
  activeShiftId: string;
  shifts: Shift[];
}
