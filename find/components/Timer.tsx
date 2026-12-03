import { formatTime } from "../game/scoring";

interface TimerProps {
  seconds: number;
}

export function Timer({ seconds }: TimerProps) {
  const low = seconds <= 10;
  return (
    <p role="timer" aria-label="Time left" data-testid="timer" className={`type-numeric text-2xl font-medium ${low ? "text-warning" : "text-text-primary"}`}>
      {formatTime(seconds)}
    </p>
  );
}