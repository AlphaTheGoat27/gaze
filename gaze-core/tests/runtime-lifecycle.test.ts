import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalibrationFailedError } from "../src/calibration/calibration-manager";
import { CameraManager } from "../src/camera/camera-manager";
import { GazeStartError } from "../src/camera/camera-error";
import { GazeRuntime } from "../src/engine/gaze-runtime";
import type { GazeEstimator } from "../src/estimator/gaze-estimator";
import { MockGazeEstimator } from "../src/test-utils/mock-estimator";

class FakeTrack {
  stopped = false;
  private readonly listeners = new Set<() => void>();
  addEventListener(_type: string, l: () => void) {
    this.listeners.add(l);
  }
  removeEventListener(_type: string, l: () => void) {
    this.listeners.delete(l);
  }
  stop() {
    this.stopped = true;
  }
  end() {
    for (const l of [...this.listeners]) l();
  }
}

function fakeStream() {
  const track = new FakeTrack();
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function named(name: string): Error {
  const err = new Error(name);
  err.name = name;
  return err;
}

/** Lets every pending promise step run (no timers advance). */
const flush = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("GazeRuntime start and stop", () => {
  it("opens one camera stream when start() is called twice (double mount)", async () => {
    const { stream } = fakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const create = vi.fn(() => new MockGazeEstimator());
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia }), createEstimator: create });
    const a = runtime.start();
    const b = runtime.start();
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(runtime.isStarted()).toBe(true);
    runtime.stop();
  });

  it("survives the React StrictMode order: start, stop, start", async () => {
    const first = fakeStream();
    const second = fakeStream();
    const requests = [deferred<MediaStream>(), deferred<MediaStream>()];
    let call = 0;
    const getUserMedia = vi.fn(() => requests[call++]?.promise ?? Promise.reject(new Error("unexpected extra call")));
    const estimators: MockGazeEstimator[] = [];
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia }),
      createEstimator: () => {
        const e = new MockGazeEstimator();
        estimators.push(e);
        return e;
      },
    });
    void runtime.start();
    await flush();
    runtime.dispose();
    const again = runtime.start();
    requests[0]?.resolve(first.stream);
    await flush();
    requests[1]?.resolve(second.stream);
    await again;
    expect(runtime.isStarted()).toBe(true);
    expect(runtime.camera.stream).toBe(second.stream);
    expect(first.track.stopped).toBe(true);
    expect(second.track.stopped).toBe(false);
    expect(estimators).toHaveLength(1);
    runtime.stop();
  });

  it("opens no camera at all when start() is cancelled in the same tick (StrictMode effect, cleanup, effect)", async () => {
    const { stream } = fakeStream();
    const getUserMedia = vi.fn().mockResolvedValue(stream);
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia }), createEstimator: () => new MockGazeEstimator() });
    void runtime.start();
    runtime.dispose();
    await runtime.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(runtime.isStarted()).toBe(true);
    runtime.stop();
  });

  it("is not started and holds no stream when stop() runs during a pending start", async () => {
    const { stream, track } = fakeStream();
    const request = deferred<MediaStream>();
    const create = vi.fn(() => new MockGazeEstimator());
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: () => request.promise }), createEstimator: create });
    const pending = runtime.start();
    await flush();
    runtime.stop();
    request.resolve(stream);
    await pending;
    expect(runtime.isStarted()).toBe(false);
    expect(track.stopped).toBe(true);
    expect(create).not.toHaveBeenCalled();
    expect(runtime.engine.getState().error).toBeNull();
    expect(runtime.camera.status).toBe("idle");
  });

  it("stops an estimator that finishes starting after stop()", async () => {
    const { stream } = fakeStream();
    const gate = deferred<void>();
    const estimator: GazeEstimator = {
      start: vi.fn(() => gate.promise),
      stop: vi.fn(),
      onRawGaze: () => () => undefined,
    };
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }), createEstimator: () => estimator });
    const pending = runtime.start();
    await flush();
    runtime.stop();
    gate.resolve();
    await pending;
    expect(runtime.isStarted()).toBe(false);
    expect(estimator.stop).toHaveBeenCalled();
    expect(runtime.camera.stream).toBeNull();
  });

  it("works for start, stop, start, stop, start", async () => {
    const streams = [fakeStream(), fakeStream(), fakeStream()];
    let i = 0;
    const getUserMedia = vi.fn(() => Promise.resolve(streams[i++]?.stream as MediaStream));
    const create = vi.fn(() => new MockGazeEstimator());
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia }), createEstimator: create });
    for (let round = 0; round < 3; round++) {
      await runtime.start();
      expect(runtime.isStarted()).toBe(true);
      expect(runtime.engine.getState().cameraStatus).toBe("active");
      if (round < 2) {
        runtime.stop();
        expect(runtime.isStarted()).toBe(false);
      }
    }
    expect(getUserMedia).toHaveBeenCalledTimes(3);
    expect(create).toHaveBeenCalledTimes(3);
    expect(streams[0]?.track.stopped).toBe(true);
    runtime.stop();
  });

  it("can start again after a failed start", async () => {
    const { stream } = fakeStream();
    const getUserMedia = vi.fn().mockRejectedValueOnce(named("NotReadableError")).mockResolvedValueOnce(stream);
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia }), createEstimator: () => new MockGazeEstimator() });
    await runtime.start();
    expect(runtime.isStarted()).toBe(false);
    await runtime.start();
    expect(runtime.isStarted()).toBe(true);
    expect(runtime.engine.getState()).toMatchObject({ error: null, cameraError: null });
    runtime.stop();
  });
});

