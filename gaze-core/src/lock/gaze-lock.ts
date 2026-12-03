import type { GazePoint } from "../types";

/**
 * Pointer hold ("lock-on"). Pure, pixel-space, no React and no camera.
 *
 * Smoothing removes fast jitter, but a webcam estimate also wanders slowly, and that wander passes through
 * any low-pass filter. While the fixation detector says the user is staring, this eases the shown pointer
 * onto a stable anchor (the running mean of the gaze since the fixation began) and keeps it there while the
 * eyes make the small movements people make when looking at one object. A clear saccade releases it at
 * once, with a short ease so the pointer does not jump.
 */
export interface GazeLockConfig {
  /** Hold the pointer while fixating. Default true. */
  enabled: boolean;
  /** 0 (light) to 1 (strong): scales the hold radius. Default 0.5. */
  strength: number;
  /** While held, pull the pointer onto the centre of a nearby registered dwell region. Default true. */
  snap: boolean;
  /** pixels. A region centre this close to the anchor attracts the held pointer. Default 48. */
  snapRadius: number;
  /** ms gaze must stay outside the hold radius before a slow drift releases the hold. Default 120. */
  releaseConfirmMs: number;
  /** ms to ease from the live pointer onto the anchor (or a snap target). Default 120. */
  engageEaseMs: number;
  /** ms to ease from the anchor back to the live pointer after a release. Default 80. */
  releaseEaseMs: number;
}

export const DEFAULT_GAZE_LOCK: Readonly<GazeLockConfig> = {
  enabled: true,
  strength: 0.5,
  snap: true,
  snapRadius: 48,
  releaseConfirmMs: 120,
  engageEaseMs: 120,
  releaseEaseMs: 80,
};

/** Hold radius as a fraction of the shorter screen side, at strength 0 and 1. */
export const HOLD_RADIUS_RANGE = { min: 0.06, max: 0.16 } as const;
/** A sample this many hold radii away, right after another outside sample, is a clear saccade: release at once. */
export const SACCADE_RELEASE_FACTOR = 1.5;
/** The fixation centroid counts as this many samples when the anchor average starts. */
const ANCHOR_SEED_WEIGHT = 4;
/**
 * The anchor is a running mean that turns into an exponential average with at least this weight per
 * sample, so it settles on where the user really looks instead of staying biased by the first samples.
 * At 30 samples a second that is a time constant of about 0.7 s.
 */
export const ANCHOR_MIN_RATE = 0.05;

const clamp01 = (v: number): number =>
  Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;

/** Hold radius in pixels for a strength (0..1) on a viewport: 6% to 16% of the shorter side, at least 24 px. */
export function holdRadiusFor(
  strength: number,
  viewport: { width: number; height: number },
): number {
  const side = Math.max(1, Math.min(viewport.width, viewport.height));
  const f =
    HOLD_RADIUS_RANGE.min +
    (HOLD_RADIUS_RANGE.max - HOLD_RADIUS_RANGE.min) * clamp01(strength);
  return Math.max(24, side * f);
}

/** Screen-scaled fixation start radius in pixels: max(30, 3% of the shorter side). */
export function autoFixationRadius(viewport: {
  width: number;
  height: number;
}): number {
  return Math.max(30, 0.03 * Math.min(viewport.width, viewport.height));
}

export interface GazeLockInput {
  /** Smoothed gaze, pixels. */
  point: GazePoint;
  /** The fixation detector reports a fixation right now. */
  fixating: boolean;
  /** Mean gaze of the current fixation, pixels. */
  centroid: GazePoint | null;
  now: number;
  viewport: { width: number; height: number };
  /** Finds a snap target near a point (pixels), or null. Only called while holding and when `snap` is on. */
  snapTarget?: (point: GazePoint, radius: number) => GazePoint | null;
}

export interface GazeLockOutput {
  /** The pointer to show, pixels. */
  point: GazePoint;
  holding: boolean;
  /** The hold anchor (mean gaze while holding, before any snap), pixels. null when not holding. */
  anchor: GazePoint | null;
  /** Hold radius in pixels for the current viewport and strength. */
  holdRadius: number;
}

interface Ease {
  from: GazePoint;
  start: number;
  duration: number;
}

const easeOut = (t: number): number => 1 - (1 - t) ** 3;

function sameSnap(a: GazePoint | "anchor", b: GazePoint | "anchor"): boolean {
  if (a === "anchor" || b === "anchor") return a === b;
  return Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1;
}

