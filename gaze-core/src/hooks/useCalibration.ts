import { useCallback, useSyncExternalStore } from "react";
import type { CalibrationPhase } from "../calibration/calibration-manager";
import type { CalibrationFailure, CalibrationQuality, CalibrationResult, CalibrationStatus } from "../types";
import { useGazeContext } from "./useGazeContext";

export interface CalibrationControls {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  /** Finer than `status`: starting camera, waiting for a face, collecting, paused (face lost), failed. */
  phase: CalibrationPhase;
  /** Why the last run failed (reason, message, fix). null unless status is "failed". */
  failure: CalibrationFailure | null;
  /** Opens the calibration overlay and resolves when the 9 points are done. Rejects with CalibrationFailedError. */
  start(): Promise<CalibrationResult>;
  reset(): void;
  /** Cancels a running calibration. It ends as "failed" with code "cancelled" and the overlay closes. */
  cancel(): void;
}

export function useCalibration(): CalibrationControls {
  const { runtime, setCalibrationOverlayOpen } = useGazeContext();
  const ui = useSyncExternalStore(runtime.calibration.subscribe, runtime.calibration.getState, runtime.calibration.getState);
  const start = useCallback(async (): Promise<CalibrationResult> => {
    if (runtime.inputSource === "webcam") setCalibrationOverlayOpen(true);
    try {
      return await runtime.startCalibration();
    } catch (err: unknown) {
      // A failed run keeps the overlay open: it shows the reason with Retry and Cancel.
      if (runtime.calibration.status !== "failed") setCalibrationOverlayOpen(false);
      throw err;
    }
  }, [runtime, setCalibrationOverlayOpen]);
  const cancel = useCallback((): void => {
    runtime.calibration.cancel();
    setCalibrationOverlayOpen(false);
  }, [runtime, setCalibrationOverlayOpen]);
  const reset = useCallback((): void => {
    runtime.calibration.reset();
    setCalibrationOverlayOpen(false);
  }, [runtime, setCalibrationOverlayOpen]);
  return { status: ui.status, quality: ui.quality, phase: ui.phase, failure: ui.failure, start, reset, cancel };
}
