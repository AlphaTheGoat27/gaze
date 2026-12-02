import { useCallback, useMemo } from "react";
import type { RecenterOptions, RecenterResult } from "../engine/gaze-runtime";
import { useSyncExternalStore } from "react";
import type { GazeInputSource, GazePoint, GazeProcessorConfig } from "../types";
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
  /** Whether blink hold is on (default true). */
  blinkHold: boolean;
  setBlinkHold(enabled: boolean): void;
  /** Current processor settings, including the smoothing tuning values. */
  config: GazeProcessorConfig;
  /** Change processor settings while running, for example `configure({ minCutoff: 0.6 })`. Smoothing values are clamped to their valid range.. */
  configure(config: Partial<GazeProcessorConfig>): void;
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
  const { engine } = runtime;
  const config = useSyncExternalStore(engine.subscribe, engine.getConfig, engine.getConfig);
  const blinkHold = useSyncExternalStore(engine.subscribe, () => engine.blink.settings.enabled, () => engine.blink.settings.enabled);
  const setBlinkHold = useCallback((enabled: boolean) => runtime.setBlinkHold(enabled), [runtime]);
  const configure = useCallback((c: Partial<GazeProcessorConfig>) => runtime.configure(c), [runtime]);
  return useMemo(
    () => ({ inputSource, error, start, stop, setInputSource, headCompensation, setHeadCompensation, recenter, blinkHold, setBlinkHold, config, configure }),
    [inputSource, error, start, stop, setInputSource, headCompensation, setHeadCompensation, recenter, blinkHold, setBlinkHold, config, configure],
  );
}