import { formatDuration, type FlightResult } from "../game/scoring";

interface ResultsScreenProps {
  result: FlightResult;
  routeName: string;
  onReplay: () => void;
  onChangeLocation: () => void;
}

export function ResultsScreen({ result, routeName, onReplay, onChangeLocation }: ResultsScreenProps) {
  return (
    <div className="enter-screen fixed inset-0 z-40 flex items-center justify-center bg-background/55 p-6">
      <section aria-labelledby="results-title" className="material enter-sheet w-full max-w-md rounded-[28px] p-8 text-center">
        <h2 id="results-title" className="type-title">
          {result.completed ? "Route complete" : "Flight ended"}
        </h2>
        <p className="mt-1 text-sm text-text-secondary">{routeName}</p>

        <p className="type-numeric mt-8 text-7xl font-semibold text-text-primary" data-testid="results-score">
          {result.score}
        </p>
        <p className="type-label mt-1">points</p>

        <dl className="surface-raised mt-8 grid grid-cols-2 divide-x divide-white/[0.07] rounded-2xl py-4">
          <div>
            <dt className="type-label">Checkpoints</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-checkpoints">
              {result.collected} / {result.total}
            </dd>
          </div>
          <div>
            <dt className="type-label">Flight time</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-time">
              {formatDuration(result.elapsedSeconds)}
            </dd>
          </div>
        </dl>
        {result.timeBonus > 0 ? <p className="mt-4 text-sm text-success">Includes a time bonus of {result.timeBonus}.</p> : null}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={onReplay} className="btn btn-primary sm:flex-1">
            Fly again
          </button>
          <button type="button" onClick={onChangeLocation} className="btn btn-secondary sm:flex-1">
            Change location
          </button>
        </div>
      </section>
    </div>
  );
}