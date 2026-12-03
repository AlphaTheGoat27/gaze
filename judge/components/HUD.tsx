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
    <header className="material-thin fixed inset-x-0 top-0 z-20 grid h-14 grid-cols-3 items-center px-6">
      <p className="type-headline truncate">{scenarioName}</p>
      <p className="type-numeric text-center text-lg font-medium text-text-primary" data-testid="found-count" aria-label="Dangers found">
        {found} / {total}
      </p>
      <p role="timer" aria-label="Time left" data-testid="timer" className={`type-numeric text-right text-2xl font-medium ${low ? "text-warning" : "text-text-primary"}`}>
        {formatTime(secondsLeft)}
      </p>
    </header>
  );
}