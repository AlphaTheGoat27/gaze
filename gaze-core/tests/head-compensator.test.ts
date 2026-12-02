import { describe, expect, it, vi } from "vitest";
import { HeadCompensator, solveLinear, type HeadFitSample } from "../src/head/head-compensator";
import type { HeadPose } from "../src/head/head-pose";

const REF: HeadPose = { x: 0.5, y: 0.4, scale: 0.1, yaw: 0, pitch: 0, roll: 0 };
const CENTER = { x: 0.5, y: 0.5 };

/** `n` samples at the reference pose with no residual error. */
function stillSamples(n = 30): HeadFitSample[] {
  return Array.from({ length: n }, () => ({ pose: REF, residual: { x: 0, y: 0 } }));
}

function calibrated(config: ConstructorParameters<typeof HeadCompensator>[0] = {}): HeadCompensator {
  const c = new HeadCompensator({ poseSmoothing: 1, ...config });
  c.fit(stillSamples());
  return c;
}

describe("HeadCompensator.compensate", () => {
  it("passes gaze through until a reference pose exists", () => {
    const c = new HeadCompensator();
    const r = c.compensate(CENTER, { ...REF, x: 0.7 });
    expect(r).toEqual({ point: CENTER, confidenceFactor: 1 });
    expect(c.getStatus().calibrated).toBe(false);
    expect(c.getStatus().pose?.x).toBeCloseTo(0.7);
  });

  it("passes gaze through when the sample carries no pose", () => {
    const c = calibrated();
    expect(c.compensate(CENTER, undefined)).toEqual({ point: CENTER, confidenceFactor: 1 });
    expect(c.getStatus().pose).toBeNull();
  });

  it("leaves gaze unchanged when the head is at the calibration pose", () => {
    const c = calibrated();
    const r = c.compensate(CENTER, REF);
    expect(r.point.x).toBeCloseTo(0.5);
    expect(r.point.y).toBeCloseTo(0.5);
    expect(r.confidenceFactor).toBe(1);
  });

  it("shifts gaze opposite to image-x movement and with image-y movement, using the default gains", () => {
    const c = calibrated();
    const r = c.compensate(CENTER, { ...REF, x: 0.55, y: 0.44 });
    // dx = +0.5 inter-eye distances -> x - 0.0925. dy = +0.4 -> y + 0.126.
    expect(r.point.x).toBeCloseTo(0.5 - 0.0925, 3);
    expect(r.point.y).toBeCloseTo(0.5 + 0.126, 3);
    expect(c.getStatus().correction.x).toBeCloseTo(-0.0925, 3);
  });

  it("clamps the correction to maxCorrection and the result to the screen", () => {
    const c = calibrated({ hardLimits: { translation: 10, scale: 1, rotation: 1 } });
    const r = c.compensate({ x: 0.1, y: 0.5 }, { ...REF, x: 0.8 });
    // dx = 3 -> raw correction -0.555, clamped to -0.3, point clamped to 0
    expect(c.getStatus().correction.x).toBeCloseTo(-0.3);
    expect(r.point.x).toBe(0);
  });

  it("lowers confidence between the soft and hard limits and zeroes it beyond", () => {
    const c = calibrated();
    // translation hard limit 2, soft at 1: dx = 1.2 -> severity 0.6 -> (1 - 0.6) / 0.5
    expect(c.compensate(CENTER, { ...REF, x: 0.62 }).confidenceFactor).toBeCloseTo(0.8);
    expect(c.compensate(CENTER, { ...REF, x: 0.75 }).confidenceFactor).toBe(0);
  });

  it("zeroes confidence when the head turns, tilts or moves in depth past the limits", () => {
    const c = calibrated();
    expect(c.compensate(CENTER, { ...REF, yaw: 0.7 }).confidenceFactor).toBe(0);
    expect(c.compensate(CENTER, { ...REF, pitch: -0.7 }).confidenceFactor).toBe(0);
    expect(c.compensate(CENTER, { ...REF, roll: 0.65 }).confidenceFactor).toBe(0);
    expect(c.compensate(CENTER, { ...REF, scale: 0.2 }).confidenceFactor).toBe(0);
    expect(c.compensate(CENTER, { ...REF, scale: 0.11 }).confidenceFactor).toBe(1);
  });

  it("smooths the pose before using it", () => {
    const c = new HeadCompensator({ poseSmoothing: 0.5 });
    c.fit(stillSamples());
    c.compensate(CENTER, REF);
    c.compensate(CENTER, { ...REF, x: 0.6 });
    expect(c.getStatus().pose?.x).toBeCloseTo(0.55);
  });

  it("does nothing while disabled and resumes when re-enabled", () => {
    const c = calibrated();
    const listener = vi.fn();
    const off = c.subscribe(listener);
    c.setEnabled(false);
    expect(c.enabled).toBe(false);
    expect(c.compensate(CENTER, { ...REF, x: 0.7 })).toEqual({ point: CENTER, confidenceFactor: 1 });
    expect(c.getStatus().enabled).toBe(false);
    c.setEnabled(false);
    c.setEnabled(true);
    expect(c.getStatus().enabled).toBe(true);
    expect(c.compensate(CENTER, { ...REF, x: 0.55 }).point.x).toBeLessThan(0.5);
    expect(listener).toHaveBeenCalled();
    off();
    listener.mockClear();
    c.setEnabled(false);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe("HeadCompensator.fit", () => {
  /** Poses that wander in x and y around REF, with residuals that follow known gains. */
  function movingSamples(gainX: number, gainY: number, n = 60): HeadFitSample[] {
    return Array.from({ length: n }, (_, i) => {
      const pose = { ...REF, x: REF.x + 0.05 * Math.sin(i * 0.7), y: REF.y + 0.04 * Math.cos(i * 1.3) };
      const dx = (pose.x - REF.x) / REF.scale;
      const dy = (pose.y - REF.y) / REF.scale;
      return { pose, residual: { x: gainX * dx, y: gainY * dy } };
    });
  }

  it("sets the reference to the mean sample pose", () => {
    const c = new HeadCompensator();
    const fit = c.fit([...stillSamples(15), ...stillSamples(15).map((s) => ({ ...s, pose: { ...REF, x: 0.6 } }))]);
    expect(fit.reference?.x).toBeCloseTo(0.55);
    expect(c.hasReference).toBe(true);
  });

  it("keeps the default gains when the head barely moved", () => {
    const c = new HeadCompensator({ poseSmoothing: 1 });
    const fit = c.fit(stillSamples());
    expect(fit.learned).toEqual({ x: false, y: false });
    const r = c.compensate(CENTER, { ...REF, x: 0.55 });
    expect(r.point.x).toBeCloseTo(0.5 - 0.0925, 3);
  });

  it("learns nothing when the residuals do not depend on head pose", () => {
    const zero = Array.from({ length: 6 }, () => 0);
    const c = new HeadCompensator({ poseSmoothing: 1, defaultGains: { x: zero, y: zero } });
    const fit = c.fit(movingSamples(0, 0));
    expect(fit.learned).toEqual({ x: false, y: false });
    expect(fit.improvement.x).toBe(0);
  });

  it("learns to cancel the default gains when the residuals show they overcorrect", () => {
    const c = new HeadCompensator({ poseSmoothing: 1 });
    const fit = c.fit(movingSamples(0, 0));
    expect(fit.learned.x).toBe(true);
    const ref = fit.reference;
    if (!ref) throw new Error("expected a reference pose");
    c.compensate(CENTER, { ...ref, x: ref.x + 0.05 });
    expect(Math.abs(c.getStatus().correction.x)).toBeLessThan(0.02);
  });

  it("learns gains from calibration samples that moved the head", () => {
    const c = new HeadCompensator({ poseSmoothing: 1 });
    const fit = c.fit(movingSamples(0.3, 0.5));
    expect(fit.learned).toEqual({ x: true, y: true });
    expect(fit.improvement.x).toBeGreaterThan(0.9);
    expect(fit.improvement.y).toBeGreaterThan(0.9);
    const ref = fit.reference;
    expect(ref).not.toBeNull();
    if (!ref) return;
    // A shift of 0.5 inter-eye distances should now move gaze by about +0.15 in x and +0.25 in y.
    c.compensate(CENTER, { ...ref, x: ref.x + 0.05, y: ref.y + 0.05 });
    const { correction } = c.getStatus();
    expect(correction.x).toBeGreaterThan(0.12);
    expect(correction.x).toBeLessThan(0.16);
    expect(correction.y).toBeGreaterThan(0.22);
    expect(correction.y).toBeLessThan(0.27);
  });

  it("falls back to defaults with too few samples or none", () => {
    const c = new HeadCompensator();
    expect(c.fit(movingSamples(0.3, 0.5, 10)).learned).toEqual({ x: false, y: false });
    expect(c.fit([]).reference).toBeNull();
    expect(c.hasReference).toBe(false);
  });
});

describe("HeadCompensator recenter and reset", () => {
  it("adds the recenter offset and re-anchors the reference pose", () => {
    const c = calibrated();
    c.rebase({ ...REF, x: 0.6 }, { x: 0.1, y: -0.05 });
    const r = c.compensate(CENTER, { ...REF, x: 0.6 });
    expect(r.point.x).toBeCloseTo(0.6);
    expect(r.point.y).toBeCloseTo(0.45);
    expect(c.getStatus().bias).toEqual({ x: 0.1, y: -0.05 });
    expect(c.getStatus().reference?.x).toBeCloseTo(0.6);
  });

  it("applies the offset even without a pose or reference, and keeps the old reference when none is given", () => {
    const c = new HeadCompensator();
    c.rebase(null, { x: 0.1, y: 0 });
    expect(c.hasReference).toBe(false);
    expect(c.compensate(CENTER, undefined).point.x).toBeCloseTo(0.6);
    expect(c.compensate(CENTER, REF).point.x).toBeCloseTo(0.6);
    const d = calibrated();
    d.rebase(null, { x: 0, y: 0.1 });
    expect(d.getStatus().reference?.x).toBeCloseTo(0.5);
  });

  it("forgets the reference, gains and offset on reset", () => {
    const c = calibrated();
    c.rebase(REF, { x: 0.1, y: 0.1 });
    c.reset();
    expect(c.hasReference).toBe(false);
    expect(c.getStatus().bias).toEqual({ x: 0, y: 0 });
    expect(c.compensate(CENTER, { ...REF, x: 0.7 }).point).toEqual(CENTER);
  });
});

describe("solveLinear", () => {
  it("solves a small system", () => {
    const w = solveLinear(
      [
        [2, 1],
        [1, 3],
      ],
      [5, 10],
    );
    expect(w?.[0]).toBeCloseTo(1);
    expect(w?.[1]).toBeCloseTo(3);
  });

  it("needs row pivoting and reports a singular system as null", () => {
    const w = solveLinear(
      [
        [0, 2],
        [4, 0],
      ],
      [2, 4],
    );
    expect(w).toEqual([1, 1]);
    expect(
      solveLinear(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeNull();
  });
});