/** Holds the shown pointer on a fixation anchor. Feed it every smoothed sample with `update`. */
export class GazeLock {
  private config: GazeLockConfig;
  private holding = false;
  private anchorPoint: GazePoint = { x: 0, y: 0 };
  private anchorN = 0;
  private outsideSince: number | null = null;
  private outsideCount = 0;
  /** After a release, a new fixation must begin before the hold can engage again. */
  private waitForNewFixation = false;
  private ease: Ease | null = null;
  private lastOut: GazePoint | null = null;
  /** The snap target shown last while holding: a region centre, "anchor" when not snapped, null when not holding. */
  private lastSnap: GazePoint | "anchor" | null = null;

  constructor(config: Partial<GazeLockConfig> = {}) {
    this.config = { ...DEFAULT_GAZE_LOCK, ...config };
  }

  get settings(): GazeLockConfig {
    return this.config;
  }

  get isHolding(): boolean {
    return this.holding;
  }

  configure(partial: Partial<GazeLockConfig>): void {
    this.config = { ...this.config, ...partial };
    if (!this.config.enabled) this.reset();
  }

  /** Forget everything (tracking lost, recalibration). The next sample is shown as is. */
  reset(): void {
    this.holding = false;
    this.anchorN = 0;
    this.outsideSince = null;
    this.outsideCount = 0;
    this.waitForNewFixation = false;
    this.ease = null;
    this.lastOut = null;
    this.lastSnap = null;
  }

  update(input: GazeLockInput): GazeLockOutput {
    const { point, now } = input;
    const holdRadius = holdRadiusFor(this.config.strength, input.viewport);
    if (!this.config.enabled) {
      this.lastOut = point;
      return { point, holding: false, anchor: null, holdRadius };
    }
    if (!input.fixating) this.waitForNewFixation = false;
    if (
      !this.holding &&
      input.fixating &&
      !this.waitForNewFixation &&
      input.centroid
    )
      this.engage(input.centroid, point, now);
    if (this.holding) this.track(point, now, holdRadius);

    const anchor = this.holding ? this.anchor() : null;
    const snap =
      anchor && this.config.snap && input.snapTarget
        ? input.snapTarget(anchor, this.config.snapRadius)
        : null;
    const target = snap ?? anchor ?? point;
    // Snapping onto a region, off it, or onto another one eases instead of jumping.
    const key: GazePoint | "anchor" | null = anchor ? (snap ?? "anchor") : null;
    if (key !== null && this.lastSnap !== null && !sameSnap(key, this.lastSnap))
      this.startEase(point, now, this.config.engageEaseMs);
    this.lastSnap = key;
    const out = this.applyEase(target, now);
    this.lastOut = out;
    return { point: out, holding: this.holding, anchor, holdRadius };
  }

  private engage(centroid: GazePoint, point: GazePoint, now: number): void {
    this.holding = true;
    this.anchorPoint = { ...centroid };
    this.anchorN = ANCHOR_SEED_WEIGHT;
    this.outsideSince = null;
    this.outsideCount = 0;
    this.lastSnap = null;
    this.startEase(point, now, this.config.engageEaseMs);
  }

  /** Inside the hold radius the anchor averages in the sample; outside it, a saccade or a sustained drift releases. */
  private track(point: GazePoint, now: number, radius: number): void {
    const a = this.anchor();
    const d = Math.hypot(point.x - a.x, point.y - a.y);
    if (d <= radius) {
      this.outsideSince = null;
      this.outsideCount = 0;
      this.anchorN += 1;
      const rate = Math.max(1 / this.anchorN, ANCHOR_MIN_RATE);
      this.anchorPoint = {
        x: a.x + (point.x - a.x) * rate,
        y: a.y + (point.y - a.y) * rate,
      };
      return;
    }
    this.outsideSince ??= now;
    this.outsideCount += 1;
    const saccade =
      this.outsideCount >= 2 && d > radius * SACCADE_RELEASE_FACTOR;
    if (saccade || now - this.outsideSince >= this.config.releaseConfirmMs)
      this.release(point, now);
  }

  private release(point: GazePoint, now: number): void {
    this.holding = false;
    this.waitForNewFixation = true;
    this.outsideSince = null;
    this.outsideCount = 0;
    this.lastSnap = null;
    this.startEase(point, now, this.config.releaseEaseMs);
  }

  private anchor(): GazePoint {
    return { ...this.anchorPoint };
  }

  /** Starts an ease from the pointer shown last (or `fallback` when nothing was shown yet). */
  private startEase(fallback: GazePoint, now: number, duration: number): void {
    this.ease =
      duration > 0
        ? { from: this.lastOut ?? fallback, start: now, duration }
        : null;
  }

  private applyEase(target: GazePoint, now: number): GazePoint {
    const e = this.ease;
    if (!e) return target;
    const t = (now - e.start) / e.duration;
    if (t >= 1) {
      this.ease = null;
      return target;
    }
    const k = easeOut(Math.max(0, t));
    return {
      x: e.from.x + (target.x - e.from.x) * k,
      y: e.from.y + (target.y - e.from.y) * k,
    };
  }
}
