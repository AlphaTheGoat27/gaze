"use client";

import { useCallback, useState } from "react";
import { scenes } from "../scenes";
import type { FindGameState } from "../game/findGame";
import { PlayScreen } from "./PlayScreen";
import { ResultsScreen } from "./ResultsScreen";
import { SceneSelect } from "./SceneSelect";
import { StartScreen } from "./StartScreen";

type Phase = "start" | "select" | "playing" | "results";

export interface FindAppProps {
  /** Skip start and scene selection and begin this scene at once (Playwright flow with MockGazeProvider). */
  autoStartSceneId?: string;
  /** Overrides the time limit in seconds (E2E only). */
  timeLimit?: number;
  /** Publishes game state to window.__findDebug. Test pages only. */
  exposeDebug?: boolean;
}

declare global {
  interface Window {
    __findDebug?: { getState: () => FindGameState | null };
  }
}

export function FindApp({ autoStartSceneId, timeLimit, exposeDebug = false }: FindAppProps) {
  const initial = autoStartSceneId ? scenes.find((s) => s.id === autoStartSceneId) : undefined;
  const [phase, setPhase] = useState<Phase>(initial ? "playing" : "start");
  const [sceneIndex, setSceneIndex] = useState(initial ? scenes.indexOf(initial) : 0);
  const [runId, setRunId] = useState(0);
  const [result, setResult] = useState<FindGameState | null>(null);

  const scene = scenes[sceneIndex] ?? scenes[0];

  const play = useCallback((index: number): void => {
    setSceneIndex(index);
    setResult(null);
    setRunId((n) => n + 1);
    setPhase("playing");
  }, []);

  const onFinish = useCallback((game: FindGameState): void => {
    setResult(game);
    setPhase("results");
  }, []);

  const onExposeState = useCallback(
    (game: FindGameState): void => {
      if (exposeDebug) window.__findDebug = { getState: () => game };
    },
    [exposeDebug],
  );

  if (!scene) return null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-background text-text-primary">
      {phase === "start" ? <StartScreen onReady={() => setPhase("select")} /> : null}
      {phase === "select" ? <SceneSelect scenes={scenes} onSelect={(id) => play(Math.max(0, scenes.findIndex((s) => s.id === id)))} /> : null}
      {phase === "playing" || phase === "results" ? (
        <PlayScreen key={`${scene.id}:${runId}`} scene={scene} timeLimit={timeLimit} onFinish={onFinish} onExposeState={onExposeState} />
      ) : null}
      {phase === "results" && result ? (
        <ResultsScreen
          game={result}
          onPlayAgain={() => play(sceneIndex)}
          onNextScene={() => play((sceneIndex + 1) % scenes.length)}
          onScenes={() => setPhase("select")}
        />
      ) : null}
    </div>
  );
}