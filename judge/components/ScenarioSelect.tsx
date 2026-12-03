import { dangersOf } from "../game/judgeGame";
import { formatTime } from "../game/scoring";
import type { JudgeScenario } from "../src/app/types";

interface ScenarioSelectProps {
  scenarios: JudgeScenario[];
  onSelect: (scenarioId: string) => void;
}

export function ScenarioSelect({ scenarios, onSelect }: ScenarioSelectProps) {
  return (
    <main className="fixed inset-0 z-40 flex animate-[page-fade-in_200ms_ease-out] flex-col items-center justify-center overflow-y-auto bg-background p-6">
      <h1 className="text-2xl font-light uppercase tracking-widest text-text-primary">Choose a scenario</h1>
      <ul className="mt-8 flex w-full max-w-4xl flex-col gap-4 sm:flex-row">
        {scenarios.map((s) => (
          <li key={s.id} className="flex-1">
            <button
              type="button"
              onClick={() => onSelect(s.id)}
              className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-border bg-surface text-left hover:border-accent focus-visible:border-accent"
            >
              <img src={s.backgroundImage} alt="" className="h-40 w-full object-cover" />
              <span className="p-4">
                <span className="block text-sm uppercase tracking-widest text-text-primary">{s.name}</span>
                <span className="mt-1 block text-xs leading-relaxed text-text-secondary">{s.description}</span>
                <span className="mt-3 block font-mono text-xs text-text-secondary">
                  {dangersOf(s).length} dangers · {formatTime(s.timeLimit)} · {s.difficulty}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}