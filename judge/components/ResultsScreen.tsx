import { dangersOf, isDetected, resultOf, type JudgeGameState } from "../game/judgeGame";
import { formatTime } from "../game/scoring";
import { WarningIcon } from "./WarningIcon";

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
    <div className="enter-screen fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-background/60 p-6 sm:items-center">
      <section aria-labelledby="results-title" className="material enter-sheet w-full max-w-xl rounded-[28px] p-8">
        <div className="text-center">
          <h2 id="results-title" className="type-title">
            {complete ? "Every danger found" : "Time is up"}
          </h2>
          <p className="mt-1 text-sm text-text-secondary">
            {game.scenario.name} · {game.scenario.setting}
          </p>
          <p className="type-numeric mt-8 text-7xl font-semibold text-text-primary" data-testid="results-score">
            {total}
          </p>
          <p className="type-label mt-1">points</p>
        </div>

        <dl className="surface-raised mt-8 grid grid-cols-3 divide-x divide-white/[0.07] rounded-2xl py-4 text-center">
          <div>
            <dt className="type-label">Found</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-found">
              {points} / {dangers.length}
            </dd>
          </div>
          <div>
            <dt className="type-label">Time bonus</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-bonus">
              {bonus}
            </dd>
          </div>
          <div>
            <dt className="type-label">Time</dt>
            <dd className="type-numeric mt-1 text-2xl text-text-primary" data-testid="results-time">
              {formatTime(game.elapsed)}
            </dd>
          </div>
        </dl>

        <ul className="mt-6 flex flex-col gap-2">
          {dangers.map((d) => {
            const found = isDetected(game, d.id);
            return (
              <li key={d.id} data-testid={`result-${d.id}`} data-found={found} className="surface-raised flex gap-3 rounded-2xl p-4">
                <WarningIcon className={`mt-0.5 h-4 w-4 shrink-0 ${found ? "text-success" : "text-danger"}`} />
                <div>
                  <p className="type-headline text-[0.9375rem]">
                    {d.label} <span className={`ml-1 text-sm font-medium ${found ? "text-success" : "text-danger"}`}>{found ? "Found" : "Missed"}</span>
                  </p>
                  <p className="mt-1 text-sm leading-relaxed text-text-secondary">{d.explanation}</p>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={onPlayAgain} className="btn btn-primary sm:flex-1">
            Play again
          </button>
          <button type="button" onClick={onNextScenario} className="btn btn-secondary sm:flex-1">
            Next scenario
          </button>
        </div>
        <div className="mt-2 text-center">
          <button type="button" onClick={onMenu} className="btn-quiet">
            All scenarios
          </button>
        </div>
      </section>
    </div>
  );
}