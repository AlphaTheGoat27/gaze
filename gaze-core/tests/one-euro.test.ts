import { describe, expect, it } from "vitest";
import { OneEuroFilter2D, smoothingFactor } from "../src/processor/one-euro";

const params = { minCutoff: 1, beta: 0, dCutoff: 1 };

describe("smoothingFactor", () => {
  it("grows with the cutoff and with the time step", () => {
    expect(smoothingFactor(1, 1 / 30)).toBeLessThan(smoothingFactor(5, 1 / 30));
    expect(smoothingFactor(1, 1 / 60)).toBeLessThan(smoothingFactor(1, 1 / 30));
    expect(smoothingFactor(1, 1 / 30)).toBeGreaterThan(0);
    expect(smoothingFactor(1, 1 / 30)).toBeLessThan(1);
  });

  it("stays finite for a zero cutoff", () => {
    expect(Number.isFinite(smoothingFactor(0, 1 / 30))).toBe(true);
  });
});

describe("OneEuroFilter2D", () => {
  it("passes the first sample through and converges to a constant input", () => {
    const f = new OneEuroFilter2D(params);
    expect(f.filter({ x: 0.2, y: 0.4 }, 0)).toEqual({ x: 0.2, y: 0.4 });
    let out = { x: 0, y: 0 };
    for (let i = 1; i <= 120; i++) out = f.filter({ x: 0.8, y: 0.6 }, i * 33);
    expect(out.x).toBeCloseTo(0.8, 3);
    expect(out.y).toBeCloseTo(0.6, 3);
  });

  it("follows a fast move with less lag when beta is higher", () => {
    const lagAfterJump = (beta: number): number => {
      const f = new OneEuroFilter2D({ minCutoff: 0.5, beta, dCutoff: 1 });
      f.filter({ x: 0, y: 0 }, 0);
      let out = { x: 0, y: 0 };
      for (let i = 1; i <= 3; i++) out = f.filter({ x: 1, y: 0 }, i * 33);
      return 1 - out.x;
    };
    expect(lagAfterJump(5)).toBeLessThan(lagAfterJump(0));
  });

  it("does not blow up on duplicate timestamps", () => {
    const f = new OneEuroFilter2D({ minCutoff: 0.5, beta: 2, dCutoff: 1 });
    f.filter({ x: 0.5, y: 0.5 }, 100);
    const out = f.filter({ x: 0.6, y: 0.5 }, 100);
    expect(Number.isFinite(out.x)).toBe(true);
    expect(out.x).toBeGreaterThanOrEqual(0.5);
    expect(out.x).toBeLessThanOrEqual(0.6);
  });

  it("starts again from the next sample after reset() and accepts new params", () => {
    const f = new OneEuroFilter2D(params);
    f.filter({ x: 0, y: 0 }, 0);
    f.reset();
    f.setParams({ minCutoff: 2, beta: 0, dCutoff: 1 });
    expect(f.filter({ x: 0.9, y: 0.1 }, 50)).toEqual({ x: 0.9, y: 0.1 });
  });
});
