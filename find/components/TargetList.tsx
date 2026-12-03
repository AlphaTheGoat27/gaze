import type { FindObject } from "../src/app/types";

interface TargetListProps {
  targets: FindObject[];
  found: string[];
}

function Check() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-5 w-5 shrink-0 text-success" fill="none" stroke="currentColor" strokeWidth="2.5">
      <path d="M4 10.5l4 4 8-9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Left panel, 220 px wide. It sits beside the scene and never covers it. */
export function TargetList({ targets, found }: TargetListProps) {
  return (
    <aside aria-label="Items to find" className="fixed bottom-0 left-0 top-14 z-20 w-[220px] overflow-y-auto border-r border-border bg-surface p-4">
      <h2 className="mb-4 text-xs font-light uppercase tracking-widest text-text-secondary">
        Find these ({found.length}/{targets.length})
      </h2>
      <ol className="flex flex-col gap-3">
        {targets.map((t, i) => {
          const isFound = found.includes(t.id);
          return (
            <li key={t.id} className="flex min-h-8 items-center gap-2 text-sm" data-found={isFound}>
              {isFound ? <Check /> : <span className="w-5 shrink-0 text-center font-mono text-xs text-text-secondary">{i + 1}</span>}
              <span className={isFound ? "text-text-secondary line-through" : "text-text-primary"}>{t.label}</span>
              {isFound ? <span className="sr-only">found</span> : null}
            </li>
          );
        })}
      </ol>
    </aside>
  );
}