import { targetsOf } from "../game/findGame";
import { formatTime } from "../game/scoring";
import type { FindScene } from "../src/app/types";

interface SceneSelectProps {
  scenes: FindScene[];
  onSelect: (sceneId: string) => void;
}

export function SceneSelect({ scenes, onSelect }: SceneSelectProps) {
  return (
    <main className="fixed inset-0 z-40 flex animate-[page-fade-in_200ms_ease-out] flex-col items-center justify-center overflow-y-auto bg-background p-6">
      <h1 className="text-2xl font-light uppercase tracking-widest text-text-primary">Choose a scene</h1>
      <ul className="mt-8 flex w-full max-w-4xl flex-col gap-4 sm:flex-row">
        {scenes.map((scene) => (
          <li key={scene.id} className="flex-1">
            <button
              type="button"
              onClick={() => onSelect(scene.id)}
              className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-border bg-surface text-left hover:border-accent focus-visible:border-accent"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={scene.backgroundImage} alt="" className="h-40 w-full object-cover" />
              <span className="p-4">
                <span className="block text-sm uppercase tracking-widest text-text-primary">{scene.name}</span>
                <span className="mt-1 block text-xs leading-relaxed text-text-secondary">{scene.description}</span>
                <span className="mt-3 block font-mono text-xs text-text-secondary">
                  {targetsOf(scene).length} items · {formatTime(scene.timeLimit)} · {scene.difficulty}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </main>
  );
}