describe("GazeRuntime error reporting", () => {
  it.each([
    ["NotAllowedError", "permission-denied", "denied", "Camera permission was blocked."],
    ["NotFoundError", "no-camera", "error", "No camera found."],
    ["NotReadableError", "camera-in-use", "error", "The camera could not be opened. Another app or tab is probably using it."],
    ["OverconstrainedError", "constraints", "error", "This camera does not support the requested video settings."],
  ])("shows %s in state, fires gaze:error and writes the diagnostics log", async (name: string, code: string, status: string, message: string) => {
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: vi.fn().mockRejectedValue(named(name)) }) });
    const seen = vi.fn();
    runtime.engine.events.on("gaze:error", seen);
    await runtime.start();
    const state = runtime.engine.getState();
    expect(state.cameraStatus).toBe(status);
    expect(state.cameraError).toMatchObject({ code, message });
    expect(state.cameraError?.hint).toBeTruthy();
    expect(state.error).toBe(message);
    expect(seen).toHaveBeenCalledWith(state.cameraError);
    const text = runtime.diagnostics.format();
    expect(text).toContain("start requested");
    expect(text).toContain(`(${code})`);
    expect(text).toContain(name);
  });

  it("maps a tracker start failure from the estimator and releases the camera", async () => {
    const { stream, track } = fakeStream();
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }),
      createEstimator: () => ({
        start: () => Promise.reject(new GazeStartError("tracker-load-failed", "network")),
        stop: () => {
          throw new TypeError("end() before begin()");
        },
        onRawGaze: () => () => undefined,
      }),
    });
    await runtime.start();
    expect(runtime.isStarted()).toBe(false);
    expect(track.stopped).toBe(true);
    expect(runtime.engine.getState()).toMatchObject({ cameraStatus: "error", cameraError: { code: "tracker-load-failed" } });
    expect(runtime.diagnostics.format()).toContain("stop failed");
  });

  it("forwards diagnostics entries to onDiagnostic and keeps them in memory", async () => {
    const lines: string[] = [];
    const { stream } = fakeStream();
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }),
      createEstimator: () => new MockGazeEstimator(),
      onDiagnostic: (e) => lines.push(e.event),
    });
    await runtime.start();
    expect(lines).toContain("start requested");
    expect(lines).toContain("stream active");
    expect(lines).toContain("tracking started");
    expect(runtime.diagnostics.getEntries().length).toBe(lines.length);
    runtime.stop();
  });

  it("reports the camera being unplugged", async () => {
    const { stream, track } = fakeStream();
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }), createEstimator: () => new MockGazeEstimator() });
    const seen = vi.fn();
    runtime.engine.events.on("gaze:error", seen);
    await runtime.start();
    track.end();
    expect(runtime.engine.getState().cameraError).toMatchObject({ code: "disconnected" });
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("GazeRuntime face detection", () => {
  it("reports faceDetected from gaze samples and logs when the face is lost", async () => {
    let now = 0;
    const mock = new MockGazeEstimator();
    const { stream } = fakeStream();
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }),
      createEstimator: () => mock,
      now: () => now,
      tickIntervalMs: 100,
    });
    await runtime.start();
    expect(runtime.faceVisible()).toBe(false);
    mock.emit({ x: 0.5, y: 0.5, timestamp: 0 });
    now = 50;
    vi.advanceTimersByTime(100);
    expect(runtime.faceVisible()).toBe(true);
    expect(runtime.engine.getState().faceDetected).toBe(true);
    now = 2000;
    vi.advanceTimersByTime(100);
    expect(runtime.engine.getState().faceDetected).toBe(false);
    const text = runtime.diagnostics.format();
    expect(text).toContain("first gaze sample, face detected");
    expect(text).toContain("face lost");
    runtime.stop();
  });
});

