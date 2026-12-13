import { describe, expect, it } from "vitest";
import { EDGE, REACH, pickSpot } from "./HungryCat";

// A repeatable stand-in for Math.random.
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

describe("where the cat's next snack goes", () => {
  it("never puts food on the money, under the cat, or the cat off screen (20,000 tries)", () => {
    const rnd = seeded(7);
    for (let i = 0; i < 20000; i++) {
      const catX = EDGE + rnd() * (360 - 2 * EDGE);
      // The pile just coughed up in front of the cat (the loop clears a pile before the next one).
      const piles = rnd() < 0.2 ? [] : [catX + (rnd() < 0.5 ? -1 : 1) * (REACH + rnd() * 40)];
      const money = piles.flatMap((p) => Array.from({ length: Math.floor(rnd() * 25) }, () => p + (rnd() - 0.5) * 40));
      const { foodX, goalX } = pickSpot(catX, money, rnd);
      expect(goalX).toBeGreaterThanOrEqual(EDGE);
      expect(goalX).toBeLessThanOrEqual(360 - EDGE);
      expect(Math.abs(goalX - foodX)).toBeLessThanOrEqual(REACH + 0.001);
      expect(Math.abs(foodX - catX)).toBeGreaterThanOrEqual(30);
      // The walk is real steps, so the cat never has to spin in place.
      expect(Math.abs(goalX - catX)).toBeGreaterThan(20);
      for (const m of money) expect(Math.abs(m - foodX), JSON.stringify({ catX, foodX, goalX, piles })).toBeGreaterThanOrEqual(45);
    }
  });

  it("food right next to the cat is never chosen, even when the random numbers want it", () => {
    let n = 0;
    const nearCat = () => (n++ < 39 ? (200 - 24) / 312 : 0.1); // the first 39 tries land on the cat
    const { foodX } = pickSpot(200, [], nearCat);
    expect(Math.abs(foodX - 200)).toBeGreaterThanOrEqual(70);
  });
});
