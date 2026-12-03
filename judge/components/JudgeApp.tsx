"use client";

import { useCallback, useState } from "react";
import { scenarios } from "../scenarios";
import type { JudgeGameState } from "../game/judgeGame";
import { PlayScreen } from "./PlayScreen";
import { ResultsScreen } from "./ResultsScreen";
import { ScenarioSelect } from "./ScenarioSelect";
import { StartScreen } from "./StartScreen";

type Phase = "start" | "select" | "playing" | "results";

export interface JudgeAppProps {
  /** Skip start and selection and begin this scenario at once (Playwright flow with MockGazeProvider). */
  autoStartScenarioId?: string;
  /** Overrides the time limit in seconds (E2E only). */
  timeLimit?: number;
  /** Publishes game state to window.__judgeDebug. Test pages only. */
  exposeDebug?: boolean;
}

declare global {
  interface Window {
    __judgeDebug?: { getState: () => JudgeGameState | null };
  }
}

export function JudgeApp({ autoStartScenarioId, timeLimit, exposeDebug = false }: JudgeAppProps) {
  const initial = autoStartScenarioId ? scenarios.find((s) => s.id === autoStartScenarioId) : undefined;
  const [phase, setPhase] = useState<Phase>(initial ? "playing" : "start");
  const [index, setIndex] = useState(initial ? scenarios.indexOf(initial) : 0);
  const [runId, setRunId] = useState(0);
  const [result, setResult] = useState<JudgeGameState | null>(null);

  const scenario = scenarios[index] ?? scenarios[0];

  const play = useCallback((i: number): void => {
    setIndex(i);
    setResult(null);
    setRunId((n) => n + 1);
    setPhase("playing");
  }, []);

  const onFinish = useCallback((game: JudgeGameState): void => {
    setResult(game);
    setPhase("results");
  }, []);

  const onExposeState = useCallback(
    (game: JudgeGameState): void => {
      if (exposeDebug) window.__judgeDebug = { getState: () => game };
    },
    [exposeDebug],
  );

  if (!scenario) return null;

  return (
    <div className="fixed inset-0 overflow-hidden bg-background text-text-primary">
      {phase === "start" ? <StartScreen onReady={() => setPhase("select")} /> : null}
      {phase === "select" ? <ScenarioSelect scenarios={scenarios} onSelect={(id) => play(Math.max(0, scenarios.findIndex((s) => s.id === id)))} /> : null}
      {phase === "playing" || phase === "results" ? (
        <PlayScreen key={`${scenario.id}:${runId}`} scenario={scenario} timeLimit={timeLimit} onFinish={onFinish} onExposeState={onExposeState} />
      ) : null}
      {phase === "results" && result ? (
        <ResultsScreen
          game={result}
          onPlayAgain={() => play(index)}
          onNextScenario={() => play((index + 1) % scenarios.length)}
          onMenu={() => setPhase("select")}
        />
      ) : null}
    </div>
  );
}