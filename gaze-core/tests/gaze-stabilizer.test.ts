import { describe, expect, it, vi } from "vitest";
import { GazeEventManager } from "../src/events/event-manager";
import { GazeProcessor } from "../src/processor/gaze-processor";
import { GazeStabilizer } from "../src/processor/gaze-stabilizer";
import { DEFAULT_GAZE_CONFIG, type GazePoint, type GazeProcessorConfig, type GazeStabilityMode } from "../src/types";
import { gazeNoise, jitter } from "./helpers/noise";

const W = 1920;
const H = 1080;
const ASPECT = W / H;
const FRAME = 1000 / 30;

function processor(stability: GazeStabilityMode, config: Partial<GazeProcessorConfig> = {}) {
  const events = new GazeEventManager();
  return { events, p: new GazeProcessor({ ...DEFAULT_GAZE_CONFIG, stability, ...config }, events) };
}

interface Out extends GazePoint {
  locked: boolean;
}

/** Feeds `track(i)` (pixels) plus noise at 30 Hz and returns the output in pixels. */
function run(p: GazeProcessor, frames: number, track: (i: number) => GazePoint, noise: () => GazePoint = () => ({ x: 0, y: 0 }), t0 = 0): Out[] {
  const out: Out[] = [];
  for (let i = 0; i < frames; i++) {
    const target = track(i);
    const n = noise();
    const o = p.process({ x: (target.x + n.x) / W, y: (target.y + n.y) / H, confidence: 1, timestamp: t0 + i * FRAME }, ASPECT);
    if (o) out.push({ x: o.x * W, y: o.y * H, locked: p.isLocked });
  }
  return out;
}

const still = (): GazePoint => ({ x: 960, y: 540 });

/** Mean output jitter (px) over 10 noise seeds, measured after a 1.5 s settle. */
function meanJitter(stability: GazeStabilityMode, sigma: number): number {
  let sum = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const { p } = processor(stability);
    sum += jitter(run(p, 150, still, gazeNoise(seed, sigma)).slice(45));
  }
  return sum / 10;
}

describe("stability: jitter around a fixed point", () => {
  it.each([25, 40])("locked output jitters far less than the old EMA (noise sigma %i px)", (sigma: number) => {
    const ema = meanJitter("off", sigma);
    const locked = meanJitter("locked", sigma);
    expect(locked).toBeLessThan(ema * 0.5);
  });

  it("adaptive output jitters less than the old EMA", () => {
    expect(meanJitter("adaptive", 40)).toBeLessThan(meanJitter("off", 40) * 0.9);
  });

  it("locks on and holds the output perfectly still under small noise", () => {
    const { p } = processor("locked");
    const out = run(p, 90, still, gazeNoise(3, 10, 0.5, 0, 0));
    const lockedAt = out.findIndex((o) => o.locked);
    expect(lockedAt).toBeGreaterThan(0);
    expect(lockedAt * FRAME).toBeLessThanOrEqual(DEFAULT_GAZE_CONFIG.lockDuration + 4 * FRAME);
    const tail = out.slice(lockedAt);
    expect(tail.every((o) => o.locked)).toBe(true);
    // The anchor drifts only very slowly toward the true point, so the jitter is a fraction of a pixel.
    expect(jitter(tail)).toBeLessThan(1);
    expect(Math.hypot((tail.at(-1)?.x ?? 0) - 960, (tail.at(-1)?.y ?? 0) - 540)).toBeLessThan(10);
  });

  it("rejects a single-sample spike without moving or releasing", () => {
    const { p } = processor("locked");
    const before = run(p, 30, still);
    expect(before.at(-1)?.locked).toBe(true);
    const spike = run(p, 1, () => ({ x: 1500, y: 900 }), undefined, 30 * FRAME);
    expect(spike[0]?.locked).toBe(true);
    expect(spike[0]?.x).toBeCloseTo(960, 0);
    expect(spike[0]?.y).toBeCloseTo(540, 0);
  });

  it("keeps the lock for a sample between the entry and release radius (hysteresis)", () => {
    const { p } = processor("locked", { medianWindow: 1 });
    run(p, 30, still);
    expect(p.isLocked).toBe(true);
    const between = 540 + 0.08 * H; // outside lockRadius (0.05), inside lockReleaseRadius (0.1)
    run(p, 1, () => ({ x: 960, y: between }), undefined, 30 * FRAME);
    expect(p.isLocked).toBe(true);
  });
});

