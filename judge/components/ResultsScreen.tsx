import { dangersOf, isDetected, resultOf, type JudgeGameState } from "../game/judgeGame";
import { formatTime } from "../game/scoring";

interface ResultsScreenProps {
  game: JudgeGameState;
  onPlayAgain: () => void;
  onNextScenario: () => void;
  onMenu: () => void;
}

/** Score, time, and every danger with its explanation: found ones in green, missed ones revealed in red. */
export function ResultsScreen({ game, onPlayAgain, onNextScenario, onMenu }: ResultsScreenProps) {
  const dangers = dangersOf(game.scenario);
  const { dangers: points, bonus, total } = resultOf(game);
  const complete = game.status === "complete";
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-background/85 p-6 backdrop-blur-sm">
      <section
        aria-labelledby="results-title"
        className="w-full max-w-xl animate-[results-slide-up_300ms_ease-out] rounded-2xl border border-border bg-surface p-8"
      >
        <h2 id="results-title" className="text-center text-sm font-light uppercase tracking-widest text-text-secondary">
          {complete ? "All dangers found" : "Time is up"} · {game.scenario.name}
        </h2>
        <p className="text-center text-xs text-text-secondary">{game.scenario.setting}</p>
        <p className="mt-6 text-center font-mono text-6xl text-text-primary" data-testid="results-score">
          {total}
        </p>
        <p className="text-center text-xs uppercase tracking-widest text-text-secondary">Final score</p>
        <dl className="mt-6 grid grid-cols-3 gap-4 text-center font-mono text-text-primary">
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Found</dt>
            <dd className="text-xl" data-testid="results-found">
              {points} / {dangers.length}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Time bonus</dt>
            <dd className="text-xl" data-testid="results-bonus">
              {bonus}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-widest text-text-secondary">Time</dt>
            <dd className="text-xl" data-testid="results-time">
              {formatTime(game.elapsed)}
            </dd>
          </div>
        </dl>
        <ul className="mt-6 flex flex-col gap-3">
          {dangers.map((d) => {
            const found = isDetected(game, d.id);
            return (
              <li key={d.id} data-testid={`result-${d.id}`} data-found={found} className={`rounded-xl border p-3 ${found ? "border-success/40" : "border-danger/40"}`}>
                <p className={`text-xs uppercase tracking-widest ${found ? "text-success" : "text-danger"}`}>
                  {found ? "Found" : "Missed"} · {d.label}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-text-primary">{d.explanation}</p>
              </li>
            );
          })}
        </ul>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <button type="button" onClick={onPlayAgain} className="min-h-12 rounded-xl bg-accent px-6 text-sm uppercase tracking-widest text-text-primary">
            Play again
          </button>
          <button type="button" onClick={onNextScenario} className="min-h-12 rounded-xl border border-border px-6 text-sm uppercase tracking-widest text-text-primary">
            Next scenario
          </button>
          <button type="button" onClick={onMenu} className="min-h-12 rounded-xl border border-border px-6 text-sm uppercase tracking-widest text-text-primary">
            Main menu
          </button>
        </div>
      </section>
    </div>
  );
}