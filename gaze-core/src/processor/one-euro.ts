import type { GazePoint } from "../types";

/** Shortest time step used for filter maths, so two samples with the same timestamp cannot blow up the derivative. */
const MIN_DT_SECONDS = 1 / 240;

/** Low-pass smoothing factor for a cutoff frequency (Hz) and a time step (seconds). */
export function smoothingFactor(cutoffHz: number, dtSeconds: number): number {
  const tau = 1 / (2 * Math.PI * Math.max(cutoffHz, 1e-6));
  return 1 / (1 + tau / dtSeconds);
}

export interface OneEuroParams {
  /** Hz. Cutoff when the point is still. Lower = steadier and laggier. */
  minCutoff: number;
  /** Cutoff increase per unit of speed (viewport heights per second). Higher = less lag on fast moves. */
  beta: number;
  /** Hz. Cutoff of the speed estimate. */
  dCutoff: number;
}

/**
 * One Euro filter (Casiez, Roussel, Vogel, CHI 2012) for a 2D point. The cutoff rises with the
 * filtered speed of the point, so a still point is smoothed heavily and a fast move passes with
 * little lag. One speed value drives both axes, so the filter behaves the same in every direction.
 */
export class OneEuroFilter2D {
  private last: GazePoint | null = null;
  private lastTime = 0;
  private speed: GazePoint = { x: 0, y: 0 };

  constructor(private params: OneEuroParams) {}

  setParams(params: OneEuroParams): void {
    this.params = params;
  }

  reset(): void {
    this.last = null;
    this.speed = { x: 0, y: 0 };
  }

  /** The first sample after reset() passes through unchanged. */
  filter(point: GazePoint, timeMs: number): GazePoint {
    if (this.last === null) {
      this.last = { ...point };
      this.lastTime = timeMs;
      return { ...point };
    }
    const dt = Math.max((timeMs - this.lastTime) / 1000, MIN_DT_SECONDS);
    const aD = smoothingFactor(this.params.dCutoff, dt);
    const rawSpeed = { x: (point.x - this.last.x) / dt, y: (point.y - this.last.y) / dt };
    this.speed = { x: aD * rawSpeed.x + (1 - aD) * this.speed.x, y: aD * rawSpeed.y + (1 - aD) * this.speed.y };
    const cutoff = this.params.minCutoff + this.params.beta * Math.hypot(this.speed.x, this.speed.y);
    const a = smoothingFactor(cutoff, dt);
    // Incremental form: exact for a constant input, so a still point produces no rounding drift.
    this.last = { x: this.last.x + a * (point.x - this.last.x), y: this.last.y + a * (point.y - this.last.y) };
    this.lastTime = timeMs;
    return { ...this.last };
  }
}
