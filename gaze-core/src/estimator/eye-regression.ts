/**
 * One-eye gaze regression, shaped like a WebGazer regression module so WebGazer feeds it the same
 * calibration samples and the same eye patches as its own ridge regression.
 *
 * Why not reuse WebGazer's RidgeReg: its feature vector is the left and right eye patch glued together
 * (webgazer util.getEyeFeats), so one model cannot be asked about a single eye. This model sees one
 * patch only. Frames are never kept: each training sample is reduced to 61 numbers (a 10x6 grey
 * thumbnail of the eye, normalised, plus a constant) and the eye image is dropped.
 */
import { applyRidge, crossValidatedError, solveRidge } from "./ridge";

/** The part of a WebGazer eye patch used here. */
export interface EyePatch {
  patch: { data: ArrayLike<number>; width: number; height: number };
}

/** The eyes object WebGazer passes to regressions. `left` and `right` are the sides of the camera image. */
export interface WebGazerEyes {
  left?: EyePatch | null;
  right?: EyePatch | null;
}

export const THUMB_WIDTH = 10;
export const THUMB_HEIGHT = 6;
/** Thumbnail pixels plus one constant term. */
export const EYE_FEATURE_COUNT = THUMB_WIDTH * THUMB_HEIGHT + 1;

/** Training samples kept per eye. Older ones are dropped first. */
const MAX_SAMPLES = 700;
/** Fewer samples than this and the model does not predict. */
const MIN_SAMPLES = 20;
/** Ridge strength per training sample. The features are normalised, so this is scale free. */
const LAMBDA_PER_SAMPLE = 0.05;
const CV_FOLDS = 6;
/** The error estimate is only recomputed after this many new samples. */
const CV_EVERY = 25;
/** Cross-validated error (as a fraction of the screen diagonal) at which quality is 0.5. */
const HALF_QUALITY_ERROR = 0.1;

/**
 * 61 numbers for one eye patch: grey thumbnail (area average of the RGBA pixels), shifted to mean 0 and
 * scaled to unit spread so lighting changes matter less, then a constant 1. Returns null for an empty
 * or malformed patch.
 */
export function eyePatchFeatures(eye: EyePatch | null | undefined): number[] | null {
  const patch = eye?.patch;
  if (!patch) return null;
  const { data, width, height } = patch;
  if (!(width > 0) || !(height > 0) || data.length < width * height * 4) return null;
  const sums = new Array<number>(THUMB_WIDTH * THUMB_HEIGHT).fill(0);
  const counts = new Array<number>(THUMB_WIDTH * THUMB_HEIGHT).fill(0);
  for (let y = 0; y < height; y++) {
    const cy = Math.min(THUMB_HEIGHT - 1, Math.floor((y * THUMB_HEIGHT) / height));
    for (let x = 0; x < width; x++) {
      const cx = Math.min(THUMB_WIDTH - 1, Math.floor((x * THUMB_WIDTH) / width));
      const i = (y * width + x) * 4;
      const grey = 0.299 * (data[i] ?? 0) + 0.587 * (data[i + 1] ?? 0) + 0.114 * (data[i + 2] ?? 0);
      const cell = cy * THUMB_WIDTH + cx;
      sums[cell] = (sums[cell] ?? 0) + grey;
      counts[cell] = (counts[cell] ?? 0) + 1;
    }
  }
  const cells = sums.map((s, i) => s / Math.max(1, counts[i] ?? 1));
  const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
  const spread = Math.sqrt(cells.reduce((a, b) => a + (b - mean) ** 2, 0) / cells.length);
  const scale = spread > 1e-6 ? 1 / spread : 0;
  return [...cells.map((c) => (c - mean) * scale), 1];
}

export interface EyeRegressionOptions {
  /** Which patch of WebGazer's eyes object this model reads: its `left` is the camera image's left (the person's right eye). */
  patch: "left" | "right";
  /** Used to turn the prediction error into a 0..1 quality. */
  getViewport: () => { width: number; height: number };
}

