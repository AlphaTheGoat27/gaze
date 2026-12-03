export const POINTS_PER_CHECKPOINT = 100;
export const TIME_BONUS_PER_SECOND = 2;

/** score = collected * 100 + max(0, (timeLimit - elapsed) * 2) */
export function timeBonus(elapsedSeconds: number, timeLimitSeconds: number): number {
  return Math.max(0, Math.round((timeLimitSeconds - elapsedSeconds) * TIME_BONUS_PER_SECOND));
}

/** Points shown while flying: checkpoints only. The time bonus is added when the route ends. */
export function runningScore(collected: number): number {
  return collected * POINTS_PER_CHECKPOINT;
}

export interface FlightResult {
  collected: number;
  total: number;
  elapsedSeconds: number;
  timeBonus: number;
  score: number;
  completed: boolean;
}

export function computeResult(
  collected: number,
  total: number,
  elapsedSeconds: number,
  timeLimitSeconds: number,
): FlightResult {
  const completed = total > 0 && collected >= total;
  // The bonus rewards finishing the route; a partial run gets checkpoint points only.
  const bonus = completed ? timeBonus(elapsedSeconds, timeLimitSeconds) : 0;
  return {
    collected,
    total,
    elapsedSeconds,
    timeBonus: bonus,
    score: runningScore(collected) + bonus,
    completed,
  };
}

export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

/** "46.56°N 8.30°E" style label for a drop location. */
export function formatCoordinates(longitude: number, latitude: number): string {
  const ns = latitude >= 0 ? "N" : "S";
  const ew = longitude >= 0 ? "E" : "W";
  return `${Math.abs(latitude).toFixed(2)}°${ns} ${Math.abs(longitude).toFixed(2)}°${ew}`;
}