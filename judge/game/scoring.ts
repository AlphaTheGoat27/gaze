import { BONUS_SECONDS_PER_POINT } from "./judge-config";

/** Spec: timeBonus = max(0, floor((timeLimit - elapsedSeconds) / 5)). */
export function timeBonus(timeLimit: number, elapsedSeconds: number): number {
  return Math.max(0, Math.floor((timeLimit - elapsedSeconds) / BONUS_SECONDS_PER_POINT));
}

/** Spec: finalScore = dangersDetected + timeBonus. */
export function finalScore(dangersDetected: number, timeLimit: number, elapsedSeconds: number): number {
  return dangersDetected + timeBonus(timeLimit, elapsedSeconds);
}

/** Formats seconds as m:ss. Rounds up so the display never shows 0:00 while time remains. */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}