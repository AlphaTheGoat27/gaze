/**
 * Eye-openness (eye aspect ratio) and blink detection. Pure math, no camera and no WebGazer.
 *
 * Landmarks are the 468-point MediaPipe FaceMesh layout that WebGazer's tracker returns.
 */
import type { FaceLandmarks } from "../head/head-pose";

/**
 * FaceMesh indices for the eye aspect ratio (Soukupova and Cech, 2016): two eye corners (p1, p4),
 * two upper-lid points (p2, p3) and two lower-lid points (p6, p5).
 */
export const EYE_LANDMARKS = {
  right: { p1: 33, p2: 160, p3: 158, p4: 133, p5: 153, p6: 144 },
  left: { p1: 362, p2: 385, p3: 387, p4: 263, p5: 373, p6: 380 },
} as const;

type EyeIndices = (typeof EYE_LANDMARKS)["right"] | (typeof EYE_LANDMARKS)["left"];

const MIN_LANDMARKS = 388;

function pt(landmarks: FaceLandmarks, index: number): { x: number; y: number } | null {
  const p = landmarks[index];
  const x = p?.[0];
  const y = p?.[1];
  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

function eyeRatio(landmarks: FaceLandmarks, e: EyeIndices): number | null {
  const [p1, p2, p3, p4, p5, p6] = [e.p1, e.p2, e.p3, e.p4, e.p5, e.p6].map((i) => pt(landmarks, i));
  if (!p1 || !p2 || !p3 || !p4 || !p5 || !p6) return null;
  const width = Math.hypot(p4.x - p1.x, p4.y - p1.y);
  if (width <= 0) return null;
  return (Math.hypot(p2.x - p6.x, p2.y - p6.y) + Math.hypot(p3.x - p5.x, p3.y - p5.y)) / (2 * width);
}

/**
 * Mean eye aspect ratio of both eyes: about 0.25 to 0.35 when open, under 0.15 when closed.
 * Returns null when the landmarks are missing or degenerate.
 */
export function eyeAspectRatio(landmarks: FaceLandmarks | null | undefined): number | null {
  if (!landmarks || landmarks.length < MIN_LANDMARKS) return null;
  const r = eyeRatio(landmarks, EYE_LANDMARKS.right);
  const l = eyeRatio(landmarks, EYE_LANDMARKS.left);
  if (r === null || l === null) return r ?? l;
  return (r + l) / 2;
}

/**
 * Eye aspect ratio of each eye on its own. "left" and "right" are the user's own eyes (FaceMesh labels
 * the person's right eye "right", which sits on the left of the un-mirrored image). A side is null when
 * its landmarks are missing or degenerate.
 */
export function eyeAspectRatios(landmarks: FaceLandmarks | null | undefined): { left: number | null; right: number | null } {
  if (!landmarks || landmarks.length < MIN_LANDMARKS) return { left: null, right: null };
  return { left: eyeRatio(landmarks, EYE_LANDMARKS.left), right: eyeRatio(landmarks, EYE_LANDMARKS.right) };
}

export interface BlinkHoldConfig {
  /** Hold the pointer and dwell during a blink. Default true. Detection still runs (for eyesClosed) when false. */
  enabled: boolean;
  /** Eyes count as closed when the eye aspect ratio falls below this. Default 0.18. */
  closeThreshold: number;
  /** Closed eyes count as open again only above this (hysteresis, larger than closeThreshold). Default 0.22. */
  openThreshold: number;
  /** ms of closure before GazeState.eyesClosed turns true, so a single noisy frame does not flicker it. Default 60. */
  minClosedMs: number;
  /** Samples still held after the eyes reopen, because the first frames after a blink are noisy. Default 2. */
  reopenSkipSamples: number;
  /**
   * ms of continuous closure the hold covers. Up to this, the pointer stays put and dwell keeps counting.
   * Past it, tracking counts as lost (gaze:lost) and in-progress dwell resets. Default 1000.
   */
  graceMs: number;
  /**
   * With the camera above the screen, looking at the bottom of the screen lowers the upper lids and the eye
   * aspect ratio drops without the eyes closing. The engine scales both thresholds down to this factor as
   * the pointer moves from 40% of the screen height to the bottom edge. 1 turns it off. Default 0.65.
   */
  lookDownScale?: number;
}

export const DEFAULT_BLINK_HOLD: BlinkHoldConfig = {
  enabled: true,
  closeThreshold: 0.18,
  openThreshold: 0.22,
  minClosedMs: 60,
  reopenSkipSamples: 2,
  graceMs: 1000,
  lookDownScale: 0.65,
};

/**
 * Threshold scale for a pointer at height `y` (0 top, 1 bottom) with the camera above the screen: 1 down to
 * 40% of the height, then falling linearly to `lookDownScale` at the bottom edge.
 */
export function lookDownThresholdScale(y: number | null | undefined, lookDownScale: number = DEFAULT_BLINK_HOLD.lookDownScale ?? 1): number {
  if (y === null || y === undefined || !Number.isFinite(y)) return 1;
  const s = Math.min(1, Math.max(0.3, lookDownScale));
  const t = Math.min(1, Math.max(0, (y - 0.4) / 0.6));
  return 1 - (1 - s) * t;
}

export interface BlinkSample {
  /** The sample is unreliable (eyes closed or just reopening) and should not move the pointer. */
  hold: boolean;
  /** Eyes have been closed for at least minClosedMs. */
  eyesClosed: boolean;
  /** ms since the closure began, 0 when open. */
  closedFor: number;
  /** The closure has lasted longer than graceMs. */
  overGrace: boolean;
}

const OPEN: BlinkSample = { hold: false, eyesClosed: false, closedFor: 0, overGrace: false };

/** Classifies each sample by eye openness. `hold` is only ever true when the config is enabled. */
export class BlinkDetector {
  private closedSince: number | null = null;
  private skipLeft = 0;

  constructor(private config: BlinkHoldConfig = DEFAULT_BLINK_HOLD) {}

  get settings(): BlinkHoldConfig {
    return this.config;
  }

  configure(config: Partial<BlinkHoldConfig>): void {
    this.config = { ...this.config, ...config };
  }

  reset(): void {
    this.closedSince = null;
    this.skipLeft = 0;
  }

  /**
   * `openness` undefined or null means no eye data for this frame (mouse input, no face mesh): treated as open.
   * `thresholdScale` (default 1) multiplies both thresholds for this frame (see `lookDownThresholdScale`).
   */
  update(openness: number | null | undefined, now: number, thresholdScale = 1): BlinkSample {
    if (openness === null || openness === undefined || !Number.isFinite(openness)) {
      this.reset();
      return OPEN;
    }
    const scale = Number.isFinite(thresholdScale) && thresholdScale > 0 ? Math.min(1, thresholdScale) : 1;
    const threshold = scale * (this.closedSince === null ? this.config.closeThreshold : Math.max(this.config.openThreshold, this.config.closeThreshold));
    if (openness < threshold) {
      this.closedSince ??= now;
      this.skipLeft = Math.max(0, Math.floor(this.config.reopenSkipSamples));
      const closedFor = now - this.closedSince;
      return {
        hold: this.config.enabled,
        eyesClosed: closedFor >= this.config.minClosedMs,
        closedFor,
        overGrace: closedFor > this.config.graceMs,
      };
    }
    const wasOverGrace = this.closedSince !== null && now - this.closedSince > this.config.graceMs;
    this.closedSince = null;
    // After a long closure the pointer was already released, so the reopening frames are not held.
    if (wasOverGrace) this.skipLeft = 0;
    if (this.skipLeft > 0) {
      this.skipLeft -= 1;
      return { ...OPEN, hold: this.config.enabled };
    }
    return OPEN;
  }
}
