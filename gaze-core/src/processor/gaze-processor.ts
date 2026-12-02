import type { GazeEventManager } from "../events/event-manager";
import type { GazePoint, GazeProcessorConfig, RawGazePoint } from "../types";
import { GazeStabilizer } from "./gaze-stabilizer";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * Smoothing, 0..1 clamping and tracking-loss detection. Smoothing is the fixed-alpha EMA when
 * `stability` is "off", otherwise the adaptive stabilizer (median, One Euro filter, optional lock).
 */
export class GazeProcessor {
  private readonly stabilizer: GazeStabilizer;
  private smoothed: GazePoint | null = null;
  private lastValidAt: number | null = null;
  private tracking = false;
  private lastConfidence = 0;

  constructor(
    private config: GazeProcessorConfig,
    private readonly events: GazeEventManager,
  ) {
    this.stabilizer = new GazeStabilizer(config);
  }

  /** True while the pointer is held at a lock anchor (stability "locked"). */
  get isLocked(): boolean {
    return this.tracking && this.config.stability === "locked" && this.stabilizer.locked;
  }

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
    this.stabilizer.setConfig(config);
  }

  /**
   * Returns the smoothed point, or null when the sample was rejected. `aspect` is viewport width over
   * height; it makes the stabilizer radii equal in x and y on screen.
   */
  process(raw: RawGazePoint, aspect = 1): GazePoint | null {
    if (!Number.isFinite(raw.x) || !Number.isFinite(raw.y) || raw.confidence < this.config.minConfidence) {
      this.tick(raw.timestamp);
      return null;
    }
    // A long silent gap counts as a loss even if tick() was never called.
    this.tick(raw.timestamp);

    // Adaptive modes hold the last position for a doubtful sample and never restore tracking from one.
    // A held sample does not refresh the loss timer, so a stream of only doubtful samples still ends in gaze:lost.
    if (this.config.stability !== "off" && raw.confidence < this.config.holdConfidence) {
      if (!this.tracking || this.smoothed === null) return null;
      this.lastConfidence = clamp01(raw.confidence);
      return { ...this.smoothed };
    }

    const x = clamp01(raw.x);
    const y = clamp01(raw.y);
    const restored = this.lastValidAt !== null && !this.tracking;
    const fresh = this.smoothed === null || restored;
    if (fresh) this.stabilizer.reset();
    if (this.config.stability !== "off") {
      // The first sample after reset() passes through unchanged.
      const s = this.stabilizer.update({ x, y }, raw.timestamp, aspect);
      this.smoothed = { x: clamp01(s.x), y: clamp01(s.y) };
    } else if (this.smoothed === null || fresh) {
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

  /**
   * Keep tracking alive without moving the pointer, for a sample known to be unreliable (eyes closed).
   * Nothing is emitted and the smoothing state is untouched. Returns the held position.
   */
  hold(now: number): GazePoint | null {
    this.tick(now);
    if (!this.tracking || this.smoothed === null) return null;
    this.lastValidAt = now;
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
    this.stabilizer.reset();
  }

  private markLost(now: number): void {
    this.tracking = false;
    this.lastConfidence = 0;
    this.events.emit("gaze:lost", { timestamp: now });
  }
}
