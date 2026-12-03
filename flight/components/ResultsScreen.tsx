import { formatDuration, type FlightResult } from "../game/scoring";

interface ResultsScreenProps {
  result: FlightResult;
  routeName: string;
  onReplay: () => void;
  onChangeLocation: () => void;
}

export function ResultsScreen({ result, routeName, onReplay, onChangeLocation }: ResultsScreenProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/80 backdrop-blur-sm">
      <section
        aria-labelledby="results-title"
        className="w-full max-w-md animate-[results-slide-up_300ms_ease-out] rounded-2xl border border-border bg-surface p-8 text-center"
      >
        <h2 id="results-title" className="text-sm font-light uppercase tracking-widest text-text-secondary">
          {result.completed ? "Route complete" : "Flight ended"} · {routeName}
        </h2>
        <p className="mt-6 font-mono text-6xl text-text-primary" data-testid="results-score">
          {result.score}
        </p>
        <p className="text-xs uppercase tracking-widest text-text-secondary">Final score</p>
        <dl className="mt-6 grid grid-cols-2 gap-4 font-mono text-text-primary">
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Checkpoints</dt>
            <dd className="text-xl" data-testid="results-checkpoints">
              {result.collected} / {result.total}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Flight time</dt>
            <dd className="text-xl" data-testid="results-time">
              {formatDuration(result.elapsedSeconds)}
            </dd>
          </div>
        </dl>
        {result.timeBonus > 0 ? <p className="mt-4 text-sm text-success">Includes a time bonus of {result.timeBonus}.</p> : null}
        <div className="mt-8 flex justify-center gap-3">
          <button
            type="button"
            onClick={onReplay}
            className="min-h-12 min-w-32 rounded-xl bg-accent px-6 text-sm uppercase tracking-widest text-text-primary"
          >
            Replay
          </button>
          <button
            type="button"
            onClick={onChangeLocation}
            className="min-h-12 min-w-32 rounded-xl border border-border px-6 text-sm uppercase tracking-widest text-text-primary"
          >
            Change location
          </button>
        </div>
      </section>
    </div>
  );
}