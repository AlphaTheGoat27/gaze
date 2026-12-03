import { BlinkDetector, DEFAULT_BLINK_HOLD, lookDownThresholdScale, type BlinkHoldConfig } from "../blink/blink-detector";
import { GazeEventManager } from "../events/event-manager";
import { DwellManager } from "../dwell/dwell-manager";
import { FixationDetector } from "../fixation/fixation-detector";
import { autoFixationRadius, GazeLock } from "../lock/gaze-lock";
import { EyeFusion } from "../fusion/eye-fusion";
import { HeadCompensator, type HeadCompensationConfig } from "../head/head-compensator";
import { meanPose, type HeadPose } from "../head/head-pose";
import { GazeProcessor } from "../processor/gaze-processor";
import { sanitizeGazeConfig } from "../processor/sanitize-config";
import { applyMapping, type CalibrationMapping } from "../calibration/calibration-math";
import {
  DEFAULT_GAZE_CONFIG,
  type DwellRegion,
  type GazePoint,
  type EyeSide,
  type GazeProcessorConfig,
  type GazeState,
  type RawGazePoint,
} from "../types";

export interface GazeEngineOptions {
  config?: Partial<GazeProcessorConfig>;
  getViewport?: () => { width: number; height: number };
  dwellCooldown?: number;
  dwellTrackingLoss?: "pause" | "reset";
  /** Head-movement compensation settings. See HeadCompensationConfig. */
  headCompensation?: Partial<HeadCompensationConfig>;
  /** Blink / eyes-closed hold settings. See BlinkHoldConfig. */
  blinkHold?: Partial<BlinkHoldConfig>;
}

/** A started fixation ends at this multiple of fixationRadius, so edge jitter does not end and restart it. */
const FIXATION_RELEASE_FACTOR = 1.5;

/**
 * A calibrated point this far outside the 0..1 screen (in screen fractions) means the user looks off the
 * screen. Smaller overshoots near the edges are normal estimator noise and are clamped as before.
 */
export const OFFSCREEN_MARGIN = 0.1;

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/**
 * With the camera above the screen the estimate overshoots most at the bottom edge, so a point there is
 * counted as off-screen only beyond this larger margin.
 */
export const OFFSCREEN_MARGIN_BOTTOM_CAMERA_TOP = 0.2;

function isOffscreen(p: GazePoint, bottomMargin = OFFSCREEN_MARGIN): boolean {
  return p.x < -OFFSCREEN_MARGIN || p.x > 1 + OFFSCREEN_MARGIN || p.y < -OFFSCREEN_MARGIN || p.y > 1 + bottomMargin;
}

/** Mean calibrated gaze (before head compensation) and mean head pose over a capture window. */
export interface RecenterCapture {
  point: GazePoint | null;
  pose: HeadPose | null;
  count: number;
}

const INITIAL_STATE: GazeState = {
  cameraStatus: "idle",
  calibrationStatus: "idle",
  calibrationQuality: null,
  gaze: null,
  confidence: 0,
  isFixating: false,
  isHolding: false,
  holdRadius: 0,
  rawGaze: null,
  eyesClosed: false,
  eyeOpenness: null,
  drivingEye: null,
  eyeConfidence: null,
  eyePoints: null,
  dwellProgress: {},
  isTracking: false,
  fps: 0,
  inputSource: "webcam",
  error: null,
  cameraError: null,
  faceDetected: false,
};

const defaultViewport = (): { width: number; height: number } => ({
  width: typeof window === "undefined" ? 1 : window.innerWidth,
  height: typeof window === "undefined" ? 1 : window.innerHeight,
});

/**
 * Framework-free pipeline: raw -> blink check -> eye fusion -> calibration mapping -> head compensation -> processor
 * (stabilizer or EMA, loss) -> fixation -> dwell -> events.
 * Feed it with feedRaw() and call tick() about every 100 ms.
 */
export class GazeEngine {
  readonly events = new GazeEventManager();
  readonly head: HeadCompensator;
  readonly blink: BlinkDetector;
  /** Combines the per-eye estimates into the pointer position. */
  readonly eyes: EyeFusion;
  private config: GazeProcessorConfig;
  private readonly processor: GazeProcessor;
  private readonly fixation: FixationDetector;
  /** Holds the shown pointer still while the user stares. */
  private readonly lock: GazeLock;
  private viewport: { width: number; height: number } = { width: 0, height: 0 };
  /** The pixel point dwell was last fed, reused while a blink holds the pointer. */
  private lastDwellPoint: GazePoint | null = null;
  private readonly dwell: DwellManager;
  private readonly getViewport: () => { width: number; height: number };
  private mapping: CalibrationMapping | null = null;
  private state: GazeState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private readonly rawListeners = new Set<(raw: RawGazePoint) => void>();
  private frameTimes: number[] = [];
  private readonly captures = new Set<{ points: GazePoint[]; poses: HeadPose[] }>();

