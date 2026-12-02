import { useEffect, useState } from "react";
import type { DwellOptions, DwellRegion, DwellState } from "../types";
import { useGaze } from "./useGaze";
import { useGazeContext } from "./useGazeContext";

/** Registers pixel-space regions (viewport coordinates) and reports dwell progress for them. */
export function useDwell(regions: DwellRegion[], options?: DwellOptions): DwellState {
  const { runtime } = useGazeContext();
  const { dwellProgress } = useGaze();
  const [completedRegionId, setCompleted] = useState<string | null>(null);
  const key = JSON.stringify(regions);
  const cooldown = options?.cooldown;

  useEffect(() => {
    const current = JSON.parse(key) as DwellRegion[];
    for (const r of current) runtime.engine.registerRegion(r);
    return () => {
      for (const r of current) runtime.engine.unregisterRegion(r.id);
    };
  }, [runtime, key]);

  useEffect(() => {
    if (cooldown !== undefined) runtime.engine.setDwellOptions({ cooldown });
  }, [runtime, cooldown]);

  useEffect(() => {
    const ids = new Set((JSON.parse(key) as DwellRegion[]).map((r) => r.id));
    return runtime.engine.events.on("gaze:dwell-complete", ({ regionId }) => {
      if (ids.has(regionId)) setCompleted(regionId);
    });
  }, [runtime, key]);

  const progress: Record<string, number> = {};
  let activeRegionId: string | null = null;
  for (const r of regions) {
    const p = dwellProgress[r.id] ?? 0;
    progress[r.id] = p;
    if (p > 0 && p < 1) activeRegionId = r.id;
  }
  return { progress, activeRegionId, completedRegionId };
}
