import { describe, expect, it, vi } from "vitest";
import { FixationDetector } from "../src/fixation/fixation-detector";
import {
  autoFixationRadius,
  GazeLock,
  holdRadiusFor,
  type GazeLockInput,
} from "../src/lock/gaze-lock";
import type { GazePoint } from "../src/types";
import { gauss, jitter, rng } from "./helpers/noise";

const VIEWPORT = { width: 1280, height: 800 };
const CENTRE = { x: 640, y: 400 };
const STEP = 33;
/** Hold radius at the default strength on 1280x800: 11% of 800 px. */
const RADIUS = 88;

/** Feeds a lock with a scripted fixation flag; the centroid is the running mean of every point fed. */
function driver(lock = new GazeLock(), extra: Partial<GazeLockInput> = {}) {
  let sum = { x: 0, y: 0 };
  let n = 0;
  let t = 0;
  return {
    lock,
    feed(point: GazePoint, fixating: boolean) {
      sum = { x: sum.x + point.x, y: sum.y + point.y };
      n += 1;
      t += STEP;
      return lock.update({
        point,
        fixating,
        centroid: { x: sum.x / n, y: sum.y / n },
        now: t,
        viewport: VIEWPORT,
        ...extra,
      });
    },
  };
}

function whiteNoise(seed: number, sigma: number): () => GazePoint {
  const r = rng(seed);
  return () => ({
    x: CENTRE.x + sigma * gauss(r),
    y: CENTRE.y + sigma * gauss(r),
  });
}

/** A settled hold on the centre: 40 noise-free samples, fixating from the 5th. */
function settled(lock = new GazeLock(), extra: Partial<GazeLockInput> = {}) {
  const d = driver(lock, extra);
  for (let i = 0; i < 40; i++) d.feed(CENTRE, i >= 4);
  return d;
}

describe("holdRadiusFor and autoFixationRadius", () => {
  it("scales the hold radius from 6% to 16% of the shorter screen side", () => {
    expect(holdRadiusFor(0, VIEWPORT)).toBeCloseTo(48);
    expect(holdRadiusFor(0.5, VIEWPORT)).toBeCloseTo(RADIUS);
    expect(holdRadiusFor(1, VIEWPORT)).toBeCloseTo(128);
    expect(holdRadiusFor(Number.NaN, VIEWPORT)).toBeCloseTo(RADIUS);
    expect(holdRadiusFor(0, { width: 100, height: 100 })).toBe(24);
  });

  it("gives a 30 px fixation radius at 1280x800 and about 43 px at 2560x1440", () => {
    expect(autoFixationRadius({ width: 1280, height: 800 })).toBe(30);
    expect(autoFixationRadius({ width: 2560, height: 1440 })).toBeCloseTo(43.2);
  });
});

