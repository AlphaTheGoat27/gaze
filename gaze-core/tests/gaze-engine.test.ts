import { describe, expect, it, vi } from "vitest";
import { GazeEngine } from "../src/engine/gaze-engine";
import { FAST_SMOOTHING_CONFIG } from "../src/test-utils";
import type { RawGazePoint } from "../src/types";

const viewport = () => ({ width: 1000, height: 1000 });
const raw = (x: number, y: number, timestamp: number, confidence = 1): RawGazePoint => ({ x, y, confidence, timestamp });

function engine(options: ConstructorParameters<typeof GazeEngine>[0] = {}) {
  return new GazeEngine({ getViewport: viewport, ...options });
}

describe("GazeEngine", () => {
  it("starts with no gaze and not tracking", () => {
    const e = engine();
    expect(e.getState()).toMatchObject({ gaze: null, isTracking: false, fps: 0, cameraStatus: "idle" });
  });

  it("publishes smoothed gaze, confidence and fps for each accepted sample", () => {
    const e = engine();
    const listener = vi.fn();
    e.subscribe(listener);
    e.feedRaw(raw(0.2, 0.2, 0, 0.8));
    e.feedRaw(raw(0.4, 0.4, 50, 0.8));
    const s = e.getState();
    // Smoothed: part of the way from the first sample toward the second.
    expect(s.gaze?.x).toBeGreaterThan(0.2);
    expect(s.gaze?.x).toBeLessThan(0.4);
    expect(s.gaze?.y).toBeCloseTo(s.gaze?.x ?? 0);
    expect(s.confidence).toBeCloseTo(0.8);
    expect(s.isTracking).toBe(true);
    expect(s.fps).toBe(2);
    expect(listener).toHaveBeenCalled();
  });

  it("forwards every raw sample to onRaw listeners until unsubscribed", () => {
    const e = engine();
    const onRaw = vi.fn();
    const off = e.onRaw(onRaw);
    e.feedRaw(raw(0.5, 0.5, 0));
    off();
    e.feedRaw(raw(0.5, 0.5, 10));
    expect(onRaw).toHaveBeenCalledTimes(1);
  });

  it("applies the calibration mapping before smoothing", () => {
    const e = engine();
    e.setMapping({ ax: 1, bx: 0, cx: -0.1, ay: 0, by: 1, cy: 0.1 });
    e.feedRaw(raw(0.5, 0.5, 0));
    expect(e.getState().gaze?.x).toBeCloseTo(0.4);
    expect(e.getState().gaze?.y).toBeCloseTo(0.6);
  });

  it("ignores low-confidence samples without starting tracking", () => {
    const e = engine();
    e.feedRaw(raw(0.5, 0.5, 0, 0.01));
    expect(e.getState().isTracking).toBe(false);
    expect(e.getState().gaze).toBeNull();
    expect(e.getState().fps).toBe(1);
  });

  it("emits gaze:lost from tick() after the timeout and clears gaze", () => {
    const e = engine();
    const lost = vi.fn();
    e.events.on("gaze:lost", lost);
    e.feedRaw(raw(0.5, 0.5, 0));
    e.tick(400);
    expect(lost).not.toHaveBeenCalled();
    e.tick(500);
    expect(lost).toHaveBeenCalledWith({ timestamp: 500 });
    expect(e.getState()).toMatchObject({ gaze: null, isTracking: false, confidence: 0 });
  });

  it("emits gaze:restored when samples come back", () => {
    const e = engine();
    const restored = vi.fn();
    e.events.on("gaze:restored", restored);
    e.feedRaw(raw(0.5, 0.5, 0));
    e.feedRaw(raw(0.5, 0.5, 2000));
    expect(restored).toHaveBeenCalledWith({ timestamp: 2000 });
    expect(e.getState().isTracking).toBe(true);
  });

  it("forceLost() marks tracking lost immediately", () => {
    const e = engine();
    const lost = vi.fn();
    e.events.on("gaze:lost", lost);
    e.feedRaw(raw(0.5, 0.5, 0));
    e.forceLost(10);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(e.getState().isTracking).toBe(false);
  });

  it("emits gaze:fixation in normalized coordinates when gaze holds still", () => {
    const e = engine({ config: { fixationDuration: 100 } });
    const fixation = vi.fn();
    e.events.on("gaze:fixation", fixation);
    for (let t = 0; t <= 200; t += 20) e.feedRaw(raw(0.5, 0.5, t));
    expect(fixation).toHaveBeenCalledTimes(1);
    const payload = fixation.mock.calls[0]?.[0] as { x: number; y: number };
    expect(payload.x).toBeCloseTo(0.5);
    expect(payload.y).toBeCloseTo(0.5);
    expect(e.getState().isFixating).toBe(true);
  });

  it("runs dwell over registered pixel regions and publishes progress", () => {
    const e = engine({ config: { dwellDuration: 200 } });
    const complete = vi.fn();
    e.events.on("gaze:dwell-complete", complete);
    e.registerRegion({ id: "box", x: 400, y: 400, width: 200, height: 200 });
    expect(e.getState().dwellProgress).toEqual({ box: 0 });
    for (let t = 0; t <= 100; t += 20) e.feedRaw(raw(0.5, 0.5, t));
    expect(e.getState().dwellProgress.box).toBeCloseTo(0.5, 1);
    for (let t = 120; t <= 260; t += 20) e.feedRaw(raw(0.5, 0.5, t));
    expect(complete).toHaveBeenCalledWith({ regionId: "box" });
    e.unregisterRegion("box");
    expect(e.getState().dwellProgress).toEqual({});
  });

  it("clearRegions() removes every region", () => {
    const e = engine();
    e.registerRegion({ id: "a", x: 0, y: 0, width: 10, height: 10 });
    e.registerRegion({ id: "b", x: 20, y: 0, width: 10, height: 10 });
    e.clearRegions();
    expect(e.getState().dwellProgress).toEqual({});
  });

  it("lets a region fire again after exit and re-entry once the cooldown is lowered", () => {
    const e = engine({ config: { dwellDuration: 100, ...FAST_SMOOTHING_CONFIG }, dwellCooldown: 5000 });
    e.setDwellOptions({ cooldown: 0 });
    e.setDwellOptions({});
    const complete = vi.fn();
    e.events.on("gaze:dwell-complete", complete);
    e.registerRegion({ id: "box", x: 400, y: 400, width: 200, height: 200 });
    for (let t = 0; t <= 150; t += 10) e.feedRaw(raw(0.5, 0.5, t));
    // A real look-away: longer than the 250 ms leave grace.
    for (let t = 160; t <= 450; t += 10) e.feedRaw(raw(0.05, 0.05, t));
    for (let t = 460; t <= 800; t += 10) e.feedRaw(raw(0.5, 0.5, t));
    expect(complete.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("patch() merges external state and notifies subscribers", () => {
    const e = engine();
    const listener = vi.fn();
    const off = e.subscribe(listener);
    e.patch({ cameraStatus: "active", inputSource: "mouse" });
    off();
    e.patch({ error: "x" });
    expect(listener).toHaveBeenCalledTimes(1);
    expect(e.getState()).toMatchObject({ cameraStatus: "active", inputSource: "mouse", error: "x" });
  });

  it("tick() decays fps once samples stop", () => {
    const e = engine();
    e.feedRaw(raw(0.5, 0.5, 0));
    e.feedRaw(raw(0.5, 0.5, 100));
    expect(e.getState().fps).toBe(2);
    e.tick(2000);
    expect(e.getState().fps).toBe(0);
  });

  it("reset() clears gaze and tracking", () => {
    const e = engine();
    e.feedRaw(raw(0.5, 0.5, 0));
    e.reset();
    expect(e.getState()).toMatchObject({ gaze: null, isTracking: false, fps: 0, confidence: 0 });
  });

  it("defaults the viewport to 1x1 outside the browser", () => {
    const e = new GazeEngine();
    e.feedRaw(raw(0.25, 0.75, 0));
    expect(e.getState().gaze).toEqual({ x: 0.25, y: 0.75 });
  });
});
