import { describe, expect, it, vi } from "vitest";
import { GazeStartError } from "../src/camera/camera-error";
import { WebGazerEstimator, type WebGazerLike } from "../src/estimator/webgazer-estimator";

function named(name: string): Error {
  const err = new Error(name);
  err.name = name;
  return err;
}

function deferred() {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function fakeGazer(overrides: Partial<WebGazerLike> = {}): WebGazerLike & { begin: ReturnType<typeof vi.fn>; end: ReturnType<typeof vi.fn>; stopVideo: ReturnType<typeof vi.fn> } {
  const gazer = {
    setRegression: vi.fn(() => gazer),
    setGazeListener: vi.fn(() => gazer),
    begin: vi.fn(() => Promise.resolve()),
    end: vi.fn(),
    stopVideo: vi.fn(),
    ...overrides,
  };
  return gazer as unknown as ReturnType<typeof fakeGazer>;
}

describe("WebGazerEstimator start-up failures", () => {
  it("reports a library that fails to load as tracker-load-failed", async () => {
    const lines: string[] = [];
    const est = new WebGazerEstimator({ loader: () => Promise.reject(new Error("chunk failed")), diagnostics: (_s, _e, _d, code) => code && lines.push(code) });
    await expect(est.start()).rejects.toMatchObject({ name: "GazeStartError", code: "tracker-load-failed" });
    expect(lines).toEqual(["tracker-load-failed"]);
  });

  it.each([
    ["NotAllowedError", "permission-denied"],
    ["NotFoundError", "no-camera"],
    ["NotReadableError", "camera-in-use"],
    ["OverconstrainedError", "constraints"],
    ["SomethingElse", "tracker-start-failed"],
  ])("maps a begin() rejection %s to %s and shuts WebGazer down", async (name: string, code: string) => {
    const gazer = fakeGazer({ begin: vi.fn(() => Promise.reject(named(name))) });
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer) });
    const err: unknown = await est.start().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(GazeStartError);
    expect((err as GazeStartError).code).toBe(code);
    expect(gazer.end).toHaveBeenCalled();
  });

  it("does not throw from stop() when WebGazer's end() throws because begin() never built its elements", async () => {
    const gazer = fakeGazer({
      begin: vi.fn(() => Promise.reject(named("NotAllowedError"))),
      end: vi.fn(() => {
        throw new TypeError("Cannot read properties of undefined (reading 'remove')");
      }),
      stopVideo: vi.fn(() => {
        throw new TypeError("no stream");
      }),
    });
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer) });
    await expect(est.start()).rejects.toMatchObject({ code: "permission-denied" });
    expect(() => est.stop()).not.toThrow();
  });
});

describe("WebGazerEstimator lifecycle", () => {
  it("calls begin() once when start() is called twice", async () => {
    const gazer = fakeGazer();
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer) });
    const a = est.start();
    const b = est.start();
    expect(b).toBe(a);
    await Promise.all([a, b]);
    await est.start();
    expect(gazer.begin).toHaveBeenCalledTimes(1);
  });

  it("undoes a begin() that finishes after stop()", async () => {
    const pending = deferred();
    const gazer = fakeGazer({ begin: vi.fn(() => pending.promise) });
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer) });
    const started = est.start();
    await Promise.resolve();
    await Promise.resolve();
    est.stop();
    const endsBefore = gazer.end.mock.calls.length;
    pending.resolve();
    await started;
    expect(gazer.end.mock.calls.length).toBeGreaterThan(endsBefore);
    expect(gazer.stopVideo).toHaveBeenCalled();
    est.stop();
  });

  it("stops WebGazer's own camera stream so the next start can open the camera again", async () => {
    const gazer = fakeGazer();
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer) });
    for (let round = 0; round < 3; round++) {
      await est.start();
      est.stop();
    }
    expect(gazer.begin).toHaveBeenCalledTimes(3);
    expect(gazer.stopVideo).toHaveBeenCalledTimes(3);
    expect(gazer.end).toHaveBeenCalledTimes(3);
  });

  it("starts a fresh begin() when start() follows a stop() during a pending start", async () => {
    const first = deferred();
    const begin = vi.fn().mockReturnValueOnce(first.promise).mockReturnValue(Promise.resolve());
    const gazer = fakeGazer({ begin });
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer) });
    const a = est.start();
    await Promise.resolve();
    await Promise.resolve();
    est.stop();
    const b = est.start();
    expect(b).not.toBe(a);
    first.resolve();
    await Promise.all([a, b]);
    expect(begin).toHaveBeenCalledTimes(2);
  });

  it("ignores gaze data that arrives after stop()", async () => {
    let listener: ((d: { x: number; y: number } | null) => void) | undefined;
    const gazer = fakeGazer({
      setGazeListener: vi.fn((cb: (d: { x: number; y: number } | null) => void) => {
        listener = cb;
        return gazer;
      }),
    });
    const est = new WebGazerEstimator({ loader: () => Promise.resolve(gazer), getViewport: () => ({ width: 100, height: 100 }) });
    const seen = vi.fn();
    est.onRawGaze(seen);
    await est.start();
    listener?.({ x: 10, y: 10 });
    est.stop();
    listener?.({ x: 20, y: 20 });
    expect(seen).toHaveBeenCalledTimes(1);
  });
});
