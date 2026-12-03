import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalibrationFailedError, CalibrationManager } from "../src/calibration/calibration-manager";
import type { CalibrationResult, GazePoint } from "../src/types";

const GRID: GazePoint[] = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.5, y: 0.9 },
];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Feeds a sample every 20 ms so any collection window gets enough of them. */
function feeder(manager: CalibrationManager) {
  const timer = setInterval(() => manager.addSample({ x: 0.5, y: 0.5, confidence: 1, timestamp: 0 }), 20);
  return () => clearInterval(timer);
}

function begin(manager: CalibrationManager): { promise: Promise<CalibrationResult>; outcome: Promise<unknown> } {
  const promise = manager.start();
  const outcome = promise.then(
    (r) => r,
    (e: unknown) => e,
  );
  return { promise, outcome };
}

const FAST = { grid: GRID, settleMs: 100, sampleMs: 300, minSamplesPerPoint: 3, pollMs: 100 };

describe("CalibrationManager readiness", () => {
  it("fails at once with not-ready instead of showing a dot when the camera is not running", async () => {
    const manager = new CalibrationManager({ ...FAST, isReady: () => false });
    const points = vi.fn();
    manager.events.on("calibration:point", points);
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(0);
    const err = await outcome;
    expect(err).toBeInstanceOf(CalibrationFailedError);
    expect((err as CalibrationFailedError).code).toBe("not-ready");
    expect(points).not.toHaveBeenCalled();
    expect(manager.getState()).toMatchObject({ status: "failed", phase: "failed", point: null, failure: { code: "not-ready" } });
  });

  it("waits for the face before the first dot, then runs", async () => {
    let face = false;
    const manager = new CalibrationManager({ ...FAST, faceVisible: () => face });
    const stopFeed = feeder(manager);
    const { promise } = begin(manager);
    await vi.advanceTimersByTimeAsync(250);
    expect(manager.getState()).toMatchObject({ status: "running", phase: "waiting-for-face", point: null, message: "Looking for your face..." });
    face = true;
    await vi.advanceTimersByTimeAsync(150);
    expect(manager.getState().point).toEqual(GRID[0]);
    await vi.advanceTimersByTimeAsync(3000);
    stopFeed();
    await expect(promise).resolves.toMatchObject({ quality: expect.any(String) });
    expect(manager.status).toBe("complete");
  });

  it("fails with no-face and a clear message when no face ever appears", async () => {
    const manager = new CalibrationManager({ ...FAST, faceVisible: () => false, faceTimeoutMs: 500 });
    const failed = vi.fn();
    manager.events.on("calibration:failed", failed);
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(1000);
    const err = (await outcome) as CalibrationFailedError;
    expect(err.code).toBe("no-face");
    expect(err.message).toBe("We can't see your face. Check lighting and that your camera isn't covered.");
    expect(manager.getState()).toMatchObject({ status: "failed", point: null, message: err.message });
    expect(manager.getState().failure?.hint).toMatch(/Retry/);
    expect(failed).toHaveBeenCalledWith({ reason: err.message, code: "no-face" });
  });
});

describe("CalibrationManager face loss", () => {
  it("pauses on the current dot when the face is lost, then resumes and finishes", async () => {
    let face = true;
    const manager = new CalibrationManager({ ...FAST, faceVisible: () => face });
    const stopFeed = feeder(manager);
    const { promise } = begin(manager);
    await vi.advanceTimersByTimeAsync(250);
    face = false;
    await vi.advanceTimersByTimeAsync(300);
    const paused = manager.getState();
    expect(paused).toMatchObject({ status: "running", phase: "paused", pointIndex: 0 });
    expect(paused.point).toEqual(GRID[0]);
    expect(paused.message).toMatch(/lost sight of your face/);
    face = true;
    await vi.advanceTimersByTimeAsync(200);
    expect(manager.getState()).toMatchObject({ phase: "collecting", message: null });
    await vi.advanceTimersByTimeAsync(3000);
    stopFeed();
    await expect(promise).resolves.toBeDefined();
    expect(manager.status).toBe("complete");
  });

  it("does not count paused time as collection time", async () => {
    let face = true;
    const manager = new CalibrationManager({ ...FAST, faceVisible: () => face });
    const stopFeed = feeder(manager);
    const { promise } = begin(manager);
    promise.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(150);
    face = false;
    await vi.advanceTimersByTimeAsync(2000);
    expect(manager.getState().pointIndex).toBe(0);
    face = true;
    await vi.advanceTimersByTimeAsync(600);
    expect(manager.getState().pointIndex).toBe(1);
    stopFeed();
    manager.reset();
  });

  it("fails with no-face naming the point when the face stays lost too long", async () => {
    let face = true;
    const manager = new CalibrationManager({ ...FAST, faceVisible: () => face, pauseTimeoutMs: 500 });
    const stopFeed = feeder(manager);
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(150);
    face = false;
    await vi.advanceTimersByTimeAsync(1500);
    stopFeed();
    const err = (await outcome) as CalibrationFailedError;
    expect(err.code).toBe("no-face");
    expect(err.message).toMatch(/lost sight of your face at point 1/);
    expect(manager.status).toBe("failed");
  });

  it("fails with camera-stopped when the camera stops mid-run", async () => {
    let ready = true;
    const manager = new CalibrationManager({ ...FAST, isReady: () => ready, faceVisible: () => true });
    const stopFeed = feeder(manager);
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(150);
    ready = false;
    await vi.advanceTimersByTimeAsync(300);
    stopFeed();
    expect(((await outcome) as CalibrationFailedError).code).toBe("camera-stopped");
    expect(manager.getState().failure?.code).toBe("camera-stopped");
  });

  it("fails with camera-stopped when the camera stops while waiting for a face", async () => {
    let ready = true;
    const manager = new CalibrationManager({ ...FAST, isReady: () => ready, faceVisible: () => false });
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(150);
    ready = false;
    await vi.advanceTimersByTimeAsync(300);
    expect(((await outcome) as CalibrationFailedError).code).toBe("camera-stopped");
  });
});

