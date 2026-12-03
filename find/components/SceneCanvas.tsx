import { regionToViewport, type Rect } from "../game/regions";
import type { FindFeedback } from "../game/findGame";
import type { FindScene } from "../src/app/types";

interface SceneCanvasProps {
  scene: FindScene;
  /** Where the image sits in the viewport. */
  rect: Rect;
  found: string[];
  activeRegionId: string | null;
  feedback: FindFeedback | null;
}

/**
 * The scene PNG with one invisible overlay per object. Overlays carry no visible outline.
 * They only show a colour wash while looked at (glow) and after the object is found.
 */
export function SceneCanvas({ scene, rect, found, activeRegionId, feedback }: SceneCanvasProps) {
  return (
    <div className="fixed inset-0 z-10 bg-background">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={scene.backgroundImage}
        alt={scene.name}
        draggable={false}
        className="absolute select-none"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      />
      {scene.objects.map((o) => {
        const r = regionToViewport(o.region, rect);
        const isFound = found.includes(o.id);
        const pulse = feedback?.kind === "found" && feedback.objectId === o.id;
        const looked = activeRegionId === o.id && !isFound;
        return (
          <div
            key={o.id}
            data-testid={`region-${o.id}`}
            data-found={isFound}
            aria-hidden="true"
            className={`absolute rounded-lg transition-colors duration-150 ${
              isFound ? "bg-success/30 ring-2 ring-success/70" : looked ? "bg-white/15 ring-2 ring-white/40" : "bg-transparent"
            } ${pulse ? "animate-[found-pulse_300ms_ease-out]" : ""}`}
            style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
          />
        );
      })}
    </div>
  );
}