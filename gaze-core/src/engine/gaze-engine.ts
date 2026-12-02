import { BlinkDetector, DEFAULT_BLINK_HOLD, type BlinkHoldConfig } from "../blink/blink-detector";
import { GazeEventManager } from "../events/event-manager";
import { DwellManager } from "../dwell/dwell-manager";
import { FixationDetector } from "../fixation/fixation-detector";
import { HeadCompensator, type HeadCompensationConfig } from "../head/head-compensator";
import { meanPose, type HeadPose } from "../head/head-pose";
import { GazeProcessor } from "../processor/gaze-processor";
import { applyMapping, type AffineMapping } from "../calibration/calibration-math";
import {
  DEFAULT_GAZE_CONFIG,
  type DwellRegion,
  type GazePoint,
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

/** Fixation release radius as a multiple of fixationRadius when stabilization is on. */
const FIXATION_RELEASE_FACTOR = 1.5;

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
  rawGaze: null,
  isLocked: false,
  eyesClosed: false,
  eyeOpenness: null,
  dwellProgress: {},
  isTracking: false,
  fps: 0,
  inputSource: "webcam",
  error: null,
};

const defaultViewport = (): { width: number; height: number } => ({
  width: typeof window === "undefined" ? 1 : window.innerWidth,
  height: typeof window === "undefined" ? 1 : window.innerHeight,
});

/**
 * Framework-free pipeline: raw -> blink check -> calibration mapping -> head compensation -> processor
 * (stabilizer or EMA, loss) -> fixation -> dwell -> events.
 * Feed it with feedRaw() and call tick() about every 100 ms.
 */
export class GazeEngine {
  readonly events = new GazeEventManager();
  readonly head: HeadCompensator;
  readonly blink: BlinkDetector;
  private config: GazeProcessorConfig;
  private readonly processor: GazeProcessor;
  private readonly fixation: FixationDetector;
  private readonly dwell: DwellManager;
  private readonly getViewport: () => { width: number; height: number };
  private mapping: AffineMapping | null = null;
  private state: GazeState = INITIAL_STATE;
  private readonly listeners = new Set<() => void>();
  private readonly rawListeners = new Set<(raw: RawGazePoint) => void>();
  private frameTimes: number[] = [];
  private readonly captures = new Set<{ points: GazePoint[]; poses: HeadPose[] }>();

  constructor(options: GazeEngineOptions = {}) {
    this.config = { ...DEFAULT_GAZE_CONFIG, ...options.config };
    this.getViewport = options.getViewport ?? defaultViewport;
    this.head = new HeadCompensator(options.headCompensation);
    this.processor = new GazeProcessor(this.config, this.events);
    this.blink = new BlinkDetector({ ...DEFAULT_BLINK_HOLD, ...options.blinkHold });
    this.fixation = new FixationDetector(this.config.fixationRadius, this.config.fixationDuration, this.fixationRelease());
    this.dwell = new DwellManager(this.events, {
      defaultDuration: this.config.dwellDuration,
      cooldown: options.dwellCooldown ?? 1000,
      trackingLoss: options.dwellTrackingLoss ?? "pause",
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

  /** Change processor settings at runtime (smoothing mode, tuning values, fixation, dwell default). */
  setConfig(partial: Partial<GazeProcessorConfig>): void {
    this.config = { ...this.config, ...partial };
    this.processor.setConfig(this.config);
    this.fixation.configure(this.config.fixationRadius, this.config.fixationDuration, this.fixationRelease());
    this.dwell.configure({ defaultDuration: this.config.dwellDuration });
    this.state = { ...this.state, isLocked: this.processor.isLocked };
    this.notify();
  }

  /** Change blink-hold settings at runtime. */
  setBlinkHold(partial: Partial<BlinkHoldConfig>): void {
    this.blink.configure(partial);
    this.notify();
  }

  setMapping(mapping: AffineMapping | null): void {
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
    const blink = this.blink.update(raw.eyeOpenness, raw.timestamp);
    const eyes = { eyesClosed: blink.eyesClosed, eyeOpenness: raw.eyeOpenness ?? null };
    if (blink.hold) {
      this.holdForBlink(raw.timestamp, blink.overGrace, eyes);
      return;
    }
    // Closed-eye frames are never forwarded, so calibration does not learn from them.
    for (const l of [...this.rawListeners]) l(raw);
    const mapped = this.mapping ? { ...raw, ...applyMapping(this.mapping, raw) } : raw;
    for (const c of this.captures) {
      c.points.push({ x: mapped.x, y: mapped.y });
      if (raw.pose) c.poses.push(raw.pose);
    }
    // Head compensation shifts the point; a head far from the calibration pose scales confidence to 0.
    const comp = this.head.compensate({ x: mapped.x, y: mapped.y }, raw.pose);
    const compensated: RawGazePoint = { ...mapped, ...comp.point, confidence: mapped.confidence * comp.confidenceFactor };
    const wasTracking = this.processor.isTracking;
    const { width, height } = this.getViewport();
    const smoothed = this.processor.process(compensated, height > 0 ? width / height : 1);
    if (!smoothed) {
      this.syncTracking(raw.timestamp);
      this.state = { ...this.state, ...eyes, isLocked: this.processor.isLocked, fps: this.fps(raw.timestamp) };
      this.notify();
      return;
    }
    const px = { x: smoothed.x * width, y: smoothed.y * height };
    if (!wasTracking) this.fixation.reset();
    const fix = this.fixation.update(px, raw.timestamp);
    if (fix) {
      this.events.emit("gaze:fixation", { x: fix.x / width, y: fix.y / height, duration: fix.duration });
    }
    this.dwell.update(px, raw.timestamp, true);
    this.state = {
      ...this.state,
      ...eyes,
      gaze: smoothed,
      rawGaze: { x: Math.min(1, Math.max(0, compensated.x)), y: Math.min(1, Math.max(0, compensated.y)) },
      isLocked: this.processor.isLocked,
      confidence: this.processor.confidence,
      isFixating: this.fixation.isFixating,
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
    this.blink.reset();
    this.frameTimes = [];
    this.state = {
      ...this.state,
      gaze: null,
      rawGaze: null,
      isLocked: false,
      eyesClosed: false,
      eyeOpenness: null,
      confidence: 0,
      isFixating: false,
      isTracking: false,
      fps: 0,
    };
    this.dwell.update(null, 0, false);
    this.notify();
  }

  private syncTracking(now: number): void {
    if (this.processor.isTracking || !this.state.isTracking) return;
    this.fixation.reset();
    this.dwell.update(null, now, false);
    this.state = {
      ...this.state,
      gaze: null,
      rawGaze: null,
      isLocked: false,
      confidence: 0,
      isFixating: false,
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
      this.dwell.update({ x: held.x * width, y: held.y * height }, now, true);
    }
    this.state = { ...this.state, ...eyes, dwellProgress: this.dwell.progress, fps: this.fps(now) };
    this.notify();
  }

  private fixationRelease(): number {
    return this.config.stability === "off" ? this.config.fixationRadius : this.config.fixationRadius * FIXATION_RELEASE_FACTOR;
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