  constructor(options: GazeEngineOptions = {}) {
    this.config = sanitizeGazeConfig({ ...DEFAULT_GAZE_CONFIG, ...options.config });
    this.getViewport = options.getViewport ?? defaultViewport;
    this.head = new HeadCompensator(options.headCompensation);
    this.processor = new GazeProcessor(this.config, this.events);
    this.blink = new BlinkDetector({ ...DEFAULT_BLINK_HOLD, ...options.blinkHold });
    this.eyes = new EyeFusion({ mode: this.config.eyeMode });
    this.fixation = new FixationDetector(this.fixationRadius(), this.config.fixationDuration, this.fixationRelease());
    this.lock = new GazeLock({ enabled: this.config.holdPointer, strength: this.config.holdStrength, snap: this.config.snapToObjects });
    this.dwell = new DwellManager(this.events, {
      defaultDuration: this.config.dwellDuration,
      cooldown: options.dwellCooldown ?? 1000,
      trackingLoss: options.dwellTrackingLoss ?? "pause",
      hitPadding: this.config.hitPadding,
      leaveGraceMs: this.config.leaveGraceMs,
    });
  }

  getState = (): GazeState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Subscribe to every raw sample (used by calibration). */
  onRaw(listener: (raw: RawGazePoint) => void): () => void {
    this.rawListeners.add(listener);
    return () => {
      this.rawListeners.delete(listener);
    };
  }

  /**
   * Start recording calibrated gaze (before head compensation) and head pose. Call the returned
   * function to stop and get the means.
   */
  beginCapture(): () => RecenterCapture {
    const capture = { points: [] as GazePoint[], poses: [] as HeadPose[] };
    this.captures.add(capture);
    return () => {
      this.captures.delete(capture);
      const n = capture.points.length;
      const point = n === 0 ? null : { x: capture.points.reduce((a, p) => a + p.x, 0) / n, y: capture.points.reduce((a, p) => a + p.y, 0) / n };
      const pose = meanPose(capture.poses);
      return { point, pose, count: n };
    };
  }

  /** Current processor settings. */
  getConfig = (): GazeProcessorConfig => this.config;

  /** Change processor settings at runtime (smoothing tuning values, fixation, dwell default). Tuning values are clamped to their valid ranges.. */
  setConfig(partial: Partial<GazeProcessorConfig>): void {
    this.config = sanitizeGazeConfig({ ...this.config, ...partial });
    this.processor.setConfig(this.config);
    this.fixation.configure(this.fixationRadius(), this.config.fixationDuration, this.fixationRelease());
    this.lock.configure({ enabled: this.config.holdPointer, strength: this.config.holdStrength, snap: this.config.snapToObjects });
    this.dwell.configure({ defaultDuration: this.config.dwellDuration, hitPadding: this.config.hitPadding, leaveGraceMs: this.config.leaveGraceMs });
    if (this.eyes.mode !== this.config.eyeMode) this.eyes.setMode(this.config.eyeMode);
    this.notify();
  }

  /** Change blink-hold settings at runtime. */
  setBlinkHold(partial: Partial<BlinkHoldConfig>): void {
    this.blink.configure(partial);
    this.notify();
  }

  setMapping(mapping: CalibrationMapping | null): void {
    this.mapping = mapping;
  }

  setDwellOptions(options: { cooldown?: number }): void {
    if (options.cooldown !== undefined) this.dwell.configure({ cooldown: options.cooldown });
  }

  registerRegion(region: DwellRegion): void {
    this.dwell.registerRegion(region);
    this.publishDwell();
  }

  unregisterRegion(id: string): void {
    this.dwell.unregisterRegion(id);
    this.publishDwell();
  }

  clearRegions(): void {
    this.dwell.clearRegions();
    this.publishDwell();
  }

  /** Merge externally owned state (camera status, calibration status, input source, error). */
  patch(partial: Partial<GazeState>): void {
    this.state = { ...this.state, ...partial };
    this.notify();
  }

  /** Mark tracking lost right away (camera disconnected, source stopped). */
  forceLost(now: number): void {
    this.processor.forceLost(now);
    this.syncTracking(now);
  }

