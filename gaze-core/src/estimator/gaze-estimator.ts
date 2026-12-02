import type { RawGazePoint } from "../types";

export type RawGazeListener = (point: RawGazePoint) => void;

export interface GazeEstimator {
  start(): Promise<void>;
  stop(): void;
  onRawGaze(callback: RawGazeListener): () => void;
  /** Optional: feed a known screen position (normalized) so the estimator can learn during calibration. */
  train?(x: number, y: number): void;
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
