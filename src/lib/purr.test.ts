import { describe, expect, it } from "vitest";
import { PURR_CYCLE, PURR_PATTERN, canVibrate, needsWake, startPurr } from "./purr";

function fakeTimers() {
  const live = new Map<number, () => void>();
  let n = 0;
  return {
    live,
    tick: () => [...live.values()].forEach((f) => f()),
    t: { set: (f: () => void) => (live.set(++n, f), n), clear: (id: unknown) => live.delete(id as number) },
  };
}

describe("purr", () => {
  it("buzzes at once, keeps buzzing while held, and stops on release", () => {
    const calls: unknown[] = [];
    const nav = { vibrate: (p: unknown) => (calls.push(p), true) } as unknown as Navigator;
    const ft = fakeTimers();
    const p = startPurr(nav, ft.t);
    expect(calls).toEqual([PURR_PATTERN]);
    ft.tick();
    ft.tick();
    expect(calls).toHaveLength(3);
    p.stop();
    expect(calls.at(-1)).toBe(0);
    expect(ft.live.size).toBe(0);
    p.stop();
    expect(calls).toHaveLength(4);
  });

  it("does nothing where the phone can't vibrate (iPhone Safari)", () => {
    const nav = {} as Navigator;
    expect(canVibrate(nav)).toBe(false);
    const ft = fakeTimers();
    startPurr(nav, ft.t).stop();
    expect(ft.live.size).toBe(0);
  });

  it("repeats before the pattern runs out", () => {
    expect(PURR_CYCLE).toBe(PURR_PATTERN.reduce((a, b) => a + b, 0));
  });

  it("asks for a wake tap only where the browser blocks vibration before the first tap", () => {
    const v = () => true;
    expect(needsWake({ vibrate: v, userActivation: { hasBeenActive: false } } as unknown as Navigator)).toBe(true);
    expect(needsWake({ vibrate: v, userActivation: { hasBeenActive: true } } as unknown as Navigator)).toBe(false);
    expect(needsWake({ vibrate: v } as unknown as Navigator)).toBe(false);
    expect(needsWake({ userActivation: { hasBeenActive: false } } as unknown as Navigator)).toBe(false);
  });
});
