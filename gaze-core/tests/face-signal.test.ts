import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalibrationManager } from "../src/calibration/calibration-manager";
import { CameraManager } from "../src/camera/camera-manager";
import { GazeEngine } from "../src/engine/gaze-engine";
import { GazeRuntime } from "../src/engine/gaze-runtime";
import { WebGazerEstimator, type WebGazerLike } from "../src/estimator/webgazer-estimator";
import { MockGazeEstimator } from "../src/test-utils/mock-estimator";
import type { GazePoint } from "../src/types";
import { mesh } from "./helpers/face-mesh";

type Listener = (data: { x: number; y: number } | null, elapsed: number) => void;

/** A WebGazer stand-in. Without `landmarks` the tracker API is missing entirely. */
function fakeWebGazer(options: { landmarks?: () => number[][] | null } = {}) {
  let listener: Listener | null = null;
  const gazer: Record<string, unknown> = {
    setRegression: () => gazer,
    setGazeListener: (cb: Listener) => {
      listener = cb;
      return gazer;
    },
    begin: async () => undefined,
    end: () => undefined,
    recordScreenPosition: vi.fn(),
  };
  const landmarks = options.landmarks;
  if (landmarks) {
    gazer.getTracker = () => ({ getPositions: () => landmarks() });
    gazer.getVideoElementCanvas = () => ({ width: 640, height: 400 });
  }
  const push = (data: { x: number; y: number } | null): void => listener?.(data, 0);
  return { gazer: gazer as unknown as WebGazerLike, push };
}

function activeCamera(): CameraManager {
  const track = { addEventListener: () => undefined, removeEventListener: () => undefined, stop: () => undefined };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) });
}

const GRID_9: GazePoint[] = [0.1, 0.5, 0.9].flatMap((y) => [0.1, 0.5, 0.9].map((x) => ({ x, y })));

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("face signal", () => {
  it("detects the face from predictions when the landmarks API is missing", async () => {
    let now = 0;
    const { gazer, push } = fakeWebGazer();
    const estimator = new WebGazerEstimator({ loader: async () => gazer, getViewport: () => ({ width: 1000, height: 1000 }), now: () => now });
    await estimator.start();
    expect(estimator.faceStatus()).toMatchObject({ present: false, signal: "none" });
    now = 100;
    push({ x: 500, y: 500 });
    expect(estimator.faceStatus()).toMatchObject({ present: true, signal: "predictions", modelReady: true, framesAdvancing: true });
    now = 3000;
    expect(estimator.faceStatus().present).toBe(false);
  });

  it("detects the face from changing landmarks before WebGazer can predict (untrained regression)", async () => {
    let now = 0;
    let cx = 320;
    const { gazer, push } = fakeWebGazer({ landmarks: () => mesh({ cx }) });
    const estimator = new WebGazerEstimator({ loader: async () => gazer, now: () => now });
    await estimator.start();
    push(null); // WebGazer calls the listener with null on every frame until it has training data
    expect(estimator.faceStatus()).toMatchObject({ present: true, signal: "landmarks" });
    // Landmarks that stop changing are left over from the last tracked frame: the face is gone.
    now = 2000;
    expect(estimator.faceStatus().present).toBe(false);
    cx = 330;
    expect(estimator.faceStatus()).toMatchObject({ present: true, signal: "landmarks" });
  });

  it("reports the model as loading until frames arrive, then ready", async () => {
    let now = 0;
    const { gazer, push } = fakeWebGazer({ landmarks: () => null });
    const estimator = new WebGazerEstimator({ loader: async () => gazer, now: () => now });
    await estimator.start();
    now = 5000;
    expect(estimator.faceStatus()).toMatchObject({ modelReady: false, present: false });
    push(null);
    expect(estimator.faceStatus()).toMatchObject({ modelReady: true, framesAdvancing: true, present: false });
  });

  it("sets the public faceDetected state from landmarks while no gaze sample has arrived yet", async () => {
    let now = 0;
    let cx = 300;
    const { gazer, push } = fakeWebGazer({ landmarks: () => mesh({ cx }) });
    const runtime = new GazeRuntime({
      camera: activeCamera(),
      createEstimator: () => new WebGazerEstimator({ loader: async () => gazer, now: () => now }),
      now: () => now,
    });
    await runtime.start();
    expect(runtime.isStarted()).toBe(true);
    push(null);
    cx = 301;
    now = 100;
    vi.advanceTimersByTime(100);
    expect(runtime.engine.getState()).toMatchObject({ faceDetected: true, cameraError: null });
    expect(runtime.diagnostics.format()).toContain("face signal - landmarks");
    runtime.stop();
  });
});