describe("CalibrationManager failure handling", () => {
  it("ends as failed with cancelled when the user cancels", async () => {
    const manager = new CalibrationManager(FAST);
    const failed = vi.fn();
    manager.events.on("calibration:failed", failed);
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(150);
    manager.cancel();
    await vi.advanceTimersByTimeAsync(1000);
    expect(((await outcome) as CalibrationFailedError).code).toBe("cancelled");
    expect(manager.getState()).toMatchObject({ status: "failed", failure: { code: "cancelled", message: "Calibration was cancelled." } });
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("can be started again after a failure", async () => {
    const manager = new CalibrationManager({ ...FAST, minSamplesPerPoint: 1 });
    const first = begin(manager);
    await vi.advanceTimersByTimeAsync(150);
    manager.cancel();
    await vi.advanceTimersByTimeAsync(500);
    await first.outcome;
    const stopFeed = feeder(manager);
    const second = begin(manager);
    await vi.advanceTimersByTimeAsync(3000);
    stopFeed();
    await expect(second.promise).resolves.toBeDefined();
    expect(manager.status).toBe("complete");
  });

  it("turns an unexpected exception into an explicit failure", async () => {
    let calls = 0;
    const manager = new CalibrationManager({
      ...FAST,
      wait: (ms) => {
        calls++;
        if (calls === 2) return Promise.reject(new Error("timer exploded"));
        return new Promise((resolve) => setTimeout(resolve, ms));
      },
    });
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(500);
    const err = (await outcome) as CalibrationFailedError;
    expect(err.code).toBe("error");
    expect(err.message).toMatch(/timer exploded/);
    expect(manager.getState()).toMatchObject({ status: "failed", failure: { code: "error" } });
  });

  it("keeps calibrating when training the estimator throws", async () => {
    const logs: string[] = [];
    const manager = new CalibrationManager({
      ...FAST,
      train: () => {
        throw new Error("no face features");
      },
      diagnostics: (_s, event) => logs.push(event),
    });
    const stopFeed = feeder(manager);
    const { promise } = begin(manager);
    await vi.advanceTimersByTimeAsync(3000);
    stopFeed();
    await expect(promise).resolves.toBeDefined();
    expect(logs.filter((l) => l === "estimator training failed")).toHaveLength(1);
  });

  it("reports the failing point and the sample count when a point gets too few samples", async () => {
    const manager = new CalibrationManager(FAST);
    const { outcome } = begin(manager);
    await vi.advanceTimersByTimeAsync(600);
    const err = (await outcome) as CalibrationFailedError;
    expect(err.code).toBe("too-few-samples");
    expect(err.message).toMatch(/point 1 \(0\)/);
    expect(manager.getState().failure?.hint).toMatch(/Retry/);
  });

  it("shows a starting-camera state before a run and ignores abort when nothing is happening", () => {
    const manager = new CalibrationManager(FAST);
    manager.abort("cancelled");
    expect(manager.status).toBe("idle");
    manager.setPreparing("Starting camera...");
    expect(manager.getState()).toMatchObject({ status: "running", phase: "starting-camera", point: null, message: "Starting camera..." });
    manager.abort("not-ready", "No camera found.", "Plug one in.");
    expect(manager.getState().failure).toEqual({ code: "not-ready", message: "No camera found.", hint: "Plug one in." });
  });

  it("logs each point start and finish to diagnostics", async () => {
    const logs: string[] = [];
    const manager = new CalibrationManager({ ...FAST, diagnostics: (_s, event) => logs.push(event) });
    manager.setDiagnostics((_s, event) => logs.push(event));
    const stopFeed = feeder(manager);
    const { promise } = begin(manager);
    await vi.advanceTimersByTimeAsync(3000);
    stopFeed();
    await promise;
    expect(logs).toContain("point 1/3 started");
    expect(logs).toContain("point 3/3 finished");
    expect(logs).toContain("calibration complete");
  });
});
