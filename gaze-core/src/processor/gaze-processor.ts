import type { GazeEventManager } from "../events/event-manager";
import type { GazePoint, GazeProcessorConfig, RawGazePoint } from "../types";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** EMA smoothing, 0..1 clamping and tracking-loss detection. */
export class GazeProcessor {
  private smoothed: GazePoint | null = null;
  private lastValidAt: number | null = null;
  private tracking = false;
  private lastConfidence = 0;

  constructor(
    private config: GazeProcessorConfig,
    private readonly events: GazeEventManager,
  ) {}

  get isTracking(): boolean {
    return this.tracking;
  }

  get confidence(): number {
    return this.lastConfidence;
  }

  get position(): GazePoint | null {
    return this.tracking ? this.smoothed : null;
  }

  setConfig(config: GazeProcessorConfig): void {
    this.config = config;
  }

  /** Returns the smoothed point, or null when the sample was rejected. */
  process(raw: RawGazePoint): GazePoint | null {
    if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y) || raw.confidence < this.config.minConfidence) {
      this.tick(raw.timestamp);
      return null;
    }
    // A long silent gap counts as a loss even if tick() was never called.
    this.tick(raw.timestamp);

    const x = clamp01(raw.x);
    const y = clamp01(raw.y);
    const restored = this.lastValidAt !== null && !this.tracking;
    if (this.smoothed === null || restored) {
      this.smoothed = { x, y };
    } else {
      const a = this.config.smoothingAlpha;
      this.smoothed = {
        x: a * x + (1 - a) * this.smoothed.x,
        y: a * y + (1 - a) * this.smoothed.y,
      };
    }
    this.lastValidAt = raw.timestamp;
    this.lastConfidence = clamp01(raw.confidence);
    this.tracking = true;
    if (restored) this.events.emit("gaze:restored", { timestamp: raw.timestamp });
    this.events.emit("gaze:move", { ...this.smoothed, confidence: this.lastConfidence });
    return { ...this.smoothed };
  }

  /** Call regularly (about every 100 ms). Fires gaze:lost once the timeout passes. */
  tick(now: number): void {
    if (this.tracking && this.lastValidAt !== null && now - this.lastValidAt >= this.config.trackingTimeout) {
      this.markLost(now);
    }
  }

  /** Immediate loss, for example when the camera disconnects. */
  forceLost(now: number): void {
    if (this.tracking) this.markLost(now);
  }

  reset(): void {
    this.smoothed = null;
    this.lastValidAt = null;
    this.tracking = false;
    this.lastConfidence = 0;
  }

  private markLost(now: number): void {
    this.tracking = false;
    this.lastConfidence = 0;
    this.events.emit("gaze:lost", { timestamp: now });
  }
}
