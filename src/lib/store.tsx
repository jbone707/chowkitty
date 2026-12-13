import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { demoData } from "./seed";
import { todayLocal } from "./format";
import { canRunBooks, isMainTreasurer } from "./roles";
import type { AppData, Shift } from "./types";

// v1 keeps the books on this device only. Shared crew accounts are the next step.

const KEY = "chowkitty:v1";

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw) as AppData;
      if (data.version === 1 && data.shifts.length) {
        // Older saves predate the crew visibility settings: default them off.
        return { ...data, shifts: data.shifts.map((s) => ({ ...s, crewSeesKitty: s.crewSeesKitty ?? false, crewSeesRotation: s.crewSeesRotation ?? false, roundUp: s.roundUp ?? false, coTreasurers: s.coTreasurers ?? [] })) };
      }
    }
  } catch {
    // Unreadable data falls through to the demo.
  }
  return demoData(todayLocal());
}

interface Store {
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
  /** Can the person on this phone see the whole cook rotation? */
  seesRotation: boolean;
  updateShift: (change: (s: Shift) => Shift) => void;
  setData: (change: (d: AppData) => AppData) => void;
  resetDemo: () => void;
}

const Ctx = createContext<Store | null>(null);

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
      setDataState((d) => ({ ...d, shifts: d.shifts.map((s) => (s.id === d.activeShiftId ? change(s) : s)) })),
    [],
  );
  const resetDemo = useCallback(() => setDataState(demoData(todayLocal())), []);

  const shift = data.shifts.find((s) => s.id === data.activeShiftId) ?? data.shifts[0];
  const isTreasurer = canRunBooks(shift, data.meId, today);
  const isMain = isMainTreasurer(shift, data.meId);
  const seesKitty = isTreasurer || shift.crewSeesKitty;
  const seesRotation = isTreasurer || shift.crewSeesRotation;
  const value = useMemo(
    () => ({ data, shift, today, isTreasurer, isMain, seesKitty, seesRotation, updateShift, setData, resetDemo }),
    [data, shift, today, isTreasurer, isMain, seesKitty, seesRotation, updateShift, setData, resetDemo],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

export function memberName(shift: Shift, id: string): string {
  if (id === "kitty") return "the kitty";
  return shift.members.find((m) => m.id === id)?.name ?? "Former member";
}
