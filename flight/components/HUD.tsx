import { formatDuration } from '../game/scoring';
import type { HudSnapshot } from '../hooks/useFlightGame';

interface HudProps {
  hud: HudSnapshot;
  score: number;
  collectedCount: number;
  totalCheckpoints: number;
  /** Short message shown briefly after a checkpoint, for example "+100". */
  toast: string | null;
}

/** Minimal flight HUD: checkpoints top-left, score top-right, altitude bottom-left, speed bottom-right above the minimap. */
export function HUD({ hud, score, collectedCount, totalCheckpoints, toast }: HudProps) {
  return (
    <div className="pointer-events-none fixed inset-0 z-20 font-mono text-text-primary">
      <div className="absolute left-6 top-6">
        <p className="text-xs uppercase tracking-widest text-text-secondary">Checkpoints</p>
        <p className="text-2xl" data-testid="hud-checkpoints">
          {collectedCount} / {totalCheckpoints}
        </p>
        <p className="text-xs text-text-secondary">{formatDuration(hud.elapsed)}</p>
      </div>
      <div className="absolute right-6 top-6 text-right">
        <p className="text-xs uppercase tracking-widest text-text-secondary">Score</p>
        <p className="text-2xl" data-testid="hud-score">
          {score}
        </p>
      </div>
      <div className="absolute bottom-6 left-6">
        <p className="text-xs uppercase tracking-widest text-text-secondary">Altitude</p>
        <p className="text-2xl" data-testid="hud-altitude">
          {Math.round(hud.altitude).toLocaleString("en-US")} m
        </p>
      </div>
      <div className="absolute bottom-[19rem] right-6 text-right">
        <p className="text-xs uppercase tracking-widest text-text-secondary">Speed</p>
        <p className="text-2xl" data-testid="hud-speed">
          {Math.round(hud.speed * 3.6)} km/h
        </p>
      </div>
      {toast ? (
        <p role="status" className="absolute inset-x-0 top-1/4 text-center text-3xl font-light tracking-widest text-success">
          {toast}
        </p>
      ) : null}
    </div>
  );
}