  feedRaw(raw: RawGazePoint): void {
    this.recordFrame(raw.timestamp);
    // A long silent gap is a loss: pause dwell/fixation before this sample resumes them.
    this.processor.tick(raw.timestamp);
    this.syncTracking(raw.timestamp);
    // Camera above the screen: looking at the bottom lowers the lids, so the closed-eye thresholds drop there.
    const blinkScale = this.config.cameraPosition === "top" ? lookDownThresholdScale(this.state.gaze?.y, this.blink.settings.lookDownScale) : 1;
    const blink = this.blink.update(raw.eyeOpenness, raw.timestamp, blinkScale);
    const eyes = { eyesClosed: blink.eyesClosed, eyeOpenness: raw.eyeOpenness ?? null };
    if (blink.hold) {
      this.holdForBlink(raw.timestamp, blink.overGrace, eyes);
      return;
    }
    // One point from the two eyes' own estimates. Without per-eye estimates the estimator's point is used as is.
    const fusion = raw.leftEye || raw.rightEye ? this.eyes.update(raw.leftEye, raw.rightEye, raw.timestamp) : null;
    const fused: RawGazePoint = fusion ? { ...raw, x: fusion.point.x, y: fusion.point.y } : raw;
    // Closed-eye frames are never forwarded, so calibration does not learn from them.
    for (const l of [...this.rawListeners]) l(fused);
    const mapped = this.mapping ? { ...fused, ...applyMapping(this.mapping, fused) } : fused;
    if (isOffscreen(mapped, this.config.cameraPosition === "top" ? OFFSCREEN_MARGIN_BOTTOM_CAMERA_TOP : OFFSCREEN_MARGIN)) {
      // Looking away from the screen: hold the pointer instead of pinning it to the edge.
      this.holdOffscreen(raw.timestamp, eyes);
      return;
    }
    for (const c of this.captures) {
      c.points.push({ x: mapped.x, y: mapped.y });
      if (raw.pose) c.poses.push(raw.pose);
    }
    // Head compensation shifts the point; a head far from the calibration pose scales confidence to 0.
    const comp = this.head.compensate({ x: mapped.x, y: mapped.y }, raw.pose);
    const compensated: RawGazePoint = { ...mapped, ...comp.point, confidence: mapped.confidence * comp.confidenceFactor };
    const eyeDebug = fusion ? this.eyeDebug(raw, mapped, compensated) : null;
    const wasTracking = this.processor.isTracking;
    const { width, height } = this.getViewport();
    const smoothed = this.processor.process(compensated, height > 0 ? width / height : 1);
    if (!smoothed) {
      this.syncTracking(raw.timestamp);
      this.state = { ...this.state, ...eyes, fps: this.fps(raw.timestamp) };
      this.notify();
      return;
    }
    const px = { x: smoothed.x * width, y: smoothed.y * height };
    this.syncViewport(width, height);
    if (!wasTracking) {
      this.fixation.reset();
      this.lock.reset();
    }
    const fix = this.fixation.update(px, raw.timestamp);
    if (fix) {
      this.events.emit("gaze:fixation", { x: fix.x / width, y: fix.y / height, duration: fix.duration });
    }
    // The hold changes what the user sees. Dwell reads the hold anchor (the mean of the real gaze, never a
    // snap target) while holding and the live point is inside the hold radius, and the live smoothed point
    // otherwise, so a look away reaches dwell at once.
    const lock = this.lock.update({
      point: px,
      fixating: this.fixation.isFixating,
      centroid: this.fixation.centroid,
      now: raw.timestamp,
      viewport: { width, height },
      snapTarget: (p, r) => this.dwell.nearestRegion(p, r),
    });
    const anchor = lock.anchor;
    const insideHold = anchor !== null && Math.hypot(px.x - anchor.x, px.y - anchor.y) <= lock.holdRadius;
    this.lastDwellPoint = anchor && insideHold ? anchor : px;
    this.dwell.update(this.lastDwellPoint, raw.timestamp, true);
    const shown = lock.holding || lock.point !== px ? { x: clamp01(lock.point.x / width), y: clamp01(lock.point.y / height) } : smoothed;
    this.state = {
      ...this.state,
      ...eyes,
      drivingEye: fusion?.driving ?? null,
      eyeConfidence: fusion?.confidence ?? null,
      eyePoints: eyeDebug,
      gaze: shown,
      rawGaze: { x: Math.min(1, Math.max(0, compensated.x)), y: Math.min(1, Math.max(0, compensated.y)) },
      confidence: this.processor.confidence,
      isFixating: this.fixation.isFixating,
      isHolding: lock.holding,
      holdRadius: lock.holding ? lock.holdRadius : 0,
      dwellProgress: this.dwell.progress,
      isTracking: true,
      fps: this.fps(raw.timestamp),
    };
    this.notify();
  }

  /** Periodic housekeeping: tracking-loss detection and FPS decay. */
  tick(now: number): void {
    this.processor.tick(now);
    this.syncTracking(now);
    const fps = this.fps(now);
    if (fps !== this.state.fps) {
      this.state = { ...this.state, fps };
      this.notify();
    }
  }

