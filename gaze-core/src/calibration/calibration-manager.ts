import type { DiagnosticSink } from "../diagnostics/diagnostics-log";
import { TypedEmitter } from "../events/emitter";
import type { HeadFitSample } from "../head/head-compensator";
import type { HeadPose } from "../head/head-pose";
import type {
  CalibrationFailure,
  CalibrationFailureCode,
  CalibrationQuality,
  CalibrationResult,
  CalibrationStatus,
  CameraPosition,
  GazePoint,
  RawGazePoint,
} from "../types";
import {
  applyMapping,
  defaultCalibrationGrid,
  scoreCalibration,
  type CalibrationMapping,
  type CalibrationPointData,
} from "./calibration-math";
import { fitCalibration } from "./calibration-fit";

export interface CalibrationEventMap {
  "calibration:start": { totalPoints: number };
  "calibration:point": { index: number; point: GazePoint };
  "calibration:complete": CalibrationResult;
  "calibration:failed": { reason: string; code: CalibrationFailureCode };
}

/**
 * What the overlay should show while status is "running" or "failed". "loading-model", "waiting-for-face"
 * and "paused" only occur when the optional face check is switched on (GazeRuntimeOptions.requireFace).
 */
export type CalibrationPhase = "idle" | "starting-camera" | "loading-model" | "waiting-for-face" | "collecting" | "paused" | "complete" | "failed";

export interface CalibrationUiState {
  status: CalibrationStatus;
  phase: CalibrationPhase;
  quality: CalibrationQuality | null;
  /** current target, null when not running */
  point: GazePoint | null;
  pointIndex: number;
  totalPoints: number;
  result: CalibrationResult | null;
  /** A short status line for the user (still collecting, paused, and so on). null when there is nothing to say. */
  message: string | null;
  /** Why the last run failed. null unless status is "failed". */
  failure: CalibrationFailure | null;
  /** Planned time the current dot stays on screen (settle plus sampling), ms. For a countdown ring. */
  pointDurationMs?: number;
}

export interface CalibrationOptions {
  grid?: GazePoint[];
  /** ms the user gets to land their eyes on the dot before samples count, default 400 */
  settleMs?: number;
  /** ms of sample collection per point, default 1600. Ignored when pointDurationMs is given. */
  sampleMs?: number;
  /**
   * Total time each dot stays on screen, ms, including settleMs. Sampling time is pointDurationMs minus
   * settleMs (at least 100 ms). Default 2000 (400 settle + 1600 sampling), so 9 dots take about 18 s.
   */
  pointDurationMs?: number;
  /** a point needs at least this many samples, default 5 */
  minSamplesPerPoint?: number;
  /**
   * Extra time a dot that has too few samples stays on screen, ms. After it the dot is skipped and the run
   * goes on. 0 (the default here; the runtime uses 10000) fails the run at that dot instead.
   */
  maxExtraMsPerPoint?: number;
  /** called with the target for every collected sample so the estimator can learn */
  train?: (target: GazePoint) => void;
  /**
   * Call `train` on every poll step of a dot's collection window when no gaze sample arrived in it.
   * WebGazer predicts nothing until it has training data, so without this the first samples never come.
   * Default false (the runtime turns it on for the camera).
   */
  trainWithoutSamples?: boolean;
  /** Whether the camera and estimator are running. When it returns false the run fails at once instead of showing dots. Default: always ready. */
  isReady?: () => boolean;
  /**
   * Optional face check. When given, calibration waits for a face before the first dot and pauses on the
   * current dot whenever the face is lost. Omit it (the default) to show the dots straight away.
   */
  faceVisible?: () => boolean;
  /** With faceVisible: whether the face tracking model has loaded. While false the overlay shows "Loading face tracking model...". */
  modelReady?: () => boolean;
  /** ms to wait for the model to load before failing, default 45000 */
  modelTimeoutMs?: number;
  /** ms to wait for the first face (after the model is ready) before failing, default 10000 */
  faceTimeoutMs?: number;
  /** ms a lost face may stay lost before the run fails, default 8000 */
  pauseTimeoutMs?: number;
  /** How often readiness, face and samples are checked, ms, default 100 */
  pollMs?: number;
  /** Receives lifecycle events (point started, extended, skipped, failed). */
  diagnostics?: DiagnosticSink;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
  /** Where the camera sits. Chooses how strictly a curved (second-order) fit must beat the affine fit. Default "top". */
  cameraPosition?: () => CameraPosition;
}

