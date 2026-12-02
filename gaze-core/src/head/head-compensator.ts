import type { GazePoint } from "../types";
import { blendPose, meanPose, poseDelta, type HeadPose, type HeadPoseDelta } from "./head-pose";

/** Number of pose features: dx, dy, dScale, dYaw, dPitch, dRoll. */
export const HEAD_FEATURE_COUNT = 6;

/** Linear gains from pose-delta features to a gaze correction, one vector per screen axis. */
export interface HeadGains {
  x: readonly number[];
  y: readonly number[];
}

export interface HeadCompensationConfig {
  /** Master switch. Default true. Has no effect when the estimator supplies no pose (mouse input). */
  enabled: boolean;
  /** EMA alpha applied to the pose before it is used, 0 to 1. Default 0.4. */
  poseSmoothing: number;
  /** Largest pose correction per axis, normalized screen units. Default 0.3. */
  maxCorrection: number;
  /** Beyond this pose change from the reference, confidence reaches 0 and samples are dropped. */
  hardLimits: { translation: number; scale: number; rotation: number };
  /** Fraction of a hard limit where confidence starts to fall. Default 0.5. */
  softFraction: number;
  /** Gains used where calibration did not see enough head movement to learn them. */
  defaultGains: HeadGains;
  /** A fitted axis must cut residual error by at least this fraction to be kept. Default 0.1. */
  minImprovement: number;
}

/**
 * Starting gains, from geometry. A head shift of one inter-eye distance (about 63 mm) with the eyes
 * held on the same screen point moves the estimator's output the opposite way by that distance.
 * Assuming a screen about 340 mm wide and 200 mm tall, that is 0.185 of the width and 0.315 of the
 * height. The image is un-mirrored, so image-right is the user's left: x flips sign, y does not.
 * These are rough assumptions. Calibration replaces them when it sees head movement.
 */
export const DEFAULT_HEAD_GAINS: HeadGains = {
  x: [-0.185, 0, 0, 0, 0, 0],
  y: [0, 0.315, 0, 0, 0, 0],
};

export const DEFAULT_HEAD_COMPENSATION: HeadCompensationConfig = {
  enabled: true,
  poseSmoothing: 0.4,
  maxCorrection: 0.3,
  hardLimits: { translation: 2, scale: 0.35, rotation: 0.6 },
  softFraction: 0.5,
  defaultGains: DEFAULT_HEAD_GAINS,
  minImprovement: 0.1,
};

/** One calibration sample: the head pose and the error left after the calibration mapping. */
export interface HeadFitSample {
  pose: HeadPose;
  /** target minus mapped gaze, normalized */
  residual: GazePoint;
}

export interface HeadFitResult {
  /** Mean pose over the samples, now the reference pose. Null when there were no samples. */
  reference: HeadPose | null;
  /** Whether learned gains replaced the defaults, per axis. */
  learned: { x: boolean; y: boolean };
  /** Fraction of residual error removed per axis (0 when nothing was learned). */
  improvement: { x: number; y: number };
}

export interface HeadStatus {
  enabled: boolean;
  /** A reference pose exists, so compensation can act. */
  calibrated: boolean;
  /** Smoothed current pose, null when the estimator supplies none. */
  pose: HeadPose | null;
  reference: HeadPose | null;
  delta: HeadPoseDelta | null;
  /** Correction added to gaze this frame (pose part plus recenter bias), normalized. */
  correction: GazePoint;
  /** Offset set by the last recenter. */
  bias: GazePoint;
  learned: { x: boolean; y: boolean };
  /** 1 when the head is near the reference pose, falling to 0 at the hard limits. */
  confidenceFactor: number;
}

export interface CompensationResult {
  point: GazePoint;
  /** Multiply confidence by this. 0 means the sample should be dropped. */
  confidenceFactor: number;
}

const MIN_FEATURE_STD = [0.05, 0.05, 0.02, 0.02, 0.02, 0.02] as const;
const MIN_FIT_SAMPLES = 20;
const FIT_RIDGE = 0.05;
const MAX_GAIN = 4;
const ZERO: GazePoint = { x: 0, y: 0 };
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export function featureVector(d: HeadPoseDelta): number[] {
  return [d.dx, d.dy, d.dScale, d.dYaw, d.dPitch, d.dRoll];
}

function dot(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += (a[i] ?? 0) * (b[i] ?? 0);
  return s;
}

