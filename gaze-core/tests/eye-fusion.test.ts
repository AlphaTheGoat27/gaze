import { describe, expect, it } from "vitest";
import { EyeFusion, type EyeFusionResult } from "../src/fusion/eye-fusion";
import type { EyeMode, EyeSample } from "../src/types";

const STEP = 33;

type Frame = [left: EyeSample | null | undefined, right: EyeSample | null | undefined];

/** Runs `frames` samples at 30 Hz through the fusion and returns every result. */
function run(fusion: EyeFusion, frames: number, at: (i: number) => Frame, start = 0): EyeFusionResult[] {
  const out: EyeFusionResult[] = [];
  for (let i = 0; i < frames; i++) {
    const [l, r] = at(i);
    const res = fusion.update(l, r, start + i * STEP);
    if (res) out.push(res);
  }
  return out;
}

const last = <T>(items: T[]): T => {
  const item = items[items.length - 1];
  if (item === undefined) throw new Error("expected at least one result");
  return item;
};

const eye = (x: number, y: number, extra: Partial<EyeSample> = {}): EyeSample => ({ x, y, ...extra });

describe("EyeFusion: eyes that agree", () => {
  it("blends two equally reliable eyes to their midpoint", () => {
    const f = new EyeFusion({ mode: "both" });
    const res = last(run(f, 20, () => [eye(0.48, 0.5, { quality: 0.8 }), eye(0.52, 0.5, { quality: 0.8 })]));
    expect(res.point.x).toBeCloseTo(0.5, 2);
    expect(res.disagree).toBe(false);
    expect(res.driving).toBe("both");
  });
});

describe("EyeFusion: eyes that disagree", () => {
  const left = (q: number): EyeSample => eye(0.4, 0.5, { quality: q });
  const right = (q: number): EyeSample => eye(0.6, 0.5, { quality: q });

  it("auto follows the reliable eye and does not drop out", () => {
    const f = new EyeFusion({ mode: "auto" });
    const results = run(f, 40, () => [left(0.9), right(0.2)]);
    expect(results).toHaveLength(40);
    const res = last(results);
    expect(res.disagree).toBe(true);
    expect(res.driving).toBe("left");
    expect(res.point.x).toBeCloseTo(0.4, 1);
    expect(res.confidence.left).toBeGreaterThan(res.confidence.right);
  });

  it("auto follows the other eye when that one is the reliable one", () => {
    const f = new EyeFusion({ mode: "auto" });
    const res = last(run(f, 40, () => [left(0.2), right(0.9)]));
    expect(res.driving).toBe("right");
    expect(res.point.x).toBeCloseTo(0.6, 1);
  });

  it("left follows only the left eye, even when the right eye is the more reliable one", () => {
    const f = new EyeFusion({ mode: "left" });
    const res = last(run(f, 5, () => [left(0.1), right(1)]));
    expect(res.point).toEqual({ x: 0.4, y: 0.5 });
    expect(res.driving).toBe("left");
    expect(res.weights).toEqual({ left: 1, right: 0 });
  });

  it("right follows only the right eye", () => {
    const f = new EyeFusion({ mode: "right" });
    const res = last(run(f, 5, () => [left(1), right(0.1)]));
    expect(res.point).toEqual({ x: 0.6, y: 0.5 });
    expect(res.driving).toBe("right");
  });

  it("both blends by weight: between the eyes, closer to the more reliable one, never dropping out", () => {
    const f = new EyeFusion({ mode: "both" });
    // 0.1 apart: past the agree distance, but not by much, so the output is a real blend.
    const results = run(f, 40, () => [eye(0.45, 0.5, { quality: 0.8 }), eye(0.55, 0.5, { quality: 0.4 })]);
    expect(results).toHaveLength(40);
    const res = last(results);
    expect(res.point.x).toBeGreaterThan(0.45);
    expect(res.point.x).toBeLessThan(0.5);
    expect(res.weights.left).toBeGreaterThan(res.weights.right);
    expect(res.weights.left + res.weights.right).toBeCloseTo(1, 10);
  });

  it("both leans harder on the reliable eye as the eyes move further apart", () => {
    const near = new EyeFusion({ mode: "both" });
    const far = new EyeFusion({ mode: "both" });
    const a = last(run(near, 40, () => [eye(0.45, 0.5, { quality: 0.8 }), eye(0.55, 0.5, { quality: 0.4 })]));
    const b = last(run(far, 40, () => [eye(0.3, 0.5, { quality: 0.8 }), eye(0.7, 0.5, { quality: 0.4 })]));
    expect(b.weights.left).toBeGreaterThan(a.weights.left);
  });

  it("an eye whose estimate jumps around loses to a steady one", () => {
    const f = new EyeFusion({ mode: "auto" });
    const res = last(run(f, 60, (i) => [eye(0.4, 0.5, { quality: 0.8 }), eye(i % 2 === 0 ? 0.9 : 0.1, 0.5, { quality: 0.8 })]));
    expect(res.confidence.left).toBeGreaterThan(res.confidence.right * 3);
    expect(res.point.x).toBeLessThan(0.55);
  });
});

