import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GazeEngine } from "../src/engine/gaze-engine";
import { GazeRuntime } from "../src/engine/gaze-runtime";
import type { HeadFitSample } from "../src/head/head-compensator";
import type { HeadPose } from "../src/head/head-pose";
import { MockGazeEstimator } from "../src/test-utils/mock-estimator";
import type { RawGazePoint } from "../src/types";

const REF: HeadPose = { x: 0.5, y: 0.4, scale: 0.1, yaw: 0, pitch: 0, roll: 0 };
const viewport = () => ({ width: 1000, height: 1000 });
const still = (n = 30): HeadFitSample[] => Array.from({ length: n }, () => ({ pose: REF, residual: { x: 0, y: 0 } }));
const raw = (x: number, y: number, timestamp: number, pose?: HeadPose): RawGazePoint => ({ x, y, confidence: 1, timestamp, ...(pose ? { pose } : {}) });

function engine() {
  return new GazeEngine({ getViewport: viewport, config: { smoothingAlpha: 1, stability: "off" }, headCompensation: { poseSmoothing: 1 } });
}

describe("GazeEngine head compensation", () => {
  it("shifts published gaze for a head that moved since calibration", () => {
    const e = engine();
    e.head.fit(still());
    e.feedRaw(raw(0.5, 0.5, 0, { ...REF, x: 0.55 }));
    expect(e.getState().gaze?.x).toBeCloseTo(0.5 - 0.0925, 3);
  });

  it("does not shift gaze for samples without a pose, or while compensation is off", () => {
    const e = engine();
    e.head.fit(still());
    e.feedRaw(raw(0.5, 0.5, 0));
    expect(e.getState().gaze?.x).toBeCloseTo(0.5);
    e.head.setEnabled(false);
    e.feedRaw(raw(0.5, 0.5, 20, { ...REF, x: 0.55 }));
    expect(e.getState().gaze?.x).toBeCloseTo(0.5);
  });

  it("stops publishing gaze when the head is far from the calibration pose", () => {
    const e = engine();
    e.head.fit(still());
    e.feedRaw(raw(0.5, 0.5, 0, { ...REF, x: 0.8 }));
    expect(e.getState().gaze).toBeNull();
    expect(e.getState().isTracking).toBe(false);
    expect(e.head.getStatus().confidenceFactor).toBe(0);
  });

  it("captures mean calibrated gaze and pose between beginCapture and its stop function", () => {
    const e = engine();
    e.feedRaw(raw(0.9, 0.9, 0, REF));
    const stop = e.beginCapture();
    e.feedRaw(raw(0.2, 0.4, 20, REF));
    e.feedRaw(raw(0.4, 0.6, 40, { ...REF, x: 0.6 }));
    const capture = stop();
    e.feedRaw(raw(0.9, 0.9, 60, REF));
    expect(capture.count).toBe(2);
    expect(capture.point?.x).toBeCloseTo(0.3);
    expect(capture.point?.y).toBeCloseTo(0.5);
    expect(capture.pose?.x).toBeCloseTo(0.55);
  });

  it("returns an empty capture when nothing arrived", () => {
    expect(engine().beginCapture()()).toEqual({ point: null, pose: null, count: 0 });
  });
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function runtimeWith(mock: MockGazeEstimator, wait?: (ms: number) => Promise<void>, source: "webcam" | "mouse" = "webcam") {
  return new GazeRuntime({
    inputSource: source,
    useCamera: false,
    createEstimator: () => mock,
    getViewport: viewport,
    now: () => mock.lastTimestamp,
    config: { smoothingAlpha: 1, stability: "off" },
    headCompensation: { poseSmoothing: 1 },
    wait,
  });
}

describe("GazeRuntime head compensation", () => {
  it("learns a reference pose from calibration and compensates after it", async () => {
    const mock = new MockGazeEstimator();
    const grid = [
      { x: 0.2, y: 0.2 },
      { x: 0.8, y: 0.2 },
      { x: 0.2, y: 0.8 },
      { x: 0.8, y: 0.8 },
    ];
    const runtime = new GazeRuntime({
      inputSource: "webcam",
      useCamera: false,
      createEstimator: () => mock,
      getViewport: viewport,
      now: () => mock.lastTimestamp,
      config: { smoothingAlpha: 1, stability: "off" },
      headCompensation: { poseSmoothing: 1 },
      calibration: { grid },
    });
    const done = runtime.startCalibration();
    done.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    for (let i = 0; i < grid.length; i++) {
      const point = runtime.calibration.getState().point;
      await vi.advanceTimersByTimeAsync(600);
      for (let k = 0; k < 10; k++) if (point) mock.emit({ x: point.x, y: point.y, timestamp: i * 100 + k, pose: REF });
      await vi.advanceTimersByTimeAsync(1500);
    }
    await done;
    expect(runtime.calibration.headSamples).toHaveLength(40);
    expect(runtime.engine.head.hasReference).toBe(true);
    mock.emit({ x: 0.5, y: 0.5, timestamp: 9000, pose: { ...REF, x: 0.55 } });
    expect(runtime.engine.getState().gaze?.x).toBeCloseTo(0.5 - 0.0925, 2);
    runtime.dispose();
  });

  it("toggles compensation through setHeadCompensation", () => {
    const runtime = runtimeWith(new MockGazeEstimator());
    runtime.setHeadCompensation(false);
    expect(runtime.engine.head.enabled).toBe(false);
    runtime.setHeadCompensation(true);
    expect(runtime.engine.head.enabled).toBe(true);
  });

  it("recenter stores the offset to the target and re-anchors to the current pose", async () => {
    const mock = new MockGazeEstimator();
    let calls = 0;
    const wait = async (): Promise<void> => {
      calls++;
      if (calls === 2) for (let i = 0; i < 10; i++) mock.emit({ x: 0.4, y: 0.45, timestamp: i * 10, pose: { ...REF, x: 0.6 } });
    };
    const runtime = runtimeWith(mock, wait);
    await runtime.start();
    const result = await runtime.recenter({ x: 0.5, y: 0.5 }, { settleMs: 1, sampleMs: 1 });
    expect(result.samples).toBe(10);
    expect(result.offset.x).toBeCloseTo(0.1);
    expect(result.offset.y).toBeCloseTo(0.05);
    mock.emit({ x: 0.4, y: 0.45, timestamp: 500, pose: { ...REF, x: 0.6 } });
    expect(runtime.engine.getState().gaze?.x).toBeCloseTo(0.5);
    expect(runtime.engine.getState().gaze?.y).toBeCloseTo(0.5);
    runtime.dispose();
  });

  it("recenter defaults to the screen centre and shares one run between concurrent calls", async () => {
    const mock = new MockGazeEstimator();
    let calls = 0;
    const wait = async (): Promise<void> => {
      calls++;
      if (calls === 2) for (let i = 0; i < 6; i++) mock.emit({ x: 0.5, y: 0.5, timestamp: i, pose: REF });
    };
    const runtime = runtimeWith(mock, wait);
    await runtime.start();
    const [a, b] = await Promise.all([runtime.recenter(), runtime.recenter()]);
    expect(a).toBe(b);
    expect(calls).toBe(2);
    expect(a.offset.x).toBeCloseTo(0);
    runtime.dispose();
  });

  it("recenter rejects when tracking is not running", async () => {
    const runtime = runtimeWith(new MockGazeEstimator(), async () => undefined);
    await expect(runtime.recenter()).rejects.toThrow("not running");
  });

  it("recenter rejects when too few samples arrive and can be retried", async () => {
    const mock = new MockGazeEstimator();
    let calls = 0;
    const wait = async (): Promise<void> => {
      calls++;
      if (calls === 2) mock.emit({ x: 0.5, y: 0.5, timestamp: 1, pose: REF });
    };
    const runtime = runtimeWith(mock, wait);
    await runtime.start();
    await expect(runtime.recenter()).rejects.toThrow("Too few gaze samples");
    await expect(runtime.recenter()).rejects.toThrow("Too few gaze samples");
    runtime.dispose();
  });

  it("recenter does nothing for mouse input", async () => {
    const runtime = runtimeWith(new MockGazeEstimator(), async () => undefined, "mouse");
    await expect(runtime.recenter()).resolves.toEqual({ offset: { x: 0, y: 0 }, samples: 0 });
  });
});