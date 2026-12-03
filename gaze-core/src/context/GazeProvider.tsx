import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { CalibrationOverlay } from "../calibration/CalibrationOverlay";
import { GazeRuntime, type GazeRuntimeOptions } from "../engine/gaze-runtime";
import type { GazeProcessorConfig } from "../types";
import { GazeContext } from "./gaze-context";

export interface GazeProviderProps {
  config?: Partial<GazeProcessorConfig>;
  /** Start camera and tracking on mount. Default false: call useGazeControls().start() from a user action. */
  autoStart?: boolean;
  /** "mouse" starts in the no-camera fallback. Default "webcam". */
  initialInputSource?: "webcam" | "mouse";
  /** Show the calibration overlay when calibration runs. Default true. */
  calibrationOverlay?: boolean;
  /** Advanced: override runtime wiring (tests, custom estimators). */
  runtimeOptions?: Omit<GazeRuntimeOptions, "config" | "inputSource">;
  children: ReactNode;
}

export function GazeProvider({
  config,
  autoStart = false,
  initialInputSource = "webcam",
  calibrationOverlay = true,
  runtimeOptions,
  children,
}: GazeProviderProps) {
  const [runtime] = useState(() => new GazeRuntime({ ...runtimeOptions, config, inputSource: initialInputSource }));
  const [overlayOpen, setOverlayOpen] = useState(false);
  const calibrationState = useSyncExternalStore(runtime.calibration.subscribe, runtime.calibration.getState, runtime.calibration.getState);

  useEffect(() => {
    if (autoStart) void runtime.start();
    return () => runtime.dispose();
  }, [runtime, autoStart]);

  const value = useMemo(
    () => ({ runtime, calibrationOverlayOpen: overlayOpen, setCalibrationOverlayOpen: setOverlayOpen }),
    [runtime, overlayOpen],
  );

  const showOverlay = calibrationOverlay && overlayOpen && calibrationState.status !== "idle";
  return (
    <GazeContext.Provider value={value}>
      {children}
      {showOverlay && (
        <CalibrationOverlay
          state={calibrationState}
          onRecalibrate={() => {
            // Through the runtime, so a stopped camera is started again before the dots appear.
            runtime.startCalibration().catch(() => undefined);
          }}
          onClose={() => setOverlayOpen(false)}
          onCancel={() => {
            if (runtime.calibration.status === "running") runtime.calibration.cancel();
            else runtime.calibration.reset();
            setOverlayOpen(false);
          }}
        />
      )}
    </GazeContext.Provider>
  );
}
