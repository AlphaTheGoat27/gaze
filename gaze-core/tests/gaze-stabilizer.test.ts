import { describe, expect, it, vi } from "vitest";
import { GazeEventManager } from "../src/events/event-manager";
import { GazeProcessor } from "../src/processor/gaze-processor";
import { GazeStabilizer } from "../src/processor/gaze-stabilizer";
import { DEFAULT_GAZE_CONFIG, type GazePoint, type GazeProcessorConfig } from "../src/types";
import { gazeNoise, jitter } from "./helpers/noise";

const W = 1920;
const H = 1080;
const ASPECT = W / H;
const FRAME = 1000 / 30;

function processor(config: Partial<GazeProcessorConfig> = {}) {
  const events = new GazeEventManager();
  return { events, p: new GazeProcessor({ ...DEFAULT_GAZE_CONFIG, ...config }, events) };
}

/** Feeds `track(i)` (pixels) plus noise at 30 Hz and returns the output in pixels. */
function run(p: GazeProcessor, frames: number, track: (i: number) => GazePoint, noise: () => GazePoint = () => ({ x: 0, y: 0 }), t0 = 0): GazePoint[] {
  const out: GazePoint[] = [];
  for (let i = 0; i < frames; i++) {
    const target = track(i);
    const n = noise();
    const o = p.process({ x: (target.x + n.x) / W, y: (target.y + n.y) / H, confidence: 1, timestamp: t0 + i * FRAME }, ASPECT);
    if (o) out.push({ x: o.x * W, y: o.y * H });
  }
  return out;
}

const still = (): GazePoint => ({ x: 960, y: 540 });

/** Mean jitter (px) of the output and of the raw input over 10 noise seeds, after a 1.5 s settle. */
function meanJitter(sigma: number, config: Partial<GazeProcessorConfig> = {}): { out: number; raw: number } {
  let out = 0;
  let raw = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const { p } = processor(config);
    const noise = gazeNoise(seed, sigma);
    const input: GazePoint[] = [];
    const recorded = (): GazePoint => {
      const n = noise();
      input.push({ x: 960 + n.x, y: 540 + n.y });
      return n;
    };
    out += jitter(run(p, 150, still, recorded).slice(45));
    raw += jitter(input.slice(45));
  }
  return { out: out / 10, raw: raw / 10 };
}

describe("adaptive smoothing: jitter around a fixed point", () => {
  it.each([25, 40])("cuts jitter to under half of the raw noise (sigma %i px)", (sigma: number) => {
    const { out, raw } = meanJitter(sigma);
    expect(out).toBeLessThan(raw * 0.5);
  });

  it("is steadier with a lower minCutoff (higher steadiness)", () => {
    expect(meanJitter(40, { minCutoff: 0.15 }).out).toBeLessThan(meanJitter(40, { minCutoff: 1.5 }).out);
  });

  it("holds a still point exactly", () => {
    const { p } = processor();
    const out = run(p, 60, still);
    expect(out.every((o) => Math.abs(o.x - 960) < 1e-6 && Math.abs(o.y - 540) < 1e-6)).toBe(true);
  });

  it("rejects a single-sample spike", () => {
    const { p } = processor();
    run(p, 30, still);
    const spike = run(p, 1, () => ({ x: 1500, y: 900 }), undefined, 30 * FRAME);
    expect(spike[0]?.x).toBeCloseTo(960, 0);
    expect(spike[0]?.y).toBeCloseTo(540, 0);
  });
});

