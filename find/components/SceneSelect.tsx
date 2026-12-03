import { targetsOf } from "../game/findGame";
import { formatTime } from "../game/scoring";
import type { FindScene } from "../src/app/types";

interface SceneSelectProps {
  scenes: FindScene[];
  onSelect: (sceneId: string) => void;
}

export function SceneSelect({ scenes, onSelect }: SceneSelectProps) {
  return (
    <main className="enter-screen fixed inset-0 z-40 overflow-y-auto bg-background px-6 py-16">
      <div className="mx-auto w-full max-w-5xl">
        <h1 className="type-display text-5xl">Choose a scene</h1>
        <p className="mt-3 text-lg text-text-secondary">Each scene hides a list of objects. Find them all before the timer runs out.</p>
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {scenes.map((scene, i) => (
            <li key={scene.id} className="enter-sheet" style={{ animationDelay: `${i * 60}ms` }}>
              <button type="button" onClick={() => onSelect(scene.id)} className="tile flex h-full w-full flex-col">
                <img src={scene.backgroundImage} alt="" className="aspect-[16/10] w-full object-cover" />
                <span className="flex flex-1 flex-col p-5">
                  <span className="type-headline text-lg">{scene.name}</span>
                  <span className="mt-1 flex-1 text-sm leading-relaxed text-text-secondary">{scene.description}</span>
                  <span className="type-numeric mt-4 text-sm text-text-secondary">
                    {targetsOf(scene).length} items · {formatTime(scene.timeLimit)} · {scene.difficulty}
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