describe("stability: saccades", () => {
  /** Samples after the jump until the output is within 5% of the viewport height of the new target. */
  function latency(stability: GazeStabilityMode, sigma: number, seed: number): { samples: number; lockedBefore: boolean } {
    const { p } = processor(stability);
    const A = { x: 600, y: 500 };
    const B = { x: 1300, y: 600 };
    const noise = sigma > 0 ? gazeNoise(seed, sigma, 0.5, 0, 0) : undefined;
    const before = run(p, 60, () => A, noise);
    const after = run(p, 60, () => B, noise, 60 * FRAME);
    const samples = after.findIndex((o) => Math.hypot(o.x - B.x, o.y - B.y) < 0.05 * H);
    return { samples: samples < 0 ? Infinity : samples, lockedBefore: before.at(-1)?.locked ?? false };
  }

  it("releases the lock within lockReleaseSamples samples of a clean jump and reaches the target within 200 ms", () => {
    const { p } = processor("locked");
    run(p, 60, () => ({ x: 600, y: 500 }));
    expect(p.isLocked).toBe(true);
    const after = run(p, 10, () => ({ x: 1300, y: 600 }), undefined, 60 * FRAME);
    const releasedAt = after.findIndex((o) => !o.locked);
    expect(releasedAt).toBeGreaterThanOrEqual(0);
    expect(releasedAt).toBeLessThan(DEFAULT_GAZE_CONFIG.lockReleaseSamples + 2);
    const arrived = after.findIndex((o) => Math.hypot(o.x - 1300, o.y - 600) < 0.05 * H);
    expect(arrived).toBeGreaterThanOrEqual(0);
    expect(arrived * FRAME).toBeLessThanOrEqual(200);
  });

  it("follows a jump under noise about as fast as the old EMA", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const locked = latency("locked", 25, seed);
      expect(locked.lockedBefore).toBe(true);
      expect(locked.samples).toBeLessThanOrEqual(10);
      expect(latency("adaptive", 25, seed).samples).toBeLessThanOrEqual(10);
    }
  });

  it("ends a lock on a small, sustained move that never crosses the release radius", () => {
    const { p } = processor("locked", { medianWindow: 1 });
    run(p, 30, still);
    expect(p.isLocked).toBe(true);
    const shifted = 540 + 0.09 * H;
    const after = run(p, 10, () => ({ x: 960, y: shifted }), undefined, 30 * FRAME);
    expect(after.some((o) => !o.locked)).toBe(true);
  });
});

