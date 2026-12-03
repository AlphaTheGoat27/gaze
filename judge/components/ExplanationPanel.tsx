import type { JudgeObject } from "../src/app/types";
import { WarningIcon } from "./WarningIcon";

interface ExplanationPanelProps {
  danger: JudgeObject | null;
}

/** Bottom panel with why the danger matters. The play screen shows it for 3 s after a detection. */
export function ExplanationPanel({ danger }: ExplanationPanelProps) {
  if (!danger) return null;
  return (
    <div role="status" data-testid="explanation" className="material enter-sheet pointer-events-none fixed inset-x-0 bottom-6 z-20 mx-auto w-[min(36rem,calc(100%-24rem))] rounded-2xl px-6 py-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-success">
        <WarningIcon className="h-4 w-4" />
        {danger.label}
      </p>
      <p className="mt-1 text-[0.9375rem] leading-relaxed text-text-primary/90">{danger.explanation}</p>
    </div>
  );
}