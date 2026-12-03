import { useCallback, useEffect, useReducer } from "react";
import { createGame, findGameReducer, type FindGameState } from "../game/findGame";
import type { FindScene } from "../src/app/types";

const TICK_MS = 100;

export interface UseFindGameOptions {
  /** Timer runs only while true. Default true. */
  active?: boolean;
  /** Overrides the scene's time limit in seconds (tests and the E2E page). */
  timeLimit?: number;
}

export interface UseFindGame {
  state: FindGameState;
  /** Report a completed dwell on an object. Unknown ids, found objects and a finished round are ignored. */
  select: (objectId: string) => void;
}

/** Game state machine for one round. Mount it once per round (key it by scene and run). */
export function useFindGame(scene: FindScene, options: UseFindGameOptions = {}): UseFindGame {
  const { active = true, timeLimit } = options;
  const [state, dispatch] = useReducer(findGameReducer, null, () => createGame(scene, timeLimit));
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

  const select = useCallback((objectId: string): void => dispatch({ type: "select", objectId }), []);
  return { state, select };
}