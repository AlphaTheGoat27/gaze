import { targetsOf, type FindGameState } from "../game/findGame";
import { formatTime } from "../game/scoring";

interface ResultsScreenProps {
  game: FindGameState;
  onPlayAgain: () => void;
  onNextScene: () => void;
  onScenes: () => void;
}

export function ResultsScreen({ game, onPlayAgain, onNextScene, onScenes }: ResultsScreenProps) {
  const total = targetsOf(game.scene).length;
  const taken = game.timeLimit - game.timeRemaining;
  const complete = game.found.length === total;
  return (
    <div className="enter-screen fixed inset-0 z-40 flex items-center justify-center bg-background/60 p-6">
      <section aria-labelledby="results-title" className="material enter-sheet w-full max-w-md rounded-[28px] p-8 text-center">
        <h2 id="results-title" className="type-title">
          {complete ? "Everything found" : "Time is up"}
        </h2>
        <p className="mt-1 text-sm text-text-secondary">{game.scene.name}</p>

        <p className="type-numeric mt-8 text-7xl font-semibold text-text-primary" data-testid="results-score">
          {game.score}
        </p>
        <p className="type-label mt-1">points</p>

        <dl className="surface-raised mt-8 grid grid-cols-3 divide-x divide-white/[0.07] rounded-2xl py-4">
          <div>
            <dt className="type-label">Found</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-found">
              {game.found.length} / {total}
            </dd>
          </div>
          <div>
            <dt className="type-label">Misses</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-incorrect">
              {game.incorrect}
            </dd>
          </div>
          <div>
            <dt className="type-label">Time</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-time">
              {formatTime(taken)}
            </dd>
          </div>
        </dl>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={onPlayAgain} className="btn btn-primary sm:flex-1">
            Play again
          </button>
          <button type="button" onClick={onNextScene} className="btn btn-secondary sm:flex-1">
            Next scene
          </button>
        </div>
        <button type="button" onClick={onScenes} className="btn-quiet mt-2">
          All scenes
        </button>
      </section>
    </div>
  );
}