/** WebGazer regression module for one eye. */
export class EyeRegression {
  /** WebGazer regression name. */
  readonly name: string;
  /** Latest prediction in screen pixels, null when the model is not ready or the patch was unusable. */
  last: { x: number; y: number } | null = null;
  private features: number[][] = [];
  private targets: number[][] = [];
  private coefficients: number[][] | null = null;
  private dirty = false;
  private cvAt = 0;
  private error: number | null = null;
  private readonly patch: "left" | "right";
  private readonly getViewport: () => { width: number; height: number };

  constructor(options: EyeRegressionOptions) {
    this.patch = options.patch;
    this.name = `gazeEye-${options.patch}`;
    this.getViewport = options.getViewport;
  }

  get sampleCount(): number {
    return this.features.length;
  }

  /**
   * 0..1: how well the model predicted places it was not trained on (blocked cross-validation over the
   * calibration samples). null until there are enough samples to tell.
   */
  get quality(): number | null {
    this.refit();
    if (this.error === null) return null;
    const { width, height } = this.getViewport();
    const diagonal = Math.hypot(width, height);
    if (!(diagonal > 0)) return null;
    const relative = this.error / diagonal;
    return 1 / (1 + (relative / HALF_QUALITY_ERROR) ** 2);
  }

  /** WebGazer calls this when it (re)creates the module. Training data is kept, see `reset`. */
  init(): void {
    // Intentionally keeps state: WebGazer re-initialises modules, and calibration data must survive that.
  }

  /** Forget everything learned. */
  reset(): void {
    this.features = [];
    this.targets = [];
    this.coefficients = null;
    this.dirty = false;
    this.cvAt = 0;
    this.error = null;
    this.last = null;
  }

  /** WebGazer calls this for every calibration sample. Only "click" samples (what calibration records) train this model. */
  addData(eyes: WebGazerEyes | null | undefined, screenPos: ArrayLike<number>, type: string): void {
    if (type !== "click" || !eyes) return;
    const f = eyePatchFeatures(eyes[this.patch]);
    const x = screenPos[0];
    const y = screenPos[1];
    if (!f || x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return;
    this.features.push(f);
    this.targets.push([x, y]);
    if (this.features.length > MAX_SAMPLES) {
      this.features.shift();
      this.targets.shift();
      this.cvAt = Math.max(0, this.cvAt - 1);
    }
    this.dirty = true;
  }

  /** WebGazer seeds new modules with the first module's data. This model keeps its own, so nothing is taken over. */
  setData(data: unknown): void {
    // Own training state only: the seeded data holds eye images, which are not kept here.
    void data;
  }

  /** WebGazer reads this when it persists data. Nothing is stored. */
  getData(): unknown[] {
    return [];
  }

  /** WebGazer calls this once per frame with the eye patches. Sets `last` and returns it in screen pixels. */
  predict(eyes: WebGazerEyes | null | undefined): { x: number; y: number } | null {
    this.last = null;
    if (!eyes || this.features.length < MIN_SAMPLES) return null;
    this.refit();
    if (!this.coefficients) return null;
    const f = eyePatchFeatures(eyes[this.patch]);
    if (!f) return null;
    const [x, y] = applyRidge(this.coefficients, f);
    if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    this.last = { x, y };
    return this.last;
  }

  /** Refit when new samples arrived. The (costly) error estimate is refreshed only every CV_EVERY samples. */
  private refit(): void {
    const n = this.features.length;
    if (n < MIN_SAMPLES) return;
    if (this.dirty) {
      this.coefficients = solveRidge(this.features, this.targets, LAMBDA_PER_SAMPLE * n);
      this.dirty = false;
    }
    if (this.error === null || n - this.cvAt >= CV_EVERY) {
      this.error = crossValidatedError(this.features, this.targets, LAMBDA_PER_SAMPLE * n, CV_FOLDS);
      this.cvAt = n;
    }
  }
}
