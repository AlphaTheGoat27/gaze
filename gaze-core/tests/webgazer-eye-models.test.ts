import { describe, expect, it, vi } from "vitest";
import { WebGazerEstimator, type WebGazerLike } from "../src/estimator/webgazer-estimator";
import type { WebGazerEyes } from "../src/estimator/eye-regression";
import type { RawGazePoint } from "../src/types";
import { GRID, SCREEN, patch, prng, toPixels } from "./helpers/eye-patches";
import { mesh } from "./helpers/face-mesh";

type Listener = (data: { x: number; y: number } | null, elapsed: number) => void;

interface FakeRegression {
  addData(eyes: WebGazerEyes, pos: number[], type: string): void;
  predict(eyes: WebGazerEyes): unknown;
}

/**
 * A WebGazer stand-in that works like the real one where it matters here: it builds regression modules
 * with `new`, trains every module with each calibration sample and runs every module on each frame.
 */
function fakeWebGazer(options: { modules?: boolean; failAdd?: boolean; positions?: number[][] | null } = {}) {
  const { modules = true, failAdd = false, positions = mesh({ ear: 0.3 }) } = options;
  let listener: Listener | null = null;
  const registry = new Map<string, new () => unknown>();
  let regs: FakeRegression[] = [];
  let eyes: WebGazerEyes = {};
  const gazer = {
    setRegression: vi.fn(() => {
      regs = [];
      return gazer;
    }),
    setGazeListener: vi.fn((cb: Listener) => {
      listener = cb;
      return gazer;
    }),
    begin: vi.fn(async () => undefined),
    end: vi.fn(),
    showVideoPreview: vi.fn(() => gazer),
    showPredictionPoints: vi.fn(() => gazer),
    showFaceOverlay: vi.fn(() => gazer),
    showFaceFeedbackBox: vi.fn(() => gazer),
    saveDataAcrossSessions: vi.fn(() => gazer),
    recordScreenPosition: vi.fn((x: number, y: number, type?: string) => {
      for (const r of regs) r.addData(eyes, [x, y], type ?? "click");
    }),
    getTracker: () => ({ getPositions: () => positions }),
    getVideoElementCanvas: () => ({ width: 640, height: 400 }),
    ...(modules
      ? {
          addRegressionModule: vi.fn((name: string, ctor: new () => unknown) => {
            registry.set(name, ctor);
          }),
          addRegression: vi.fn((name: string) => {
            if (failAdd) throw new Error("no more regressions");
            const Ctor = registry.get(name);
            if (!Ctor) throw new Error(`unknown regression ${name}`);
            regs.push(new Ctor() as FakeRegression);
            return gazer;
          }),
        }
      : {}),
  };
  return {
    gazer: gazer as typeof gazer & WebGazerLike,
    /** What the camera sees now. */
    see(next: WebGazerEyes) {
      eyes = next;
    },
    /** One processed frame: every module predicts, then the gaze listener runs. */
    frame(data: { x: number; y: number } | null = { x: 500, y: 300 }) {
      for (const r of regs) r.predict(eyes);
      listener?.(data, 0);
    },
    regCount: () => regs.length,
  };
}

function setup(options: Parameters<typeof fakeWebGazer>[0] = {}) {
  const fake = fakeWebGazer(options);
  const loader = vi.fn(async () => fake.gazer);
  const estimator = new WebGazerEstimator({ loader, getViewport: () => SCREEN, now: () => 5 });
  const points: RawGazePoint[] = [];
  estimator.onRawGaze((p) => points.push(p));
  return { ...fake, loader, estimator, points };
}

/** Calibrates through the estimator the way the calibration manager does. `leftIsInformative` is the user's left eye. */
function calibrate(ctx: ReturnType<typeof setup>, leftIsInformative: boolean, rightIsInformative: boolean): void {
  const rand = prng(21);
  for (const [tx, ty] of GRID) {
    for (let i = 0; i < 8; i++) {
      // The user's left eye is WebGazer's right patch, because the camera image is not mirrored.
      ctx.see({ left: patch(tx, ty, rightIsInformative, rand), right: patch(tx, ty, leftIsInformative, rand) });
      const [px, py] = toPixels(tx, ty);
      ctx.estimator.train((px ?? 0) / SCREEN.width, (py ?? 0) / SCREEN.height);
    }
  }
}

