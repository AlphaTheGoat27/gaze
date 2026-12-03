import type { JudgeObject } from "../src/app/types";
import { WarningIcon } from "./WarningIcon";

interface DangerLogProps {
  dangers: JudgeObject[];
}

/** Bottom-left list of identified dangers. Items fade in as they are found. */
export function DangerLog({ dangers }: DangerLogProps) {
  if (dangers.length === 0) return null;
  return (
    <aside aria-label="Identified dangers" className="material-thin fixed bottom-6 left-6 z-20 w-72 rounded-2xl p-4">
      <h2 className="type-label mb-2">Identified dangers</h2>
      <ol className="flex flex-col gap-2">
        {dangers.map((d) => (
          <li key={d.id} className="enter-sheet flex items-start gap-2 text-sm text-text-primary" data-testid="danger-log-item">
            <WarningIcon className="mt-0.5 h-4 w-4 shrink-0 text-danger" />
            <span>{d.label}</span>
          </li>
        ))}
      </ol>
    </aside>
  );
}