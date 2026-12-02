import { TypedEmitter } from "../events/emitter";
import type { HeadFitSample } from "../head/head-compensator";
import type { HeadPose } from "../head/head-pose";
import type { CalibrationQuality, CalibrationResult, CalibrationStatus, GazePoint, RawGazePoint } from "../types";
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
  "calibration:failed": { reason: string };
}

export interface CalibrationUiState {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  /** current target, null when not running */
  point: GazePoint | null;
  pointIndex: number;
  totalPoints: number;
  result: CalibrationResult | null;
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
  wait?: (ms: number) => Promise<void>;
  now?: () => number;
}

export class CalibrationFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CalibrationFailedError";
  }
}

const defaultWait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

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
  private currentTarget: GazePoint | null = null;

  constructor(options: CalibrationOptions = {}) {
    this.grid = options.grid ?? defaultCalibrationGrid();
    this.settleMs = options.settleMs ?? 500;
    this.sampleMs = options.sampleMs ?? 1500;
    this.minSamples = options.minSamplesPerPoint ?? 5;
    this.wait = options.wait ?? defaultWait;
    this.now = options.now ?? (() => Date.now());
    this.train = options.train;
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

  /** Feed raw estimator output. Only samples taken while a dot is in its collection window are kept. */
  addSample(raw: RawGazePoint): void {
    if (!this.collecting || !this.currentTarget || !Number.isFinite(raw.x) || !Number.isFinite(raw.y)) return;
    this.samples.push({ x: raw.x, y: raw.y });
    this.samplePoses.push(raw.pose);
    this.train?.(this.currentTarget);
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

  private idleState(): CalibrationUiState {
    return { status: "idle", quality: null, point: null, pointIndex: 0, totalPoints: this.grid.length, result: null };
  }

  private async run(): Promise<CalibrationResult> {
    const id = ++this.runId;
    const cancelled = (): boolean => id !== this.runId;
    const collected: CalibrationPointData[] = [];
    const posesByPoint: Array<Array<HeadPose | undefined>> = [];
    this.fitSamples = [];
    this.setState({ ...this.idleState(), status: "running" });
    this.events.emit("calibration:start", { totalPoints: this.grid.length });

    for (let i = 0; i < this.grid.length; i++) {
      const target = this.grid[i];
      if (!target) continue;
      this.samples = [];
      this.samplePoses = [];
      this.currentTarget = target;
      this.setState({ ...this.state, point: target, pointIndex: i });
      this.events.emit("calibration:point", { index: i, point: target });
      await this.wait(this.settleMs);
      if (cancelled()) throw new CalibrationFailedError("Calibration cancelled");
      this.collecting = true;
      await this.wait(this.sampleMs);
      this.collecting = false;
      if (cancelled()) throw new CalibrationFailedError("Calibration cancelled");
      collected.push({ target, samples: this.samples });
      posesByPoint.push(this.samplePoses);
      if (this.samples.length < this.minSamples) {
        return this.fail(`Too few gaze samples at point ${i + 1} (${this.samples.length}). Is the camera tracking your face?`);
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
    this.setState({ status: "complete", quality: result.quality, point: null, pointIndex: this.grid.length, totalPoints: this.grid.length, result });
    this.events.emit("calibration:complete", result);
    return result;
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

  private fail(reason: string): never {
    this.currentTarget = null;
    this.setState({ ...this.idleState(), status: "failed" });
    this.events.emit("calibration:failed", { reason });
    throw new CalibrationFailedError(reason);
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

