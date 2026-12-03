import { useEffect, useMemo, useRef } from "react";
import { useDwell, useGazeEvents, type DwellRegion } from "@gaze/core";
import { regionToViewport, type Rect } from "../game/regions";
import type { FindScene } from "../src/app/types";

export interface UseDwellRegions {
  /** regionId -> 0 to 1 */
  progress: Record<string, number>;
  activeRegionId: string | null;
}

/**
 * Registers every object of the scene as a Gaze Core dwell region, in viewport pixels, and calls
 * `onComplete` when core reports a finished dwell. The 800 ms duration comes from the GazeProvider
 * config (FIND_GAZE_CONFIG). Core runs the timers, resets them on exit and pauses them on tracking loss.
 */
export function useDwellRegions(scene: FindScene, rect: Rect | null, enabled: boolean, onComplete: (objectId: string) => void): UseDwellRegions {
  const regions = useMemo<DwellRegion[]>(() => {
    if (!enabled || !rect) return [];
    return scene.objects.map((o) => ({ id: o.id, ...regionToViewport(o.region, rect) }));
  }, [scene, rect, enabled]);

  const { progress, activeRegionId } = useDwell(regions);
  const events = useGazeEvents();
  const ids = useMemo(() => new Set(regions.map((r) => r.id)), [regions]);

  const handler = useRef(onComplete);
  useEffect(() => {
    handler.current = onComplete;
  }, [onComplete]);

  useEffect(
    () =>
      events.on("gaze:dwell-complete", ({ regionId }) => {
        if (ids.has(regionId)) handler.current(regionId);
      }),
    [events, ids],
  );

  return { progress, activeRegionId };
}