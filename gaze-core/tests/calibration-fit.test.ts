import { describe, expect, it } from "vitest";
import {
  fitCalibration,
  fitPolynomial,
  leaveOneOutError,
  POLYNOMIAL_MIN_DOTS,
} from "../src/calibration/calibration-fit";
import {
  applyMapping,
  defaultCalibrationGrid,
  fitAffine,
  type CalibrationPointData,
} from "../src/calibration/calibration-math";
import type { GazePoint } from "../src/types";
import { gauss, rng } from "./helpers/noise";

/** Builds calibration data: each grid dot gets `n` samples of `distort(target)` plus small seeded noise. */
function data(
  distort: (p: GazePoint) => GazePoint,
  noise = 0.004,
  n = 12,
  grid = defaultCalibrationGrid(),
): CalibrationPointData[] {
  const r = rng(11);
  return grid.map((target) => {
    const d = distort(target);
    return {
      target,
      samples: Array.from({ length: n }, () => ({
        x: d.x + noise * gauss(r),
        y: d.y + noise * gauss(r),
      })),
    };
  });
}

/** Camera above the screen: the estimate sags toward the top, most in the middle rows. */
const cameraAboveBias = (p: GazePoint): GazePoint => ({
  x: p.x,
  y: p.y - 0.06 * Math.sin(Math.PI * p.y),
});
const affineOnly = (p: GazePoint): GazePoint => ({
  x: 0.9 * p.x + 0.04,
  y: 0.85 * p.y + 0.06 + 0.05 * p.x,
});

/** Mean error of a mapping over a dense check grid of true points. */
function checkError(
  map: (p: GazePoint) => GazePoint,
  distort: (p: GazePoint) => GazePoint,
): number {
  let sum = 0;
  let n = 0;
  for (let y = 0.1; y <= 0.9; y += 0.1) {
    for (let x = 0.1; x <= 0.9; x += 0.1) {
      const m = map(distort({ x, y }));
      sum += Math.hypot(m.x - x, m.y - y);
      n += 1;
    }
  }
  return sum / n;
}

describe("defaultCalibrationGrid", () => {
  it("places the outer dots at 8% and 92% of the screen", () => {
    const grid = defaultCalibrationGrid();
    expect(grid).toHaveLength(9);
    expect([...new Set(grid.map((p) => p.y))]).toEqual([0.08, 0.5, 0.92]);
    expect([...new Set(grid.map((p) => p.x))]).toEqual([0.08, 0.5, 0.92]);
  });
});

describe("fitPolynomial", () => {
  it("needs at least five pairs and returns null for degenerate input", () => {
    const pair = (v: number) => ({ from: { x: v, y: v }, to: { x: v, y: v } });
    expect(
      fitPolynomial([pair(0.1), pair(0.2), pair(0.3), pair(0.4)]),
    ).toBeNull();
    // Every sample on the diagonal: x and y are the same column, so the system is singular.
    expect(fitPolynomial([0.1, 0.3, 0.5, 0.7, 0.9].map(pair))).toBeNull();
  });

  it("removes a curved camera-above bias that an affine fit cannot", () => {
    const points = data(cameraAboveBias);
    const pairs = points.flatMap((p) =>
      p.samples.map((s) => ({ from: s, to: p.target })),
    );
    const poly = fitPolynomial(pairs);
    const affine = fitAffine(pairs);
    expect(poly).not.toBeNull();
    expect(affine).not.toBeNull();
    if (!poly || !affine) return;
    const polyErr = checkError((p) => applyMapping(poly, p), cameraAboveBias);
    const affineErr = checkError(
      (p) => applyMapping(affine, p),
      cameraAboveBias,
    );
    expect(polyErr).toBeLessThan(0.7 * affineErr);
  });
});

describe("fitCalibration", () => {
  it("picks the polynomial for a camera-above bias, guarded by leave-one-dot-out error", () => {
    const fit = fitCalibration(data(cameraAboveBias), "top");
    expect(fit?.kind).toBe("poly2");
    expect(fit?.polynomialError).toBeLessThan(0.9 * (fit?.affineError ?? 0));
  });

  it("keeps the affine fit when the data is affine", () => {
    const fit = fitCalibration(data(affineOnly), "top");
    expect(fit?.kind).toBe("affine");
    expect(fit?.affineError).toBeLessThan(0.02);
  });

  it("falls back to affine with fewer than seven dots", () => {
    const points = data(cameraAboveBias).slice(0, POLYNOMIAL_MIN_DOTS - 1);
    const fit = fitCalibration(points, "top");
    expect(fit?.kind).toBe("affine");
    expect(fit?.polynomialError).toBe(Infinity);
  });

  it("ignores dots without samples and returns null when no fit is possible", () => {
    const points = data(cameraAboveBias, 0).map((p, i) =>
      i < 7 ? { ...p, samples: [] } : p,
    );
    expect(fitCalibration(points)).toBeNull();
  });

  it("asks more of the polynomial when the camera position is unknown", () => {
    const top = fitCalibration(data(cameraAboveBias), "top");
    const unknown = fitCalibration(data(cameraAboveBias), "unknown");
    expect(unknown?.affineError).toBeCloseTo(top?.affineError ?? 0);
    // The bias is strong enough to pass the stricter 20% guard too.
    expect(unknown?.kind).toBe("poly2");
  });
});

describe("leaveOneOutError", () => {
  it("is Infinity with fewer than two usable dots", () => {
    expect(leaveOneOutError(data(affineOnly).slice(0, 1), fitAffine)).toBe(
      Infinity,
    );
  });

  it("is Infinity when a held-out fit cannot be made", () => {
    expect(leaveOneOutError(data(affineOnly, 0).slice(0, 3), fitAffine)).toBe(
      Infinity,
    );
  });
});

describe("applyMapping with a polynomial", () => {
  it("evaluates the terms and clamps to the screen", () => {
    const m = {
      kind: "poly2" as const,
      wx: [0, 1, 0, 0, 0],
      wy: [0.1, 0, 0, 0, 1],
    };
    expect(applyMapping(m, { x: 0.4, y: 0.5 })).toEqual({ x: 0.4, y: 0.35 });
    expect(applyMapping(m, { x: 2, y: 2 })).toEqual({ x: 1, y: 1 });
  });
});
