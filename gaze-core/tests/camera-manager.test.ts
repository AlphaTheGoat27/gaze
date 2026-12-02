import { describe, expect, it, vi } from "vitest";
import { CameraManager } from "../src/camera/camera-manager";
import type { CameraStatus } from "../src/types";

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

function fakeStream(track = new FakeTrack()) {
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

function rejectWith(name: string) {
  const err = new Error(name);
  err.name = name;
  return vi.fn().mockRejectedValue(err);
}

describe("CameraManager", () => {
  it("goes idle -> requesting -> active and exposes the stream", async () => {
    const { stream } = fakeStream();
    const camera = new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    const seen: CameraStatus[] = [];
    camera.onStatusChange((s) => seen.push(s));
    expect(camera.status).toBe("idle");
    await camera.start();
    expect(seen).toEqual(["requesting", "active"]);
    expect(camera.stream).toBe(stream);
  });

  it("requests video by default", async () => {
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream().stream);
    await new CameraManager({ getUserMedia }).start();
    expect(getUserMedia).toHaveBeenCalledWith({ video: true });
  });

  it("does not request again while active", async () => {
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream().stream);
    const camera = new CameraManager({ getUserMedia });
    await camera.start();
    await camera.start();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it("reports denied when permission is refused, and can retry", async () => {
    const getUserMedia = rejectWith("NotAllowedError");
    const camera = new CameraManager({ getUserMedia });
    await camera.start();
    expect(camera.status).toBe("denied");
    expect(camera.stream).toBeNull();
    getUserMedia.mockResolvedValueOnce(fakeStream().stream);
    await camera.start();
    expect(camera.status).toBe("active");
  });

  it("reports error for other failures such as no device", async () => {
    const camera = new CameraManager({ getUserMedia: rejectWith("NotFoundError") });
    await camera.start();
    expect(camera.status).toBe("error");
  });

  it("reports error when getUserMedia is not available", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
    try {
      const camera = new CameraManager();
      await camera.start();
      expect(camera.status).toBe("error");
    } finally {
      if (original) Object.defineProperty(globalThis, "navigator", original);
      else delete (globalThis as { navigator?: unknown }).navigator;
    }
  });

  it("uses navigator.mediaDevices.getUserMedia by default", async () => {
    const getUserMedia = vi.fn().mockResolvedValue(fakeStream().stream);
    const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
    Object.defineProperty(globalThis, "navigator", { value: { mediaDevices: { getUserMedia } }, configurable: true });
    try {
      const camera = new CameraManager();
      await camera.start();
      expect(camera.status).toBe("active");
    } finally {
      if (original) Object.defineProperty(globalThis, "navigator", original);
      else delete (globalThis as { navigator?: unknown }).navigator;
    }
  });

  it("detects a disconnected camera and releases the stream", async () => {
    const { stream, track } = fakeStream();
    const camera = new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    await camera.start();
    track.end();
    expect(camera.status).toBe("disconnected");
    expect(track.stopped).toBe(true);
    expect(camera.stream).toBeNull();
  });

  it("stop() stops every track and returns to idle", async () => {
    const { stream, track } = fakeStream();
    const camera = new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(stream) });
    await camera.start();
    camera.stop();
    expect(track.stopped).toBe(true);
    expect(camera.status).toBe("idle");
    track.end();
    expect(camera.status).toBe("idle");
  });

  it("stops notifying a listener after it unsubscribes", async () => {
    const camera = new CameraManager({ getUserMedia: vi.fn().mockResolvedValue(fakeStream().stream) });
    const listener = vi.fn();
    camera.onStatusChange(listener)();
    await camera.start();
    expect(listener).not.toHaveBeenCalled();
  });
});
