import { describe, expect, it } from "vitest";
import { BlinkDetector, DEFAULT_BLINK_HOLD, eyeAspectRatio, lookDownThresholdScale } from "../src/blink/blink-detector";
import { mesh } from "./helpers/face-mesh";

describe("eyeAspectRatio", () => {
  it("reads the eye aspect ratio of both eyes from the face mesh", () => {
    expect(eyeAspectRatio(mesh({ ear: 0.3 }))).toBeCloseTo(0.3, 5);
    expect(eyeAspectRatio(mesh({ ear: 0.05 }))).toBeCloseTo(0.05, 5);
  });

  it("does not change with head roll or face size", () => {
    expect(eyeAspectRatio(mesh({ ear: 0.28, roll: 0.3, eye: 120 }))).toBeCloseTo(0.28, 5);
  });

  it("returns null for missing, short or degenerate landmarks", () => {
    expect(eyeAspectRatio(null)).toBeNull();
    expect(eyeAspectRatio([[0, 0]])).toBeNull();
    const flat: number[][] = Array.from({ length: 468 }, () => [5, 5, 0]);
    expect(eyeAspectRatio(flat)).toBeNull();
    const broken = mesh();
    broken[160] = [Number.NaN, 0, 0];
    broken[385] = [Number.NaN, 0, 0];
    expect(eyeAspectRatio(broken)).toBeNull();
  });

  it("uses the other eye when one eye's landmarks are unusable", () => {
    const oneEye = mesh({ ear: 0.25 });
    oneEye[160] = [Number.NaN, 0, 0];
    expect(eyeAspectRatio(oneEye)).toBeCloseTo(0.25, 5);
  });
});

describe("BlinkDetector", () => {
  it("treats frames without eye data as open", () => {
    const d = new BlinkDetector();
    expect(d.update(undefined, 0)).toEqual({ hold: false, eyesClosed: false, closedFor: 0, overGrace: false });
    expect(d.update(Number.NaN, 10).hold).toBe(false);
  });

  it("holds closed frames at once and reports eyesClosed after minClosedMs", () => {
    const d = new BlinkDetector();
    expect(d.update(0.3, 0).hold).toBe(false);
    const first = d.update(0.05, 33);
    expect(first.hold).toBe(true);
    expect(first.eyesClosed).toBe(false);
    const later = d.update(0.05, 33 + DEFAULT_BLINK_HOLD.minClosedMs);
    expect(later.eyesClosed).toBe(true);
    expect(later.closedFor).toBe(DEFAULT_BLINK_HOLD.minClosedMs);
  });

  it("uses a higher threshold to reopen than to close (hysteresis)", () => {
    const d = new BlinkDetector();
    expect(d.update(0.2, 0).hold).toBe(false); // above 0.18: open
    expect(d.update(0.1, 33).hold).toBe(true);
    expect(d.update(0.2, 66).closedFor).toBe(33); // still closed: below the 0.22 reopen threshold
  });

  it("holds the first reopenSkipSamples frames after the eyes open", () => {
    const d = new BlinkDetector();
    d.update(0.05, 0);
    expect(d.update(0.3, 33)).toMatchObject({ hold: true, eyesClosed: false });
    expect(d.update(0.3, 66).hold).toBe(true);
    expect(d.update(0.3, 99).hold).toBe(false);
  });

  it("flags closures longer than graceMs and does not hold the reopening frames after one", () => {
    const d = new BlinkDetector({ ...DEFAULT_BLINK_HOLD, graceMs: 500 });
    d.update(0.05, 0);
    expect(d.update(0.05, 500).overGrace).toBe(false);
    expect(d.update(0.05, 501).overGrace).toBe(true);
    expect(d.update(0.3, 550).hold).toBe(false);
  });

  it("detects but never holds when disabled, and can be reconfigured and reset", () => {
    const d = new BlinkDetector();
    d.configure({ enabled: false });
    expect(d.settings.enabled).toBe(false);
    d.update(0.05, 0);
    const s = d.update(0.05, 100);
    expect(s).toMatchObject({ hold: false, eyesClosed: true });
    d.reset();
    expect(d.update(0.3, 200).hold).toBe(false);
  });
});

describe("lookDownThresholdScale", () => {
  it("is 1 above 40% of the screen and falls to lookDownScale at the bottom edge", () => {
    expect(lookDownThresholdScale(0.2)).toBe(1);
    expect(lookDownThresholdScale(0.4)).toBe(1);
    expect(lookDownThresholdScale(0.7)).toBeCloseTo(0.825);
    expect(lookDownThresholdScale(1)).toBeCloseTo(0.65);
    expect(lookDownThresholdScale(1, 1)).toBe(1);
    expect(lookDownThresholdScale(null)).toBe(1);
    expect(lookDownThresholdScale(Number.NaN)).toBe(1);
  });

  it("scales both thresholds for one frame", () => {
    const d = new BlinkDetector({ ...DEFAULT_BLINK_HOLD, minClosedMs: 0 });
    expect(d.update(0.14, 0, 0.65).hold).toBe(false); // 0.14 is above 0.18 * 0.65
    expect(d.update(0.14, 10).hold).toBe(true);
    expect(d.update(0.14, 20, Number.NaN).hold).toBe(true); // invalid scale counts as 1
  });
});
