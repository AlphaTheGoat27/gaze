import { createContext } from "react";
import type { GazeRuntime } from "../engine/gaze-runtime";

export interface GazeContextValue {
  runtime: GazeRuntime;
  calibrationOverlayOpen: boolean;
  setCalibrationOverlayOpen: (open: boolean) => void;
}

export const GazeContext = createContext<GazeContextValue | null>(null);
