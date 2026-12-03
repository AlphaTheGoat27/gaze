import { describe, expect, it } from "vitest";
import { eyeAspectRatios, EYE_LANDMARKS } from "../src/blink/blink-detector";
import { EYE_FEATURE_COUNT, EyeRegression, eyePatchFeatures, type EyePatch, type WebGazerEyes } from "../src/estimator/eye-regression";
import { applyRidge, crossValidatedError, solveRidge } from "../src/estimator/ridge";
import { GRID, getViewport, patch, prng, toPixels } from "./helpers/eye-patches";
import { mesh } from "./helpers/face-mesh";

function train(model: EyeRegression, informative: boolean, perDot = 8, seed = 7): void {
  const rand = prng(seed);
  for (const [tx, ty] of GRID) {
    for (let i = 0; i < perDot; i++) {
      const eyes: WebGazerEyes = { left: patch(tx, ty, informative, rand), right: patch(tx, ty, informative, rand) };
      model.addData(eyes, toPixels(tx, ty), "click");
    }
  }
}

describe("solveRidge and friends", () => {
  it("recovers a known linear relationship", () => {
    const rand = prng(3);
    const x = Array.from({ length: 60 }, () => [rand(), rand(), 1]);
    const y = x.map((r) => [2 * (r[0] ?? 0) - 3 * (r[1] ?? 0) + 1, (r[0] ?? 0) + (r[1] ?? 0)]);
    const coefficients = solveRidge(x, y, 1e-9);
    expect(coefficients).not.toBeNull();
    const [a, b] = applyRidge(coefficients ?? [], [0.5, 0.25, 1]);
    expect(a).toBeCloseTo(2 * 0.5 - 3 * 0.25 + 1, 4);
    expect(b).toBeCloseTo(0.75, 4);
  });

  it("returns null with no rows, mismatched rows or a singular system", () => {
    expect(solveRidge([], [], 1)).toBeNull();
    expect(solveRidge([[1, 2]], [], 1)).toBeNull();
    expect(solveRidge([[0, 0]], [[1]], 0)).toBeNull();
  });

  it("applyRidge of nothing is an empty result", () => {
    expect(applyRidge([], [1, 2])).toEqual([]);
  });

  it("cross-validated error is tiny for linear data and null with too little data", () => {
    const rand = prng(5);
    const x = Array.from({ length: 60 }, () => [rand(), rand(), 1]);
    const y = x.map((r) => [4 * (r[0] ?? 0) + (r[1] ?? 0)]);
    expect(crossValidatedError(x, y, 1e-6, 6)).toBeLessThan(0.01);
    expect(crossValidatedError(x.slice(0, 10), y.slice(0, 10), 1e-6, 6)).toBeNull();
    expect(crossValidatedError(x, y, 1e-6, 1)).toBeNull();
  });
});

describe("eyePatchFeatures", () => {
  it("gives a normalised 10x6 thumbnail plus a constant", () => {
    const f = eyePatchFeatures(patch(0.5, -0.5, true, prng(1)));
    expect(f).toHaveLength(EYE_FEATURE_COUNT);
    expect(f?.[EYE_FEATURE_COUNT - 1]).toBe(1);
    const cells = (f ?? []).slice(0, EYE_FEATURE_COUNT - 1);
    const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
    const spread = Math.sqrt(cells.reduce((a, b) => a + (b - mean) ** 2, 0) / cells.length);
    expect(mean).toBeCloseTo(0, 6);
    expect(spread).toBeCloseTo(1, 6);
  });

  it("ignores overall brightness and contrast, so lighting changes matter less", () => {
    const base = patch(0.3, 0.2, true, prng(1));
    const brighter: EyePatch = { patch: { ...base.patch, data: Uint8ClampedArray.from(Array.from(base.patch.data, (v, i) => (i % 4 === 3 ? v : v * 0.5 + 60))) } };
    const a = eyePatchFeatures(base) ?? [];
    const b = eyePatchFeatures(brighter) ?? [];
    for (let i = 0; i < a.length; i++) expect(b[i]).toBeCloseTo(a[i] ?? 0, 1);
  });

  it("returns null for missing or malformed patches and zeros for a flat one", () => {
    expect(eyePatchFeatures(null)).toBeNull();
    expect(eyePatchFeatures(undefined)).toBeNull();
    expect(eyePatchFeatures({ patch: { data: [], width: 0, height: 0 } })).toBeNull();
    expect(eyePatchFeatures({ patch: { data: [1, 2, 3], width: 4, height: 4 } })).toBeNull();
    const flat = eyePatchFeatures({ patch: { data: new Uint8ClampedArray(20 * 12 * 4).fill(90), width: 20, height: 12 } });
    expect(flat?.slice(0, EYE_FEATURE_COUNT - 1).every((v) => v === 0)).toBe(true);
  });
});

