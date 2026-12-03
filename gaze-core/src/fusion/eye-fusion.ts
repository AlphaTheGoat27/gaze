/**
 * Eye fusion: turns the left and right eye's own gaze estimates into one point. Pure math, no camera.
 *
 * Why it exists: when you look at a near screen your eyes converge, and one eye often looks a bit
 * different from the other. A single regression over both eye images then only gives the right point
 * when both eyes happen to agree. Here each eye has its own estimate, and this module decides how much
 * to trust each one. The pointer never needs both eyes to agree: when they disagree the output follows
 * the more reliable eye instead of dropping out.
 *
 * Reliability of an eye (0..1) is the product of
 *  - quality: how well its model fitted the calibration targets (supplied by the estimator),
 *  - openness: a closed or half-closed eye (low eye aspect ratio) counts for little,
 *  - range: a point far outside the screen is probably junk,
 *  - stability: an eye whose estimate jumps around frame to frame counts for less.
 * Quality, range and stability are smoothed over time; openness is applied instantly.
 */
import type { DrivingEye, EyeMode, EyeSample, EyeSide, GazePoint } from "../types";

export interface EyeFusionConfig {
  mode: EyeMode;
  /** Eyes closer than this (normalized screen distance) are treated as agreeing and are simply blended. Default 0.08. */
  agreeDistance: number;
  /** Eye aspect ratio at or below which an eye counts for nothing. Default 0.12. */
  closedEar: number;
  /** Eye aspect ratio at or above which an eye counts fully. Default 0.22. */
  openEar: number;
  /** ms time constant of the quality, range and stability smoothing. Default 400. */
  scoreSmoothingMs: number;
  /** ms the weights take to move most of the way to a new target. Default 150. */
  weightSlewMs: number;
  /** "auto" only: the eye currently followed counts this many times more than its score, so a tie does not flip. Default 1.3. */
  stickiness: number;
  /** ms "auto" keeps a favoured eye at least before it may change to the other. Default 600. */
  minSwitchMs: number;
  /** Step size per sample (normalized) at which stability halves. Default 0.05. */
  jitterScale: number;
  /** How far outside the screen (normalized) an estimate may be before it counts for nothing. Default 0.25. */
  maxOvershoot: number;
  /** Quality assumed when the estimator gives none. Default 0.8. */
  defaultQuality: number;
}

export const DEFAULT_EYE_FUSION: Readonly<EyeFusionConfig> = {
  mode: "auto",
  agreeDistance: 0.08,
  closedEar: 0.12,
  openEar: 0.22,
  scoreSmoothingMs: 400,
  weightSlewMs: 150,
  stickiness: 1.3,
  minSwitchMs: 600,
  jitterScale: 0.05,
  maxOvershoot: 0.25,
  defaultQuality: 0.8,
};

export interface EyeFusionResult {
  /** Fused point, always inside 0..1. */
  point: GazePoint;
  /** The eye the output mostly follows, or "both" while it is a real blend. */
  driving: DrivingEye;
  /** Final trust in each eye, 0..1 (0 when that eye gave no estimate). */
  confidence: { left: number; right: number };
  /** Share of the output taken from each eye (sums to 1). */
  weights: { left: number; right: number };
  /** True when the two eyes were further apart than agreeDistance. */
  disagree: boolean;
}

