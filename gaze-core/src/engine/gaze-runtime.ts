import type { BlinkHoldConfig } from "../blink/blink-detector";
import { CalibrationFailedError, CalibrationManager, type CalibrationOptions } from "../calibration/calibration-manager";
import { CameraManager } from "../camera/camera-manager";
import { cameraError, cameraStatusFor, GazeStartError } from "../camera/camera-error";
import { DiagnosticsLog, type DiagnosticEntry, type DiagnosticSink } from "../diagnostics/diagnostics-log";
import type { FaceSignal, GazeEstimator } from "../estimator/gaze-estimator";
import { MouseGazeSource } from "../estimator/mouse-source";
import type { HeadCompensationConfig } from "../head/head-compensator";
import type { CalibrationResult, CameraError, GazeInputSource, GazePoint, GazeProcessorConfig } from "../types";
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
  /** Head-movement compensation settings (enabled by default). */
  headCompensation?: Partial<HeadCompensationConfig>;
  /** Blink / eyes-closed hold settings (enabled by default). */
  blinkHold?: Partial<BlinkHoldConfig>;
  /** Replaces setTimeout for the recenter waits (tests). */
  wait?: (ms: number) => Promise<void>;
  /**
   * Called for every diagnostics entry (start requested, permission result, face detected, calibration
   * point N, errors). The log is also kept in memory on `runtime.diagnostics`. Nothing is sent anywhere.
   */
  onDiagnostic?: (entry: DiagnosticEntry) => void;
  /**
   * Opt-in face check: calibration waits for a face (and the face model) before the first dot and pauses
   * when the face is lost. Default false: the first dot shows as soon as the camera stream is active.
   */
  requireFace?: boolean;
}

export interface RecenterOptions {
  /** ms to let the user find the target before samples count, default 600 */
  settleMs?: number;
  /** ms of sample collection, default 1000 */
  sampleMs?: number;
  /** fewer samples than this rejects, default 5 */
  minSamples?: number;
}

export interface RecenterResult {
  /** Offset now added to gaze (target minus the mean calibrated gaze), normalized. */
  offset: GazePoint;
  samples: number;
}