export class CalibrationFailedError extends Error {
  readonly code: CalibrationFailureCode;
  constructor(message: string, code: CalibrationFailureCode = "error") {
    super(message);
    this.name = "CalibrationFailedError";
    this.code = code;
  }
}

const defaultWait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const FAILURES: Record<Exclude<CalibrationFailureCode, "too-few-samples" | "error">, CalibrationFailure> = {
  "not-ready": {
    code: "not-ready",
    message: "The camera isn't running yet.",
    hint: "Press Start camera, wait until it is on, then try again.",
  },
  "no-face": {
    code: "no-face",
    message: "We can't see your face. Check lighting and that your camera isn't covered.",
    hint: "Sit facing the camera in good light, then press Retry.",
  },
  "camera-stopped": {
    code: "camera-stopped",
    message: "The camera stopped during calibration.",
    hint: "Press Start camera, then try again.",
  },
  cancelled: {
    code: "cancelled",
    message: "Calibration was cancelled.",
    hint: "Press Retry when you are ready.",
  },
};

const MESSAGE_LOOKING = "Looking for your face...";
const MESSAGE_LOADING = "Loading face tracking model...";
const MESSAGE_PAUSED = "We lost sight of your face. Look at the camera and calibration will continue.";
const MESSAGE_STILL_COLLECTING = "Still collecting at this dot. Keep looking at it; it moves on by itself.";
/** The non-blocking "still collecting" note appears once a dot has been extended this long. */
const NOTE_AFTER_EXTRA_MS = 3000;
/** An affine fit needs at least three dots. */
const MIN_FIT_POINTS = 3;

export class CalibrationManager {
  readonly events = new TypedEmitter<CalibrationEventMap>();
  private state: CalibrationUiState;
  private readonly listeners = new Set<() => void>();
  private currentMapping: CalibrationMapping | null = null;
  private samples: GazePoint[] = [];
  private samplePoses: Array<HeadPose | undefined> = [];
  private fitSamples: HeadFitSample[] = [];
  private counts: number[] = [];
  private collecting = false;
  private runId = 0;
  private running: Promise<CalibrationResult> | null = null;
  private readonly grid: GazePoint[];
  private readonly cameraPosition: () => CameraPosition;
  private readonly settleMs: number;
  private readonly sampleMs: number;
  private readonly minSamples: number;
  private readonly maxExtraMs: number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly wakers = new Set<() => void>();
  private readonly now: () => number;
  private readonly train: ((target: GazePoint) => void) | undefined;
  private readonly trainWithoutSamples: boolean;
  private readonly isReady: () => boolean;
  private readonly faceVisible: (() => boolean) | undefined;
  private readonly modelReady: () => boolean;
  private readonly modelTimeoutMs: number;
  private readonly faceTimeoutMs: number;
  private readonly pauseTimeoutMs: number;
  private readonly pollMs: number;
  private sink: DiagnosticSink | undefined;
  private trainFailureLogged = false;
  private sampledThisStep = false;
  private currentTarget: GazePoint | null = null;

