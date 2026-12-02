import { useSyncExternalStore } from "react";
import type { HeadStatus } from "../head/head-compensator";
import { useGazeContext } from "./useGazeContext";

/** Live head pose, its change since calibration and the correction being applied. Re-renders every frame. */
export function useHeadPose(): HeadStatus {
  const { runtime } = useGazeContext();
  const { subscribe, getStatus } = runtime.engine.head;
  return useSyncExternalStore(subscribe, getStatus, getStatus);
}