describe("WebGazerEstimator per-eye models", () => {
  it("adds one regression per eye next to WebGazer's own, once", async () => {
    const ctx = setup();
    await ctx.estimator.start();
    expect(ctx.gazer.addRegressionModule).toHaveBeenCalledTimes(2);
    expect(ctx.gazer.addRegression).toHaveBeenCalledTimes(2);
    expect(ctx.regCount()).toBe(2);
  });

  it("emits a separate estimate for each eye, with that eye's quality and openness", async () => {
    const ctx = setup();
    await ctx.estimator.start();
    calibrate(ctx, true, true);
    const rand = prng(77);
    const [px, py] = toPixels(0.4, -0.4);
    ctx.see({ left: patch(0.4, -0.4, true, rand), right: patch(0.4, -0.4, true, rand) });
    ctx.frame({ x: 480, y: 280 });
    const p = ctx.points[ctx.points.length - 1];
    expect(p?.x).toBeCloseTo(0.48, 5);
    expect(p?.leftEye).toBeDefined();
    expect(p?.rightEye).toBeDefined();
    expect(Math.abs((p?.leftEye?.x ?? 0) - (px ?? 0) / SCREEN.width)).toBeLessThan(0.1);
    expect(Math.abs((p?.rightEye?.y ?? 0) - (py ?? 0) / SCREEN.height)).toBeLessThan(0.1);
    expect(p?.leftEye?.quality).toBeGreaterThan(0.6);
    expect(p?.leftEye?.openness).toBeCloseTo(0.3, 2);
    expect(p?.rightEye?.openness).toBeCloseTo(0.3, 2);
  });

  it("gives the user's left eye the camera image's right patch", async () => {
    const ctx = setup();
    await ctx.estimator.start();
    // Only the user's left eye (WebGazer's right patch) carries a signal.
    calibrate(ctx, true, false);
    const rand = prng(5);
    ctx.see({ left: patch(0, 0, false, rand), right: patch(0.4, -0.4, true, rand) });
    ctx.frame();
    const p = ctx.points[ctx.points.length - 1];
    expect(p?.leftEye?.quality ?? 0).toBeGreaterThan(0.6);
    expect(p?.rightEye?.quality ?? 1).toBeLessThan(0.4);
  });

  it("leaves out an eye whose model is not ready yet", async () => {
    const ctx = setup();
    await ctx.estimator.start();
    ctx.see({ left: patch(0, 0, true, prng(1)), right: patch(0, 0, true, prng(2)) });
    ctx.frame();
    const p = ctx.points[ctx.points.length - 1];
    expect(p).toBeDefined();
    expect(p?.leftEye).toBeUndefined();
    expect(p?.rightEye).toBeUndefined();
  });

  it("reuses the same eye models when started again, so a restart keeps what calibration taught", async () => {
    const ctx = setup();
    await ctx.estimator.start();
    calibrate(ctx, true, true);
    ctx.estimator.stop();
    await ctx.estimator.start();
    expect(ctx.gazer.addRegressionModule).toHaveBeenCalledTimes(2);
    expect(ctx.gazer.addRegression).toHaveBeenCalledTimes(4);
    ctx.see({ left: patch(0.2, 0.2, true, prng(8)), right: patch(0.2, 0.2, true, prng(9)) });
    ctx.frame();
    expect(ctx.points[ctx.points.length - 1]?.leftEye).toBeDefined();
  });

  it("still works with only the combined estimate when WebGazer cannot take extra regressions", async () => {
    const ctx = setup({ modules: false });
    await ctx.estimator.start();
    ctx.frame({ x: 100, y: 60 });
    expect(ctx.points[0]).toMatchObject({ x: 0.1, y: 0.1 });
    expect(ctx.points[0]?.leftEye).toBeUndefined();
  });

  it("still works when adding the extra regressions fails", async () => {
    const ctx = setup({ failAdd: true });
    await ctx.estimator.start();
    ctx.frame({ x: 100, y: 60 });
    expect(ctx.points).toHaveLength(1);
    expect(ctx.points[0]?.rightEye).toBeUndefined();
  });

  it("emits per-eye estimates without openness when the tracker gives no landmarks", async () => {
    const ctx = setup({ positions: null });
    await ctx.estimator.start();
    calibrate(ctx, true, true);
    ctx.see({ left: patch(0, 0, true, prng(3)), right: patch(0, 0, true, prng(4)) });
    ctx.frame();
    const p = ctx.points[ctx.points.length - 1];
    expect(p?.leftEye).toBeDefined();
    expect(p?.leftEye?.openness).toBeUndefined();
  });
});