describe("EyeFusion: closed and missing eyes", () => {
  it("down-weights a closed eye to nothing even when the eyes agree", () => {
    const f = new EyeFusion({ mode: "both" });
    const res = last(run(f, 20, () => [eye(0.48, 0.5, { openness: 0.3 }), eye(0.52, 0.5, { openness: 0.05 })]));
    expect(res.confidence.right).toBe(0);
    expect(res.confidence.left).toBeGreaterThan(0.5);
    expect(res.point.x).toBeCloseTo(0.48, 2);
  });

  it("gives a half-closed eye less weight than an open one", () => {
    const f = new EyeFusion({ mode: "both" });
    const res = last(run(f, 20, () => [eye(0.48, 0.5, { openness: 0.3 }), eye(0.52, 0.5, { openness: 0.17 })]));
    expect(res.confidence.right).toBeGreaterThan(0);
    expect(res.confidence.right).toBeLessThan(res.confidence.left);
    expect(res.point.x).toBeLessThan(0.5);
  });

  it("follows the one eye that has an estimate, whatever the mode", () => {
    for (const mode of ["auto", "both", "left", "right"] as EyeMode[]) {
      const f = new EyeFusion({ mode });
      const onlyRight = last(run(f, 3, () => [undefined, eye(0.7, 0.2)]));
      expect(onlyRight.point).toEqual({ x: 0.7, y: 0.2 });
      expect(onlyRight.driving).toBe("right");
      const onlyLeft = last(run(f, 3, () => [eye(0.3, 0.8), null], 1000));
      expect(onlyLeft.point).toEqual({ x: 0.3, y: 0.8 });
      expect(onlyLeft.confidence.right).toBe(0);
    }
  });

  it("returns null when neither eye has a usable estimate", () => {
    const f = new EyeFusion();
    expect(f.update(undefined, undefined, 0)).toBeNull();
    expect(f.update(eye(Number.NaN, 0.5), eye(0.5, Number.POSITIVE_INFINITY), 33)).toBeNull();
  });

  it("ignores a non-finite estimate and uses the other eye", () => {
    const f = new EyeFusion();
    const res = f.update(eye(Number.NaN, 0.5), eye(0.6, 0.4), 0);
    expect(res?.point).toEqual({ x: 0.6, y: 0.4 });
  });

  it("splits evenly when both eyes count for nothing", () => {
    const f = new EyeFusion({ mode: "both" });
    const res = f.update(eye(0.2, 0.5, { openness: 0.05 }), eye(0.8, 0.5, { openness: 0.05 }), 0);
    expect(res?.point.x).toBeCloseTo(0.5, 5);
  });
});

