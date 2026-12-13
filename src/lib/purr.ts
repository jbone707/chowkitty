// The landing page's purr (James, 2026-12-13): the phone vibrates for as long as the button is held.
// navigator.vibrate works on Android browsers; iPhone Safari has none, so there the purr is only the
// on-screen shake. A purr is short buzzes with tiny gaps, sent again before each pattern runs out so
// it lasts as long as the finger stays down, and cancelled the moment it lifts.

/** One purr cycle in milliseconds: buzz, rest, buzz, rest... (sums to PURR_CYCLE). */
export const PURR_PATTERN = [60, 25, 45, 25, 60, 25, 45, 115];
export const PURR_CYCLE = PURR_PATTERN.reduce((a, b) => a + b, 0);

export interface Purr {
  stop: () => void;
}

export function canVibrate(nav: Navigator | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  return !!nav && typeof nav.vibrate === "function";
}

/** Start purring now; call stop() on release. Safe to call where vibration isn't supported. */
export function startPurr(
  nav: Navigator | undefined = typeof navigator === "undefined" ? undefined : navigator,
  timers: { set: (f: () => void, ms: number) => unknown; clear: (id: unknown) => void } = {
    set: (f, ms) => setInterval(f, ms),
    clear: (id) => clearInterval(id as ReturnType<typeof setInterval>),
  },
): Purr {
  if (!canVibrate(nav)) return { stop: () => undefined };
  const buzz = () => {
    try {
      nav!.vibrate(PURR_PATTERN);
    } catch {
      // Some browsers throw when the page isn't allowed to vibrate; the shake still shows.
    }
  };
  buzz();
  const id = timers.set(buzz, PURR_CYCLE);
  let done = false;
  return {
    stop: () => {
      if (done) return;
      done = true;
      timers.clear(id);
      try {
        nav!.vibrate(0);
      } catch {
        // Nothing to stop.
      }
    },
  };
}

/**
 * Chrome on Android only lets a page vibrate after the person has tapped it once, and a finger that
 * is still down doesn't count as a tap until it lifts. So on a fresh page the first hold can't
 * vibrate: that first press "wakes the kitty" (a short purr as the finger lifts) and the next hold
 * purrs the whole time. Where the browser can't say, assume it's fine.
 */
export function needsWake(nav: Navigator | undefined = typeof navigator === "undefined" ? undefined : navigator): boolean {
  if (!canVibrate(nav)) return false;
  const ua = (nav as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return !!ua && !ua.hasBeenActive;
}

/** The short purr when the kitty wakes up. */
export const WAKE_PATTERN = [70, 30, 50, 30, 70, 30, 50];
