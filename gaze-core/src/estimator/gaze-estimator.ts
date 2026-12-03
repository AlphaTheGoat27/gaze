import type { RawGazePoint } from "../types";

export type RawGazeListener = (point: RawGazePoint) => void;

/** Which signal says a face is being tracked. "none" means no face evidence. */
export type FaceSignal = "landmarks" | "predictions" | "none";

/** What an estimator knows about face tracking, independent of whether it can already predict gaze. */
export interface FaceStatus {
  /** The tracking model is loaded and the frame loop is running. false while it is still loading. */
  modelReady: boolean;
  /** A face is tracked right now. */
  present: boolean;
  /** The evidence behind `present`. */
  signal: FaceSignal;
  /** The camera loop delivered a frame recently (liveness only; does not mean a face is visible). */
  framesAdvancing: boolean;
}

export interface GazeEstimator {
  start(): Promise<void>;
  stop(): void;
  onRawGaze(callback: RawGazeListener): () => void;
  /** Optional: feed a known screen position (normalized) so the estimator can learn during calibration. */
  train?(x: number, y: number): void;
  /** Optional: face tracking status that does not depend on gaze predictions (which need training first). */
  faceStatus?(): FaceStatus;
}

/** Shared listener bookkeeping for estimators. */
export abstract class BaseEstimator implements GazeEstimator {
  private readonly listeners = new Set<RawGazeListener>();

  abstract start(): Promise<void>;
  abstract stop(): void;

  onRawGaze(callback: RawGazeListener): () => void {
    this.listeners.add(callback);
    return () => {
      this.listeners.delete(callback);
    };
  }

  protected emitRaw(point: RawGazePoint): void {
    for (const l of [...this.listeners]) l(point);
  }
}
