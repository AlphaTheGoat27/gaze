import type { GazePoint, GazeProcessorConfig } from "../types";
import { OneEuroFilter2D } from "./one-euro";

/** Settings the stabilizer reads. A subset of GazeProcessorConfig. */
export type StabilizerConfig = Pick<
  GazeProcessorConfig,
  | "stability"
  | "minCutoff"
  | "beta"
  | "dCutoff"
  | "medianWindow"
  | "lockRadius"
  | "lockReleaseRadius"
  | "lockDuration"
  | "lockReleaseSamples"
>;

interface TimedPoint extends GazePoint {
  t: number;
}

/** Fewest samples in the window before a lock can engage. */
const LOCK_MIN_SAMPLES = 4;
/** The window must cover this fraction of lockDuration, so a lock needs real time and not just a few close samples. */
const LOCK_MIN_SPAN = 0.7;
/** ms. Time constant of the slow anchor drift while locked. */
const ANCHOR_DRIFT_TAU_MS = 1500;
/** Samples averaged by the shift check that ends a lock on a small, sustained move. */
const SHIFT_WINDOW = 6;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  const hi = sorted[mid] ?? 0;
  return sorted.length % 2 === 1 ? hi : (hi + (sorted[mid - 1] ?? hi)) / 2;
};

const medianPoint = (points: readonly GazePoint[]): GazePoint => ({
  x: median(points.map((p) => p.x)),
  y: median(points.map((p) => p.y)),
});

/**
 * Turns noisy gaze samples into a steady pointer. Works in viewport-height units (x is multiplied by
 * the aspect ratio), so the radii are the same distance on screen in every direction.
 *
 * Stages: a rolling median rejects single-sample spikes, a One Euro filter smooths heavily while the
 * point is slow and lightly while it is fast, and in "locked" mode the output is held at an anchor
 * while the gaze stays inside a radius. A lock engages after lockDuration ms of tight gaze and ends
 * when lockReleaseSamples samples in a row land outside the (larger) release radius.
 */
export class GazeStabilizer {
  private readonly euro: OneEuroFilter2D;
  private recent: GazePoint[] = [];
  private window: TimedPoint[] = [];
  private anchor: GazePoint | null = null;
  private outside: TimedPoint[] = [];
  private held: TimedPoint[] = [];
  private lastTime = 0;

  constructor(private config: StabilizerConfig) {
    this.euro = new OneEuroFilter2D(config);
  }

  get locked(): boolean {
    return this.anchor !== null;
  }

  setConfig(config: StabilizerConfig): void {
    const modeChanged = config.stability !== this.config.stability;
    this.config = config;
    this.euro.setParams(config);
    if (modeChanged) this.releaseLock();
  }

  reset(): void {
    this.euro.reset();
    this.recent = [];
    this.releaseLock();
  }

  /** Returns the stabilized point. `aspect` is viewport width divided by height. The first sample after reset() passes through. */
  update(point: GazePoint, timeMs: number, aspect = 1): GazePoint {
    const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const p = { x: point.x * a, y: point.y };
    const out = this.run(p, timeMs);
    this.lastTime = timeMs;
    return { x: out.x / a, y: out.y };
  }

  private run(p: GazePoint, t: number): GazePoint {
    this.recent.push(p);
    const keep = Math.max(1, Math.floor(this.config.medianWindow));
    while (this.recent.length > keep) this.recent.shift();
    const m = this.recent.length > 1 ? medianPoint(this.recent) : p;
    const smooth = this.euro.filter(m, t);
    if (this.config.stability !== "locked") return smooth;
    return this.lock(m, smooth, t);
  }

  private lock(m: GazePoint, smooth: GazePoint, t: number): GazePoint {
    const sample: TimedPoint = { ...m, t };
    if (this.anchor !== null) return this.holdOrRelease(sample, smooth);
    this.window.push(sample);
    while (this.window.length > 0 && t - (this.window[0]?.t ?? t) > this.config.lockDuration) this.window.shift();
    const first = this.window[0];
    if (!first || this.window.length < LOCK_MIN_SAMPLES || t - first.t < this.config.lockDuration * LOCK_MIN_SPAN) return smooth;
    const centre = medianPoint(this.window);
    const spread = this.window.reduce((sum, w) => sum + Math.hypot(w.x - centre.x, w.y - centre.y), 0) / this.window.length;
    if (spread > this.config.lockRadius) return smooth;
    this.anchor = centre;
    this.outside = [];
    this.window = [];
    return { ...centre };
  }

  private holdOrRelease(sample: TimedPoint, smooth: GazePoint): GazePoint {
    const anchor = this.anchor;
    if (anchor === null) return smooth;
    this.held.push(sample);
    while (this.held.length > SHIFT_WINDOW) this.held.shift();
    if (this.held.length === SHIFT_WINDOW) {
      // A small move that never crosses the release radius still shifts the mean of recent samples.
      const mean = this.held.reduce((acc, h) => ({ x: acc.x + h.x / SHIFT_WINDOW, y: acc.y + h.y / SHIFT_WINDOW }), { x: 0, y: 0 });
      if (Math.hypot(mean.x - anchor.x, mean.y - anchor.y) > (this.config.lockRadius + this.config.lockReleaseRadius) / 2) {
        return this.release(smooth);
      }
    }
    if (Math.hypot(sample.x - anchor.x, sample.y - anchor.y) <= this.config.lockReleaseRadius) {
      this.outside = [];
      // Follow slow drift of the true fixation point, far more slowly than the noise.
      const k = 1 - Math.exp(-Math.max(sample.t - this.lastTime, 0) / ANCHOR_DRIFT_TAU_MS);
      this.anchor = { x: anchor.x + k * (sample.x - anchor.x), y: anchor.y + k * (sample.y - anchor.y) };
      return { ...this.anchor };
    }
    this.outside.push(sample);
    if (this.outside.length < Math.max(1, Math.floor(this.config.lockReleaseSamples))) return { ...anchor };
    return this.release(smooth);
  }

  /** The samples that ended the lock seed the next window, so a new lock needs fresh, tight gaze. */
  private release(smooth: GazePoint): GazePoint {
    const seed = this.outside.length > 0 ? this.outside : this.held.slice(-2);
    this.releaseLock();
    this.window = seed;
    return smooth;
  }

  private releaseLock(): void {
    this.anchor = null;
    this.window = [];
    this.outside = [];
    this.held = [];
  }
}
