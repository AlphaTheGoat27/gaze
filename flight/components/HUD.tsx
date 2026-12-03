import { formatDuration } from "../game/scoring";
import type { HudSnapshot } from "../hooks/useFlightGame";

interface HudProps {
  hud: HudSnapshot;
  score: number;
  collectedCount: number;
  totalCheckpoints: number;
  /** Short message shown briefly after a checkpoint, for example "+100". */
  toast: string | null;
}

/** Minimal flight HUD on thin glass chips: checkpoints top-left, score top-right, altitude bottom-left. */
export function HUD({ hud, score, collectedCount, totalCheckpoints, toast }: HudProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 text-text-primary">
      <div className="material-thin absolute left-6 top-6 rounded-2xl px-4 py-3">
        <p className="type-label">Checkpoints</p>
        <p className="type-numeric text-2xl font-medium" data-testid="hud-checkpoints">
          {collectedCount} / {totalCheckpoints}
        </p>
        <p className="type-numeric text-xs text-text-secondary">{formatDuration(hud.elapsed)}</p>
      </div>
      <div className="material-thin absolute right-6 top-6 rounded-2xl px-4 py-3 text-right">
        <p className="type-label">Score</p>
        <p className="type-numeric text-2xl font-medium" data-testid="hud-score">
          {score}
        </p>
      </div>
      <div className="material-thin absolute bottom-6 left-6 rounded-2xl px-4 py-3">
        <p className="type-label">Altitude</p>
        <p className="type-numeric text-2xl font-medium" data-testid="hud-altitude">
          {Math.round(hud.altitude).toLocaleString("en-US")} m
        </p>
      </div>
      {toast ? (
        <p role="status" className="type-numeric absolute inset-x-0 top-1/4 text-center text-4xl font-semibold text-success">
          {toast}
        </p>
      ) : null}
    </div>
  );
}