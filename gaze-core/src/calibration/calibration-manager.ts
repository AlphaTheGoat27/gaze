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
  GazePoint,
  RawGazePoint,
} from "../types";
import {
  applyMapping,
  defaultCalibrationGrid,
  fitAffine,
  scoreCalibration,
  type AffineMapping,
  type CalibrationPointData,
} from "./calibration-math";

export interface CalibrationEventMap {
  "calibration:start": { totalPoints: number };
  "calibration:point": { index: number; point: GazePoint };
  "calibration:complete": CalibrationResult;
  "calibration:failed": { reason: string; code: CalibrationFailureCode };
}

/** What the overlay should show while status is "running" or "failed". */
export type CalibrationPhase = "idle" | "starting-camera" | "waiting-for-face" | "collecting" | "paused" | "complete" | "failed";

export interface CalibrationUiState {
  status: CalibrationStatus;
  phase: CalibrationPhase;
  quality: CalibrationQuality | null;
  /** current target, null when not running */
  point: GazePoint | null;
  pointIndex: number;
  totalPoints: number;
  result: CalibrationResult | null;
  /** A short status line for the user (looking for the face, paused, and so on). null when there is nothing to say. */
  message: string | null;
  /** Why the last run failed. null unless status is "failed". */
  failure: CalibrationFailure | null;
}

export interface CalibrationOptions {
  grid?: GazePoint[];
  /** ms the user gets to find the dot before samples count, default 500 */
  settleMs?: number;
  /** ms of sample collection per point, default 1500 */
  sampleMs?: number;
  /** a point with fewer samples than this fails the run, default 5 */
  minSamplesPerPoint?: number;
  /** called with the target for every collected sample so the estimator can learn */
  train?: (target: GazePoint) => void;
  /** Whether the camera and estimator are running. When it returns false the run fails at once instead of showing dots. Default: always ready. */
  isReady?: () => boolean;
  /**
   * Whether a face is currently visible. When given, calibration waits for a face before the first dot
   * and pauses on the current dot whenever the face is lost. Omit it to skip face checks (mouse input).
   */
  faceVisible?: () => boolean;
  /** ms to wait for the first face before failing, default 10000 */
  faceTimeoutMs?: number;
  /** ms a lost face may stay lost before the run fails, default 8000 */
  pauseTimeoutMs?: number;
  /** How often readiness and face are checked, ms, default 100 */
  pollMs?: number;
  /** Receives lifecycle events (point started, paused, failed). */
  diagnostics?: DiagnosticSink;
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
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
const MESSAGE_PAUSED = "We lost sight of your face. Look at the camera and calibration will continue.";

export class CalibrationManager {
  readonly events = new TypedEmitter<CalibrationEventMap>();
  private state: CalibrationUiState;
  private readonly listeners = new Set<() => void>();
  private currentMapping: AffineMapping | null = null;
  private samples: GazePoint[] = [];
  private samplePoses: Array<HeadPose | undefined> = [];
  private fitSamples: HeadFitSample[] = [];
  private collecting = false;
  private runId = 0;
  private running: Promise<CalibrationResult> | null = null;
  private readonly grid: GazePoint[];
  private readonly settleMs: number;
  private readonly sampleMs: number;
  private readonly minSamples: number;
  private readonly wait: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly train: ((target: GazePoint) => void) | undefined;
  private readonly isReady: () => boolean;
  private readonly faceVisible: (() => boolean) | undefined;
  private readonly faceTimeoutMs: number;
  private readonly pauseTimeoutMs: number;
  private readonly pollMs: number;
  private sink: DiagnosticSink | undefined;
  private trainFailureLogged = false;
  private currentTarget: GazePoint | null = null;

