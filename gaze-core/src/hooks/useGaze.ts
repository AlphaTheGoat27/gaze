import { useSyncExternalStore } from "react";
import type { GazeState } from "../types";
import { useGazeContext } from "./useGazeContext";

export function useGaze(): GazeState {
  const { runtime } = useGazeContext();
  return useSyncExternalStore(runtime.engine.subscribe, runtime.engine.getState, runtime.engine.getState);
}
