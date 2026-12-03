import { regionToViewport, type Rect } from "../game/regions";
import type { JudgeScenario } from "../src/app/types";
import { WarningIcon } from "./WarningIcon";

interface SceneCanvasProps {
  scenario: JudgeScenario;
  /** Where the image sits in the viewport. */
  rect: Rect;
  detected: string[];
  /** The newest detection id and its sequence, for the green flash. */
  flashId: string | null;
  flashSeq: number;
}

/**
 * The scenario PNG with one invisible overlay per object. Nothing is outlined during play, so the
 * player has to scan. A detected danger gets a green wash and a "warning label" tag.
 */
export function SceneCanvas({ scenario, rect, detected, flashId, flashSeq }: SceneCanvasProps) {
  return (
    <div className="fixed inset-0 z-10 bg-background">
      <img
        src={scenario.backgroundImage}
        alt={scenario.setting}
        draggable={false}
        className="absolute select-none"
        style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
      />
      {scenario.objects.map((o) => {
        const r = regionToViewport(o.region, rect);
        const isDetected = o.isDanger && detected.includes(o.id);
        const flash = isDetected && flashId === o.id;
        return (
          <div
            key={o.id}
            data-testid={`region-${o.id}`}
            data-detected={isDetected}
            aria-hidden={!isDetected}
            className={`absolute rounded-lg ${isDetected ? "bg-success/20 ring-2 ring-success/70" : "bg-transparent"}`}
            style={{ left: r.x, top: r.y, width: r.width, height: r.height }}
          >
            {flash ? <div key={flashSeq} className="absolute inset-0 rounded-lg bg-success/50 animate-[detect-flash_300ms_ease-out_forwards]" /> : null}
            {isDetected ? (
              <span className="material-thin enter-sheet absolute left-2 top-2 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-text-primary" data-testid={`label-${o.id}`}>
                <WarningIcon className="h-3.5 w-3.5 text-danger" />
                {o.label}
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}