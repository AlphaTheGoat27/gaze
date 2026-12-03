import { describe, expect, it } from "vitest";
import { GazeEngine } from "../src/engine/gaze-engine";
import {
  DEFAULT_GAZE_CONFIG,
  type GazePoint,
  type GazeProcessorConfig,
  type RawGazePoint,
} from "../src/types";
import { gazeNoise, jitter } from "./helpers/noise";

const W = 1280;
const H = 800;
const viewport = () => ({ width: W, height: H });
const STEP = 33;
/** The centre box: 320 x 200 px. */
const BOX = { id: "box", x: 480, y: 300, width: 320, height: 200 };

const raw = (
  x: number,
  y: number,
  timestamp: number,
  eyeOpenness?: number,
): RawGazePoint => ({
  x,
  y,
  confidence: 1,
  timestamp,
  ...(eyeOpenness === undefined ? {} : { eyeOpenness }),
});

function engine(config: Partial<GazeProcessorConfig> = {}) {
  return new GazeEngine({ getViewport: viewport, config });
}

/** Webcam-like noisy gaze (sigma 40 px, 3% spikes of 300 px) on a point, about 30 samples a second. */
function noisyStare(
  e: GazeEngine,
  at: GazePoint,
  from: number,
  to: number,
  seed = 5,
  sigma = 40,
) {
  const noise = gazeNoise(seed, sigma);
  const shown: GazePoint[] = [];
  const input: GazePoint[] = [];
  for (let t = from; t <= to; t += STEP) {
    const n = noise();
    input.push({ x: at.x * W + n.x, y: at.y * H + n.y });
    e.feedRaw(raw(at.x + n.x / W, at.y + n.y / H, t));
    const g = e.getState().gaze;
    if (g && t >= from + 1000) shown.push({ x: g.x * W, y: g.y * H });
  }
  return { shown, input };
}

describe("800 ms dwell everywhere", () => {
  it("defaults to 800 ms", () => {
    expect(DEFAULT_GAZE_CONFIG.dwellDuration).toBe(800);
  });

  it("completes one dwell about 800 ms into noisy gaze on a region", () => {
    const e = engine();
    e.registerRegion(BOX);
    const completedAt: number[] = [];
    let t = 0;
    e.events.on("gaze:dwell-complete", () => completedAt.push(t));
    const noise = gazeNoise(9);
    for (; t <= 2000; t += STEP) {
      const n = noise();
      e.feedRaw(raw(0.5 + n.x / W, 0.5 + n.y / H, t));
    }
    expect(completedAt).toHaveLength(1);
    expect(completedAt[0]).toBeGreaterThanOrEqual(800);
    expect(completedAt[0]).toBeLessThanOrEqual(900);
  });
});

describe("GazeEngine pointer hold", () => {
  it("holds the pointer still on a noisy stare (under 20% of the input jitter)", () => {
    const e = engine();
    const { shown, input } = noisyStare(e, { x: 0.3, y: 0.4 }, 0, 4000);
    expect(e.getState().isHolding).toBe(true);
    expect(e.getState().holdRadius).toBeCloseTo(88);
    expect(jitter(shown)).toBeLessThan(0.2 * jitter(input));
  });

  it("is steadier than the smoothed pointer alone", () => {
    const held = noisyStare(engine(), { x: 0.3, y: 0.4 }, 0, 4000).shown;
    const free = noisyStare(
      engine({ holdPointer: false }),
      { x: 0.3, y: 0.4 },
      0,
      4000,
    ).shown;
    expect(jitter(held)).toBeLessThan(0.5 * jitter(free));
  });

  it("leaves gaze:move payloads unchanged (FLIGHT steers from them)", () => {
    const e = engine();
    const moves: GazePoint[] = [];
    e.events.on("gaze:move", (p) => moves.push({ x: p.x * W, y: p.y * H }));
    const { shown } = noisyStare(e, { x: 0.3, y: 0.4 }, 0, 4000);
    expect(jitter(moves.slice(-60))).toBeGreaterThan(2 * jitter(shown));
  });

  it("turns off live with holdPointer: false", () => {
    const e = engine();
    noisyStare(e, { x: 0.3, y: 0.4 }, 0, 2000);
    expect(e.getState().isHolding).toBe(true);
    e.setConfig({ holdPointer: false });
    e.feedRaw(raw(0.3, 0.4, 2100));
    expect(e.getState()).toMatchObject({ isHolding: false, holdRadius: 0 });
  });

  it("snaps the held pointer onto a nearby region centre, and not when snapping is off", () => {
    const near = { x: 0.52, y: 0.5 }; // about 26 px right of the box centre
    const on = engine();
    on.registerRegion(BOX);
    noisyStare(on, near, 0, 3000, 5, 10);
    expect(on.getState().gaze?.x).toBeCloseTo(0.5, 2);
    const off = engine({ snapToObjects: false });
    off.registerRegion(BOX);
    noisyStare(off, near, 0, 3000, 5, 10);
    expect(off.getState().gaze?.x).toBeCloseTo(0.52, 2);
  });

  it("drops the hold when tracking is lost", () => {
    const e = engine();
    noisyStare(e, { x: 0.3, y: 0.4 }, 0, 2000);
    e.forceLost(2100);
    expect(e.getState()).toMatchObject({ isHolding: false, gaze: null });
    e.reset();
    expect(e.getState().isHolding).toBe(false);
  });
});

describe("camera above the screen", () => {
  /** Look at `y` with open eyes for 1 s, then with eye openness `ear` for 300 ms. */
  function lookDown(e: GazeEngine, y: number, ear: number) {
    let t = 0;
    for (; t <= 1000; t += STEP) e.feedRaw(raw(0.5, y, t, 0.3));
    for (; t <= 1300; t += STEP) e.feedRaw(raw(0.5, y, t, ear));
    return e.getState();
  }

  it("defaults the camera position to top", () => {
    expect(DEFAULT_GAZE_CONFIG.cameraPosition).toBe("top");
  });

  it("does not read lowered lids at the bottom of the screen as closed eyes", () => {
    expect(lookDown(engine(), 0.95, 0.14).eyesClosed).toBe(false);
    expect(
      lookDown(engine({ cameraPosition: "bottom" }), 0.95, 0.14).eyesClosed,
    ).toBe(true);
  });

  it("still detects a real blink at the bottom and lowered lids at the top", () => {
    expect(lookDown(engine(), 0.95, 0.05).eyesClosed).toBe(true);
    expect(lookDown(engine(), 0.2, 0.14).eyesClosed).toBe(true);
  });

  it("allows a larger overshoot below the screen before holding the pointer as off-screen", () => {
    const feed = (e: GazeEngine) => {
      let t = 0;
      for (; t <= 500; t += STEP) e.feedRaw(raw(0.5, 0.5, t));
      for (; t <= 1500; t += STEP) e.feedRaw(raw(0.5, 1.15, t));
      return e.getState().gaze?.y ?? 0;
    };
    expect(feed(engine({ holdPointer: false }))).toBeGreaterThan(0.9);
    expect(
      feed(engine({ holdPointer: false, cameraPosition: "bottom" })),
    ).toBeLessThan(0.6);
  });
});
