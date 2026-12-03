import { useEffect, useMemo, useRef, useState } from "react";
import { useDwell, useGazeEvents, type DwellRegion } from "@gaze/core";
import { regionToViewport, type Rect } from "../game/regions";
import type { JudgeScenario } from "../src/app/types";

export interface UseDangerRegions {
  /** regionId -> 0 to 1 */
  progress: Record<string, number>;
  activeRegionId: string | null;
}

/**
 * Registers the undetected DANGER regions with Gaze Core's dwell manager. Safe objects are not registered,
 * so they never get a ring and can never score. The 800 ms comes from the GazeProvider config.
 * Core pauses a dwell while tracking is lost; JUDGE wants a full reset instead, so the regions are
 * unregistered between gaze:lost and gaze:restored, which clears their progress in core.
 */
export function useDangerRegions(
  scenario: JudgeScenario,
  rect: Rect | null,
  enabled: boolean,
  detectedIds: string[],
  onDetect: (objectId: string) => void,
): UseDangerRegions {
  const events = useGazeEvents();
  const [lost, setLost] = useState(false);

  useEffect(() => {
    const offLost = events.on("gaze:lost", () => setLost(true));
    const offRestored = events.on("gaze:restored", () => setLost(false));
    return () => {
      offLost();
      offRestored();
    };
  }, [events]);

  const detectedKey = detectedIds.join("|");
  const regions = useMemo<DwellRegion[]>(() => {
    if (!enabled || !rect || lost) return [];
    const done = new Set(detectedKey ? detectedKey.split("|") : []);
    return scenario.objects.filter((o) => o.isDanger && !done.has(o.id)).map((o) => ({ id: o.id, ...regionToViewport(o.region, rect) }));
  }, [scenario, rect, enabled, lost, detectedKey]);

  const { progress, activeRegionId } = useDwell(regions);
  const ids = useMemo(() => new Set(regions.map((r) => r.id)), [regions]);

  const handler = useRef(onDetect);
  useEffect(() => {
    handler.current = onDetect;
  }, [onDetect]);

  useEffect(
    () =>
      events.on("gaze:dwell-complete", ({ regionId }) => {
        if (ids.has(regionId)) handler.current(regionId);
      }),
    [events, ids],
  );

  // While tracking is lost nothing is in progress: the ring shows empty and resumes from zero.
  if (lost) return { progress: {}, activeRegionId: null };
  return { progress, activeRegionId: activeRegionId && ids.has(activeRegionId) ? activeRegionId : null };
}