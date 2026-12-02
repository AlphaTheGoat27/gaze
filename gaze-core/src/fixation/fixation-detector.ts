import type { GazePoint } from "../types";

export interface FixationResult {
  x: number;
  y: number;
  /** ms the gaze had been stable when the fixation was recognised */
  duration: number;
}

/**
 * Works in pixels. A fixation starts once gaze stays within `radius` of its anchor for `duration` ms.
 * Once it has started it ends only when gaze leaves `releaseRadius` (default: `radius`), so small
 * jitter at the edge of the radius does not end and restart it.
 */
export class FixationDetector {
  private anchor: GazePoint | null = null;
  private startedAt = 0;
  private fixating = false;

  constructor(
    private radius: number,
    private duration: number,
    private releaseRadius: number = radius,
  ) {}

  get isFixating(): boolean {
    return this.fixating;
  }

  configure(radius: number, duration: number, releaseRadius: number = radius): void {
    this.radius = radius;
    this.duration = duration;
    this.releaseRadius = releaseRadius;
  }

  /** Returns a result only on the sample where a fixation begins. */
  update(point: GazePoint, now: number): FixationResult | null {
    const limit = this.fixating ? Math.max(this.radius, this.releaseRadius) : this.radius;
    if (this.anchor === null || Math.hypot(point.x - this.anchor.x, point.y - this.anchor.y) > limit) {
      this.anchor = { ...point };
      this.startedAt = now;
      this.fixating = false;
      return null;
    }
    const elapsed = now - this.startedAt;
    if (!this.fixating && elapsed >= this.duration) {
      this.fixating = true;
      return { x: this.anchor.x, y: this.anchor.y, duration: elapsed };
    }
    return null;
  }

  reset(): void {
    this.anchor = null;
    this.fixating = false;
    this.startedAt = 0;
  }
}
