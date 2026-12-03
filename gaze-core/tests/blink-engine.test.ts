import { describe, expect, it, vi } from "vitest";
import { GazeEngine, type GazeEngineOptions } from "../src/engine/gaze-engine";
import { FAST_SMOOTHING_CONFIG } from "../src/test-utils";
import type { RawGazePoint } from "../src/types";

const OPEN = 0.3;
const CLOSED = 0.05;
const viewport = () => ({ width: 1000, height: 1000 });
const BOX = { id: "box", x: 400, y: 400, width: 200, height: 200 };

const sample = (x: number, y: number, timestamp: number, eyeOpenness: number): RawGazePoint => ({ x, y, confidence: 1, timestamp, eyeOpenness });

function engine(options: GazeEngineOptions = {}) {
  return new GazeEngine({ getViewport: viewport, ...options });
}

/** Feeds samples every `step` ms over [from, to]. `at(t)` returns x, y and eye openness. */
function feed(e: GazeEngine, from: number, to: number, step: number, at: (t: number) => [number, number, number]): void {
  for (let t = from; t <= to; t += step) {
    const [x, y, ear] = at(t);
    e.feedRaw(sample(x, y, t, ear));
  }
}

describe("blink hold: pointer", () => {
  it("keeps the pointer at the last position while the eyes are closed, even with wild coordinates", () => {
    const e = engine();
    feed(e, 0, 300, 50, () => [0.5, 0.5, OPEN]);
    const before = e.getState().gaze;
    const move = vi.fn();
    e.events.on("gaze:move", move);
    feed(e, 350, 650, 50, (t) => [t % 100 === 0 ? 0.95 : 0.02, 0.9, CLOSED]);
    expect(e.getState().gaze).toEqual(before);
    expect(e.getState().isTracking).toBe(true);
    expect(e.getState().eyesClosed).toBe(true);
    expect(e.getState().eyeOpenness).toBe(CLOSED);
    expect(move).not.toHaveBeenCalled();
  });

  it("resumes without a jump when the eyes reopen, skipping the first noisy frames", () => {
    const e = engine();
    feed(e, 0, 300, 50, () => [0.5, 0.5, OPEN]);
    const before = e.getState().gaze ?? { x: 0, y: 0 };
    feed(e, 350, 600, 50, () => [0.9, 0.1, CLOSED]);
    // The first two reopened frames are noisy and are held too.
    feed(e, 650, 700, 50, () => [0.1, 0.9, OPEN]);
    expect(e.getState().gaze).toEqual(before);
    expect(e.getState().eyesClosed).toBe(false);
    feed(e, 750, 1000, 50, () => [0.5, 0.5, OPEN]);
    const after = e.getState().gaze ?? { x: 1, y: 1 };
    expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(0.01);
  });

  it("does not forward closed-eye frames to raw listeners (calibration)", () => {
    const e = engine();
    const onRaw = vi.fn();
    e.onRaw(onRaw);
    e.feedRaw(sample(0.5, 0.5, 0, OPEN));
    e.feedRaw(sample(0.9, 0.9, 50, CLOSED));
    expect(onRaw).toHaveBeenCalledTimes(1);
  });

  it("does not start tracking from closed-eye frames", () => {
    const e = engine();
    feed(e, 0, 200, 50, () => [0.5, 0.5, CLOSED]);
    expect(e.getState()).toMatchObject({ isTracking: false, gaze: null, eyesClosed: true });
  });

  it("keeps the held pointer within 0 to 1", () => {
    const e = engine();
    feed(e, 0, 200, 50, () => [0.99, 0.01, OPEN]);
    feed(e, 250, 500, 50, () => [5, -3, CLOSED]);
    const g = e.getState().gaze;
    expect(g?.x).toBeGreaterThanOrEqual(0);
    expect(g?.x).toBeLessThanOrEqual(1);
    expect(g?.y).toBeGreaterThanOrEqual(0);
    expect(g?.y).toBeLessThanOrEqual(1);
  });

  it("lets the pointer follow closed-eye frames when blink hold is off (for comparison)", () => {
    // Pointer hold off too, so the pointer follows every frame and only blink hold is compared.
    const e = engine({ config: { ...FAST_SMOOTHING_CONFIG, holdPointer: false } });
    e.setBlinkHold({ enabled: false });
    feed(e, 0, 200, 50, () => [0.5, 0.5, OPEN]);
    feed(e, 250, 300, 50, () => [0.9, 0.1, CLOSED]);
    expect(e.getState().gaze?.x).toBeCloseTo(0.9, 2);
    expect(e.getState().gaze?.y).toBeCloseTo(0.1, 2);
    expect(e.getState().eyesClosed).toBe(false);
    feed(e, 350, 400, 50, () => [0.9, 0.1, CLOSED]);
    expect(e.getState().eyesClosed).toBe(true);
  });
});