  reset(): void {
    this.processor.reset();
    this.fixation.reset();
    this.lock.reset();
    this.lastDwellPoint = null;
    this.blink.reset();
    this.eyes.reset();
    this.frameTimes = [];
    this.state = {
      ...this.state,
      gaze: null,
      rawGaze: null,
          eyesClosed: false,
      eyeOpenness: null,
      drivingEye: null,
      eyeConfidence: null,
      eyePoints: null,
      confidence: 0,
      isFixating: false,
      isHolding: false,
      holdRadius: 0,
      isTracking: false,
      fps: 0,
    };
    this.dwell.update(null, 0, false);
    this.notify();
  }

  private syncTracking(now: number): void {
    if (this.processor.isTracking || !this.state.isTracking) return;
    this.fixation.reset();
    this.lock.reset();
    this.lastDwellPoint = null;
    this.dwell.update(null, now, false);
    this.state = {
      ...this.state,
      gaze: null,
      rawGaze: null,
      drivingEye: null,
      eyeConfidence: null,
      eyePoints: null,
      confidence: 0,
      isFixating: false,
      isHolding: false,
      holdRadius: 0,
      isTracking: false,
      dwellProgress: this.dwell.progress,
    };
    this.notify();
  }

  /**
   * Eyes closed or just reopening: keep the pointer where it was and let dwell keep counting against it.
   * Past the grace period this becomes a tracking loss, and in-progress dwell resets.
   */
  private holdForBlink(now: number, overGrace: boolean, eyes: Pick<GazeState, "eyesClosed" | "eyeOpenness">): void {
    if (overGrace && this.processor.isTracking) {
      this.dwell.resetProgress();
      this.processor.forceLost(now);
      this.syncTracking(now);
    }
    const held = overGrace ? null : this.processor.hold(now);
    if (held) {
      const { width, height } = this.getViewport();
      this.dwell.update(this.lastDwellPoint ?? { x: held.x * width, y: held.y * height }, now, true);
    }
    this.state = { ...this.state, ...eyes, dwellProgress: this.dwell.progress, fps: this.fps(now) };
    this.notify();
  }

  /**
   * Gaze is off the screen while the face is still tracked: the pointer stays where it was and tracking
   * stays alive (gaze:lost comes only when samples stop, after trackingTimeout). Dwell pauses, so looking
   * away never completes a selection.
   */
  private holdOffscreen(now: number, eyes: Pick<GazeState, "eyesClosed" | "eyeOpenness">): void {
    this.processor.hold(now);
    this.dwell.update(null, now, false);
    this.state = { ...this.state, ...eyes, dwellProgress: this.dwell.progress, fps: this.fps(now) };
    this.notify();
  }

  /**
   * Each eye's own point in screen terms: the same calibration mapping as the fused point, then the same
   * head-compensation shift, so the debug dots are directly comparable with the cursor.
   */
  private eyeDebug(raw: RawGazePoint, mapped: GazePoint, compensated: GazePoint): { left: GazePoint | null; right: GazePoint | null } {
    const shift = { x: compensated.x - mapped.x, y: compensated.y - mapped.y };
    const place = (side: EyeSide): GazePoint | null => {
      const s = side === "left" ? raw.leftEye : raw.rightEye;
      if (!s || !Number.isFinite(s.x) || !Number.isFinite(s.y)) return null;
      const m = this.mapping ? applyMapping(this.mapping, s) : { x: s.x, y: s.y };
      return { x: Math.min(1, Math.max(0, m.x + shift.x)), y: Math.min(1, Math.max(0, m.y + shift.y)) };
    };

    return { left: place("left"), right: place("right") };
  }

  private fixationRelease(): number {
    return this.fixationRadius() * FIXATION_RELEASE_FACTOR;
  }

  /** The fixation start radius in pixels: the configured one, or the screen-scaled automatic one when 0. */
  private fixationRadius(): number {
    if (this.config.fixationRadius > 0) return this.config.fixationRadius;
    const { width, height } = this.viewport.width > 0 ? this.viewport : this.getViewport();
    return autoFixationRadius({ width, height });
  }

  /** Re-scale the automatic fixation radius when the window size changes. */
  private syncViewport(width: number, height: number): void {
    if (width === this.viewport.width && height === this.viewport.height) return;
    this.viewport = { width, height };
    this.fixation.configure(this.fixationRadius(), this.config.fixationDuration, this.fixationRelease());
  }

  private publishDwell(): void {
    this.state = { ...this.state, dwellProgress: this.dwell.progress };
    this.notify();
  }

  private recordFrame(t: number): void {
    this.frameTimes.push(t);
    this.trim(t);
  }

  private trim(now: number): void {
    while (this.frameTimes.length > 0 && now - (this.frameTimes[0] ?? now) > 1000) this.frameTimes.shift();
  }

  private fps(now: number): number {
    this.trim(now);
    return this.frameTimes.length;
  }

  private notify(): void {
    for (const l of [...this.listeners]) l();
  }
}

