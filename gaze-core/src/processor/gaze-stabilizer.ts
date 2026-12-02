import type { GazePoint, GazeProcessorConfig } from "../types";
import { OneEuroFilter2D } from "./one-euro";

/** Settings the stabilizer reads. A subset of GazeProcessorConfig. */
export type StabilizerConfig = Pick<GazeProcessorConfig, "minCutoff" | "beta" | "dCutoff" | "medianWindow">;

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
 * the aspect ratio), so the speed term of the filter is the same in every direction.
 *
 * Stages: a rolling median rejects single-sample spikes, then a One Euro filter smooths heavily while
 * the point is slow and lightly while it is fast.
 */
export class GazeStabilizer {
  private readonly euro: OneEuroFilter2D;
  private recent: GazePoint[] = [];

  constructor(private config: StabilizerConfig) {
    this.euro = new OneEuroFilter2D(config);
  }

  setConfig(config: StabilizerConfig): void {
    this.config = config;
    this.euro.setParams(config);
  }

  reset(): void {
    this.euro.reset();
    this.recent = [];
  }

  /** Returns the stabilized point. `aspect` is viewport width divided by height. The first sample after reset() passes through. */
  update(point: GazePoint, timeMs: number, aspect = 1): GazePoint {
    const a = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
    const p = { x: point.x * a, y: point.y };
    this.recent.push(p);
    const keep = Math.max(1, Math.floor(this.config.medianWindow));
    while (this.recent.length > keep) this.recent.shift();
    const m = this.recent.length > 1 ? medianPoint(this.recent) : p;
    const out = this.euro.filter(m, timeMs);
    return { x: out.x / a, y: out.y };
  }
}
