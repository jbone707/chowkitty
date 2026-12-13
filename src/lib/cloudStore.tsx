import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { blankShift } from "./blank";
import * as api from "./cloud";
import { todayLocal } from "./format";
import { canRunBooks } from "./roles";
import { Ctx, repairShift, tidy, useStoreValue, type Store } from "./store";
import { SyncedShift } from "./sync";
import type { AppData, MemberId, Shift } from "./types";

// One shared shift, kept live with the server (2026-12-13). Fills in the same Store the
// sample stations use, so every screen works the same. The server checks every save; this
// side only shows what was refused and why.

export interface CloudShift {
  shiftId: string;
  /** People on the crew list who have joined with their own sign-in. */
  joined: Set<MemberId>;
  /** A save the server refused or couldn't reach, in plain words. Empty when all is well. */
  note: string;
  clearNote: () => void;
  invite: (memberId: MemberId) => Promise<string>;
  removeAccess: (memberId: MemberId) => Promise<void>;
  /** A general invite for someone new to Chowkitty (not access to this shift). */
  invitePerson: (name: string) => Promise<{ link: string; personId: string }>;
  /** Wait until this phone's changes are saved (before asking the server to send a push about them). */
  saved: () => Promise<boolean>;
}

const CloudCtx = createContext<CloudShift | null>(null);

/** Shared-shift extras, or null on a sample station. */
export function useCloud(): CloudShift | null {
  return useContext(CloudCtx);
}

/** The same text for the same data whatever the key order (the database sorts keys its own way). */
function canonical(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}

const repairBase = blankShift("Station", "Shift", "Treasurer", "treasurer");

export function CloudStoreProvider({ shiftId, userId, first, meId, children, onGone }: {
  shiftId: string;
  userId: string;
  first: { doc: Shift; version: number };
  meId: MemberId;
  children: ReactNode;
  /** Called when this sign-in can no longer read the shift (taken off the crew). */
  onGone: () => void;
}) {
  const books = useMemo(
    () => new SyncedShift({ doc: repairShift(first.doc, repairBase), version: first.version }, {
      load: async () => {
        const s = await api.loadShift(shiftId);
        return { doc: repairShift(s.doc, repairBase), version: s.version };
      },
      save: (doc, version) => api.saveShift(shiftId, doc, version),
    }, api.classify),
    // One SyncedShift per shift; a new first copy for the same shift doesn't reset it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shiftId],
  );
  const doc = useSyncExternalStore((fn) => books.subscribe(fn), () => books.view());
  const [joined, setJoined] = useState<Set<MemberId>>(new Set());
  const gone = useRef(onGone);
  gone.current = onGone;

  const refreshJoined = useCallback(async () => {
    try {
      const rows = await api.linkedMembers(shiftId);
      if (!rows.some((r) => r.userId === userId)) return gone.current();
      setJoined(new Set(rows.map((r) => r.memberId)));
    } catch {
      // Shown next time it works.
    }
  }, [shiftId, userId]);

  // Live: another phone saved. Also catch up when the phone wakes or comes back online.
  useEffect(() => {
    void refreshJoined();
    const pull = () => {
      void books.refresh();
      void refreshJoined();
    };
    const stop = api.watchShift(shiftId, pull);
    const onVisible = () => document.visibilityState === "visible" && pull();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", pull);
    // A slow safety net in case a live update is missed.
    const t = setInterval(() => document.visibilityState === "visible" && pull(), 60_000);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", pull);
      clearInterval(t);
    };
  }, [books, shiftId, refreshJoined]);

  // A treasurer opening older books saves the filled-in copy once, so crew saves compare
  // against the same shape.
  const today = todayLocal();
  useEffect(() => {
    if (canRunBooks(books.view(), meId, today) && canonical(books.view()) !== canonical(first.doc)) {
      void books.update((s) => ({ ...s }));
    }
    // Once per shift opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [books]);

  const updateShift = useCallback((change: (s: Shift) => Shift) => void books.update(tidy(change)), [books]);
  // Shared books have no "view as" or sample reset; those live on the sample stations.
  const setData = useCallback((change: (d: AppData) => AppData) => void change, []);
  const resetDemo = useCallback(() => undefined, []);
  const data = useMemo<AppData>(() => ({ version: 2, meId, activeShiftId: doc.id, shifts: [doc] }), [doc, meId]);
  const value: Store = useStoreValue(data, today, updateShift, setData, resetDemo);

  const note = books.note || (books.waiting ? "Not saved yet: no signal. It saves when you're back online." : "");
  const cloudValue = useMemo<CloudShift>(() => ({
    shiftId,
    joined,
    note,
    clearNote: () => books.clearNote(),
    invite: (memberId) => api.createInvite(shiftId, memberId),
    invitePerson: (name) => api.invitePerson(shiftId, name),
    saved: () => books.settled(),
    removeAccess: async (memberId) => {
      await api.removeAccess(shiftId, memberId);
      await refreshJoined();
    },
  }), [shiftId, joined, note, books, refreshJoined]);

  return (
    <Ctx.Provider value={value}>
      <CloudCtx.Provider value={cloudValue}>{children}</CloudCtx.Provider>
    </Ctx.Provider>
  );
}
