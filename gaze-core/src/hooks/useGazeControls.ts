import { useCallback, useMemo } from "react";
import type { GazeInputSource } from "../types";
import { useGaze } from "./useGaze";
import { useGazeContext } from "./useGazeContext";

export interface GazeControls {
  inputSource: GazeInputSource;
  error: string | null;
  /** Starts camera + estimator (or the mouse fallback). Never throws; check `error` and cameraStatus. */
  start(): Promise<void>;
  stop(): void;
  setInputSource(source: GazeInputSource): Promise<void>;
}

export function useGazeControls(): GazeControls {
  const { runtime } = useGazeContext();
  const { inputSource, error } = useGaze();
  const start = useCallback(() => runtime.start(), [runtime]);
  const stop = useCallback(() => runtime.stop(), [runtime]);
  const setInputSource = useCallback((s: GazeInputSource) => runtime.setInputSource(s), [runtime]);
  return useMemo(() => ({ inputSource, error, start, stop, setInputSource }), [inputSource, error, start, stop, setInputSource]);
}