describe("GazeLock hold", () => {
  it("cuts the jitter of a noisy fixation to under 20% of the input", () => {
    const d = driver();
    const noise = whiteNoise(7, 20);
    const input: GazePoint[] = [];
    const output: GazePoint[] = [];
    for (let i = 0; i < 150; i++) {
      const p = noise();
      const out = d.feed(p, i >= 5);
      if (i >= 50) {
        input.push(p);
        output.push(out.point);
        expect(out.holding).toBe(true);
      }
    }
    expect(jitter(output)).toBeLessThan(0.2 * jitter(input));
  });

  it("eases onto the anchor instead of jumping when the hold engages", () => {
    const d = driver();
    for (let i = 0; i < 4; i++) d.feed({ x: 600, y: 400 }, false);
    const first = d.feed({ x: 680, y: 400 }, true);
    expect(first.holding).toBe(true);
    expect(first.point.x).toBeCloseTo(600); // the pointer shown last
    const second = d.feed({ x: 680, y: 400 }, true);
    expect(second.point.x).toBeGreaterThan(600);
    expect(second.point.x).toBeLessThan(680);
    let last = second;
    for (let i = 0; i < 30; i++) last = d.feed({ x: 680, y: 400 }, true);
    expect(last.holding).toBe(true);
    expect(last.point.x).toBeGreaterThan(670); // the anchor settles on where the user really looks
  });

  it("tolerates small eye movements within the hold radius", () => {
    const d = settled();
    for (const dx of [40, -50, 60, -30, 70, 0]) {
      const out = d.feed({ x: CENTRE.x + dx, y: CENTRE.y }, false);
      expect(out.holding).toBe(true);
      expect(Math.abs(out.point.x - CENTRE.x)).toBeLessThan(15);
    }
  });

  it("does not release on one 200 px outlier", () => {
    const d = settled();
    expect(d.feed({ x: CENTRE.x + 200, y: CENTRE.y }, false).holding).toBe(
      true,
    );
    const after = d.feed(CENTRE, false);
    expect(after.holding).toBe(true);
    expect(after.point.x).toBeCloseTo(CENTRE.x, 0);
  });

  it("releases within 150 ms on a sustained 150 px offset", () => {
    const d = settled();
    let released = -1;
    for (let i = 0; i < 10; i++) {
      if (!d.feed({ x: CENTRE.x + 150, y: CENTRE.y }, false).holding) {
        released = i;
        break;
      }
    }
    expect(released).toBeGreaterThanOrEqual(0);
    expect((released + 1) * STEP).toBeLessThanOrEqual(150);
  });

  it("releases a slow drift just outside the radius after the confirm time", () => {
    const d = settled();
    const states: boolean[] = [];
    for (let i = 0; i < 6; i++)
      states.push(d.feed({ x: CENTRE.x + 100, y: CENTRE.y }, false).holding);
    expect(states.slice(0, 3)).toEqual([true, true, true]);
    expect(states.at(-1)).toBe(false);
  });

  it("releases at once on a clear saccade and eases out without a jump", () => {
    const d = settled();
    const far = { x: CENTRE.x + 400, y: CENTRE.y };
    expect(d.feed(far, false).holding).toBe(true);
    const released = d.feed(far, false);
    expect(released.holding).toBe(false);
    expect(released.point.x).toBeCloseTo(CENTRE.x, 0); // starts from where the pointer was
    const easing = d.feed(far, false);
    expect(easing.point.x).toBeGreaterThan(CENTRE.x);
    expect(easing.point.x).toBeLessThan(far.x);
    d.feed(far, false);
    expect(d.feed(far, false).point).toEqual(far); // 80 ms later it follows the live point
  });

  it("needs a new fixation before it holds again", () => {
    const d = settled();
    const far = { x: CENTRE.x + 400, y: CENTRE.y };
    d.feed(far, true);
    expect(d.feed(far, true).holding).toBe(false);
    for (let i = 0; i < 5; i++) expect(d.feed(far, true).holding).toBe(false); // stale fixation flag
    d.feed(far, false);
    expect(d.feed(far, true).holding).toBe(true);
  });

  it("forgets the hold on reset and when turned off", () => {
    const lock = new GazeLock();
    const d = settled(lock);
    lock.reset();
    expect(lock.isHolding).toBe(false);
    const p = { x: 100, y: 100 };
    expect(d.feed(p, false).point).toEqual(p);
    settled(lock);
    lock.configure({ enabled: false });
    expect(lock.settings.enabled).toBe(false);
    const out = d.feed(p, true);
    expect(out).toMatchObject({ point: p, holding: false, anchor: null });
  });
});

describe("GazeLock snap to objects", () => {
  const region = { x: 670, y: 400 };
  const near = (p: GazePoint, r: number): GazePoint | null =>
    Math.hypot(p.x - region.x, p.y - region.y) <= r ? region : null;

  it("pulls the held pointer onto a nearby region centre", () => {
    const snapTarget = vi.fn(near);
    const d = settled(new GazeLock(), { snapTarget });
    const out = d.feed(CENTRE, false);
    expect(out.holding).toBe(true);
    expect(out.point).toEqual(region);
    expect(out.anchor?.x).toBeCloseTo(CENTRE.x); // the anchor itself is the real gaze
  });

  it("does not snap while not holding, when off, or when the region is too far", () => {
    const snapTarget = vi.fn(near);
    const d = driver(new GazeLock(), { snapTarget });
    for (let i = 0; i < 4; i++) d.feed(CENTRE, false);
    expect(snapTarget).not.toHaveBeenCalled();
    const off = settled(new GazeLock({ snap: false }), { snapTarget });
    expect(off.feed(CENTRE, false).point.x).toBeCloseTo(CENTRE.x);
    const far = settled(new GazeLock(), {
      snapTarget: (p, r) =>
        Math.hypot(p.x - 800, p.y - 400) <= r ? { x: 800, y: 400 } : null,
    });
    expect(far.feed(CENTRE, false).point.x).toBeCloseTo(CENTRE.x);
  });
});

describe("GazeLock with the fixation detector", () => {
  it("engages on a real fixation and keeps the pointer still", () => {
    const fixation = new FixationDetector(30, 150, 45);
    const lock = new GazeLock();
    const noise = whiteNoise(3, 5);
    const input: GazePoint[] = [];
    const output: GazePoint[] = [];
    for (let i = 0; i < 90; i++) {
      const p = noise();
      fixation.update(p, i * STEP);
      const out = lock.update({
        point: p,
        fixating: fixation.isFixating,
        centroid: fixation.centroid,
        now: i * STEP,
        viewport: VIEWPORT,
      });
      if (i >= 30) {
        input.push(p);
        output.push(out.point);
      }
    }
    expect(lock.isHolding).toBe(true);
    expect(jitter(output)).toBeLessThan(0.2 * jitter(input));
  });
});