interface EyeTrack {
  prev: GazePoint | null;
  prevTime: number;
  jitter: number;
  /** Smoothed quality x range x stability. */
  base: number;
  seen: boolean;
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
const smoothstep = (edge0: number, edge1: number, v: number): number => {
  if (edge1 <= edge0) return v >= edge1 ? 1 : 0;
  const t = clamp((v - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Label thresholds for the driving eye (with hysteresis so the label does not flicker). */
const ENTER_SINGLE = 0.85;
const LEAVE_SINGLE = 0.7;
/** A gap this long in one eye's samples restarts its smoothing. */
const TRACK_RESET_MS = 500;
/** Exponent that sharpens the weighting toward the better eye as the eyes disagree more (1 when agreeing). */
const MAX_SHARPEN = 4;

function validSample(s: EyeSample | null | undefined): s is EyeSample {
  return !!s && Number.isFinite(s.x) && Number.isFinite(s.y);
}

function emptyTrack(): EyeTrack {
  return { prev: null, prevTime: 0, jitter: 0, base: 0, seen: false };
}

export class EyeFusion {
  private config: EyeFusionConfig;
  private readonly tracks: Record<EyeSide, EyeTrack> = { left: emptyTrack(), right: emptyTrack() };
  /** Eye that "auto" currently favours. */
  private preferred: EyeSide | null = null;
  private lastSwitch = -Infinity;
  private weightLeft: number | null = null;
  private lastTime: number | null = null;
  private label: DrivingEye = "both";

  constructor(config: Partial<EyeFusionConfig> = {}) {
    this.config = { ...DEFAULT_EYE_FUSION, ...config };
  }

  get mode(): EyeMode {
    return this.config.mode;
  }

  /** Change the mode on the fly. Smoothing state is kept, so the switch does not need any warm-up. */
  setMode(mode: EyeMode): void {
    this.config = { ...this.config, mode };
    // A fresh choice in "auto" should not be held back by an old preference.
    this.preferred = null;
  }

  configure(partial: Partial<EyeFusionConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  reset(): void {
    this.tracks.left = emptyTrack();
    this.tracks.right = emptyTrack();
    this.preferred = null;
    this.lastSwitch = -Infinity;
    this.weightLeft = null;
    this.lastTime = null;
    this.label = "both";
  }

  /**
   * Fuse one frame. Returns null when neither eye has a usable estimate.
   * `timestamp` is in ms on any clock that only moves forward.
   */
  update(left: EyeSample | null | undefined, right: EyeSample | null | undefined, timestamp: number): EyeFusionResult | null {
    const l = validSample(left) ? left : null;
    const r = validSample(right) ? right : null;
    const score = { left: this.score("left", l, timestamp), right: this.score("right", r, timestamp) };
    const dt = this.lastTime === null ? Infinity : Math.max(0, timestamp - this.lastTime);
    this.lastTime = timestamp;
    if (!l && !r) return null;

    const { mode } = this.config;
    let targetLeft: number;
    let disagree = false;
    if (l && r) {
      const dist = Math.hypot(l.x - r.x, l.y - r.y);
      disagree = dist > this.config.agreeDistance;
      if (mode === "left") targetLeft = 1;
      else if (mode === "right") targetLeft = 0;
      else targetLeft = this.blendWeightLeft(score, dist, timestamp);
    } else {
      // One eye is missing: the output can only follow the other one, whatever the mode.
      targetLeft = l ? 1 : 0;
    }

    // A chosen eye is followed at once. Only the blend between two eyes is eased, so weights never jump.
    const forced = mode === "left" || mode === "right" || !(l && r);
    const previous = this.weightLeft;
    this.weightLeft =
      forced || previous === null || dt === Infinity ? targetLeft : previous + (targetLeft - previous) * (1 - Math.exp(-dt / this.config.weightSlewMs));
    const wl = clamp(this.weightLeft, 0, 1);
    const x = (l?.x ?? 0) * wl + (r?.x ?? 0) * (1 - wl);
    const y = (l?.y ?? 0) * wl + (r?.y ?? 0) * (1 - wl);
    return {
      point: { x: clamp(x, 0, 1), y: clamp(y, 0, 1) },
      driving: this.drivingLabel(wl),
      confidence: score,
      weights: { left: wl, right: 1 - wl },
      disagree,
    };
  }

  /** Target share of the left eye for "both" and "auto" when both eyes are present. */
  private blendWeightLeft(score: Record<EyeSide, number>, dist: number, timestamp: number): number {
    const { agreeDistance, stickiness, mode } = this.config;
    // 0 while the eyes agree, 1 once they are twice the agree distance apart.
    const disagreement = smoothstep(agreeDistance, agreeDistance * 2, dist);
    let sl = score.left;
    let sr = score.right;
    if (mode === "auto") {
      this.updatePreference(sl, sr, timestamp);
      if (this.preferred === "left") sl *= stickiness;
      else if (this.preferred === "right") sr *= stickiness;
    }
    const k = 1 + (MAX_SHARPEN - 1) * disagreement;
    const a = Math.pow(sl, k);
    const b = Math.pow(sr, k);
    return a + b > 1e-9 ? a / (a + b) : 0.5;
  }

  private updatePreference(sl: number, sr: number, timestamp: number): void {
    const best: EyeSide = sl >= sr ? "left" : "right";
    if (this.preferred === null) {
      this.preferred = best;
      this.lastSwitch = timestamp;
      return;
    }
    if (best === this.preferred) return;
    const better = best === "left" ? sl : sr;
    const current = best === "left" ? sr : sl;
    // Only switch for a clear and lasting advantage, so a near tie never flip-flops.
    if (better > current * this.config.stickiness && timestamp - this.lastSwitch >= this.config.minSwitchMs) {
      this.preferred = best;
      this.lastSwitch = timestamp;
    }
  }

  private drivingLabel(weightLeft: number): DrivingEye {
    const own = this.label === "left" ? weightLeft : this.label === "right" ? 1 - weightLeft : 0;
    if (this.label !== "both" && own >= LEAVE_SINGLE) return this.label;
    if (weightLeft >= ENTER_SINGLE) this.label = "left";
    else if (1 - weightLeft >= ENTER_SINGLE) this.label = "right";
    else this.label = "both";
    return this.label;
  }

  /** Reliability of one eye for this frame, 0..1. Updates that eye's smoothing state. */
  private score(side: EyeSide, sample: EyeSample | null, timestamp: number): number {
    const track = this.tracks[side];
    if (!sample) {
      track.prev = null;
      track.seen = false;
      return 0;
    }
    const c = this.config;
    const gap = timestamp - track.prevTime;
    const fresh = !track.seen || gap > TRACK_RESET_MS || gap < 0;
    const step = !fresh && track.prev ? Math.hypot(sample.x - track.prev.x, sample.y - track.prev.y) : 0;
    const alpha = fresh ? 1 : 1 - Math.exp(-gap / c.scoreSmoothingMs);
    track.jitter = fresh ? 0 : track.jitter + (step - track.jitter) * alpha;
    const overshoot = Math.max(0, -sample.x, sample.x - 1, -sample.y, sample.y - 1);
    const range = 1 - clamp(overshoot / c.maxOvershoot, 0, 1);
    const stability = 1 / (1 + (track.jitter / c.jitterScale) ** 2);
    const quality = clamp(sample.quality ?? c.defaultQuality, 0, 1);
    const target = quality * range * stability;
    track.base = fresh ? target : track.base + (target - track.base) * alpha;
    track.prev = { x: sample.x, y: sample.y };
    track.prevTime = timestamp;
    track.seen = true;
    const open = sample.openness === undefined || !Number.isFinite(sample.openness) ? 1 : smoothstep(c.closedEar, c.openEar, sample.openness);
    return clamp(track.base * open, 0, 1);
  }
}