  constructor(options: CalibrationOptions = {}) {
    this.grid = options.grid ?? defaultCalibrationGrid();
    this.cameraPosition = options.cameraPosition ?? (() => "top");
    this.settleMs = Math.max(0, options.settleMs ?? 400);
    this.sampleMs = options.pointDurationMs !== undefined ? Math.max(100, options.pointDurationMs - this.settleMs) : (options.sampleMs ?? 1600);
    this.minSamples = options.minSamplesPerPoint ?? 5;
    this.maxExtraMs = Math.max(0, options.maxExtraMsPerPoint ?? 0);
    this.wait = options.wait ?? defaultWait;
    this.now = options.now ?? (() => Date.now());
    this.train = options.train;
    this.trainWithoutSamples = options.trainWithoutSamples ?? false;
    this.isReady = options.isReady ?? (() => true);
    this.faceVisible = options.faceVisible;
    this.modelReady = options.modelReady ?? (() => true);
    this.modelTimeoutMs = options.modelTimeoutMs ?? 45000;
    this.faceTimeoutMs = options.faceTimeoutMs ?? 10000;
    this.pauseTimeoutMs = options.pauseTimeoutMs ?? 8000;
    this.pollMs = Math.max(1, options.pollMs ?? 100);
    this.sink = options.diagnostics;
    this.state = this.idleState();
  }

  get status(): CalibrationStatus {
    return this.state.status;
  }

  get quality(): CalibrationQuality | null {
    return this.state.quality;
  }

  /** Fitted correction, null until a run finishes with a usable fit. */
  get mapping(): CalibrationMapping | null {
    return this.currentMapping;
  }

  /**
   * Head pose and leftover error for every sample of the last finished run (samples without a pose are
   * left out). Feeds head compensation. Empty until a run completes.
   */
  get headSamples(): readonly HeadFitSample[] {
    return this.fitSamples;
  }

  /** Samples collected at each dot of the last run, in grid order (0 for a skipped dot). */
  get sampleCounts(): readonly number[] {
    return this.counts;
  }

  getState = (): CalibrationUiState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** Where to send diagnostics (the runtime sets this). */
  setDiagnostics(sink: DiagnosticSink | undefined): void {
    this.sink = sink;
  }

