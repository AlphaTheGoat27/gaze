import type { JudgeObject } from "../src/app/types";

interface ExplanationPanelProps {
  danger: JudgeObject | null;
}

/** Bottom panel with why the danger matters. The play screen shows it for 3 s after a detection. */
export function ExplanationPanel({ danger }: ExplanationPanelProps) {
  if (!danger) return null;
  return (
    <div
      role="status"
      data-testid="explanation"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-20 mx-auto w-full max-w-xl animate-[page-fade-in_200ms_ease-out] rounded-xl border border-success/40 bg-surface/95 px-6 py-4 text-center backdrop-blur"
    >
      <p className="text-xs uppercase tracking-widest text-success">Danger: {danger.label}</p>
      <p className="mt-1 text-sm leading-relaxed text-text-primary">{danger.explanation}</p>
    </div>
  );
}