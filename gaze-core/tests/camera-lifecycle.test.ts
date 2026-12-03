import { describe, expect, it, vi } from "vitest";
import { CameraManager } from "../src/camera/camera-manager";
import { cameraError, cameraErrorCodeFromName, cameraStatusFor, describeCameraError, GazeStartError } from "../src/camera/camera-error";
import type { CameraErrorCode } from "../src/types";

class FakeTrack {
  stopped = false;
  addEventListener() {}
  removeEventListener() {}
  stop() {
    this.stopped = true;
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

function named(name: string, message = name): Error {
  const err = new Error(message);
  err.name = name;
  return err;
}

describe("camera errors", () => {
  it.each<[string, CameraErrorCode, "denied" | "error", RegExp]>([
    ["NotAllowedError", "permission-denied", "denied", /blocked/],
    ["PermissionDeniedError", "permission-denied", "denied", /blocked/],
    ["SecurityError", "insecure-context", "denied", /secure/],
    ["NotFoundError", "no-camera", "error", /No camera found/],
    ["DevicesNotFoundError", "no-camera", "error", /No camera found/],
    ["NotReadableError", "camera-in-use", "error", /Another app or tab/],
    ["TrackStartError", "camera-in-use", "error", /Another app or tab/],
    ["AbortError", "camera-in-use", "error", /Another app or tab/],
    ["OverconstrainedError", "constraints", "error", /video settings/],
    ["TypeError", "unknown", "error", /could not be started/],
  ])("maps %s to %s with a readable message and a fix", async (name: string, code: CameraErrorCode, status: "denied" | "error", message: RegExp) => {
    const camera = new CameraManager({ getUserMedia: vi.fn().mockRejectedValue(named(name)) });
    await camera.start();
    expect(camera.status).toBe(status);
    expect(camera.error?.code).toBe(code);
    expect(camera.error?.message).toMatch(message);
    expect((camera.error?.hint ?? "").length).toBeGreaterThan(10);
    expect(cameraStatusFor(code)).toBe(status);
  });

  it("gives the permission fix in plain words", () => {
    expect(cameraError("permission-denied").hint).toBe("Click the camera icon in the address bar and allow access, then press Start camera.");
    expect(cameraError("camera-in-use").message).toContain("Another app or tab");
  });

  it("describes non-Error values and keeps their text for unknown failures", () => {
    expect(describeCameraError("boom").message).toBe("The camera could not be started. (boom)");
    expect(describeCameraError(null).code).toBe("unknown");
    expect(describeCameraError({ name: "NotFoundError" }).code).toBe("no-camera");
    expect(describeCameraError(new GazeStartError("tracker-load-failed")).code).toBe("tracker-load-failed");
    expect(cameraErrorCodeFromName("Whatever")).toBe("unknown");
  });

  it("reports an unsupported browser when getUserMedia does not exist", async () => {
    const camera = new CameraManager();
    await camera.start();
    expect(camera.status).toBe("error");
    expect(camera.error?.code).toBe("unsupported");
  });

  it("reports an insecure page before asking the browser", async () => {
    const getUserMedia = vi.fn();
    Object.defineProperty(globalThis, "window", { value: { isSecureContext: false }, configurable: true });
    try {
      const camera = new CameraManager({ getUserMedia });
      await camera.start();
      expect(camera.status).toBe("denied");
      expect(camera.error?.code).toBe("insecure-context");
      expect(getUserMedia).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(globalThis, "window");
    }
  });
});

describe("CameraManager lifecycle", () => {
  it("opens one stream when start() is called twice at once", async () => {
    const { stream } = fakeStream();
    const request = deferred<MediaStream>();
    const getUserMedia = vi.fn(() => request.promise);
    const camera = new CameraManager({ getUserMedia });
    const a = camera.start();
    const b = camera.start();
    expect(b).toBe(a);
    request.resolve(stream);
    await Promise.all([a, b]);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(camera.status).toBe("active");
    await camera.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("releases the stream when stop() is called while the browser is still asking", async () => {
    const { stream, track } = fakeStream();
    const request = deferred<MediaStream>();
    const camera = new CameraManager({ getUserMedia: vi.fn(() => request.promise) });
    const pending = camera.start();
    expect(camera.status).toBe("requesting");
    camera.stop();
    expect(camera.status).toBe("idle");
    request.resolve(stream);
    await pending;
    expect(track.stopped).toBe(true);
    expect(camera.status).toBe("idle");
    expect(camera.stream).toBeNull();
  });

  it("ignores a rejection that arrives after stop()", async () => {
    const request = deferred<MediaStream>();
    const camera = new CameraManager({ getUserMedia: vi.fn(() => request.promise) });
    const pending = camera.start();
    camera.stop();
    request.reject(named("NotAllowedError"));
    await pending;
    expect(camera.status).toBe("idle");
    expect(camera.error).toBeNull();
  });

  it("lets a new start() run after stop() even though the old request is still pending", async () => {
    const first = fakeStream();
    const second = fakeStream();
    const requests = [deferred<MediaStream>(), deferred<MediaStream>()];
    let call = 0;
    const getUserMedia = vi.fn(() => requests[call++]?.promise ?? Promise.reject(new Error("too many calls")));
    const camera = new CameraManager({ getUserMedia });
    const a = camera.start();
    camera.stop();
    const b = camera.start();
    expect(b).not.toBe(a);
    requests[1]?.resolve(second.stream);
    await b;
    requests[0]?.resolve(first.stream);
    await a;
    expect(camera.status).toBe("active");
    expect(camera.stream).toBe(second.stream);
    expect(first.track.stopped).toBe(true);
    expect(second.track.stopped).toBe(false);
  });

  it("works for start, stop, start, stop, start", async () => {
    const streams = [fakeStream(), fakeStream(), fakeStream()];
    let i = 0;
    const camera = new CameraManager({ getUserMedia: vi.fn(() => Promise.resolve(streams[i++]?.stream as MediaStream)) });
    for (let round = 0; round < 3; round++) {
      await camera.start();
      expect(camera.status).toBe("active");
      if (round < 2) {
        camera.stop();
        expect(camera.status).toBe("idle");
      }
    }
    expect(streams[0]?.track.stopped).toBe(true);
    expect(streams[2]?.track.stopped).toBe(false);
  });

  it("can start again after a failure and clears the old error", async () => {
    const { stream } = fakeStream();
    const getUserMedia = vi.fn().mockRejectedValueOnce(named("NotReadableError")).mockResolvedValueOnce(stream);
    const camera = new CameraManager({ getUserMedia });
    await camera.start();
    expect(camera.error?.code).toBe("camera-in-use");
    await camera.start();
    expect(camera.status).toBe("active");
    expect(camera.error).toBeNull();
  });

  it("writes lifecycle events to diagnostics", async () => {
    const { stream } = fakeStream();
    const lines: string[] = [];
    const camera = new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream), diagnostics: (_s, event) => lines.push(event) });
    await camera.start();
    expect(lines).toEqual(["requesting camera permission", "stream active"]);
    camera.setDiagnostics(undefined);
    camera.stop();
    expect(lines).toHaveLength(2);
  });
});