describe("stability: confidence, loss and range", () => {
  it("holds the position for a low-confidence sample and emits no move for it", () => {
    const { p, events } = processor("adaptive");
    run(p, 10, still);
    const move = vi.fn();
    events.on("gaze:move", move);
    const held = p.process({ x: 0.9, y: 0.9, confidence: 0.15, timestamp: 10 * FRAME }, ASPECT);
    expect(held?.x).toBeCloseTo(0.5);
    expect(held?.y).toBeCloseTo(0.5);
    expect(move).not.toHaveBeenCalled();
  });

  it("does not let low-confidence samples keep tracking alive or restore it", () => {
    const { p, events } = processor("locked");
    const lost = vi.fn();
    const restored = vi.fn();
    events.on("gaze:lost", lost);
    events.on("gaze:restored", restored);
    expect(p.process({ x: 0.5, y: 0.5, confidence: 0.15, timestamp: 0 })).toBeNull();
    p.process({ x: 0.5, y: 0.5, confidence: 1, timestamp: 0 });
    for (let t = 100; t <= 500; t += 100) p.process({ x: 0.5, y: 0.5, confidence: 0.15, timestamp: t });
    expect(lost).toHaveBeenCalledWith({ timestamp: 500 });
    expect(p.process({ x: 0.5, y: 0.5, confidence: 0.15, timestamp: 600 })).toBeNull();
    expect(restored).not.toHaveBeenCalled();
  });

  it("fires gaze:lost within 500 ms and restores from the next sample exactly", () => {
    const { p, events } = processor("locked");
    const lost = vi.fn();
    const restored = vi.fn();
    events.on("gaze:lost", lost);
    events.on("gaze:restored", restored);
    run(p, 30, still);
    const last = 29 * FRAME;
    p.tick(last + 499);
    expect(lost).not.toHaveBeenCalled();
    p.tick(last + 500);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(p.isLocked).toBe(false);
    const back = p.process({ x: 0.2, y: 0.3, confidence: 1, timestamp: last + 800 }, ASPECT);
    expect(restored).toHaveBeenCalledTimes(1);
    expect(back).toEqual({ x: 0.2, y: 0.3 });
  });

  it("keeps every output within 0 to 1 near the screen edges", () => {
    for (const stability of ["adaptive", "locked"] as const) {
      const { p } = processor(stability);
      const out = run(p, 120, (i) => (i < 60 ? { x: 5, y: 5 } : { x: W - 5, y: H - 5 }), gazeNoise(9, 60));
      for (const o of out) {
        expect(o.x).toBeGreaterThanOrEqual(0);
        expect(o.x).toBeLessThanOrEqual(W);
        expect(o.y).toBeGreaterThanOrEqual(0);
        expect(o.y).toBeLessThanOrEqual(H);
      }
    }
  });

  it("switching the mode at runtime releases the lock, and off uses smoothingAlpha", () => {
    const { p } = processor("locked");
    run(p, 30, still);
    expect(p.isLocked).toBe(true);
    p.setConfig({ ...DEFAULT_GAZE_CONFIG, stability: "off", smoothingAlpha: 0.5 });
    expect(p.isLocked).toBe(false);
    const out = p.process({ x: 1, y: 0.5, confidence: 1, timestamp: 30 * FRAME }, ASPECT);
    expect(out?.x).toBeCloseTo(0.75);
  });
});

describe("GazeStabilizer", () => {
  const config = { ...DEFAULT_GAZE_CONFIG, stability: "locked" as const };

  it("treats an invalid aspect ratio as 1 and passes the first sample through", () => {
    const s = new GazeStabilizer(config);
    expect(s.update({ x: 0.3, y: 0.7 }, 0, Number.NaN)).toEqual({ x: 0.3, y: 0.7 });
    expect(s.update({ x: 0.3, y: 0.7 }, 33, 0)).toEqual({ x: 0.3, y: 0.7 });
  });

  it("forgets its lock and history on reset()", () => {
    const s = new GazeStabilizer(config);
    for (let i = 0; i < 30; i++) s.update({ x: 0.5, y: 0.5 }, i * FRAME);
    expect(s.locked).toBe(true);
    s.reset();
    expect(s.locked).toBe(false);
    expect(s.update({ x: 0.1, y: 0.1 }, 31 * FRAME)).toEqual({ x: 0.1, y: 0.1 });
  });

  it("never locks in adaptive mode", () => {
    const s = new GazeStabilizer({ ...config, stability: "adaptive" });
    for (let i = 0; i < 60; i++) s.update({ x: 0.5, y: 0.5 }, i * FRAME);
    expect(s.locked).toBe(false);
  });

  it("keeps the lock when only tuning values change", () => {
    const s = new GazeStabilizer(config);
    for (let i = 0; i < 30; i++) s.update({ x: 0.5, y: 0.5 }, i * FRAME);
    s.setConfig({ ...config, minCutoff: 1 });
    expect(s.locked).toBe(true);
  });
});
