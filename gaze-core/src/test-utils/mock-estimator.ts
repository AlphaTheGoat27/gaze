import { BaseEstimator } from "../estimator/gaze-estimator";
import type { HeadPose } from "../head/head-pose";
import type { EyeSample, RawGazePoint } from "../types";

export interface MockGazeScript {
  /** normalized 0 to 1 */
  x: number;
  y: number;
  /** label only: lets a test document which region the step is aimed at */
  regionId?: string;
  /** ms, same clock the engine sees */
  timestamp: number;
  /** defaults to 1 */
  confidence?: number;
  /** head pose for this step, to exercise head compensation without a camera */
  pose?: HeadPose;
  /** eye aspect ratio for this step (about 0.3 open, 0.05 closed), to exercise blink hold without a camera */
  eyeOpenness?: number;
  /** The user's left eye's own estimate for this step, to exercise eye fusion without a camera. */
  leftEye?: EyeSample;
  /** The user's right eye's own estimate for this step. */
  rightEye?: EyeSample;
}

const active = new Set<MockGazeEstimator>();

/** Scripted estimator. No camera, no timers unless play() is given an interval. */
export class MockGazeEstimator extends BaseEstimator {
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Timestamp of the latest emitted step; the mock provider uses it as the engine clock. */
  lastTimestamp = 0;

  async start(): Promise<void> {
    active.add(this);
  }

  stop(): void {
    this.cancel();
    active.delete(this);
  }

  emit(step: MockGazeScript): void {
    const point: RawGazePoint = {
      x: step.x,
      y: step.y,
      confidence: step.confidence ?? 1,
      timestamp: step.timestamp,
      ...(step.pose ? { pose: step.pose } : {}),
      ...(step.eyeOpenness !== undefined ? { eyeOpenness: step.eyeOpenness } : {}),
      ...(step.leftEye ? { leftEye: step.leftEye } : {}),
      ...(step.rightEye ? { rightEye: step.rightEye } : {}),
    };
    this.lastTimestamp = step.timestamp;
    this.emitRaw(point);
  }

  /** intervalMs undefined: emit every step synchronously. Otherwise one step per interval. */
  play(script: MockGazeScript[], intervalMs?: number): void {
    this.cancel();
    if (intervalMs === undefined) {
      for (const step of script) this.emit(step);
      return;
    }
    let i = 0;
    this.timer = setInterval(() => {
      const step = script[i++];
      if (step) this.emit(step);
      if (i >= script.length) this.cancel();
    }, intervalMs);
  }

  private cancel(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

/** Emit a script synchronously to one estimator, or to every started MockGazeEstimator when none is given. */
export function emitGazeScript(script: MockGazeScript[], target?: MockGazeEstimator): void {
  const targets = target ? [target] : [...active];
  for (const t of targets) for (const step of script) t.emit(step);
}

