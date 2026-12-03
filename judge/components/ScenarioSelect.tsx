import { dangersOf } from "../game/judgeGame";
import { formatTime } from "../game/scoring";
import type { JudgeScenario } from "../src/app/types";

interface ScenarioSelectProps {
  scenarios: JudgeScenario[];
  onSelect: (scenarioId: string) => void;
}

export function ScenarioSelect({ scenarios, onSelect }: ScenarioSelectProps) {
  return (
    <main className="enter-screen fixed inset-0 z-40 overflow-y-auto bg-background px-6 py-16">
      <div className="mx-auto w-full max-w-5xl">
        <h1 className="type-display text-5xl">Choose a scenario</h1>
        <p className="mt-3 text-lg text-text-secondary">You will not be told what to look for. Scan carefully.</p>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {scenarios.map((s, i) => (
            <li key={s.id} className="enter-sheet" style={{ animationDelay: `${i * 60}ms` }}>
              <button type="button" onClick={() => onSelect(s.id)} className="tile flex h-full w-full flex-col">
                <img src={s.backgroundImage} alt="" className="aspect-[16/10] w-full object-cover" />
                <span className="flex flex-1 flex-col p-5">
                  <span className="type-headline text-lg">{s.name}</span>
                  <span className="text-sm text-text-secondary">{s.setting}</span>
                  <span className="mt-2 flex-1 text-sm leading-relaxed text-text-secondary">{s.description}</span>
                  <span className="type-numeric mt-4 text-sm text-text-secondary">
                    {dangersOf(s).length} dangers · {formatTime(s.timeLimit)} · {s.difficulty}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}