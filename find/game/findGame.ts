import type { FindScene } from "../src/app/types";
import { objectScore } from "./scoring";

export type FindStatus = "playing" | "won" | "expired";

export interface FindFeedback {
  kind: "found" | "wrong";
  objectId: string;
  /** Increases with every feedback, so the UI can restart an animation for a repeat of the same kind. */
  seq: number;
}

export interface FindGameState {
  scene: FindScene;
  timeLimit: number;
  timeRemaining: number;
  status: FindStatus;
  /** Target ids in the order they were found. */
  found: string[];
  incorrect: number;
  score: number;
  feedback: FindFeedback | null;
}

export type FindGameAction = { type: "select"; objectId: string } | { type: "tick"; dtSeconds: number };

export function createGame(scene: FindScene, timeLimit: number = scene.timeLimit): FindGameState {
  return {
    scene,
    timeLimit,
    timeRemaining: timeLimit,
    status: "playing",
    found: [],
    incorrect: 0,
    score: 0,
    feedback: null,
  };
}

export function targetsOf(scene: FindScene): string[] {
  return scene.objects.filter((o) => o.isTarget).map((o) => o.id);
}

export function findGameReducer(state: FindGameState, action: FindGameAction): FindGameState {
  if (state.status !== "playing") return state;

  if (action.type === "tick") {
    if (action.dtSeconds <= 0) return state;
    const timeRemaining = Math.max(0, state.timeRemaining - action.dtSeconds);
    return timeRemaining === 0 ? { ...state, timeRemaining, status: "expired" } : { ...state, timeRemaining };
  }

  const object = state.scene.objects.find((o) => o.id === action.objectId);
  if (!object) return state;
  // Each object can be collected once, and a found object never counts as a mistake.
  if (state.found.includes(object.id)) return state;
  const seq = (state.feedback?.seq ?? 0) + 1;

  if (!object.isTarget) {
    return { ...state, incorrect: state.incorrect + 1, feedback: { kind: "wrong", objectId: object.id, seq } };
  }

  const found = [...state.found, object.id];
  const score = state.score + objectScore(state.timeRemaining, state.timeLimit);
  const allFound = found.length === targetsOf(state.scene).length;
  return { ...state, found, score, status: allFound ? "won" : "playing", feedback: { kind: "found", objectId: object.id, seq } };
}