describe("GazeRuntime calibration readiness", () => {
  it("does not show a dot while the camera is still starting, and runs once it is active", async () => {
    const { stream } = fakeStream();
    const request = deferred<MediaStream>();
    const mock = new MockGazeEstimator();
    let now = 0;
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: () => request.promise }),
      createEstimator: () => mock,
      now: () => now,
      calibration: { grid: [{ x: 0.2, y: 0.2 }, { x: 0.8, y: 0.8 }], settleMs: 100, sampleMs: 300, minSamplesPerPoint: 2 },
    });
    const promise = runtime.startCalibration();
    promise.catch(() => undefined);
    await flush();
    expect(runtime.calibration.getState()).toMatchObject({ status: "running", phase: "starting-camera", point: null });
    request.resolve(stream);
    await flush();
    // No face check: the first dot shows as soon as the camera stream is active.
    expect(runtime.calibration.getState()).toMatchObject({ phase: "collecting", point: { x: 0.2, y: 0.2 } });
    const feed = setInterval(() => {
      now += 20;
      mock.emit({ x: 0.5, y: 0.5, timestamp: now });
    }, 20);
    await vi.advanceTimersByTimeAsync(2000);
    clearInterval(feed);
    await expect(promise).resolves.toBeDefined();
    runtime.stop();
  });

  it("ends as failed with the camera message, never a lone dot, when the camera is blocked", async () => {
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: vi.fn().mockRejectedValue(named("NotAllowedError")) }) });
    const points = vi.fn();
    runtime.calibration.events.on("calibration:point", points);
    const err: unknown = await runtime.startCalibration().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CalibrationFailedError);
    expect((err as CalibrationFailedError).code).toBe("not-ready");
    expect(points).not.toHaveBeenCalled();
    expect(runtime.calibration.getState()).toMatchObject({
      status: "failed",
      point: null,
      failure: { code: "not-ready", message: "Camera permission was blocked.", hint: expect.stringContaining("camera icon") },
    });
    expect(runtime.engine.getState().calibrationStatus).toBe("failed");
  });

  it("shows the first dot at once and never fails with no-face while no gaze arrives yet", async () => {
    const { stream } = fakeStream();
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }),
      createEstimator: () => new MockGazeEstimator(),
      calibration: { pollMs: 100 },
    });
    const promise = runtime.startCalibration();
    const outcome = promise.catch((e: unknown) => e);
    await flush();
    expect(runtime.calibration.getState()).toMatchObject({ status: "running", phase: "collecting", pointIndex: 0 });
    await vi.advanceTimersByTimeAsync(12000);
    // Still on a dot (extended, then the next one): no blocking face error, and the public state never says "no face".
    expect(runtime.calibration.getState()).toMatchObject({ status: "running", phase: "collecting", failure: null });
    expect(runtime.engine.getState().cameraError).toBeNull();
    expect(runtime.diagnostics.format()).toContain("point 1 extended");
    runtime.stop();
    expect(((await outcome) as CalibrationFailedError).code).toBe("camera-stopped");
  });

  it("still supports the opt-in face check (requireFace)", async () => {
    const { stream } = fakeStream();
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }),
      createEstimator: () => new MockGazeEstimator(),
      requireFace: true,
      calibration: { faceTimeoutMs: 500, pollMs: 100 },
    });
    const outcome = runtime.startCalibration().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1500);
    expect(((await outcome) as CalibrationFailedError).code).toBe("no-face");
    runtime.stop();
  });

  it("ends as failed when the user stops the camera during calibration", async () => {
    const { stream } = fakeStream();
    const mock = new MockGazeEstimator();
    let now = 0;
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) }),
      createEstimator: () => mock,
      now: () => now,
      calibration: { settleMs: 100, sampleMs: 300 },
    });
    const outcome = runtime.startCalibration().catch((e: unknown) => e);
    await flush();
    const feed = setInterval(() => {
      now += 20;
      mock.emit({ x: 0.5, y: 0.5, timestamp: now });
    }, 20);
    await vi.advanceTimersByTimeAsync(300);
    runtime.stop();
    await vi.advanceTimersByTimeAsync(300);
    clearInterval(feed);
    expect(((await outcome) as CalibrationFailedError).code).toBe("camera-stopped");
    expect(runtime.calibration.status).toBe("failed");
  });

  it("does not show dots when the user cancels while the camera is starting", async () => {
    const { stream } = fakeStream();
    const request = deferred<MediaStream>();
    const runtime = new GazeRuntime({ camera: new CameraManager({ getUserMedia: () => request.promise }), createEstimator: () => new MockGazeEstimator() });
    const points = vi.fn();
    runtime.calibration.events.on("calibration:point", points);
    const outcome = runtime.startCalibration().catch((e: unknown) => e);
    await flush();
    runtime.calibration.cancel();
    request.resolve(stream);
    await flush();
    expect(((await outcome) as CalibrationFailedError).code).toBe("cancelled");
    expect(points).not.toHaveBeenCalled();
    runtime.stop();
  });

  it("restarts the camera for a retry after the camera was stopped", async () => {
    const streams = [fakeStream(), fakeStream()];
    let i = 0;
    const runtime = new GazeRuntime({
      camera: new CameraManager({ getUserMedia: vi.fn(() => Promise.resolve(streams[i++]?.stream as MediaStream)) }),
      createEstimator: () => new MockGazeEstimator(),
      calibration: { pollMs: 100 },
    });
    await runtime.start();
    runtime.stop();
    const outcome = runtime.startCalibration().catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(1000);
    expect(runtime.isStarted()).toBe(true);
    expect(runtime.calibration.getState()).toMatchObject({ status: "running", phase: "collecting" });
    runtime.stop();
    expect(((await outcome) as CalibrationFailedError).code).toBe("camera-stopped");
  });
});
