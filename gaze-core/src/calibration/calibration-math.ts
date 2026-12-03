import type { CalibrationQuality, GazePoint } from "../types";

/** x' = ax*x + bx*y + cx ; y' = ay*x + by*y + cy */
export interface AffineMapping {
  ax: number;
  bx: number;
  cx: number;
  ay: number;
  by: number;
  cy: number;
}

/**
 * Second-order fit: out = w0 + w1*x + w2*y + w3*x*y + w4*y*y, one weight vector per output axis.
 * Bends the correction along y, which an affine map cannot do (camera above the screen).
 */
export interface PolynomialMapping {
  kind: "poly2";
  /** weights for the x output: [1, x, y, x*y, y*y] */
  wx: number[];
  /** weights for the y output */
  wy: number[];
}

/** Any correction the calibration can produce. */
export type CalibrationMapping = AffineMapping | PolynomialMapping;

export interface CalibrationPointData {
  target: GazePoint;
  samples: GazePoint[];
}

export interface CalibrationScore {
  /** meanError + meanSpread, normalized units, lower is better */
  score: number;
  quality: CalibrationQuality;
  /** mean distance between mapped sample mean and target */
  meanError: number;
  /** mean per-point standard deviation of the samples */
  meanSpread: number;
}

/** Score upper bounds (inclusive) in normalized units. Above `acceptable` is poor. */
export const QUALITY_THRESHOLDS = { good: 0.1, acceptable: 0.2 } as const;

export const IDENTITY_MAPPING: AffineMapping = { ax: 1, bx: 0, cx: 0, ay: 0, by: 1, cy: 0 };

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function isPolynomial(m: CalibrationMapping): m is PolynomialMapping {
  return "kind" in m && m.kind === "poly2";
}

/** The terms of the second-order fit for one point: 1, x, y, x*y, y*y. */
export function polyTerms(p: GazePoint): number[] {
  return [1, p.x, p.y, p.x * p.y, p.y * p.y];
}

function dot(w: number[], t: number[]): number {
  let s = 0;
  for (let i = 0; i < t.length; i++) s += (w[i] ?? 0) * (t[i] ?? 0);
  return s;
}

export function applyMapping(m: CalibrationMapping, p: GazePoint): GazePoint {
  if (isPolynomial(m)) {
    const t = polyTerms(p);
    return { x: clamp01(dot(m.wx, t)), y: clamp01(dot(m.wy, t)) };
  }
  return {
    x: clamp01(m.ax * p.x + m.bx * p.y + m.cx),
    y: clamp01(m.ay * p.x + m.by * p.y + m.cy),
  };
}

export function sampleStats(samples: GazePoint[]): { mean: GazePoint; variance: number } {
  const n = samples.length;
  if (n === 0) return { mean: { x: 0, y: 0 }, variance: 0 };
  let sx = 0;
  let sy = 0;
  for (const s of samples) {
    sx += s.x;
    sy += s.y;
  }
  const mean = { x: sx / n, y: sy / n };
  let v = 0;
  for (const s of samples) v += (s.x - mean.x) ** 2 + (s.y - mean.y) ** 2;
  return { mean, variance: v / n };
}

/** Solve the 3x3 system M w = r by Gaussian elimination with partial pivoting. Null when singular. */
function solve3(m: number[][], r: number[]): number[] | null {
  const a = m.map((row, i) => [...row, r[i] ?? 0]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(a[row]?.[col] ?? 0) > Math.abs(a[pivot]?.[col] ?? 0)) pivot = row;
    }
    const pivotRow = a[pivot];
    const colRow = a[col];
    if (!pivotRow || !colRow || Math.abs(pivotRow[col] ?? 0) < 1e-9) return null;
    a[pivot] = colRow;
    a[col] = pivotRow;
    for (let row = col + 1; row < 3; row++) {
      const target = a[row];
      if (!target) return null;
      const factor = (target[col] ?? 0) / (pivotRow[col] ?? 1);
      for (let k = col; k < 4; k++) target[k] = (target[k] ?? 0) - factor * (pivotRow[k] ?? 0);
    }
  }
  const w = [0, 0, 0];
  for (let row = 2; row >= 0; row--) {
    const rowData = a[row];
    if (!rowData) return null;
    let sum = rowData[3] ?? 0;
    for (let k = row + 1; k < 3; k++) sum -= (rowData[k] ?? 0) * (w[k] ?? 0);
    w[row] = sum / (rowData[row] ?? 1);
  }
  return w;
}

/** Least-squares affine fit from estimator output (`from`) to the true screen position (`to`). */
export function fitAffine(pairs: Array<{ from: GazePoint; to: GazePoint }>): AffineMapping | null {
  if (pairs.length < 3) return null;
  const ata = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const atx = [0, 0, 0];
  const aty = [0, 0, 0];
  for (const { from, to } of pairs) {
    const row = [from.x, from.y, 1];
    for (let i = 0; i < 3; i++) {
      const ri = row[i] ?? 0;
      for (let j = 0; j < 3; j++) {
        const cell = ata[i];
        if (cell) cell[j] = (cell[j] ?? 0) + ri * (row[j] ?? 0);
      }
      atx[i] = (atx[i] ?? 0) + ri * to.x;
      aty[i] = (aty[i] ?? 0) + ri * to.y;
    }
  }
  const wx = solve3(ata, atx);
  const wy = solve3(ata, aty);
  if (!wx || !wy) return null;
  return { ax: wx[0] ?? 1, bx: wx[1] ?? 0, cx: wx[2] ?? 0, ay: wy[0] ?? 0, by: wy[1] ?? 1, cy: wy[2] ?? 0 };
}

export function qualityFromScore(score: number): CalibrationQuality {
  if (score <= QUALITY_THRESHOLDS.good) return "good";
  if (score <= QUALITY_THRESHOLDS.acceptable) return "acceptable";
  return "poor";
}

/** Quality from per-point sample variance and the distance between the (mapped) sample mean and the target. */
export function scoreCalibration(points: CalibrationPointData[], mapping: CalibrationMapping = IDENTITY_MAPPING): CalibrationScore {
  const usable = points.filter((p) => p.samples.length > 0);
  if (usable.length === 0) return { score: Infinity, quality: "poor", meanError: Infinity, meanSpread: Infinity };
  let errorSum = 0;
  let spreadSum = 0;
  for (const p of usable) {
    const { mean, variance } = sampleStats(p.samples);
    const mapped = applyMapping(mapping, mean);
    errorSum += Math.hypot(mapped.x - p.target.x, mapped.y - p.target.y);
    spreadSum += Math.sqrt(variance);
  }
  const meanError = errorSum / usable.length;
  const meanSpread = spreadSum / usable.length;
  const score = meanError + meanSpread;
  return { score, quality: qualityFromScore(score), meanError, meanSpread };
}

/** 3x3 grid, inset from the edges where webcam gaze accuracy is worst (8% and 92%, so the top and bottom rows, where a camera above the screen is least accurate, are less extrapolated). */
export function defaultCalibrationGrid(): GazePoint[] {
  const coords = [0.08, 0.5, 0.92];
  const points: GazePoint[] = [];
  for (const y of coords) for (const x of coords) points.push({ x, y });
  return points;
}