describe("calibration without a face gate", () => {
  const GRID: GazePoint[] = [
    { x: 0.1, y: 0.1 },
    { x: 0.9, y: 0.1 },
    { x: 0.5, y: 0.9 },
    { x: 0.1, y: 0.9 },
  ];

  it("shows the loading state, not an error, while the optional face check's model loads", async () => {
    let ready = false;
    const manager = new CalibrationManager({ grid: GRID, settleMs: 0, sampleMs: 100, pollMs: 100, faceVisible: () => true, modelReady: () => ready });
    const outcome = manager.start().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5000);
    expect(manager.getState()).toMatchObject({ status: "running", phase: "loading-model", message: "Loading face tracking model..." });
    ready = true;
    await vi.advanceTimersByTimeAsync(100);
    expect(manager.getState().phase).toBe("collecting");
    manager.cancel();
    await outcome;
  });

  it("gives a dot without samples more time, shows a short note, then skips it instead of failing", async () => {
    const logs: string[] = [];
    const manager = new CalibrationManager({
      grid: GRID,
      settleMs: 0,
      sampleMs: 100,
      minSamplesPerPoint: 1,
      maxExtraMsPerPoint: 4000,
      pollMs: 100,
      diagnostics: (_s, event) => logs.push(event),
    });
    const outcome = manager.start().then(
      (r) => r,
      (e: unknown) => e,
    );
    // Dot 1 never gets samples.
    await vi.advanceTimersByTimeAsync(3500);
    expect(manager.getState()).toMatchObject({ pointIndex: 0, phase: "collecting", message: expect.stringContaining("Keep looking") });
    await vi.advanceTimersByTimeAsync(700);
    expect(manager.getState().pointIndex).toBe(1);
    const feed = setInterval(() => {
      const p = manager.getState().point;
      if (p) manager.addSample({ x: p.x, y: p.y, confidence: 1, timestamp: 0 });
    }, 20);
    await vi.advanceTimersByTimeAsync(2000);
    clearInterval(feed);
    expect(await outcome).toMatchObject({ quality: expect.any(String) });
    expect(manager.status).toBe("complete");
    expect(manager.sampleCounts[0]).toBe(0);
    expect(logs).toContain("point 1 skipped");
  });

  it("ends as poor with no correction, rather than failing, when almost no dot got samples", async () => {
    const manager = new CalibrationManager({ grid: GRID, settleMs: 0, sampleMs: 100, maxExtraMsPerPoint: 200, pollMs: 100 });
    const promise = manager.start();
    await vi.advanceTimersByTimeAsync(2000);
    await expect(promise).resolves.toMatchObject({ quality: "poor" });
    expect(manager.mapping).toBeNull();
  });

  it("uses pointDurationMs as the total time per dot and publishes it for the countdown ring", async () => {
    const manager = new CalibrationManager({ grid: GRID, settleMs: 600, pointDurationMs: 3000, minSamplesPerPoint: 0 });
    const promise = manager.start();
    promise.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    expect(manager.getState()).toMatchObject({ pointIndex: 0, pointDurationMs: 3000 });
    await vi.advanceTimersByTimeAsync(2900);
    expect(manager.getState().pointIndex).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(manager.getState().pointIndex).toBe(1);
    manager.cancel();
  });
});

