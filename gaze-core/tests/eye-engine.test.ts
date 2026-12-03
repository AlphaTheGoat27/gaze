import { describe, expect, it } from "vitest";
import { GazeEngine } from "../src/engine/gaze-engine";
import { GazeRuntime } from "../src/engine/gaze-runtime";
import { MockGazeEstimator } from "../src/test-utils/mock-estimator";
import type { EyeSample, GazePoint, RawGazePoint } from "../src/types";

const viewport = () => ({ width: 1000, height: 1000 });
/** Near pass-through smoothing, same values as FAST_SMOOTHING_CONFIG in test-utils. */
const FAST_SMOOTHING_CONFIG = { medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5 } as const;
const STEP = 33;

const eye = (x: number, y: number, quality: number, openness?: number): EyeSample => ({ x, y, quality, ...(openness !== undefined ? { openness } : {}) });

/**
 * The failing case from real use: the left eye is on target, the right eye is off (eyes converged on a
 * near screen), and the old combined estimate sits halfway between them, where nobody is looking.
 */
function disagreeing(t: number): RawGazePoint {
  return { x: 0.7, y: 0.7, confidence: 1, timestamp: t, leftEye: eye(0.5, 0.5, 0.9), rightEye: eye(0.9, 0.9, 0.2) };
}

function feed(e: GazeEngine, frames: number, at: (t: number) => RawGazePoint, start = 0): number {
  let t = start;
  for (let i = 0; i < frames; i++) {
    e.feedRaw(at(t));
    t += STEP;
  }
  return t;
}

function engine(eyeMode?: "auto" | "both" | "left" | "right") {
  return new GazeEngine({ getViewport: viewport, config: { ...FAST_SMOOTHING_CONFIG, ...(eyeMode ? { eyeMode } : {}) } });
}

const near = (p: GazePoint | null | undefined, x: number, y: number, tolerance = 0.05): boolean =>
  !!p && Math.abs(p.x - x) <= tolerance && Math.abs(p.y - y) <= tolerance;

