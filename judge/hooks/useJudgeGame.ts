import { useCallback, useEffect, useReducer } from "react";
import { createGame, judgeGameReducer, type JudgeGameState } from "../game/judgeGame";
import type { JudgeScenario } from "../src/app/types";

const TICK_MS = 100;

export interface UseJudgeGameOptions {
  /** Timer runs only while true. Default true. */
  active?: boolean;
  /** Overrides the scenario's time limit in seconds (tests and the E2E page). */
  timeLimit?: number;
}

export interface UseJudgeGame {
  state: JudgeGameState;
  /** Report a completed 800 ms dwell. Safe objects, repeats and a finished round are ignored. */
  detect: (objectId: string) => void;
}

/** Game state machine for one round. Mount it once per round (key it by scenario and run). */
export function useJudgeGame(scenario: JudgeScenario, options: UseJudgeGameOptions = {}): UseJudgeGame {
  const { active = true, timeLimit } = options;
  const [state, dispatch] = useReducer(judgeGameReducer, null, () => createGame(scenario, timeLimit));
  const playing = state.status === "playing";

  useEffect(() => {
    if (!active || !playing) return;
    let last = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      dispatch({ type: "tick", dtSeconds: (now - last) / 1000 });
      last = now;
    }, TICK_MS);
    return () => clearInterval(id);
  }, [active, playing]);

  const detect = useCallback((objectId: string): void => dispatch({ type: "detect", objectId }), []);
  return { state, detect };
}