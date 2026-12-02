import { CalibrationFailedError, CalibrationManager, type CalibrationOptions } from "../calibration/calibration-manager";
import { CameraManager } from "../camera/camera-manager";
import type { GazeEstimator } from "../estimator/gaze-estimator";
import { MouseGazeSource } from "../estimator/mouse-source";
import type { CalibrationResult, GazeInputSource, GazeProcessorConfig } from "../types";
import { GazeEngine } from "./gaze-engine";

export interface GazeRuntimeOptions {
  config?: Partial<GazeProcessorConfig>;
  inputSource?: GazeInputSource;
  camera?: CameraManager;
  /** false skips the camera manager (used by the mock provider) */
  useCamera?: boolean;
  /** override estimator creation; the default loads WebGazer lazily for "webcam" */
  createEstimator?: (source: GazeInputSource) => GazeEstimator | Promise<GazeEstimator>;
  getViewport?: () => { width: number; height: number };
  now?: () => number;
  tickIntervalMs?: number;
  calibration?: CalibrationOptions;
  dwellCooldown?: number;
  dwellTrackingLoss?: "pause" | "reset";
}

async function defaultCreateEstimator(source: GazeInputSource): Promise<GazeEstimator> {
  if (source === "mouse") return new MouseGazeSource();
  const [{ WebGazerEstimator }, { loadWebGazer }] = await Promise.all([
    import("../estimator/webgazer-estimator"),
    import("../estimator/webgazer-loader"),
  ]);
  return new WebGazerEstimator({ loader: loadWebGazer });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Wires camera, estimator, calibration and engine together. No React in here. */
export class GazeRuntime {
  readonly engine: GazeEngine;
  readonly camera: CameraManager;
  readonly calibration: CalibrationManager;
  private estimator: GazeEstimator | null = null;
  private unsubscribers: Array<() => void> = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private source: GazeInputSource;
  private started = false;
  private starting: Promise<void> | null = null;
  private readonly useCamera: boolean;
  private readonly createEstimator: (source: GazeInputSource) => GazeEstimator | Promise<GazeEstimator>;
  private readonly now: () => number;
  private readonly tickIntervalMs: number;

  constructor(options: GazeRuntimeOptions = {}) {
    this.source = options.inputSource ?? "webcam";
    this.useCamera = options.useCamera ?? true;
    this.createEstimator = options.createEstimator ?? defaultCreateEstimator;
    this.now = options.now ?? (() => performance.now());
    this.tickIntervalMs = options.tickIntervalMs ?? 100;
    this.camera = options.camera ?? new CameraManager();
    this.engine = new GazeEngine({
      config: options.config,
      getViewport: options.getViewport,
      dwellCooldown: options.dwellCooldown,
      dwellTrackingLoss: options.dwellTrackingLoss,
    });
    this.calibration = new CalibrationManager({
      ...options.calibration,
      train: (t) => this.estimator?.train?.(t.x, t.y),
    });
    this.engine.patch({ inputSource: this.source });

    this.camera.onStatusChange((status) => {
      this.engine.patch({ cameraStatus: status });
      if (status === "disconnected") {
        this.engine.forceLost(this.now());
        this.stopEstimator();
        this.started = false;
      }
    });
    this.engine.onRaw((raw) => this.calibration.addSample(raw));
    this.calibration.events.on("calibration:start", () => this.engine.setMapping(null));
    this.calibration.subscribe(() => {
      const s = this.calibration.getState();
      this.engine.patch({ calibrationStatus: s.status, calibrationQuality: s.quality });
    });
    this.calibration.events.on("calibration:complete", () => this.engine.setMapping(this.calibration.mapping));
  }

  get inputSource(): GazeInputSource {
    return this.source;
  }

  /** Starts the camera (webcam source) and the estimator. Never throws: problems land in state.error / cameraStatus. */
  start(): Promise<void> {
    if (this.started) return Promise.resolve();
    if (!this.starting) {
      this.starting = this.doStart().finally(() => {
        this.starting = null;
      });
    }
    return this.starting;
  }

  isStarted(): boolean {
    return this.started;
  }

  stop(): void {
    this.stopEstimator();
    if (this.useCamera) this.camera.stop();
    this.engine.reset();
    this.started = false;
  }

  async setInputSource(source: GazeInputSource): Promise<void> {
    if (source === this.source) return;
    const wasRunning = this.started;
    this.stop();
    this.source = source;
    this.engine.patch({ inputSource: source, error: null, calibrationStatus: "idle", calibrationQuality: null });
    this.calibration.reset();
    if (wasRunning) await this.start();
  }

  /** Webcam: runs the 9-point calibration. Mouse: nothing to calibrate, resolves as "good" immediately. */
  async startCalibration(): Promise<CalibrationResult> {
    if (this.source === "mouse") {
      this.engine.patch({ calibrationStatus: "complete", calibrationQuality: "good" });
      return { quality: "good", timestamp: this.now() };
    }
    await this.start();
    if (!this.started) throw new CalibrationFailedError(this.engine.getState().error ?? "Camera is not available");
    return this.calibration.start();
  }

  dispose(): void {
    this.stop();
    this.calibration.reset();
  }

  private async doStart(): Promise<void> {
    this.engine.patch({ error: null });
    try {
      if (this.source === "webcam" && this.useCamera) {
        await this.camera.start();
        if (this.camera.status !== "active") {
          const message = this.camera.status === "denied" ? "Camera permission was denied" : "Camera could not be started";
          this.engine.patch({ error: message });
          return;
        }
      }
      const estimator = await this.createEstimator(this.source);
      this.estimator = estimator;
      this.unsubscribers.push(estimator.onRawGaze((raw) => this.engine.feedRaw(raw)));
      await estimator.start();
      this.timer = setInterval(() => this.engine.tick(this.now()), this.tickIntervalMs);
      this.started = true;
    } catch (err: unknown) {
      this.stopEstimator();
      if (this.useCamera) this.camera.stop();
      this.engine.patch({ error: errorMessage(err), cameraStatus: "error" });
    }
  }

  private stopEstimator(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const off of this.unsubscribers) off();
    this.unsubscribers = [];
    this.estimator?.stop();
    this.estimator = null;
  }
}

