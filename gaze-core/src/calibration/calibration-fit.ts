import type { CameraPosition, GazePoint } from "../types";
import {
  applyMapping,
  fitAffine,
  polyTerms,
  sampleStats,
  type CalibrationMapping,
  type CalibrationPointData,
  type PolynomialMapping,
} from "./calibration-math";

type Pairs = Array<{ from: GazePoint; to: GazePoint }>;

/** Ridge strength on the x*y and y*y terms, so a handful of noisy dots cannot bend the fit wildly. */
const POLY_RIDGE = 0.01;
const POLY_TERMS = 5;

/** The polynomial must beat the affine leave-one-dot-out error by at least this fraction to be kept. */
export const POLYNOMIAL_MIN_GAIN = 0.1;
/** A polynomial fit needs samples at this many dots. */
export const POLYNOMIAL_MIN_DOTS = 7;

/** Solve the n x n system M w = r (Gaussian elimination, partial pivoting). Null when singular. */
function solveN(m: number[][], r: number[]): number[] | null {
  const n = r.length;
  const a = m.map((row, i) => [...row, r[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(a[row]?.[col] ?? 0) > Math.abs(a[pivot]?.[col] ?? 0))
        pivot = row;
    }
    const pivotRow = a[pivot];
    const colRow = a[col];
    if (!pivotRow || !colRow || Math.abs(pivotRow[col] ?? 0) < 1e-9)
      return null;
    a[pivot] = colRow;
    a[col] = pivotRow;
    for (let row = col + 1; row < n; row++) {
      const target = a[row];
      if (!target) return null;
      const factor = (target[col] ?? 0) / (pivotRow[col] ?? 1);
      for (let k = col; k <= n; k++)
        target[k] = (target[k] ?? 0) - factor * (pivotRow[k] ?? 0);
    }
  }
  const w = new Array<number>(n).fill(0);
  for (let row = n - 1; row >= 0; row--) {
    const rowData = a[row];
    if (!rowData) return null;
    let sum = rowData[n] ?? 0;
    for (let k = row + 1; k < n; k++) sum -= (rowData[k] ?? 0) * (w[k] ?? 0);
    w[row] = sum / (rowData[row] ?? 1);
  }
  return w;
}

/**
 * Least-squares second-order fit (terms 1, x, y, x*y, y*y) from estimator output to the true screen
 * position, with a small ridge on the two curved terms. Needs at least 5 pairs. Null when the system is
 * singular (for example all samples on one line).
 */
export function fitPolynomial(pairs: Pairs): PolynomialMapping | null {
  const n = POLY_TERMS;
  if (pairs.length < n) return null;
  const ata = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const atx = new Array<number>(n).fill(0);
  const aty = new Array<number>(n).fill(0);
  for (const { from, to } of pairs) {
    const row = polyTerms(from);
    for (let i = 0; i < n; i++) {
      const ri = row[i] ?? 0;
      const cell = ata[i];
      if (!cell) return null;
      for (let j = 0; j < n; j++) cell[j] = (cell[j] ?? 0) + ri * (row[j] ?? 0);
      atx[i] = (atx[i] ?? 0) + ri * to.x;
      aty[i] = (aty[i] ?? 0) + ri * to.y;
    }
  }
  for (const i of [3, 4]) {
    const cell = ata[i];
    if (cell) cell[i] = (cell[i] ?? 0) + POLY_RIDGE * pairs.length;
  }
  const wx = solveN(ata, atx);
  const wy = solveN(ata, aty);
  if (!wx || !wy) return null;
  return { kind: "poly2", wx, wy };
}

/**
 * Mean error when each dot is predicted by a fit that never saw it (leave-one-dot-out), measured on that
 * dot's mean sample. Infinity when a fit cannot be made.
 */
export function leaveOneOutError(
  points: CalibrationPointData[],
  fit: (pairs: Pairs) => CalibrationMapping | null,
): number {
  const usable = points.filter((p) => p.samples.length > 0);
  if (usable.length < 2) return Infinity;
  let sum = 0;
  for (let i = 0; i < usable.length; i++) {
    const held = usable[i];
    if (!held) return Infinity;
    const rest = usable
      .filter((_, j) => j !== i)
      .flatMap((p) => p.samples.map((s) => ({ from: s, to: p.target })));
    const m = fit(rest);
    if (!m) return Infinity;
    const predicted = applyMapping(m, sampleStats(held.samples).mean);
    sum += Math.hypot(predicted.x - held.target.x, predicted.y - held.target.y);
  }
  return sum / usable.length;
}

export interface CalibrationFit {
  mapping: CalibrationMapping;
  /** Which fit won. */
  kind: "affine" | "poly2";
  /** Leave-one-dot-out error of the affine fit (Infinity when it could not be checked). */
  affineError: number;
  /** Leave-one-dot-out error of the polynomial fit (Infinity when it was not tried or failed). */
  polynomialError: number;
}

/**
 * Chooses the correction for a finished calibration. Affine is the baseline. A second-order polynomial
 * replaces it only when at least 7 dots have samples and its leave-one-dot-out error is at least 10% lower
 * (20% lower when the camera position is "unknown"), so an over-fitted curve never wins. Null when not even
 * an affine fit is possible.
 */
export function fitCalibration(
  points: CalibrationPointData[],
  cameraPosition: CameraPosition = "top",
): CalibrationFit | null {
  const usable = points.filter((p) => p.samples.length > 0);
  const pairs: Pairs = usable.flatMap((p) =>
    p.samples.map((s) => ({ from: s, to: p.target })),
  );
  const affine = fitAffine(pairs);
  if (!affine) return null;
  const affineError = leaveOneOutError(usable, fitAffine);
  if (usable.length < POLYNOMIAL_MIN_DOTS)
    return {
      mapping: affine,
      kind: "affine",
      affineError,
      polynomialError: Infinity,
    };
  const poly = fitPolynomial(pairs);
  const polynomialError = poly
    ? leaveOneOutError(usable, fitPolynomial)
    : Infinity;
  const gain =
    cameraPosition === "unknown"
      ? 2 * POLYNOMIAL_MIN_GAIN
      : POLYNOMIAL_MIN_GAIN;
  if (
    poly &&
    Number.isFinite(polynomialError) &&
    polynomialError <= affineError * (1 - gain)
  ) {
    return { mapping: poly, kind: "poly2", affineError, polynomialError };
  }
  return { mapping: affine, kind: "affine", affineError, polynomialError };
}
