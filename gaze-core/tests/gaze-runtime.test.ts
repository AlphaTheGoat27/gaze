import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalibrationFailedError } from "../src/calibration/calibration-manager";
import { CameraManager } from "../src/camera/camera-manager";
import { GazeRuntime } from "../src/engine/gaze-runtime";
import { MockGazeEstimator } from "../src/test-utils/mock-estimator";

class FakeTrack {
  private readonly listeners = new Set<() => void>();
  addEventListener(_type: string, l: () => void) {
    this.listeners.add(l);
  }
  removeEventListener(_type: string, l: () => void) {
    this.listeners.delete(l);
  }
  stop() {}
  end() {
    for (const l of [...this.listeners]) l();
  }
}

class TrainableEstimator extends MockGazeEstimator {
  readonly train = vi.fn();
}

function activeCamera() {
  const track = new FakeTrack();
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  return { camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }), track };
}

function deniedCamera() {
  const err = new Error("denied");
  err.name = "NotAllowedError";
  return new CameraManager({ getUserMedia: vi.fn().mockRejectedValue(err) });
}

const viewport = () => ({ width: 1000, height: 1000 });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("GazeRuntime", () => {
  it("starts the mouse source without a camera and feeds samples into the engine", async () => {
    const mock = new MockGazeEstimator();
    const runtime = new GazeRuntime({ inputSource: "mouse", createEstimator: () => mock, getViewport: viewport, now: () => mock.lastTimestamp });
    await runtime.start();
    expect(runtime.isStarted()).toBe(true);
    expect(runtime.camera.status).toBe("idle");
    mock.emit({ x: 0.3, y: 0.6, timestamp: 10 });
    expect(runtime.engine.getState().gaze).toEqual({ x: 0.3, y: 0.6 });
    expect(runtime.engine.getState().inputSource).toBe("mouse");
    runtime.dispose();
    expect(runtime.isStarted()).toBe(false);
  });

  it("reports tracking loss from the periodic tick", async () => {
    let now = 0;
    const mock = new MockGazeEstimator();
    const runtime = new GazeRuntime({ inputSource: "mouse", createEstimator: () => mock, now: () => now, tickIntervalMs: 100 });
    const lost = vi.fn();
    runtime.engine.events.on("gaze:lost", lost);
    await runtime.start();
    mock.emit({ x: 0.5, y: 0.5, timestamp: 0 });
    now = 600;
    vi.advanceTimersByTime(100);
    expect(lost).toHaveBeenCalledWith({ timestamp: 600 });
    runtime.stop();
  });

  it("shares one start() while starting and resolves at once when already started", async () => {
    const create = vi.fn(() => new MockGazeEstimator());
    const runtime = new GazeRuntime({ inputSource: "mouse", createEstimator: create });
    const a = runtime.start();
    const b = runtime.start();
    await Promise.all([a, b]);
    await runtime.start();
    expect(create).toHaveBeenCalledTimes(1);
    runtime.stop();
  });

  it("uses the built-in mouse source by default", async () => {
    const runtime = new GazeRuntime({ inputSource: "mouse" });
    await runtime.start();
    expect(runtime.isStarted()).toBe(true);
    runtime.stop();
  });

  it("records a recoverable error when camera permission is denied", async () => {
    const create = vi.fn(() => new MockGazeEstimator());
    const runtime = new GazeRuntime({ camera: deniedCamera(), createEstimator: create });
    await runtime.start();
    expect(runtime.isStarted()).toBe(false);
    expect(runtime.engine.getState()).toMatchObject({ cameraStatus: "denied", error: "Camera permission was blocked.", cameraError: { code: "permission-denied" } });
    expect(create).not.toHaveBeenCalled();
    await expect(runtime.startCalibration()).rejects.toBeInstanceOf(CalibrationFailedError);
  });

  it("records a generic error when the camera cannot start", async () => {
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: vi.fn().mockRejectedValue(new Error("busy")) }) });
    await runtime.start();
    expect(runtime.engine.getState()).toMatchObject({ cameraStatus: "error", error: "The camera could not be started.", cameraError: { code: "unknown" } });
  });

  it("records the estimator error and releases the camera when the estimator fails", async () => {
    const { camera } = activeCamera();
    const runtime = new GazeRuntime({
      camera,
      createEstimator: () => {
        throw new Error("WebGazer failed to load");
      },
    });
    await runtime.start();
    expect(runtime.isStarted()).toBe(false);
    expect(camera.stream).toBeNull();
    expect(runtime.engine.getState()).toMatchObject({ cameraStatus: "error", error: "Eye tracking could not start. (WebGazer failed to load)", cameraError: { code: "tracker-start-failed" } });
  });

  it("stores non-Error failures as text", async () => {
    const runtime = new GazeRuntime({
      inputSource: "mouse",
      createEstimator: () => {
        throw "boom";
      },
    });
    await runtime.start();
    expect(runtime.engine.getState().error).toBe("Eye tracking could not start. (boom)");
  });

  it("marks tracking lost and stops when the camera disconnects", async () => {
    const { camera, track } = activeCamera();
    const mock = new MockGazeEstimator();
    const runtime = new GazeRuntime({ camera, createEstimator: () => mock, getViewport: viewport, now: () => 50 });
    const lost = vi.fn();
    runtime.engine.events.on("gaze:lost", lost);
    await runtime.start();
    expect(runtime.engine.getState().cameraStatus).toBe("active");
    mock.emit({ x: 0.5, y: 0.5, timestamp: 0 });
    track.end();
    expect(runtime.engine.getState()).toMatchObject({ cameraStatus: "disconnected", isTracking: false });
    expect(lost).toHaveBeenCalledTimes(1);
    expect(runtime.isStarted()).toBe(false);
  });

  it("resolves calibration as good at once for the mouse source", async () => {
    const runtime = new GazeRuntime({ inputSource: "mouse", createEstimator: () => new MockGazeEstimator(), now: () => 7 });
    await expect(runtime.startCalibration()).resolves.toEqual({ quality: "good", timestamp: 7 });
    expect(runtime.engine.getState()).toMatchObject({ calibrationStatus: "complete", calibrationQuality: "good" });
  });

  it("runs webcam calibration, trains the estimator and mirrors status into gaze state", async () => {
    const { camera } = activeCamera();
    const mock = new TrainableEstimator();
    const grid = [
      { x: 0.1, y: 0.1 },
      { x: 0.9, y: 0.1 },
      { x: 0.5, y: 0.9 },
    ];
    const runtime = new GazeRuntime({
      camera,
      createEstimator: () => mock,
      getViewport: viewport,
      now: () => mock.lastTimestamp,
      calibration: { grid, settleMs: 0, sampleMs: 100, minSamplesPerPoint: 1 },
    });
    const script = Array.from({ length: 100 }, (_, i) => ({ x: 0.5, y: 0.5, timestamp: i * 10 }));
    const promise = runtime.startCalibration();
    await vi.advanceTimersByTimeAsync(0);
    mock.play(script, 10);
    await vi.advanceTimersByTimeAsync(1000);
    const result = await promise;
    expect(runtime.engine.getState()).toMatchObject({ calibrationStatus: "complete", calibrationQuality: result.quality });
    expect(mock.train).toHaveBeenCalled();
    runtime.dispose();
    expect(runtime.engine.getState().calibrationStatus).toBe("idle");
  });

  it("switches input source, resets calibration and restarts when it was running", async () => {
    const create = vi.fn(() => new MockGazeEstimator());
    const { camera } = activeCamera();
    const runtime = new GazeRuntime({ camera, createEstimator: create });
    await runtime.start();
    await runtime.setInputSource("webcam");
    expect(create).toHaveBeenCalledTimes(1);
    await runtime.setInputSource("mouse");
    expect(runtime.inputSource).toBe("mouse");
    expect(runtime.isStarted()).toBe(true);
    expect(create).toHaveBeenLastCalledWith("mouse");
    expect(runtime.engine.getState()).toMatchObject({ inputSource: "mouse", calibrationStatus: "idle", error: null });
    runtime.stop();
    await runtime.setInputSource("webcam");
    expect(runtime.isStarted()).toBe(false);
  });

  it("passes blink-hold and processor settings through to the engine", () => {
    const runtime = new GazeRuntime({ inputSource: "mouse", blinkHold: { graceMs: 1500 }, config: { minCutoff: 0.6 } });
    expect(runtime.engine.blink.settings).toMatchObject({ enabled: true, graceMs: 1500 });
    runtime.setBlinkHold(false);
    expect(runtime.engine.blink.settings.enabled).toBe(false);
    runtime.configure({ beta: 2 });
    expect(runtime.engine.getConfig()).toMatchObject({ minCutoff: 0.6, beta: 2 });
    runtime.dispose();
  });
});