describe("EyeFusion: auto does not flip-flop", () => {
  const left = (q: number): EyeSample => eye(0.3, 0.5, { quality: q });
  const right = (q: number): EyeSample => eye(0.7, 0.5, { quality: q });
  const swapping = (i: number): Frame => (i % 2 === 0 ? [left(0.75), right(0.7)] : [left(0.7), right(0.75)]);

  it("keeps the same eye favoured while two nearly equal eyes swap places every frame", () => {
    const f = new EyeFusion({ mode: "auto" });
    const tail = run(f, 90, swapping).slice(30);
    expect(new Set(tail.map((r) => r.driving)).size).toBe(1);
    expect(tail.every((r) => r.weights.left > 0.5)).toBe(true);
    const xs = tail.map((r) => r.point.x);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(0.03);
  });

  it("switches to the other eye once it is clearly and lastingly better", () => {
    const f = new EyeFusion({ mode: "auto" });
    run(f, 30, () => [left(0.8), right(0.3)]);
    const results = run(f, 90, () => [left(0.2), right(0.95)], 30 * STEP);
    expect(last(results).driving).toBe("right");
    expect(last(results).point.x).toBeCloseTo(0.7, 1);
  });

  it("does not jump when it switches: the output moves gradually", () => {
    const f = new EyeFusion({ mode: "auto" });
    run(f, 30, () => [left(0.8), right(0.3)]);
    const xs = run(f, 60, () => [left(0.2), right(0.95)], 30 * STEP).map((r) => r.point.x);
    let biggestStep = 0;
    for (let i = 1; i < xs.length; i++) biggestStep = Math.max(biggestStep, Math.abs((xs[i] ?? 0) - (xs[i - 1] ?? 0)));
    // The eyes are 0.4 apart; a gradual switch never covers most of it in one 33 ms frame.
    expect(biggestStep).toBeLessThan(0.15);
  });

  it("both mode has no favourite and sits between the eyes in the same situation", () => {
    const f = new EyeFusion({ mode: "both" });
    const res = last(run(f, 90, swapping));
    expect(res.point.x).toBeGreaterThan(0.4);
    expect(res.point.x).toBeLessThan(0.6);
  });
});

describe("EyeFusion: modes and limits", () => {
  it("changing the mode applies on the very next frame without any warm-up", () => {
    const f = new EyeFusion({ mode: "auto" });
    run(f, 30, () => [eye(0.3, 0.5, { quality: 0.9 }), eye(0.7, 0.5, { quality: 0.9 })]);
    f.setMode("right");
    expect(f.mode).toBe("right");
    expect(f.update(eye(0.3, 0.5), eye(0.7, 0.5), 1000)?.point.x).toBe(0.7);
    f.setMode("left");
    expect(f.update(eye(0.3, 0.5), eye(0.7, 0.5), 1033)?.point.x).toBe(0.3);
  });

  it("always returns a point inside 0..1", () => {
    for (const mode of ["auto", "both", "left", "right"] as EyeMode[]) {
      const f = new EyeFusion({ mode });
      const results = run(f, 30, (i) => [eye(-0.6 + i * 0.01, 1.8), eye(1.7, -0.9 - i * 0.01)]);
      for (const r of results) {
        expect(r.point.x).toBeGreaterThanOrEqual(0);
        expect(r.point.x).toBeLessThanOrEqual(1);
        expect(r.point.y).toBeGreaterThanOrEqual(0);
        expect(r.point.y).toBeLessThanOrEqual(1);
        expect(r.confidence.left).toBeLessThanOrEqual(1);
        expect(r.confidence.left).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("treats an estimate far outside the screen as unreliable", () => {
    const f = new EyeFusion({ mode: "both" });
    const res = last(run(f, 20, () => [eye(0.5, 0.5), eye(1.4, 0.5)]));
    expect(res.confidence.left).toBeGreaterThan(res.confidence.right);
    expect(res.point.x).toBeLessThan(0.6);
  });

  it("restarts its smoothing after a long gap and after reset()", () => {
    const f = new EyeFusion({ mode: "auto" });
    run(f, 20, () => [eye(0.3, 0.5, { quality: 0.9 }), eye(0.7, 0.5, { quality: 0.1 })]);
    const afterGap = f.update(eye(0.3, 0.5, { quality: 0.5 }), eye(0.7, 0.5, { quality: 0.5 }), 10_000);
    expect(afterGap?.confidence.left).toBeCloseTo(0.5, 2);
    run(f, 10, () => [eye(0.3, 0.5, { quality: 0.9 }), eye(0.7, 0.5, { quality: 0.1 })], 11_000);
    f.reset();
    const fresh = f.update(eye(0.3, 0.5, { quality: 0.6 }), eye(0.7, 0.5, { quality: 0.6 }), 12_000);
    expect(fresh?.confidence.left).toBeCloseTo(0.6, 5);
  });

  it("uses a configured default quality for eyes that report none", () => {
    const f = new EyeFusion();
    f.configure({ defaultQuality: 0.3 });
    expect(f.update(eye(0.5, 0.5), eye(0.5, 0.5), 0)?.confidence.left).toBeCloseTo(0.3, 5);
  });
});