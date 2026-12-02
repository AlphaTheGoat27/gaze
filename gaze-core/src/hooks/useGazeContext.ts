import { useContext } from "react";
import { GazeContext, type GazeContextValue } from "../context/gaze-context";

export function useGazeContext(): GazeContextValue {
  const ctx = useContext(GazeContext);
  if (!ctx) throw new Error("Gaze hooks must be used inside <GazeProvider>");
  return ctx;
}