/** Behaves like WebGazer: no predictions at all until it has been trained at least once. */
class UntrainedEstimator extends MockGazeEstimator {
  trained = 0;
  train(): void {
    this.trained++;
  }
}

describe("first calibration sticks", () => {
  it("trains an estimator that predicts nothing yet, then collects samples and applies the mapping on the first run", async () => {
    const mock = new UntrainedEstimator();
    let now = 0;
    const runtime = new GazeRuntime({
      useCamera: false,
      createEstimator: () => mock,
      now: () => now,
      getViewport: () => ({ width: 1000, height: 1000 }),
      calibration: { grid: GRID_9, settleMs: 100, sampleMs: 400, trainWithoutSamples: true },
    });
    const feed = setInterval(() => {
      now += 20;
      const target = runtime.calibration.getState().point;
      // Predictions only once trained, and off-target, so the fit has something to correct.
      if (mock.trained > 0 && target) mock.emit({ x: target.x * 0.9 + 0.03, y: target.y * 0.9 + 0.04, timestamp: now });
    }, 20);
    const promise = runtime.startCalibration();
    await vi.advanceTimersByTimeAsync(GRID_9.length * 500 + 1000);
    const result = await promise;
    clearInterval(feed);
    expect(mock.trained).toBeGreaterThan(0);
    expect(result.quality).not.toBe("poor");
    expect(runtime.calibration.sampleCounts.every((n) => n >= 5)).toBe(true);
    const mapping = runtime.calibration.mapping;
    expect(mapping).not.toBeNull();
    expect(runtime.diagnostics.format()).toContain("calibration applied");
    // Tuning, blink-hold and eye-mode changes keep the correction.
    runtime.configure({ minCutoff: 0.5, beta: 0.01 });
    runtime.setBlinkHold(false);
    runtime.configure({ eyeMode: "left" });
    now += 20;
    mock.emit({ x: 0.5 * 0.9 + 0.03, y: 0.5 * 0.9 + 0.04, timestamp: now });
    const gaze = runtime.engine.getState().rawGaze;
    expect(gaze?.x).toBeCloseTo(0.5, 1);
    expect(gaze?.y).toBeCloseTo(0.5, 1);
    expect(runtime.calibration.mapping).toBe(mapping);
    runtime.stop();
  });
});

describe("pointer hold when looking away", () => {
  function engine() {
    const e = new GazeEngine({ getViewport: () => ({ width: 1000, height: 1000 }) });
    const lost = vi.fn();
    e.events.on("gaze:lost", lost);
    return { e, lost };
  }

  it("holds the last position for off-screen samples instead of pinning the pointer to the edge", () => {
    const { e, lost } = engine();
    e.feedRaw({ x: 0.5, y: 0.5, confidence: 1, timestamp: 0 });
    const before = e.getState().gaze;
    for (let t = 30; t <= 1500; t += 30) e.feedRaw({ x: 1.6, y: 0.5, confidence: 1, timestamp: t });
    e.tick(1500);
    expect(e.getState().gaze).toEqual(before);
    expect(e.getState().isTracking).toBe(true);
    expect(lost).not.toHaveBeenCalled();
    // Samples stop (the face is really gone): gaze:lost after the tracking timeout.
    e.tick(2100);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("still clamps a small overshoot at the edge", () => {
    const { e } = engine();
    e.feedRaw({ x: 1.05, y: 0.5, confidence: 1, timestamp: 0 });
    expect(e.getState().gaze?.x).toBe(1);
  });

  it("holds the last position for low-confidence samples", () => {
    const { e } = engine();
    e.feedRaw({ x: 0.3, y: 0.3, confidence: 1, timestamp: 0 });
    const before = e.getState().gaze;
    e.feedRaw({ x: 0.9, y: 0.9, confidence: 0.15, timestamp: 30 });
    expect(e.getState().gaze).toEqual(before);
  });
});
