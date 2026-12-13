import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { DEMO_VERSION, demoData, type DemoKind } from "./seed";
import { todayLocal } from "./format";
import { canRunBooks, isMainTreasurer } from "./roles";
import { resplitReceipts, settleRotation } from "./tour";
import type { AppData, Shift } from "./types";

// The sample stations keep their books on this device. A signed-in shift uses cloudStore.tsx,
// which fills in the same Store so every screen works the same either way.

// v2 (2026-12-13) follows a real shift; older v1 saves are replaced by the demo.
const KEY = "chowkitty:v2";

// 2026-12-13: a save from an earlier preview build (tour.cook instead of tour.cooks)
// crashed the app to a white screen on James's phone. Every load now repairs
// missing fields from the demo's defaults, so an older save can't break the app.
export function repair(data: AppData): AppData {
  const shifts = data.shifts.map((raw) => repairShift(raw));
  const activeShiftId = shifts.some((s) => s.id === data.activeShiftId) ? data.activeShiftId : shifts[0].id;
  const meId = shifts[0].members.some((m) => m.id === data.meId) ? data.meId : shifts[0].treasurerId;
  return { version: 2, demo: data.demo, demoKind: data.demoKind, meId, activeShiftId, shifts };
}

/** Fill in anything an older save is missing. Shared books load through this too. */
export function repairShift(raw: Shift, base: Shift = demoData(todayLocal()).shifts[0]): Shift {
  {
    const s = { ...base, ...raw } as Shift & { reimburse?: unknown; expenses?: unknown; openMeals?: unknown };
    for (const k of ["members", "rotation", "meals", "settlements", "contributions", "guests", "favorites", "charges", "coTreasurers"] as const) {
      if (!Array.isArray(s[k])) (s as unknown as Record<string, unknown>)[k] = [];
    }
    if (!Array.isArray(s.plan) || !s.plan.length) s.plan = base.plan;
    if (!Array.isArray(raw.pastTours)) {
      // Older save: borrow the demo's past shifts only if their meals are in this save.
      const past = (base.pastTours ?? []).filter((t) => t.meals.every((pm) => !pm.mealId || s.meals.some((m) => m.id === pm.mealId)));
      const link = new Map(past.flatMap((t) => t.meals.filter((pm) => pm.mealId).map((pm) => [pm.mealId!, t.id] as const)));
      s.pastTours = past;
      s.meals = s.meals.map((m) => (link.has(m.id) ? { ...m, tourId: link.get(m.id) } : m));
    }
    if (s.tour) {
      const t = s.tour as typeof s.tour & { cook?: string | null };
      const days = Array.isArray(t.days) ? t.days : [];
      s.tour = {
        ...t,
        days,
        meals: Array.isArray(t.meals) ? t.meals.map((m) => ({ ...m, receipts: Array.isArray(m.receipts) ? m.receipts : [] })) : [],
        cooks: Array.isArray(t.cooks) && t.cooks.length === days.length ? t.cooks : days.map((_, i) => (i === 0 ? t.cook ?? null : null)),
        cookConfirmed: !!t.cookConfirmed,
        rotated: Array.isArray(t.rotated) ? t.rotated : [],
      };
      delete (s.tour as { cook?: unknown }).cook;
    }
    delete s.reimburse;
    delete s.expenses;
    delete s.openMeals;
    return s as Shift;
  }
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as AppData;
      // v1 is a preview: a save from an older demo is replaced so the new scenario shows.
      if (data.version === 2 && data.demo === DEMO_VERSION && Array.isArray(data.shifts) && data.shifts.length) return repair(data);
    }
  } catch {
    // Unreadable data falls through to the demo.
  }
  return demoData(todayLocal());
}

/** Wipe this phone's saved data. The crash screen uses it as a way out. */
export function clearSaved(): void {
  try {
    localStorage.removeItem(KEY);
    sessionStorage.clear();
  } catch {
    // Nothing more we can do.
  }
}

export interface Store {
  data: AppData;
  shift: Shift;
  today: string;
  /** Is the person on this phone the active shift's treasurer? */
  /** Main treasurer or an active co-treasurer of the active shift. */
  isTreasurer: boolean;
  /** Only the main treasurer adds or removes co-treasurers. */
  isMain: boolean;
  /** Can the person on this phone see the kitty balance? */
  seesKitty: boolean;
  updateShift: (change: (s: Shift) => Shift) => void;
  setData: (change: (d: AppData) => AppData) => void;
  /** Put a sample station back: the one in use, or the other kind. */
  resetDemo: (kind?: DemoKind) => void;
}

export const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setDataState] = useState<AppData>(load);
  const today = todayLocal();

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      // Private browsing or a full disk: the app still works for this visit.
    }
  }, [data]);

  const setData = useCallback((change: (d: AppData) => AppData) => setDataState((d) => change(d)), []);
  const updateShift = useCallback(
    (change: (s: Shift) => Shift) =>
      setDataState((d) => ({ ...d, shifts: d.shifts.map((s) => (s.id === d.activeShiftId ? tidy(change)(s) : s)) })),
    [],
  );
  const resetDemo = useCallback((kind?: DemoKind) => setDataState((d) => demoData(todayLocal(), kind ?? d.demoKind ?? "split")), []);
  const value = useStoreValue(data, today, updateShift, setData, resetDemo);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Every change runs the same tidy-up afterwards, on this phone or shared. */
export function tidy(change: (s: Shift) => Shift): (s: Shift) => Shift {
  return (s) => settleRotation(resplitReceipts(change(s)));
}

export function useStoreValue(
  data: AppData,
  today: string,
  updateShift: Store["updateShift"],
  setData: Store["setData"],
  resetDemo: Store["resetDemo"],
): Store {
  const shift = data.shifts.find((s) => s.id === data.activeShiftId) ?? data.shifts[0];
  const isTreasurer = canRunBooks(shift, data.meId, today);
  const isMain = isMainTreasurer(shift, data.meId);
  const seesKitty = isTreasurer || shift.crewSeesKitty;
  return useMemo(
    () => ({ data, shift, today, isTreasurer, isMain, seesKitty, updateShift, setData, resetDemo }),
    [data, shift, today, isTreasurer, isMain, seesKitty, updateShift, setData, resetDemo],
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

export function memberName(shift: Shift, id: string): string {
  if (id === "kitty") return "the kitty";
  return shift.members.find((m) => m.id === id)?.name ?? shift.guests.find((g) => g.id === id)?.name ?? "Former member";
}