  constructor(options: CalibrationOptions = {}) {
    this.grid = options.grid ?? defaultCalibrationGrid();
    this.settleMs = options.settleMs ?? 500;
    this.sampleMs = options.sampleMs ?? 1500;
    this.minSamples = options.minSamplesPerPoint ?? 5;
    this.wait = options.wait ?? defaultWait;
    this.now = options.now ?? (() => Date.now());
    this.train = options.train;
    this.isReady = options.isReady ?? (() => true);
    this.faceVisible = options.faceVisible;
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
  get mapping(): AffineMapping | null {
    return this.currentMapping;
  }

  /**
   * Head pose and leftover error for every sample of the last finished run (samples without a pose are
   * left out). Feeds head compensation. Empty until a run completes.
   */
  get headSamples(): readonly HeadFitSample[] {
    return this.fitSamples;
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
    try {
      this.train?.(this.currentTarget);
    } catch (err: unknown) {
      // Training is a bonus for the estimator. A throw here must not end the run or reach the estimator loop.
      if (!this.trainFailureLogged) {
        this.trainFailureLogged = true;
        this.sink?.("calibration", "estimator training failed", err instanceof Error ? err.message : String(err));
      }
    }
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
    this.currentMapping = null;
    this.setState(this.idleState());
  }

  /** Shows "starting camera" before the run begins, so the overlay is never blank while the camera comes up. */
  setPreparing(message: string): void {
    this.setState({ ...this.idleState(), status: "running", phase: "starting-camera", message });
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

  private async execute(id: number): Promise<CalibrationResult> {
    const cancelled = (): boolean => id !== this.runId;
    const collected: CalibrationPointData[] = [];
    const posesByPoint: Array<Array<HeadPose | undefined>> = [];
    this.fitSamples = [];
    if (!this.isReady()) return this.fail(id, FAILURES["not-ready"]);
    this.setState({ ...this.idleState(), status: "running", phase: this.faceVisible ? "waiting-for-face" : "collecting" });
    if (this.faceVisible) {
      this.setState({ ...this.state, message: MESSAGE_LOOKING });
      this.sink?.("calibration", "waiting for face");
      const maxPolls = Math.ceil(this.faceTimeoutMs / this.pollMs);
      for (let polls = 0; !this.faceVisible(); polls++) {
        if (polls >= maxPolls) return this.fail(id, FAILURES["no-face"]);
        await this.wait(this.pollMs);
        if (cancelled()) throw this.cancelledError();
        if (!this.isReady()) return this.fail(id, FAILURES["camera-stopped"]);
      }
      this.sink?.("calibration", "face detected, starting dots");
    }
    this.setState({ ...this.state, phase: "collecting", message: null });
    this.events.emit("calibration:start", { totalPoints: this.grid.length });

    for (let i = 0; i < this.grid.length; i++) {
      const target = this.grid[i];
      if (!target) continue;
      this.samples = [];
      this.samplePoses = [];
      this.currentTarget = target;
      this.setState({ ...this.state, phase: "collecting", message: null, point: target, pointIndex: i });
      this.events.emit("calibration:point", { index: i, point: target });
      this.sink?.("calibration", `point ${i + 1}/${this.grid.length} started`);
      await this.hold(id, i, this.settleMs, false);
      this.collecting = true;
      await this.hold(id, i, this.sampleMs, true);
      this.collecting = false;
      if (cancelled()) throw this.cancelledError();
      collected.push({ target, samples: this.samples });
      posesByPoint.push(this.samplePoses);
      this.sink?.("calibration", `point ${i + 1}/${this.grid.length} finished`, `${this.samples.length} samples`);
      if (this.samples.length < this.minSamples) {
        return this.fail(id, {
          code: "too-few-samples",
          message: `Too few gaze samples at point ${i + 1} (${this.samples.length}). Is the camera tracking your face?`,
          hint: "Look at each dot until it moves, keep your face in view and in good light, then press Retry.",
        });
      }
    }
    this.currentTarget = null;

    const pairs = collected.flatMap((p) => p.samples.map((s) => ({ from: s, to: p.target })));
    const fit = fitAffine(pairs);
    const score = scoreCalibration(collected, fit ?? undefined);
    const result: CalibrationResult = { quality: score.quality, timestamp: this.now(), score: score.score };
    // A poor fit is not applied: it would make tracking worse than the uncorrected estimator.
    this.currentMapping = fit && result.quality !== "poor" ? fit : null;
    this.fitSamples = this.buildFitSamples(collected, posesByPoint);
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
   * Lets `ms` of calibration time pass for the current dot. When faces are checked, time only counts
   * while a face is visible: a lost face pauses the dot (with a message) and resumes when it returns.
   */
  private async hold(id: number, index: number, ms: number, collect: boolean): Promise<void> {
    const cancelled = (): boolean => id !== this.runId;
    const gated = this.faceVisible !== undefined;
    const step = gated ? this.pollMs : ms;
    let remaining = ms;
    let pausedMs = 0;
    let paused = false;
    while (remaining > 0) {
      if (cancelled()) throw this.cancelledError();
      if (gated && !this.isReady()) return this.fail(id, FAILURES["camera-stopped"]);
      if (this.faceVisible && !this.faceVisible()) {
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
        await this.wait(step);
        continue;
      }
      if (paused) {
        paused = false;
        pausedMs = 0;
        this.collecting = collect;
        this.setState({ ...this.state, phase: "collecting", message: null });
        this.sink?.("calibration", `resumed at point ${index + 1}: face back`);
      }
      const slice = Math.min(step, remaining);
      await this.wait(slice);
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

  /** Apply the fitted correction to a raw point (identity when none). */
  correct(p: GazePoint): GazePoint {
    return this.currentMapping ? applyMapping(this.currentMapping, p) : p;
  }
}

