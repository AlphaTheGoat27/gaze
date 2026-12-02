import { useMemo } from "react";
import type { GazeEvent, GazeEventHandler } from "../types";
import { useGazeContext } from "./useGazeContext";

export interface GazeEventSubscriber {
  on: <E extends GazeEvent>(event: E, handler: GazeEventHandler<E>) => () => void;
}

export function useGazeEvents(): GazeEventSubscriber {
  const { runtime } = useGazeContext();
  return useMemo(() => ({ on: (event, handler) => runtime.engine.events.on(event, handler) }), [runtime]);
}
