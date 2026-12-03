import type { JudgeObject, JudgeScenario } from "../src/app/types";
import { finalScore, timeBonus } from "./scoring";

export type JudgeStatus = "playing" | "complete" | "expired";

export interface JudgeDetection {
  objectId: string;
  /** Seconds since the round started. */
  atSeconds: number;
}

export interface JudgeGameState {
  scenario: JudgeScenario;
  timeLimit: number;
  elapsed: number;
  status: JudgeStatus;
  /** Detected danger ids in the order they were found. */
  detected: JudgeDetection[];
  /** One point per detected danger. */
  score: number;
  /** The latest detection, for the label, flash and explanation panel. Increases seq so repeats restart animations. */
  latest: { objectId: string; seq: number } | null;
}

export type JudgeGameAction = { type: "detect"; objectId: string } | { type: "tick"; dtSeconds: number };

export function createGame(scenario: JudgeScenario, timeLimit: number = scenario.timeLimit): JudgeGameState {
  return { scenario, timeLimit, elapsed: 0, status: "playing", detected: [], score: 0, latest: null };
}

export function dangersOf(scenario: JudgeScenario): JudgeObject[] {
  return scenario.objects.filter((o) => o.isDanger);
}

export function isDetected(state: JudgeGameState, objectId: string): boolean {
  return state.detected.some((d) => d.objectId === objectId);
}

export function timeRemaining(state: JudgeGameState): number {
  return Math.max(0, state.timeLimit - state.elapsed);
}

/** Spec score breakdown for the results screen. */
export function resultOf(state: JudgeGameState): { dangers: number; bonus: number; total: number } {
  const dangers = state.score;
  // A round that ran out of time earns no time bonus.
  const bonus = state.status === "complete" ? timeBonus(state.timeLimit, state.elapsed) : 0;
  return { dangers, bonus, total: state.status === "complete" ? finalScore(dangers, state.timeLimit, state.elapsed) : dangers };
}

export function judgeGameReducer(state: JudgeGameState, action: JudgeGameAction): JudgeGameState {
  if (state.status !== "playing") return state;

  if (action.type === "tick") {
    if (action.dtSeconds <= 0) return state;
    const elapsed = Math.min(state.timeLimit, state.elapsed + action.dtSeconds);
    return elapsed >= state.timeLimit ? { ...state, elapsed, status: "expired" } : { ...state, elapsed };
  }

  const object = state.scenario.objects.find((o) => o.id === action.objectId);
  // Safe objects never score, and each danger scores exactly once.
  if (!object || !object.isDanger || isDetected(state, object.id)) return state;

  const detected = [...state.detected, { objectId: object.id, atSeconds: state.elapsed }];
  const all = detected.length === dangersOf(state.scenario).length;
  return {
    ...state,
    detected,
    score: state.score + 1,
    status: all ? "complete" : "playing",
    latest: { objectId: object.id, seq: (state.latest?.seq ?? 0) + 1 },
  };
}