describe("blink hold: dwell", () => {
  it("keeps a dwell counting across a 300 ms blink and completes at the configured duration", () => {
    const e = engine({ config: { dwellDuration: 700 } });
    e.registerRegion(BOX);
    let now = 0;
    const completedAt: number[] = [];
    e.events.on("gaze:dwell-complete", () => completedAt.push(now));
    for (now = 0; now <= 1000; now += 50) {
      const closed = now >= 300 && now < 600;
      e.feedRaw(closed ? sample(0.05, 0.95, now, CLOSED) : sample(0.5, 0.5, now, OPEN));
    }
    expect(completedAt).toEqual([700]);
  });

  it("resets the dwell when the blink is not held (comparison)", () => {
    const e = engine({ config: { dwellDuration: 700, ...FAST_SMOOTHING_CONFIG } });
    e.setBlinkHold({ enabled: false });
    e.registerRegion(BOX);
    const complete = vi.fn();
    e.events.on("gaze:dwell-complete", complete);
    for (let t = 0; t <= 900; t += 50) {
      const closed = t >= 300 && t < 600;
      e.feedRaw(closed ? sample(0.05, 0.95, t, CLOSED) : sample(0.5, 0.5, t, OPEN));
    }
    expect(complete).not.toHaveBeenCalled();
  });

  it("resets an in-progress dwell and reports loss when the eyes stay closed past the grace period", () => {
    const e = engine({ config: { dwellDuration: 2000 } });
    e.registerRegion(BOX);
    const lost = vi.fn();
    const restored = vi.fn();
    const start = vi.fn();
    e.events.on("gaze:lost", lost);
    e.events.on("gaze:restored", restored);
    e.events.on("gaze:dwell-start", start);
    feed(e, 0, 300, 50, () => [0.5, 0.5, OPEN]);
    feed(e, 350, 1350, 50, () => [0.5, 0.5, CLOSED]);
    expect(lost).not.toHaveBeenCalled();
    expect(e.getState().dwellProgress.box).toBeGreaterThan(0.6);
    e.feedRaw(sample(0.5, 0.5, 1400, CLOSED)); // closed for 1050 ms > 1000 ms grace
    expect(lost).toHaveBeenCalledWith({ timestamp: 1400 });
    expect(e.getState()).toMatchObject({ isTracking: false, gaze: null });
    expect(e.getState().dwellProgress.box).toBe(0);
    feed(e, 1450, 1600, 50, () => [0.5, 0.5, CLOSED]);
    expect(lost).toHaveBeenCalledTimes(1);
    // Reopening restores tracking at once and the dwell starts from zero.
    e.feedRaw(sample(0.5, 0.5, 1650, OPEN));
    expect(restored).toHaveBeenCalledWith({ timestamp: 1650 });
    expect(start).toHaveBeenCalledTimes(2);
    expect(e.getState().dwellProgress.box).toBe(0);
  });

  it("still fires gaze:lost within 500 ms when the face disappears during a blink", () => {
    const e = engine();
    const lost = vi.fn();
    e.events.on("gaze:lost", lost);
    feed(e, 0, 300, 50, () => [0.5, 0.5, OPEN]);
    feed(e, 350, 400, 50, () => [0.5, 0.5, CLOSED]);
    e.tick(899);
    expect(lost).not.toHaveBeenCalled();
    e.tick(900);
    expect(lost).toHaveBeenCalledWith({ timestamp: 900 });
  });
});

describe("GazeEngine runtime configuration", () => {
  it("setConfig changes the tuning values live and getConfig reports them", () => {
    const e = engine();
    expect(e.getConfig()).toMatchObject({ minCutoff: 0.4, beta: 1.5, dCutoff: 1 });
    e.setConfig(FAST_SMOOTHING_CONFIG);
    expect(e.getConfig()).toMatchObject(FAST_SMOOTHING_CONFIG);
    e.feedRaw(sample(0.2, 0.2, 0, OPEN));
    e.feedRaw(sample(0.7, 0.4, 50, OPEN));
    expect(e.getState().gaze?.x).toBeCloseTo(0.7, 1);
    expect(e.getState().gaze?.y).toBeCloseTo(0.4, 1);
  });

  it("clamps out-of-range tuning values", () => {
    const e = engine({ config: { minCutoff: -5, beta: 1000 } });
    expect(e.getConfig()).toMatchObject({ minCutoff: 0.05, beta: 20 });
    e.setConfig({ dCutoff: Number.NaN, medianWindow: 0 });
    expect(e.getConfig()).toMatchObject({ dCutoff: 1, medianWindow: 1 });
  });

  it("publishes the unsmoothed gaze", () => {
    const e = engine();
    feed(e, 0, 600, 33, () => [0.5, 0.5, OPEN]);
    e.feedRaw(sample(0.52, 0.5, 633, OPEN));
    expect(e.getState().rawGaze?.x).toBeCloseTo(0.52);
    expect(e.getState().rawGaze?.y).toBeCloseTo(0.5);
    e.reset();
    expect(e.getState()).toMatchObject({ rawGaze: null, eyesClosed: false, eyeOpenness: null });
  });
});