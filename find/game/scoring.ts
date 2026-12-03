/** Points for one found object: 100 x (1 + timeRemaining / timeLimit), rounded to a whole number. */
export function objectScore(timeRemaining: number, timeLimit: number): number {
  if (timeLimit <= 0) return 100;
  const ratio = Math.min(1, Math.max(0, timeRemaining / timeLimit));
  return Math.round(100 * (1 + ratio));
}

/** Formats seconds as m:ss. Rounds up so the display never shows 0:00 while time remains. */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}