describe("adaptive smoothing: saccades", () => {
  /** Samples after the jump until the output is within 5% of the viewport height of the new target. */
  function latency(sigma: number, seed: number, config: Partial<GazeProcessorConfig> = {}): number {
    const { p } = processor(config);
    const A = { x: 600, y: 500 };
    const B = { x: 1300, y: 600 };
    const noise = sigma > 0 ? gazeNoise(seed, sigma, 0.5, 0, 0) : undefined;
    run(p, 60, () => A, noise);
    const after = run(p, 60, () => B, noise, 60 * FRAME);
    const samples = after.findIndex((o) => Math.hypot(o.x - B.x, o.y - B.y) < 0.05 * H);
    return samples < 0 ? Infinity : samples;
  }

  it("reaches a clean jump target within 200 ms", () => {
    expect(latency(0, 1) * FRAME).toBeLessThanOrEqual(200);
  });

  it("follows a jump under noise within 10 samples", () => {
    for (let seed = 1; seed <= 5; seed++) expect(latency(25, seed)).toBeLessThanOrEqual(10);
  });

  it("catches up sooner with a higher beta (catch-up speed)", () => {
    expect(latency(0, 1, { beta: 8 })).toBeLessThan(latency(0, 1, { beta: 0.2 }));
  });
});

describe("adaptive smoothing: confidence, loss and range", () => {
  it("holds the position for a low-confidence sample and emits no move for it", () => {
    const { p, events } = processor();
    run(p, 10, still);
    const move = vi.fn();
    events.on("gaze:move", move);
    const held = p.process({ x: 0.9, y: 0.9, confidence: 0.15, timestamp: 10 * FRAME }, ASPECT);
    expect(held?.x).toBeCloseTo(0.5);
    expect(held?.y).toBeCloseTo(0.5);
    expect(move).not.toHaveBeenCalled();
  });

  it("does not let low-confidence samples keep tracking alive or restore it", () => {
    const { p, events } = processor();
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
    const { p, events } = processor();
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
    const back = p.process({ x: 0.2, y: 0.3, confidence: 1, timestamp: last + 800 }, ASPECT);
    expect(restored).toHaveBeenCalledTimes(1);
    expect(back).toEqual({ x: 0.2, y: 0.3 });
  });

  it("keeps every output within 0 to 1 near the screen edges", () => {
    const { p } = processor();
    const out = run(p, 120, (i) => (i < 60 ? { x: 5, y: 5 } : { x: W - 5, y: H - 5 }), gazeNoise(9, 60));
    for (const o of out) {
      expect(o.x).toBeGreaterThanOrEqual(0);
      expect(o.x).toBeLessThanOrEqual(W);
      expect(o.y).toBeGreaterThanOrEqual(0);
      expect(o.y).toBeLessThanOrEqual(H);
    }
  });

  it("applies new tuning values at runtime without a reset", () => {
    const { p } = processor({ medianWindow: 1 });
    run(p, 10, still);
    p.setConfig({ ...DEFAULT_GAZE_CONFIG, medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5 });
    const out = p.process({ x: 0.9, y: 0.5, confidence: 1, timestamp: 10 * FRAME }, ASPECT);
    expect(out?.x).toBeGreaterThan(0.85);
  });
});

describe("GazeStabilizer", () => {
  it("treats an invalid aspect ratio as 1 and passes the first sample through", () => {
    const s = new GazeStabilizer(DEFAULT_GAZE_CONFIG);
    expect(s.update({ x: 0.3, y: 0.7 }, 0, Number.NaN)).toEqual({ x: 0.3, y: 0.7 });
    expect(s.update({ x: 0.3, y: 0.7 }, 33, 0)).toEqual({ x: 0.3, y: 0.7 });
  });

  it("forgets its history on reset()", () => {
    const s = new GazeStabilizer(DEFAULT_GAZE_CONFIG);
    for (let i = 0; i < 30; i++) s.update({ x: 0.5, y: 0.5 }, i * FRAME);
    s.reset();
    expect(s.update({ x: 0.1, y: 0.1 }, 31 * FRAME)).toEqual({ x: 0.1, y: 0.1 });
  });

  it("uses the median of the last medianWindow samples", () => {
    const s = new GazeStabilizer({ ...DEFAULT_GAZE_CONFIG, medianWindow: 3, minCutoff: 3, beta: 20, dCutoff: 5 });
    s.update({ x: 0.5, y: 0.5 }, 0);
    s.update({ x: 0.5, y: 0.5 }, FRAME);
    // One outlier among three samples is removed by the median.
    expect(s.update({ x: 0.9, y: 0.1 }, 2 * FRAME)).toEqual({ x: 0.5, y: 0.5 });
  });
});