describe("EyeRegression", () => {
  it("predicts nothing until it has enough calibration samples", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    const rand = prng(2);
    model.addData({ left: patch(0, 0, true, rand), right: patch(0, 0, true, rand) }, [500, 300], "click");
    expect(model.predict({ left: patch(0, 0, true, rand) })).toBeNull();
    expect(model.last).toBeNull();
    expect(model.quality).toBeNull();
    expect(model.sampleCount).toBe(1);
  });

  it("learns the screen position from the eye image it is given, and reads only its own patch", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    train(model, true);
    const rand = prng(99);
    // The other patch is garbage and must not matter.
    const out = model.predict({ left: patch(0.4, -0.4, true, rand), right: patch(0.9, 0.9, false, rand) });
    const [px, py] = toPixels(0.4, -0.4);
    expect(out).not.toBeNull();
    expect(Math.abs((out?.x ?? 0) - (px ?? 0))).toBeLessThan(80);
    expect(Math.abs((out?.y ?? 0) - (py ?? 0))).toBeLessThan(60);
    expect(model.last).toEqual(out);
  });

  it("reports high quality for an informative eye and low quality for a noisy one", () => {
    const good = new EyeRegression({ patch: "left", getViewport });
    const bad = new EyeRegression({ patch: "right", getViewport });
    const rand = prng(11);
    for (const [tx, ty] of GRID) {
      for (let i = 0; i < 8; i++) {
        const eyes = { left: patch(tx, ty, true, rand), right: patch(tx, ty, false, rand) };
        good.addData(eyes, toPixels(tx, ty), "click");
        bad.addData(eyes, toPixels(tx, ty), "click");
      }
    }
    const goodQuality = good.quality ?? 0;
    const badQuality = bad.quality ?? 1;
    expect(goodQuality).toBeGreaterThan(0.6);
    expect(badQuality).toBeLessThan(0.4);
    expect(goodQuality).toBeGreaterThan(badQuality);
  });

  it("only learns from click samples, never from mouse moves", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    const rand = prng(4);
    for (let i = 0; i < 30; i++) model.addData({ left: patch(0, 0, true, rand) }, [10, 10], "move");
    expect(model.sampleCount).toBe(0);
    model.addData(null, [10, 10], "click");
    model.addData({ left: patch(0, 0, true, rand) }, [Number.NaN, 10], "click");
    model.addData({ right: patch(0, 0, true, rand) }, [10, 10], "click");
    expect(model.sampleCount).toBe(0);
  });

  it("keeps no eye images: nothing is handed back to WebGazer to persist", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    train(model, true, 3);
    expect(model.getData()).toEqual([]);
    model.setData([{ eyes: {}, screenPos: [1, 1], type: "click" }]);
    expect(model.sampleCount).toBe(27);
  });

  it("returns null for a frame without a usable patch, and keeps its data over init()", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    train(model, true);
    expect(model.predict({ right: patch(0, 0, true, prng(1)) })).toBeNull();
    expect(model.predict(null)).toBeNull();
    model.init();
    expect(model.sampleCount).toBe(72);
  });

  it("reset() forgets everything", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    train(model, true);
    model.reset();
    expect(model.sampleCount).toBe(0);
    expect(model.predict({ left: patch(0, 0, true, prng(1)) })).toBeNull();
    expect(model.quality).toBeNull();
  });

  it("keeps at most 700 samples, dropping the oldest", () => {
    const model = new EyeRegression({ patch: "left", getViewport });
    train(model, true, 80);
    expect(model.sampleCount).toBe(700);
    expect(model.quality).not.toBeNull();
  });

  it("has no quality when the viewport has no size", () => {
    const model = new EyeRegression({ patch: "left", getViewport: () => ({ width: 0, height: 0 }) });
    train(model, true);
    expect(model.quality).toBeNull();
  });
});

describe("eyeAspectRatios", () => {
  it("reads each eye on its own (the user's left eye uses FaceMesh's left landmarks)", () => {
    const open = eyeAspectRatios(mesh({ ear: 0.3 }));
    expect(open.left).toBeCloseTo(0.3, 2);
    expect(open.right).toBeCloseTo(0.3, 2);
    const closed = eyeAspectRatios(mesh({ ear: 0.05 }));
    expect(closed.left).toBeCloseTo(0.05, 2);
  });

  it("gives null for a side whose landmarks are degenerate, and for no landmarks", () => {
    const landmarks = mesh({ ear: 0.3 });
    landmarks[EYE_LANDMARKS.left.p4] = [...(landmarks[EYE_LANDMARKS.left.p1] ?? [0, 0, 0])];
    const out = eyeAspectRatios(landmarks);
    expect(out.left).toBeNull();
    expect(out.right).not.toBeNull();
    expect(eyeAspectRatios(null)).toEqual({ left: null, right: null });
    expect(eyeAspectRatios([[0, 0, 0]])).toEqual({ left: null, right: null });
  });
});