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
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/85 backdrop-blur-sm">
      <section
        aria-labelledby="results-title"
        className="w-full max-w-md animate-[results-slide-up_300ms_ease-out] rounded-2xl border border-border bg-surface p-8 text-center"
      >
        <h2 id="results-title" className="text-sm font-light uppercase tracking-widest text-text-secondary">
          {complete ? "All found" : "Time is up"} · {game.scene.name}
        </h2>
        <p className="mt-6 font-mono text-6xl text-text-primary" data-testid="results-score">
          {game.score}
        </p>
        <p className="text-xs uppercase tracking-widest text-text-secondary">Final score</p>
        <dl className="mt-6 grid grid-cols-3 gap-4 font-mono text-text-primary">
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Found</dt>
            <dd className="text-xl" data-testid="results-found">
              {game.found.length} / {total}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Misses</dt>
            <dd className="text-xl" data-testid="results-incorrect">
              {game.incorrect}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Time</dt>
            <dd className="text-xl" data-testid="results-time">
              {formatTime(taken)}
            </dd>
          </div>
        </dl>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <button type="button" onClick={onPlayAgain} className="min-h-12 rounded-xl bg-accent px-6 text-sm uppercase tracking-widest text-text-primary">
            Play again
          </button>
          <button type="button" onClick={onNextScene} className="min-h-12 rounded-xl border border-border px-6 text-sm uppercase tracking-widest text-text-primary">
            Next scene
          </button>
          <button type="button" onClick={onScenes} className="min-h-12 rounded-xl border border-border px-6 text-sm uppercase tracking-widest text-text-primary">
            Scenes
          </button>
        </div>
      </section>
    </div>
  );
}