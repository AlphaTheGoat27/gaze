import { describe, expect, it, vi } from "vitest";
import { GazeEventManager } from "../src/events/event-manager";

describe("GazeEventManager", () => {
  it("delivers the payload to listeners of that event only", () => {
    const events = new GazeEventManager();
    const move = vi.fn();
    const lost = vi.fn();
    events.on("gaze:move", move);
    events.on("gaze:lost", lost);
    events.emit("gaze:move", { x: 0.2, y: 0.4, confidence: 0.9 });
    expect(move).toHaveBeenCalledWith({ x: 0.2, y: 0.4, confidence: 0.9 });
    expect(lost).not.toHaveBeenCalled();
  });

  it("delivers dwell payloads with the region id and progress", () => {
    const events = new GazeEventManager();
    const progress = vi.fn();
    events.on("gaze:dwell-progress", progress);
    events.emit("gaze:dwell-progress", { regionId: "a", progress: 0.5 });
    expect(progress).toHaveBeenCalledWith({ regionId: "a", progress: 0.5 });
  });

  it("stops delivery after off()", () => {
    const events = new GazeEventManager();
    const handler = vi.fn();
    events.on("gaze:lost", handler);
    events.off("gaze:lost", handler);
    events.emit("gaze:lost", { timestamp: 1 });
    expect(handler).not.toHaveBeenCalled();
  });

  it("stops delivery after calling the function returned by on()", () => {
    const events = new GazeEventManager();
    const handler = vi.fn();
    const unsubscribe = events.on("gaze:restored", handler);
    events.emit("gaze:restored", { timestamp: 1 });
    unsubscribe();
    events.emit("gaze:restored", { timestamp: 2 });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("keeps delivering to other listeners when one throws, then rethrows the first error", () => {
    const events = new GazeEventManager();
    const second = vi.fn();
    events.on("gaze:lost", () => {
      throw new Error("boom");
    });
    events.on("gaze:lost", second);
    expect(() => events.emit("gaze:lost", { timestamp: 1 })).toThrow("boom");
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("ignores emits with no listeners and clears everything on clear()", () => {
    const events = new GazeEventManager();
    expect(() => events.emit("gaze:lost", { timestamp: 1 })).not.toThrow();
    const handler = vi.fn();
    events.on("gaze:lost", handler);
    events.clear();
    events.emit("gaze:lost", { timestamp: 2 });
    expect(handler).not.toHaveBeenCalled();
  });
});
