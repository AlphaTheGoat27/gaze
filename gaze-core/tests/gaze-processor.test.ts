import { describe, expect, it, vi } from "vitest";
import { GazeEventManager } from "../src/events/event-manager";
import { GazeProcessor } from "../src/processor/gaze-processor";
import { DEFAULT_GAZE_CONFIG, type GazeProcessorConfig, type RawGazePoint } from "../src/types";

const raw = (x: number, y: number, timestamp: number, confidence = 1): RawGazePoint => ({ x, y, confidence, timestamp });

/** Default (adaptive) smoothing. Noise and jump behaviour is covered in gaze-stabilizer.test.ts. */
function setup(config: Partial<GazeProcessorConfig> = {}) {
  const events = new GazeEventManager();
  const processor = new GazeProcessor({ ...DEFAULT_GAZE_CONFIG, ...config }, events);
  return { events, processor };
}

describe("GazeProcessor smoothing", () => {
  it("passes the first sample through unchanged", () => {
    const { processor } = setup();
    expect(processor.process(raw(0.5, 0.25, 0))).toEqual({ x: 0.5, y: 0.25 });
  });

  it("moves part of the way toward a new point and then converges to it", () => {
    const { processor } = setup({ medianWindow: 1 });
    processor.process(raw(0, 0, 0));
    const second = processor.process(raw(1, 1, 33))?.x ?? 0;
    expect(second).toBeGreaterThan(0);
    expect(second).toBeLessThan(1);
    let last = { x: 0, y: 0 };
    for (let i = 2; i <= 60; i++) last = processor.process(raw(0.8, 0.6, i * 33)) ?? last;
    expect(last.x).toBeCloseTo(0.8, 3);
    expect(last.y).toBeCloseTo(0.6, 3);
  });

  it("reduces jitter compared with the raw input", () => {
    const { processor } = setup();
    const outputs: number[] = [];
    for (let i = 0; i < 40; i++) {
      const jitter = i % 2 === 0 ? 0.05 : -0.05;
      outputs.push(processor.process(raw(0.5 + jitter, 0.5, i * 33))?.x ?? 0);
    }
    const range = Math.max(...outputs.slice(10)) - Math.min(...outputs.slice(10));
    expect(range).toBeLessThan(0.05);
  });

  it("keeps coordinates within 0 to 1", () => {
    const { processor } = setup();
    const out = processor.process(raw(1.7, -0.4, 0));
    expect(out).toEqual({ x: 1, y: 0 });
  });

  it("emits gaze:move with smoothed coordinates and confidence", () => {
    const { events, processor } = setup();
    const move = vi.fn();
    events.on("gaze:move", move);
    processor.process(raw(0.4, 0.6, 0, 0.8));
    expect(move).toHaveBeenCalledWith({ x: 0.4, y: 0.6, confidence: 0.8 });
    expect(processor.confidence).toBe(0.8);
    expect(processor.position).toEqual({ x: 0.4, y: 0.6 });
  });

  it("rejects non-finite samples and samples below the confidence floor", () => {
    const { processor } = setup({ minConfidence: 0.3 });
    expect(processor.process(raw(Number.NaN, 0.5, 0))).toBeNull();
    expect(processor.process(raw(0.5, 0.5, 10, 0.1))).toBeNull();
    expect(processor.isTracking).toBe(false);
  });

  it("follows a jump faster after setConfig raises the cutoff", () => {
    const slow = setup({ medianWindow: 1, minCutoff: 0.1, beta: 0 }).processor;
    const fast = setup({ medianWindow: 1 }).processor;
    fast.setConfig({ ...DEFAULT_GAZE_CONFIG, medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5 });
    slow.process(raw(0, 0, 0));
    fast.process(raw(0, 0, 0));
    expect(fast.process(raw(1, 1, 33))?.x ?? 0).toBeGreaterThan(slow.process(raw(1, 1, 33))?.x ?? 1);
  });
});
describe("GazeProcessor tracking loss", () => {
  it("does not fire gaze:lost before any sample arrived", () => {
    const { events, processor } = setup();
    const lost = vi.fn();
    events.on("gaze:lost", lost);
    processor.tick(5000);
    expect(lost).not.toHaveBeenCalled();
  });

  it("fires gaze:lost once, at the 500 ms timeout", () => {
    const { events, processor } = setup();
    const lost = vi.fn();
    events.on("gaze:lost", lost);
    processor.process(raw(0.5, 0.5, 1000));
    processor.tick(1499);
    expect(lost).not.toHaveBeenCalled();
    processor.tick(1500);
    processor.tick(1700);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(lost).toHaveBeenCalledWith({ timestamp: 1500 });
    expect(processor.isTracking).toBe(false);
    expect(processor.position).toBeNull();
    expect(processor.confidence).toBe(0);
  });

  it("fires gaze:restored on the next valid sample and restarts smoothing from it", () => {
    const { events, processor } = setup();
    const restored = vi.fn();
    events.on("gaze:restored", restored);
    processor.process(raw(0.1, 0.1, 0));
    processor.tick(600);
    const out = processor.process(raw(0.9, 0.9, 700));
    expect(restored).toHaveBeenCalledWith({ timestamp: 700 });
    expect(out).toEqual({ x: 0.9, y: 0.9 });
    expect(processor.isTracking).toBe(true);
  });

  it("treats a long gap between samples as loss followed by restoration", () => {
    const { events, processor } = setup();
    const lost = vi.fn();
    const restored = vi.fn();
    events.on("gaze:lost", lost);
    events.on("gaze:restored", restored);
    processor.process(raw(0.5, 0.5, 0));
    processor.process(raw(0.5, 0.5, 2000));
    expect(lost).toHaveBeenCalledTimes(1);
    expect(restored).toHaveBeenCalledTimes(1);
  });

  it("forceLost loses tracking immediately and only once", () => {
    const { events, processor } = setup();
    const lost = vi.fn();
    events.on("gaze:lost", lost);
    processor.forceLost(10);
    expect(lost).not.toHaveBeenCalled();
    processor.process(raw(0.5, 0.5, 20));
    processor.forceLost(30);
    processor.forceLost(31);
    expect(lost).toHaveBeenCalledTimes(1);
  });

  it("reset clears state", () => {
    const { processor } = setup();
    processor.process(raw(0.5, 0.5, 0));
    processor.reset();
    expect(processor.isTracking).toBe(false);
    expect(processor.process(raw(0.2, 0.2, 10))).toEqual({ x: 0.2, y: 0.2 });
  });
});
