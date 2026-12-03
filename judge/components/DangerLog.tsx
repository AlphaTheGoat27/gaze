import type { JudgeObject } from "../src/app/types";

interface DangerLogProps {
  dangers: JudgeObject[];
}

/** Bottom-left list of identified dangers. Items fade in as they are found. */
export function DangerLog({ dangers }: DangerLogProps) {
  if (dangers.length === 0) return null;
  return (
    <aside aria-label="Identified dangers" className="fixed bottom-6 left-6 z-20 w-64 rounded-xl border border-border bg-surface/90 p-4 backdrop-blur">
      <h2 className="mb-2 text-xs font-light uppercase tracking-widest text-text-secondary">Identified dangers</h2>
      <ol className="flex flex-col gap-2">
        {dangers.map((d) => (
          <li key={d.id} className="animate-[page-fade-in_200ms_ease-out] text-sm text-text-primary" data-testid="danger-log-item">
            <span className="text-danger">?</span> {d.label}
          </li>
        ))}
      </ol>
    </aside>
  );
}