import { useCallback, useSyncExternalStore } from "react";
import type { CalibrationQuality, CalibrationResult, CalibrationStatus } from "../types";
import { useGazeContext } from "./useGazeContext";

export interface CalibrationControls {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  /** Opens the calibration overlay and resolves when the 9 points are done. Rejects with CalibrationFailedError. */
  start(): Promise<CalibrationResult>;
  reset(): void;
}

export function useCalibration(): CalibrationControls {
  const { runtime, setCalibrationOverlayOpen } = useGazeContext();
  const ui = useSyncExternalStore(runtime.calibration.subscribe, runtime.calibration.getState, runtime.calibration.getState);
  const start = useCallback(async (): Promise<CalibrationResult> => {
    if (runtime.inputSource === "webcam") setCalibrationOverlayOpen(true);
    try {
      return await runtime.startCalibration();
    } catch (err: unknown) {
      setCalibrationOverlayOpen(false);
      throw err;
    }
  }, [runtime, setCalibrationOverlayOpen]);
  const reset = useCallback((): void => {
    runtime.calibration.reset();
    setCalibrationOverlayOpen(false);
  }, [runtime, setCalibrationOverlayOpen]);
  return { status: ui.status, quality: ui.quality, start, reset };
}