describe("GazeEngine eye fusion", () => {
  it("points where the reliable eye looks instead of at the combined estimate between the two eyes", () => {
    const e = engine();
    feed(e, 40, disagreeing);
    const s = e.getState();
    expect(s.isTracking).toBe(true);
    expect(near(s.gaze, 0.5, 0.5)).toBe(true);
    expect(s.drivingEye).toBe("left");
    expect(s.eyeConfidence?.left ?? 0).toBeGreaterThan(s.eyeConfidence?.right ?? 1);
  });

  it("publishes each eye's own point for debug views", () => {
    const e = engine();
    feed(e, 10, disagreeing);
    const s = e.getState();
    expect(near(s.eyePoints?.left, 0.5, 0.5, 0.001)).toBe(true);
    expect(near(s.eyePoints?.right, 0.9, 0.9, 0.001)).toBe(true);
  });

  it("applies a new eye mode live, without any calibration or restart", () => {
    const e = engine();
    let t = feed(e, 30, disagreeing);
    expect(e.getState().drivingEye).toBe("left");
    e.setConfig({ eyeMode: "right" });
    expect(e.getConfig().eyeMode).toBe("right");
    t = feed(e, 10, disagreeing, t);
    expect(near(e.getState().gaze, 0.9, 0.9)).toBe(true);
    expect(e.getState().drivingEye).toBe("right");
    e.setConfig({ eyeMode: "left" });
    feed(e, 10, disagreeing, t);
    expect(near(e.getState().gaze, 0.5, 0.5)).toBe(true);
  });

  it("starts in the mode given in its config", () => {
    const e = engine("right");
    feed(e, 10, disagreeing);
    expect(near(e.getState().gaze, 0.9, 0.9)).toBe(true);
  });

  it("falls back to an invalid eye mode of auto", () => {
    const e = engine();
    e.setConfig({ eyeMode: "third" as never });
    expect(e.getConfig().eyeMode).toBe("auto");
  });

  it("keeps the pointer on target when the eye it follows closes a little and the other is open", () => {
    const e = engine();
    const at = (t: number): RawGazePoint => ({
      x: 0.5,
      y: 0.5,
      confidence: 1,
      timestamp: t,
      eyeOpenness: 0.24,
      leftEye: eye(0.5, 0.5, 0.8, 0.12),
      rightEye: eye(0.52, 0.5, 0.8, 0.3),
    });
    feed(e, 30, at);
    const s = e.getState();
    expect(s.eyeConfidence?.left).toBe(0);
    expect(near(s.gaze, 0.52, 0.5, 0.01)).toBe(true);
  });

  it("uses the estimator's own point when there are no per-eye estimates", () => {
    const e = engine();
    feed(e, 10, (t) => ({ x: 0.3, y: 0.6, confidence: 1, timestamp: t }));
    const s = e.getState();
    expect(near(s.gaze, 0.3, 0.6, 0.001)).toBe(true);
    expect(s.drivingEye).toBeNull();
    expect(s.eyeConfidence).toBeNull();
    expect(s.eyePoints).toBeNull();
  });

  it("falls back to the estimator's own point when neither per-eye estimate is usable", () => {
    const e = engine();
    feed(e, 10, (t) => ({ x: 0.3, y: 0.6, confidence: 1, timestamp: t, leftEye: { x: Number.NaN, y: 0.5 } }));
    expect(near(e.getState().gaze, 0.3, 0.6, 0.001)).toBe(true);
    expect(e.getState().drivingEye).toBeNull();
  });

  it("hands calibration the fused point, not the combined estimate", () => {
    const e = engine();
    const seen: GazePoint[] = [];
    e.onRaw((r) => seen.push({ x: r.x, y: r.y }));
    feed(e, 40, disagreeing);
    const lastSeen = seen[seen.length - 1];
    expect(near(lastSeen, 0.5, 0.5, 0.02)).toBe(true);
  });

  it("maps each eye's point through the calibration mapping like the cursor", () => {
    const e = engine();
    e.setMapping({ ax: 1, bx: 0, cx: 0.1, ay: 0, by: 1, cy: 0 });
    feed(e, 10, disagreeing);
    const s = e.getState();
    expect(near(s.eyePoints?.left, 0.6, 0.5, 0.001)).toBe(true);
    expect(near(s.eyePoints?.right, 1, 0.9, 0.001)).toBe(true);
  });

  it("clears the eye information when tracking is lost or the engine is reset", () => {
    const e = engine();
    const t = feed(e, 10, disagreeing);
    expect(e.getState().drivingEye).not.toBeNull();
    e.forceLost(t);
    expect(e.getState().isTracking).toBe(false);
    expect(e.getState().drivingEye).toBeNull();
    expect(e.getState().eyePoints).toBeNull();
    feed(e, 5, disagreeing, t + 100);
    e.reset();
    expect(e.getState().drivingEye).toBeNull();
    expect(e.getState().eyeConfidence).toBeNull();
  });
});

describe("GazeRuntime eye mode", () => {
  it("changes the mode through configure() while running", async () => {
    const estimator = new MockGazeEstimator();
    const runtime = new GazeRuntime({
      inputSource: "mouse",
      useCamera: false,
      getViewport: viewport,
      config: FAST_SMOOTHING_CONFIG,
      createEstimator: () => estimator,
    });
    await runtime.start();
    runtime.configure({ eyeMode: "left" });
    for (let i = 0; i < 10; i++) {
      estimator.emit({ x: 0.7, y: 0.7, timestamp: i * STEP, leftEye: { x: 0.2, y: 0.3 }, rightEye: { x: 0.9, y: 0.9 } });
    }
    const gaze = runtime.engine.getState().gaze;
    expect(near(gaze, 0.2, 0.3, 0.01)).toBe(true);
    expect(runtime.engine.getState().drivingEye).toBe("left");
    runtime.dispose();
  });
});