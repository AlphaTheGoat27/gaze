import { useCallback, useMemo } from "react";
import type { RecenterOptions, RecenterResult } from "../engine/gaze-runtime";
import type { GazeInputSource, GazePoint } from "../types";
import { useGaze } from "./useGaze";
import { useGazeContext } from "./useGazeContext";
import { useHeadPose } from "./useHeadPose";

export interface GazeControls {
  inputSource: GazeInputSource;
  error: string | null;
  /** Starts camera + estimator (or the mouse fallback). Never throws; check `error` and cameraStatus. */
  start(): Promise<void>;
  stop(): void;
  setInputSource(source: GazeInputSource): Promise<void>;
  /** Whether head-movement compensation is on. */
  headCompensation: boolean;
  setHeadCompensation(enabled: boolean): void;
  /**
   * One-point drift correction: show a dot at `target` (default screen centre), call this, and the user
   * looks at the dot. Rejects when tracking is not running or too few samples arrive.
   */
  recenter(target?: GazePoint, options?: RecenterOptions): Promise<RecenterResult>;
}

export function useGazeControls(): GazeControls {
  const { runtime } = useGazeContext();
  const { inputSource, error } = useGaze();
  const { enabled: headCompensation } = useHeadPose();
  const start = useCallback(() => runtime.start(), [runtime]);
  const stop = useCallback(() => runtime.stop(), [runtime]);
  const setInputSource = useCallback((s: GazeInputSource) => runtime.setInputSource(s), [runtime]);
  const setHeadCompensation = useCallback((enabled: boolean) => runtime.setHeadCompensation(enabled), [runtime]);
  const recenter = useCallback((target?: GazePoint, options?: RecenterOptions) => runtime.recenter(target, options), [runtime]);
  return useMemo(
    () => ({ inputSource, error, start, stop, setInputSource, headCompensation, setHeadCompensation, recenter }),
    [inputSource, error, start, stop, setInputSource, headCompensation, setHeadCompensation, recenter],
  );
}