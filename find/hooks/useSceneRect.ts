import { useEffect, useMemo, useState } from "react";
import { fitContain, stageRect, type Rect } from "../game/regions";
import type { FindScene } from "../src/app/types";

export interface SceneLayout {
  /** Where the scene image sits in the viewport, in px. */
  rect: Rect;
  viewportWidth: number;
  viewportHeight: number;
}

/** Fits the scene image into the stage (right of the list, below the top bar) and follows window resizes. */
export function useSceneRect(scene: FindScene): SceneLayout | null {
  const [viewport, setViewport] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const update = (): void => setViewport({ w: window.innerWidth, h: window.innerHeight });
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const { width, height } = scene.backgroundSize;
  return useMemo(() => {
    if (!viewport) return null;
    return { rect: fitContain(stageRect(viewport.w, viewport.h), width, height), viewportWidth: viewport.w, viewportHeight: viewport.h };
  }, [viewport, width, height]);
}