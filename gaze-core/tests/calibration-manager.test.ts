import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalibrationFailedError, CalibrationManager } from "../src/calibration/calibration-manager";
import type { CalibrationResult, GazePoint } from "../src/types";

const GRID: GazePoint[] = [
  { x: 0.1, y: 0.1 },
  { x: 0.9, y: 0.1 },
  { x: 0.5, y: 0.9 },
  { x: 0.1, y: 0.9 },
];

/** The timings these tests were written for (the defaults are now 400 ms settle and 1600 ms sampling). */
const TIMING = { settleMs: 500, sampleMs: 1500 };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** Start a run and feed `perPoint` samples inside each dot's collection window. */
function runCalibration(
  manager: CalibrationManager,
  options: { jitter: number; perPoint?: number; skipPoint?: number; offset?: number },
): { promise: Promise<CalibrationResult>; done: Promise<void> } {
  const promise = manager.start();
  promise.catch(() => undefined);
  const done = (async () => {
    await vi.advanceTimersByTimeAsync(0);
    const total = manager.getState().totalPoints;
    for (let index = 0; index < total; index++) {
      const point = manager.getState().point;
      await vi.advanceTimersByTimeAsync(600);
      if (point && index !== options.skipPoint) {
        for (let i = 0; i < (options.perPoint ?? 10); i++) {
          const sign = i % 2 === 0 ? 1 : -1;
          manager.addSample({
            x: point.x + (options.offset ?? 0) + sign * options.jitter,
            y: point.y + (options.offset ?? 0) - sign * options.jitter,
            confidence: 1,
            timestamp: i,
          });
        }
      }
      await vi.advanceTimersByTimeAsync(1500);
    }
  })();
  return { promise, done };
}
describe("CalibrationManager", () => {
  it("walks every point, then resolves with a good quality for stable samples", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID, now: () => 42 });
    const points: number[] = [];
    manager.events.on("calibration:point", ({ index }) => points.push(index));
    const complete = vi.fn();
    manager.events.on("calibration:complete", complete);
    const { promise, done } = runCalibration(manager, { jitter: 0.005 });
    await done;
    const result = await promise;
    expect(points).toEqual([0, 1, 2, 3]);
    expect(result.quality).toBe("good");
    expect(result.timestamp).toBe(42);
    expect(manager.status).toBe("complete");
    expect(manager.quality).toBe("good");
    expect(manager.mapping).not.toBeNull();
    expect(complete).toHaveBeenCalledWith(result);
  });

  it("ignores samples that arrive before the settle period ends", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID.slice(0, 3), minSamplesPerPoint: 1 });
    const promise = manager.start();
    promise.catch(() => undefined);
    manager.addSample({ x: 0.1, y: 0.1, confidence: 1, timestamp: 0 });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(500);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(promise).rejects.toBeInstanceOf(CalibrationFailedError);
  });

  it("reports poor quality for noisy samples and does not apply a mapping", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID });
    const { promise, done } = runCalibration(manager, { jitter: 0.35 });
    await done;
    expect((await promise).quality).toBe("poor");
    expect(manager.mapping).toBeNull();
  });

  it("fails and emits calibration:failed when a point gets too few samples", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID });
    const failed = vi.fn();
    manager.events.on("calibration:failed", failed);
    const { promise, done } = runCalibration(manager, { jitter: 0.005, skipPoint: 1 });
    await done;
    await expect(promise).rejects.toThrow(/Too few gaze samples at point 2/);
    expect(manager.status).toBe("failed");
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("returns the same promise when start() is called while running", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID });
    const a = manager.start();
    a.catch(() => undefined);
    expect(manager.start()).toBe(a);
    manager.reset();
    await vi.advanceTimersByTimeAsync(5000);
  });

  it("cancels a running calibration on reset()", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID });
    const promise = manager.start();
    promise.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(100);
    manager.reset();
    await vi.advanceTimersByTimeAsync(5000);
    await expect(promise).rejects.toThrow("Calibration cancelled");
    expect(manager.status).toBe("idle");
    expect(manager.getState().point).toBeNull();
  });

  it("can be run again after completing (recalibration)", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID });
    const first = runCalibration(manager, { jitter: 0.005 });
    await first.done;
    await first.promise;
    const second = runCalibration(manager, { jitter: 0.005 });
    await second.done;
    expect((await second.promise).quality).toBe("good");
  });

  it("calls train with the target for every collected sample", async () => {
    const train = vi.fn();
    const manager = new CalibrationManager({ ...TIMING, grid: GRID.slice(0, 3), train });
    const { promise, done } = runCalibration(manager, { jitter: 0.005, perPoint: 6 });
    await done;
    await promise;
    expect(train).toHaveBeenCalledTimes(18);
    expect(train).toHaveBeenCalledWith(GRID[0]);
  });

  it("notifies subscribers as state changes and corrects points with the fitted mapping", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID });
    const listener = vi.fn();
    const off = manager.subscribe(listener);
    expect(manager.correct({ x: 0.3, y: 0.3 })).toEqual({ x: 0.3, y: 0.3 });
    const { promise, done } = runCalibration(manager, { jitter: 0.005, offset: 0.1 });
    await done;
    await promise;
    expect(listener).toHaveBeenCalled();
    const corrected = manager.correct({ x: 0.6, y: 0.6 });
    expect(corrected.x).toBeCloseTo(0.5, 1);
    off();
  });

  it("ignores non-finite samples", async () => {
    const manager = new CalibrationManager({ ...TIMING, grid: GRID.slice(0, 3), minSamplesPerPoint: 1 });
    manager.addSample({ x: Number.NaN, y: 0, confidence: 1, timestamp: 0 });
    expect(manager.status).toBe("idle");
  });
});