/** Solve A w = b by Gaussian elimination with partial pivoting. Null when singular. */
export function solveLinear(matrix: number[][], rhs: number[]): number[] | null {
  const n = rhs.length;
  const a = matrix.map((row, i) => [...row, rhs[i] ?? 0]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(a[r]?.[col] ?? 0) > Math.abs(a[pivot]?.[col] ?? 0)) pivot = r;
    const pivotRow = a[pivot];
    const colRow = a[col];
    if (!pivotRow || !colRow || Math.abs(pivotRow[col] ?? 0) < 1e-12) return null;
    a[col] = pivotRow;
    a[pivot] = colRow;
    for (let r = col + 1; r < n; r++) {
      const row = a[r];
      const base = a[col];
      if (!row || !base) return null;
      const f = (row[col] ?? 0) / (base[col] ?? 1);
      for (let c = col; c <= n; c++) row[c] = (row[c] ?? 0) - f * (base[c] ?? 0);
    }
  }
  const w = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    const row = a[r];
    if (!row) return null;
    let s = row[n] ?? 0;
    for (let c = r + 1; c < n; c++) s -= (row[c] ?? 0) * (w[c] ?? 0);
    w[r] = s / (row[r] ?? 1);
  }
  return w;
}

interface AxisFit {
  gains: number[];
  improvement: number;
  learned: boolean;
}

/** Ridge fit of one axis' residual (after removing the default-gain prediction) on the active features. */
function fitAxis(features: number[][], residual: number[], defaults: readonly number[], activeIdx: number[], minImprovement: number): AxisFit {
  const n = features.length;
  const fallback: AxisFit = { gains: [...defaults], improvement: 0, learned: false };
  if (activeIdx.length === 0) return fallback;
  const target = residual.map((r, i) => r - dot(defaults, features[i] ?? []));
  const targetMean = target.reduce((a, b) => a + b, 0) / n;
  const centered = target.map((t) => t - targetMean);
  const means = activeIdx.map((f) => features.reduce((a, row) => a + (row[f] ?? 0), 0) / n);
  const stds = activeIdx.map((f, k) => Math.sqrt(features.reduce((a, row) => a + ((row[f] ?? 0) - (means[k] ?? 0)) ** 2, 0) / n));
  const z = features.map((row) => activeIdx.map((f, k) => ((row[f] ?? 0) - (means[k] ?? 0)) / (stds[k] ?? 1)));

  const m = activeIdx.length;
  const gram = Array.from({ length: m }, (_, i) =>
    Array.from({ length: m }, (_, j) => z.reduce((a, row) => a + (row[i] ?? 0) * (row[j] ?? 0), 0) + (i === j ? FIT_RIDGE * n : 0)),
  );
  const rhs = Array.from({ length: m }, (_, i) => z.reduce((a, row, r) => a + (row[i] ?? 0) * (centered[r] ?? 0), 0));
  const w = solveLinear(gram, rhs);
  if (!w) return fallback;

  const before = Math.sqrt(centered.reduce((a, c) => a + c * c, 0) / n);
  const after = Math.sqrt(centered.reduce((a, c, r) => a + (c - dot(w, z[r] ?? [])) ** 2, 0) / n);
  const improvement = before > 1e-9 ? 1 - after / before : 0;
  if (improvement < minImprovement) return { ...fallback, improvement };

  const gains = [...defaults];
  activeIdx.forEach((f, k) => {
    gains[f] = clamp((defaults[f] ?? 0) + (w[k] ?? 0) / (stds[k] ?? 1), -MAX_GAIN, MAX_GAIN);
  });
  return { gains, improvement, learned: true };
}

/**
 * Shifts gaze to cancel the effect of head movement since calibration. Pure: no camera, no timers.
 *
 * The estimator only sees eye patches, so a head move after calibration changes its output while the
 * user still looks at the same screen point. This class estimates that change from the pose delta
 * and subtracts it, and drops confidence to 0 when the head is too far from the calibration pose.
 */
export class HeadCompensator {
  private config: HeadCompensationConfig;
  private reference: HeadPose | null = null;
  private smoothed: HeadPose | null = null;
  private gains: HeadGains;
  private learned = { x: false, y: false };
  private bias: GazePoint = ZERO;
  private status: HeadStatus;
  private readonly listeners = new Set<() => void>();

  constructor(config: Partial<HeadCompensationConfig> = {}) {
    this.config = { ...DEFAULT_HEAD_COMPENSATION, ...config };
    this.gains = this.config.defaultGains;
    this.status = this.buildStatus(null, null, ZERO, 1);
  }

  get enabled(): boolean {
    return this.config.enabled;
  }

  get hasReference(): boolean {
    return this.reference !== null;
  }

  getStatus = (): HeadStatus => this.status;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  setEnabled(enabled: boolean): void {
    if (this.config.enabled === enabled) return;
    this.config = { ...this.config, enabled };
    this.smoothed = null;
    this.publish(this.buildStatus(null, null, ZERO, 1));
  }

  /** Forget the reference pose, learned gains and recenter bias (a new calibration is starting). */
  reset(): void {
    this.reference = null;
    this.smoothed = null;
    this.gains = this.config.defaultGains;
    this.learned = { x: false, y: false };
    this.bias = ZERO;
    this.publish(this.buildStatus(null, null, ZERO, 1));
  }

