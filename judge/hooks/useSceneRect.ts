import { useEffect, useMemo, useState } from "react";
import { fitContain, stageRect, type Rect } from "../game/regions";
import type { JudgeScenario } from "../src/app/types";

/** Fits the scenario image into the stage (below the HUD) and follows window resizes. */
export function useSceneRect(scenario: JudgeScenario): Rect | null {
  const [viewport, setViewport] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const update = (): void => setViewport({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const { width, height } = scenario.backgroundSize;
  return useMemo(() => (viewport ? fitContain(stageRect(viewport.w, viewport.h), width, height) : null), [viewport, width, height]);
}