async function defaultCreateEstimator(source: GazeInputSource, diagnostics?: DiagnosticSink): Promise<GazeEstimator> {
  if (source === "mouse") return new MouseGazeSource();
  const [{ WebGazerEstimator }, { loadWebGazer }] = await Promise.all([
    import("../estimator/webgazer-estimator"),
    import("../estimator/webgazer-loader"),
  ]);
  return new WebGazerEstimator({ loader: loadWebGazer, diagnostics });
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** No gaze sample for this long means no face is being tracked. */
const FACE_STALE_MS = 800;

/** Wires camera, estimator, calibration and engine together. No React in here. */
export class GazeRuntime {
  readonly engine: GazeEngine;
  readonly camera: CameraManager;
  readonly calibration: CalibrationManager;
  /** In-memory lifecycle log (start requested, permission, face, calibration points, errors). Never sent anywhere. */
  readonly diagnostics: DiagnosticsLog;
  private estimator: GazeEstimator | null = null;
  private unsubscribers: Array<() => void> = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private source: GazeInputSource;
  private started = false;
  /** Bumped by stop(). A start that finds a newer value was cancelled and cleans up after itself. */
  private opId = 0;
  private starting: { id: number; promise: Promise<void> } | null = null;
  private lastRawAt: number | null = null;
  private faceSeen = false;
  private lastSignal: FaceSignal | null = null;
  private modelReadyLogged = false;
  private readonly useCamera: boolean;
  private readonly createEstimator: (source: GazeInputSource) => GazeEstimator | Promise<GazeEstimator>;
  private readonly now: () => number;
  private readonly tickIntervalMs: number;
  private readonly wait: (ms: number) => Promise<void>;
  private recentering: Promise<RecenterResult> | null = null;

  constructor(options: GazeRuntimeOptions = {}) {
    this.source = options.inputSource ?? "webcam";
    this.useCamera = options.useCamera ?? true;
    this.diagnostics = new DiagnosticsLog({ onEntry: options.onDiagnostic });
    this.createEstimator = options.createEstimator ?? ((source) => defaultCreateEstimator(source, this.diagnostics.log));
    const requireFace = options.requireFace ?? false;
    this.now = options.now ?? (() => performance.now());
    this.tickIntervalMs = options.tickIntervalMs ?? 100;
    this.wait = options.wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.camera = options.camera ?? new CameraManager();
    this.camera.setDiagnostics(this.diagnostics.log);
    this.engine = new GazeEngine({
      config: options.config,
      getViewport: options.getViewport,
      dwellCooldown: options.dwellCooldown,
      dwellTrackingLoss: options.dwellTrackingLoss,
      headCompensation: options.headCompensation,
      blinkHold: options.blinkHold,
    });
    this.calibration = new CalibrationManager({
      // WebGazer predicts nothing until it has training data (ridgeReg predict returns null with no
      // samples), so calibration trains it on a timer before the first samples arrive.
      trainWithoutSamples: this.useCamera,
      // A dot that gets too few samples stays longer and is then skipped; calibration never blocks on it.
      maxExtraMsPerPoint: 10000,
      cameraPosition: () => this.engine.getConfig().cameraPosition,
      ...options.calibration,
      modelReady: requireFace ? () => this.faceModelReady() : undefined,
      train: (t) => this.estimator?.train?.(t.x, t.y),
      isReady: () => this.started,
      faceVisible: requireFace ? () => this.faceVisible() : undefined,
      diagnostics: this.diagnostics.log,
    });
    this.engine.patch({ inputSource: this.source });

    this.camera.onStatusChange((status) => {
      this.engine.patch({ cameraStatus: status });
      this.diagnostics.log("camera", `status ${status}`);
      if (status === "disconnected") {
        this.engine.forceLost(this.now());
        this.stopEstimator();
        this.started = false;
        this.report(this.camera.error ?? cameraError("disconnected"));
        this.calibration.abort("camera-stopped");
      }
    });
    this.engine.onRaw((raw) => {
      this.lastRawAt = this.now();
      this.calibration.addSample(raw);
    });
    this.calibration.events.on("calibration:start", () => {
      this.engine.setMapping(null);
      this.engine.head.reset();
    });
    this.calibration.subscribe(() => {
      const s = this.calibration.getState();
      this.engine.patch({ calibrationStatus: s.status, calibrationQuality: s.quality });
    });
    this.calibration.events.on("calibration:complete", (result) => {
      const mapping = this.calibration.mapping;
      this.engine.setMapping(mapping);
      this.engine.head.fit(this.calibration.headSamples);
      const counts = this.calibration.sampleCounts.map((n, i) => `${i + 1}:${n}`).join(" ");
      this.diagnostics.log(
        "calibration",
        mapping ? "calibration applied" : "calibration finished without a correction (fit too poor)",
        `quality ${result.quality}; samples per point ${counts}`,
      );
    });
  }

  get inputSource(): GazeInputSource {
    return this.source;
  }

  /**
   * Starts the camera (webcam source) and the estimator. Never throws: problems land in state.error,
   * state.cameraError and cameraStatus, and fire "gaze:error". Idempotent: a call while a start is
   * pending shares it, and a call after stop() waits for the cancelled start to clean up before starting
   * again (React StrictMode mounts, unmounts and mounts again).
   */
  start(): Promise<void> {
    if (this.started) return Promise.resolve();
    if (this.starting && this.starting.id === this.opId) return this.starting.promise;
    const id = this.opId;
    const previous = this.starting?.promise ?? Promise.resolve();
    const promise: Promise<void> = previous
      .then(() => (this.started || id !== this.opId ? undefined : this.doStart(id)))
      .finally(() => {
        if (this.starting?.promise === promise) this.starting = null;
      });
    this.starting = { id, promise };
    return promise;
  }

  isStarted(): boolean {
    return this.started;
  }

  /**
   * Whether a face was tracked within the last moments. Always true for mouse input and runtimes without a
   * camera. Signals, most reliable first: the estimator's face landmarks, its recent gaze predictions,
   * then recent gaze samples reaching the engine. Predictions alone are not enough: WebGazer makes none
   * until calibration has trained it.
   */
  faceVisible(): boolean {
    if (this.source === "mouse" || !this.useCamera) return this.started;
    return this.started && this.currentFaceSignal() !== "none";
  }

  /** Whether the face tracking model has loaded and is processing frames. true when the estimator cannot tell. */
  faceModelReady(): boolean {
    if (!this.started) return false;
    return this.estimator?.faceStatus?.().modelReady ?? true;
  }

  private currentFaceSignal(): FaceSignal {
    const status = this.estimator?.faceStatus?.();
    if (status?.present) return status.signal;
    const recentSamples = this.lastRawAt !== null && this.now() - this.lastRawAt <= FACE_STALE_MS;
    return recentSamples ? "predictions" : "none";
  }


  /** Stops tracking and the camera. Safe at any time, including while a start is pending (that start is cancelled). */
  stop(): void {
    this.opId++;
    if (this.calibration.status === "running") this.calibration.abort("camera-stopped");
    this.stopEstimator();
    if (this.useCamera) this.camera.stop();
    this.engine.reset();
    this.started = false;
    this.lastRawAt = null;
    this.faceSeen = false;
    this.lastSignal = null;
    this.modelReadyLogged = false;
    this.engine.patch({ faceDetected: false, cameraError: null });
    this.diagnostics.log("runtime", "stopped");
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

  /**
   * Webcam: starts the camera if needed, then runs the 9-point calibration (the first dot shows as soon as
   * the camera stream is active; no face check unless requireFace was set). Mouse:
   * nothing to calibrate, resolves as "good" immediately. Any failure leaves calibration status "failed"
   * with a reason in `calibration.getState().failure`, and rejects with CalibrationFailedError.
   */
  async startCalibration(): Promise<CalibrationResult> {
    if (this.source === "mouse") {
      this.engine.patch({ calibrationStatus: "complete", calibrationQuality: "good" });
      return { quality: "good", timestamp: this.now() };
    }
    this.diagnostics.log("calibration", "calibration requested");
    const preparing = !this.started;
    if (preparing) this.calibration.setPreparing("Starting camera...");
    await this.start();
    if (preparing && this.calibration.getState().phase !== "starting-camera") {
      // The user cancelled (or tracking was stopped) while the camera was coming up: do not show dots now.
      const failure = this.calibration.getState().failure;
      throw new CalibrationFailedError(failure?.message ?? "Calibration cancelled", failure?.code ?? "cancelled");
    }
    if (!this.started) {
      const problem = this.engine.getState().cameraError;
      const message = problem?.message ?? "The camera isn't running.";
      this.calibration.abort("not-ready", message, problem?.hint);
      throw new CalibrationFailedError(message, "not-ready");
    }
    return this.calibration.start();
  }
  /** Turn head-movement compensation on or off (for A/B comparison). */
  setHeadCompensation(enabled: boolean): void {
    this.engine.head.setEnabled(enabled);
  }

  /** Turn blink hold on or off (for A/B comparison). */
  setBlinkHold(enabled: boolean): void {
    this.engine.setBlinkHold({ enabled });
  }

  /** Change processor settings (smoothing tuning) while running. */
  configure(config: Partial<GazeProcessorConfig>): void {
    this.engine.setConfig(config);
  }

  /**
   * One-point drift correction. The caller shows a dot at `target` (default: screen centre) and the user
   * looks at it. After settleMs the runtime averages sampleMs of gaze, stores the offset to the target
   * and takes the current head pose as the new reference pose. Rejects when tracking is not running or
   * too few samples arrive. Mouse input has nothing to correct and resolves with a zero offset.
   */
  recenter(target: GazePoint = { x: 0.5, y: 0.5 }, options: RecenterOptions = {}): Promise<RecenterResult> {
    if (this.source === "mouse") return Promise.resolve({ offset: { x: 0, y: 0 }, samples: 0 });
    if (!this.recentering) {
      const promise = this.doRecenter(target, options).finally(() => {
        if (this.recentering === promise) this.recentering = null;
      });
      this.recentering = promise;
    }
    return this.recentering;
  }

  dispose(): void {
    this.stop();
    this.calibration.reset();
  }

  private async doRecenter(target: GazePoint, options: RecenterOptions): Promise<RecenterResult> {
    if (!this.started) throw new Error("Gaze tracking is not running");
    await this.wait(options.settleMs ?? 600);
    const stop = this.engine.beginCapture();
    await this.wait(options.sampleMs ?? 1000);
    const capture = stop();
    if (!capture.point || capture.count < (options.minSamples ?? 5)) {
      throw new Error(`Too few gaze samples to recenter (${capture.count}). Is the camera tracking your face?`);
    }
    const offset = { x: target.x - capture.point.x, y: target.y - capture.point.y };
    this.engine.head.rebase(capture.pose, offset);
    return { offset, samples: capture.count };
  }

  /** Shows a camera or tracker problem: state, "gaze:error" event and diagnostics. */
  private report(problem: CameraError, detail?: string): void {
    this.engine.patch({ error: problem.message, cameraError: problem });
    this.engine.events.emit("gaze:error", problem);
    this.diagnostics.log("runtime", "error", detail ?? problem.message, problem.code);
  }

  private async doStart(id: number): Promise<void> {
    const cancelled = (): boolean => id !== this.opId;
    this.engine.patch({ error: null, cameraError: null });
    const secure = typeof window === "undefined" ? "n/a" : String(window.isSecureContext);
    this.diagnostics.log("runtime", "start requested", `source=${this.source} secureContext=${secure}`);
    try {
      if (this.source === "webcam" && this.useCamera) {
        await this.camera.start();
        if (cancelled()) return;
        if (this.camera.status !== "active") {
          this.report(this.camera.error ?? cameraError("unknown"));
          return;
        }
      }
      const estimator = await this.createEstimator(this.source);
      if (cancelled()) {
        estimator.stop();
        return;
      }
      this.estimator = estimator;
      this.unsubscribers.push(
        estimator.onRawGaze((raw) => {
          if (!this.faceSeen) {
            this.faceSeen = true;
            this.diagnostics.log("runtime", "first gaze sample, face detected");
          }
          this.engine.feedRaw(raw);
        }),
      );
      await estimator.start();
      if (cancelled()) {
        this.stopEstimator();
        return;
      }
      this.timer = setInterval(() => this.tick(), this.tickIntervalMs);
      this.started = true;
      this.engine.patch({ faceDetected: this.source === "mouse" });
      this.diagnostics.log("runtime", "tracking started");
    } catch (err: unknown) {
      this.stopEstimator();
      if (this.useCamera) this.camera.stop();
      if (cancelled()) return;
      const problem = err instanceof GazeStartError ? cameraError(err.code) : cameraError("tracker-start-failed", errorMessage(err));
      this.engine.patch({ cameraStatus: cameraStatusFor(problem.code) });
      this.report(problem, errorMessage(err));
    }
  }

  private tick(): void {
    this.engine.tick(this.now());
    const camera = this.useCamera && this.source === "webcam";
    if (camera && !this.modelReadyLogged && this.faceModelReady()) {
      this.modelReadyLogged = true;
      this.diagnostics.log("runtime", "face tracking model ready");
    }
    const signal = camera ? this.currentFaceSignal() : null;
    if (signal !== null && signal !== this.lastSignal) {
      this.lastSignal = signal;
      this.diagnostics.log("runtime", "face signal", signal === "none" ? "none (no landmarks, no predictions)" : signal);
    }
    const face = this.faceVisible();
    if (face !== this.engine.getState().faceDetected) {
      this.engine.patch({ faceDetected: face });
      this.diagnostics.log("runtime", face ? "face detected" : "face lost", signal ?? undefined);
    }
  }

  private stopEstimator(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const off of this.unsubscribers) off();
    this.unsubscribers = [];
    const estimator = this.estimator;
    this.estimator = null;
    try {
      estimator?.stop();
    } catch (err: unknown) {
      // Stopping must always finish: the camera and state are released after this.
      this.diagnostics.log("estimator", "stop failed", errorMessage(err));
    }
  }
}