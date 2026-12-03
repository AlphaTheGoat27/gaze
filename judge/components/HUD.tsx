import { formatTime } from "../game/scoring";

interface HUDProps {
  scenarioName: string;
  found: number;
  total: number;
  secondsLeft: number;
}

/** Top bar: scenario name (left), dangers found (centre), countdown (right). No target list before detection. */
export function HUD({ scenarioName, found, total, secondsLeft }: HUDProps) {
  const low = secondsLeft <= 10;
  return (
    <header className="fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-surface px-6">
      <p className="text-xs uppercase tracking-widest text-text-secondary">{scenarioName}</p>
      <p className="font-mono text-lg text-text-primary" data-testid="found-count" aria-label="Dangers found">
        {found} / {total}
      </p>
      <p role="timer" aria-label="Time left" data-testid="timer" className={`font-mono text-2xl ${low ? "text-warning" : "text-text-primary"}`}>
        {formatTime(secondsLeft)}
      </p>
    </header>
  );
}