  /** Feed raw estimator output. Only samples taken while a dot is in its collection window are kept. */
  addSample(raw: RawGazePoint): void {
    if (!this.collecting || !this.currentTarget || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return;
    this.samples.push({ x: raw.x, y: raw.y });
    this.samplePoses.push(raw.pose);
    this.sampledThisStep = true;
    this.trainOn(this.currentTarget);
  }

  start(): Promise<CalibrationResult> {
    if (this.running) return this.running;
    const promise: Promise<CalibrationResult> = this.run().finally(() => {
      if (this.running === promise) this.running = null;
    });
    this.running = promise;
    return promise;
  }

  /** Cancels a running calibration (its start() promise rejects) and returns to idle. */
  reset(): void {
    this.runId++;
    this.running = null;
    this.collecting = false;
    this.currentTarget = null;
    this.samples = [];
    this.samplePoses = [];
    this.fitSamples = [];
    this.counts = [];
    this.currentMapping = null;
    this.setState(this.idleState());
  }

  /** Shows "starting camera" before the run begins, so the overlay is never blank while the camera comes up. */
  setPreparing(message: string): void {
    this.setState({ ...this.idleState(), status: "running", phase: "starting-camera", message });
  }

  /** Waits `ms`, or less when the run is ended (cancel, abort, camera stopped), so the run settles at once. */
  private sleep(ms: number): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const done = (): void => {
        this.wakers.delete(done);
        resolve();
      };
      this.wakers.add(done);
      this.wait(ms).then(done, (err: unknown) => {
        this.wakers.delete(done);
        reject(err);
      });
    });
  }

  /** The user cancelled. The run (if any) rejects and the state becomes "failed" with code "cancelled". */
  cancel(): void {
    this.abort("cancelled");
  }

  /**
   * Ends the run (if any) as failed with a reason the overlay shows. Also used before a run starts, for
   * example when the camera could not be started.
   */
  abort(code: Exclude<CalibrationFailureCode, "too-few-samples" | "error">, message?: string, hint?: string): void {
    if (this.state.status === "idle" && !this.running) return;
    const base = FAILURES[code];
    const failure: CalibrationFailure = { code, message: message ?? base.message, hint: hint ?? base.hint };
    this.runId++;
    this.running = null;
    this.setFailed(failure);
    for (const wake of [...this.wakers]) wake();
  }

  /** Apply the fitted correction to a raw point (identity when none). */
  correct(p: GazePoint): GazePoint {
    return this.currentMapping ? applyMapping(this.currentMapping, p) : p;
  }

  /** Feeds the estimator one training sample. A throw is logged once and never ends the run. */
  private trainOn(target: GazePoint): void {
    try {
      this.train?.(target);
    } catch (err: unknown) {
      // Training is a bonus for the estimator. A throw here must not end the run or reach the estimator loop.
      if (!this.trainFailureLogged) {
        this.trainFailureLogged = true;
        this.sink?.("calibration", "estimator training failed", err instanceof Error ? err.message : String(err));
      }
    }
  }

  private idleState(): CalibrationUiState {
    return {
      status: "idle",
      phase: "idle",
      quality: null,
      point: null,
      pointIndex: 0,
      totalPoints: this.grid.length,
      result: null,
      message: null,
      failure: null,
    };
  }

  private setFailed(failure: CalibrationFailure): void {
    this.collecting = false;
    this.currentTarget = null;
    this.setState({ ...this.idleState(), status: "failed", phase: "failed", pointIndex: this.state.pointIndex, message: failure.message, failure });
    this.sink?.("calibration", "calibration failed", failure.message, failure.code);
    this.events.emit("calibration:failed", { reason: failure.message, code: failure.code });
  }

  private async run(): Promise<CalibrationResult> {
    const id = ++this.runId;
    try {
      return await this.execute(id);
    } catch (err: unknown) {
      if (err instanceof CalibrationFailedError) throw err;
      // Anything unexpected still ends in an explicit failure, never a silent disappearance.
      return this.fail(id, { code: "error", message: `Calibration stopped unexpectedly: ${err instanceof Error ? err.message : String(err)}`, hint: "Press Retry. If it keeps failing, copy the diagnostics log." });
    }
  }

  private cancelledError(): CalibrationFailedError {
    const failure = this.state.failure;
    return new CalibrationFailedError(failure?.message ?? "Calibration cancelled", failure?.code ?? "cancelled");
  }

  /** Optional face check before the first dot (only when faceVisible was given). */
  private async waitForFace(id: number, faceVisible: () => boolean): Promise<void> {
    const cancelled = (): boolean => id !== this.runId;
    if (!this.modelReady()) {
      // The face model's first load can take 5 to 15 s. That is not a missing face.
      this.setState({ ...this.state, phase: "loading-model", message: MESSAGE_LOADING });
      this.sink?.("calibration", "waiting for the face tracking model");
      const maxModelPolls = Math.ceil(this.modelTimeoutMs / this.pollMs);
      for (let polls = 0; !this.modelReady(); polls++) {
        if (polls >= maxModelPolls) {
          this.fail(id, { code: "not-ready", message: "The face tracking model did not finish loading.", hint: "Check your connection, reload the page and try again." });
        }
        await this.sleep(this.pollMs);
        if (cancelled()) throw this.cancelledError();
        if (!this.isReady()) this.fail(id, FAILURES["camera-stopped"]);
      }
      this.sink?.("calibration", "face tracking model ready");
    }
    this.setState({ ...this.state, phase: "waiting-for-face", message: MESSAGE_LOOKING });
    this.sink?.("calibration", "waiting for face");
    const maxPolls = Math.ceil(this.faceTimeoutMs / this.pollMs);
    for (let polls = 0; !faceVisible(); polls++) {
      if (polls >= maxPolls) this.fail(id, FAILURES["no-face"]);
      await this.sleep(this.pollMs);
      if (cancelled()) throw this.cancelledError();
      if (!this.isReady()) this.fail(id, FAILURES["camera-stopped"]);
    }
    this.sink?.("calibration", "face detected, starting dots");
  }

  private async execute(id: number): Promise<CalibrationResult> {
    const cancelled = (): boolean => id !== this.runId;
    const collected: CalibrationPointData[] = [];
    const posesByPoint: Array<Array<HeadPose | undefined>> = [];
    const skipped: number[] = [];
    this.fitSamples = [];
    this.counts = [];
    if (!this.isReady()) return this.fail(id, FAILURES["not-ready"]);
    this.setState({ ...this.idleState(), status: "running", phase: this.faceVisible ? "waiting-for-face" : "collecting" });
    if (this.faceVisible) await this.waitForFace(id, this.faceVisible);
    this.setState({ ...this.state, phase: "collecting", message: null });
    this.events.emit("calibration:start", { totalPoints: this.grid.length });
    const pointDurationMs = this.settleMs + this.sampleMs;

    for (let i = 0; i < this.grid.length; i++) {
      const target = this.grid[i];
      if (!target) continue;
      this.samples = [];
      this.samplePoses = [];
      this.currentTarget = target;
      this.setState({ ...this.state, phase: "collecting", message: null, point: target, pointIndex: i, pointDurationMs });
      this.events.emit("calibration:point", { index: i, point: target });
      this.sink?.("calibration", `point ${i + 1}/${this.grid.length} started`);
      await this.hold(id, i, this.settleMs, false);
      this.collecting = true;
      await this.hold(id, i, this.sampleMs, true);
      // Too few samples: the dot stays longer (the estimator may still be warming up) instead of failing.
      let extraMs = 0;
      if (this.samples.length < this.minSamples && this.maxExtraMs > 0) {
        this.sink?.("calibration", `point ${i + 1} extended`, `${this.samples.length} samples so far`);
      }
      while (this.samples.length < this.minSamples && extraMs < this.maxExtraMs) {
        if (extraMs >= NOTE_AFTER_EXTRA_MS && this.state.message === null) {
          this.setState({ ...this.state, message: MESSAGE_STILL_COLLECTING });
        }
        const step = Math.min(this.pollMs, this.maxExtraMs - extraMs);
        await this.hold(id, i, step, true);
        extraMs += step;
      }
      this.collecting = false;
      if (cancelled()) throw this.cancelledError();
      this.counts.push(this.samples.length);
      this.sink?.("calibration", `point ${i + 1}/${this.grid.length} finished`, `${this.samples.length} samples${extraMs > 0 ? `, ${extraMs} ms extra` : ""}`);
      if (this.samples.length < this.minSamples) {
        if (this.maxExtraMs > 0) {
          skipped.push(i + 1);
          this.sink?.("calibration", `point ${i + 1} skipped`, `${this.samples.length} samples`);
          continue;
        }
        return this.fail(id, {
          code: "too-few-samples",
          message: `Too few gaze samples at point ${i + 1} (${this.samples.length}). Is the camera tracking your face?`,
          hint: "Look at each dot until it moves, keep your face in view and in good light, then press Retry.",
        });
      }
      collected.push({ target, samples: this.samples });
      posesByPoint.push(this.samplePoses);
    }
    this.currentTarget = null;
    if (skipped.length > 0) this.sink?.("calibration", "dots skipped", `points ${skipped.join(", ")}`);

    let result: CalibrationResult;
    if (collected.length < MIN_FIT_POINTS) {
      // Not enough dots for a fit. The run still ends normally (as "poor", no correction applied) so the
      // user can recalibrate or carry on with the estimator's own output.
      this.currentMapping = null;
      this.fitSamples = [];
      result = { quality: "poor", timestamp: this.now() };
      this.sink?.("calibration", "too few dots with samples for a fit", `${collected.length} of ${this.grid.length}`);
    } else {

      const fit = fitCalibration(collected, this.cameraPosition())?.mapping ?? null;
      const score = scoreCalibration(collected, fit ?? undefined);
      result = { quality: score.quality, timestamp: this.now(), score: score.score };
      // A poor fit is not applied: it would make tracking worse than the uncorrected estimator.
      this.currentMapping = fit && result.quality !== "poor" ? fit : null;
      this.fitSamples = this.buildFitSamples(collected, posesByPoint);
    }
    this.setState({
      ...this.idleState(),
      status: "complete",
      phase: "complete",
      quality: result.quality,
      pointIndex: this.grid.length,
      result,
    });
    this.sink?.("calibration", "calibration complete", `quality ${result.quality}`);
    this.events.emit("calibration:complete", result);
    return result;
  }

  /**
   * Lets `ms` of calibration time pass for the current dot. With the optional face check, time only
   * counts while a face is visible: a lost face pauses the dot (with a message) and resumes when it returns.
   */
  private async hold(id: number, index: number, ms: number, collect: boolean): Promise<void> {
    const cancelled = (): boolean => id !== this.runId;
    const faceVisible = this.faceVisible;
    const gated = faceVisible !== undefined;
    const timedTraining = collect && this.trainWithoutSamples && this.train !== undefined;
    const step = gated || timedTraining ? this.pollMs : ms;
    let remaining = ms;
    let pausedMs = 0;
    let paused = false;
    while (remaining > 0) {
      if (cancelled()) throw this.cancelledError();
      if (gated && !this.isReady()) return this.fail(id, FAILURES["camera-stopped"]);
      if (faceVisible && !faceVisible()) {
        if (!paused) {
          paused = true;
          this.collecting = false;
          this.setState({ ...this.state, phase: "paused", message: MESSAGE_PAUSED });
          this.sink?.("calibration", `paused at point ${index + 1}: face lost`);
        }
        pausedMs += step;
        if (pausedMs > this.pauseTimeoutMs) {
          return this.fail(id, {
            code: "no-face",
            message: `We lost sight of your face at point ${index + 1}. Check lighting and that your camera isn't covered.`,
            hint: FAILURES["no-face"].hint,
          });
        }
        await this.sleep(step);
        continue;
      }
      if (paused) {
        paused = false;
        pausedMs = 0;
        this.collecting = collect;
        this.setState({ ...this.state, phase: "collecting", message: null });
        this.sink?.("calibration", `resumed at point ${index + 1}: face back`);
      }
      // WebGazer predicts nothing until it has been trained, so a dot with no samples trains it on a timer.
      if (timedTraining && !this.sampledThisStep && this.currentTarget) this.trainOn(this.currentTarget);
      this.sampledThisStep = false;
      const slice = Math.min(step, remaining);
      await this.sleep(slice);
      remaining -= slice;
    }
    if (cancelled()) throw this.cancelledError();
  }

  private buildFitSamples(collected: CalibrationPointData[], posesByPoint: Array<Array<HeadPose | undefined>>): HeadFitSample[] {
    const out: HeadFitSample[] = [];
    collected.forEach((point, i) => {
      point.samples.forEach((sample, j) => {
        const pose = posesByPoint[i]?.[j];
        if (!pose) return;
        const mapped = this.currentMapping ? applyMapping(this.currentMapping, sample) : sample;
        out.push({ pose, residual: { x: point.target.x - mapped.x, y: point.target.y - mapped.y } });
      });
    });
    return out;
  }

  private fail(id: number, failure: CalibrationFailure): never {
    if (id !== this.runId) throw this.cancelledError();
    this.setFailed(failure);
    throw new CalibrationFailedError(failure.message, failure.code);
  }

  private setState(next: CalibrationUiState): void {
    this.state = next;
    for (const l of [...this.listeners]) l();
  }
}