  /**
   * Set the reference pose to the mean calibration pose and learn gains from the calibration
   * residuals when the head moved enough. Gains stay at their defaults otherwise.
   */
  fit(samples: readonly HeadFitSample[]): HeadFitResult {
    const reference = meanPose(samples.map((s) => s.pose));
    this.reference = reference;
    this.smoothed = null;
    this.bias = ZERO;
    this.gains = this.config.defaultGains;
    this.learned = { x: false, y: false };
    if (!reference || samples.length < MIN_FIT_SAMPLES) {
      this.publish(this.buildStatus(null, null, ZERO, 1));
      return { reference, learned: { x: false, y: false }, improvement: { x: 0, y: 0 } };
    }
    const features = samples.map((s) => featureVector(poseDelta(s.pose, reference)));
    const stdOf = (f: number): number => {
      const mean = features.reduce((a, row) => a + (row[f] ?? 0), 0) / features.length;
      return Math.sqrt(features.reduce((a, row) => a + ((row[f] ?? 0) - mean) ** 2, 0) / features.length);
    };
    const active = Array.from({ length: HEAD_FEATURE_COUNT }, (_, f) => f).filter((f) => stdOf(f) >= (MIN_FEATURE_STD[f] ?? 0.05));
    const fx = fitAxis(features, samples.map((s) => s.residual.x), this.config.defaultGains.x, active, this.config.minImprovement);
    const fy = fitAxis(features, samples.map((s) => s.residual.y), this.config.defaultGains.y, active, this.config.minImprovement);
    this.gains = { x: fx.gains, y: fy.gains };
    this.learned = { x: fx.learned, y: fy.learned };
    this.publish(this.buildStatus(null, null, ZERO, 1));
    return { reference, learned: this.learned, improvement: { x: fx.improvement, y: fy.improvement } };
  }

  /** Re-anchor after a recenter: new reference pose (when known) and a fixed offset. */
  rebase(reference: HeadPose | null, bias: GazePoint): void {
    if (reference) this.reference = reference;
    this.bias = bias;
    this.smoothed = null;
    this.publish(this.buildStatus(null, null, ZERO, 1));
  }

  /** Correct one calibrated gaze point for the head pose of the same frame. */
  compensate(point: GazePoint, pose: HeadPose | undefined): CompensationResult {
    const cfg = this.config;
    if (!cfg.enabled) {
      this.publish(this.buildStatus(null, null, ZERO, 1));
      return { point, confidenceFactor: 1 };
    }
    // Without a pose or a reference only the recenter offset can apply.
    const reference = this.reference;
    if (!pose || !reference) {
      if (pose) this.smoothed = this.smoothed ? blendPose(this.smoothed, pose, cfg.poseSmoothing) : pose;
      this.publish(this.buildStatus(pose ? this.smoothed : null, null, this.bias, 1));
      return { point: { x: clamp(point.x + this.bias.x, 0, 1), y: clamp(point.y + this.bias.y, 0, 1) }, confidenceFactor: 1 };
    }
    this.smoothed = this.smoothed ? blendPose(this.smoothed, pose, cfg.poseSmoothing) : pose;
    const delta = poseDelta(this.smoothed, reference);
    const factor = this.confidenceFor(delta);
    const f = featureVector(delta);
    const correction = {
      x: clamp(dot(this.gains.x, f), -cfg.maxCorrection, cfg.maxCorrection) + this.bias.x,
      y: clamp(dot(this.gains.y, f), -cfg.maxCorrection, cfg.maxCorrection) + this.bias.y,
    };
    this.publish(this.buildStatus(this.smoothed, delta, correction, factor));
    return { point: { x: clamp(point.x + correction.x, 0, 1), y: clamp(point.y + correction.y, 0, 1) }, confidenceFactor: factor };
  }

  private confidenceFor(d: HeadPoseDelta): number {
    const { translation, scale, rotation } = this.config.hardLimits;
    const severity = Math.max(
      Math.max(Math.abs(d.dx), Math.abs(d.dy)) / translation,
      Math.abs(d.dScale) / scale,
      Math.max(Math.abs(d.dYaw), Math.abs(d.dPitch), Math.abs(d.dRoll)) / rotation,
    );
    const soft = this.config.softFraction;
    if (severity <= soft) return 1;
    if (severity >= 1) return 0;
    return (1 - severity) / (1 - soft);
  }

  private buildStatus(pose: HeadPose | null, delta: HeadPoseDelta | null, correction: GazePoint, confidenceFactor: number): HeadStatus {
    return {
      enabled: this.config.enabled,
      calibrated: this.reference !== null,
      pose,
      reference: this.reference,
      delta,
      correction,
      bias: this.bias,
      learned: this.learned,
      confidenceFactor,
    };
  }

  private publish(status: HeadStatus): void {
    this.status = status;
    for (const l of [...this.listeners]) l();
  }
}
