"use client";

import { useEffect, useRef, useState } from "react";
import { useGaze } from "@gaze/core";
import { END_DELAY_MS, EXPLANATION_MS } from "../game/judge-config";
import { dangersOf, timeRemaining, type JudgeGameState } from "../game/judgeGame";
import { useDangerRegions } from "../hooks/useDangerRegions";
import { useJudgeGame } from "../hooks/useJudgeGame";
import { useSceneRect } from "../hooks/useSceneRect";
import type { JudgeObject, JudgeScenario } from "../src/app/types";
import { DangerLog } from "./DangerLog";
import { ExplanationPanel } from "./ExplanationPanel";
import { GazeCursor } from "./GazeCursor";
import { HUD } from "./HUD";
import { SceneCanvas } from "./SceneCanvas";

interface PlayScreenProps {
  scenario: JudgeScenario;
  /** Overrides the scenario time limit in seconds (E2E page). */
  timeLimit?: number;
  onFinish: (game: JudgeGameState) => void;
  onExposeState?: (game: JudgeGameState) => void;
}

/** One round. Mounted fresh for every run, so game state starts clean. */
export function PlayScreen({ scenario, timeLimit, onFinish, onExposeState }: PlayScreenProps) {
  const rect = useSceneRect(scenario);
  const { state, detect } = useJudgeGame(scenario, { timeLimit });
  const playing = state.status === "playing";
  const detectedIds = state.detected.map((d) => d.objectId);
  const { progress, activeRegionId } = useDangerRegions(scenario, rect, playing, detectedIds, detect);
  const { gaze } = useGaze();

  const finish = useRef(onFinish);
  const expose = useRef(onExposeState);
  useEffect(() => {
    finish.current = onFinish;
    expose.current = onExposeState;
  }, [onFinish, onExposeState]);

  useEffect(() => {
    expose.current?.(state);
  }, [state]);

  useEffect(() => {
    if (state.status === "playing") return;
    const id = setTimeout(() => finish.current(state), END_DELAY_MS);
    return () => clearTimeout(id);
  }, [state]);

  // The explanation for the newest detection stays for 3 s.
  const [explained, setExplained] = useState<JudgeObject | null>(null);
  const latestId = state.latest?.objectId ?? null;
  const latestSeq = state.latest?.seq ?? 0;
  useEffect(() => {
    if (!latestId) return;
    setExplained(scenario.objects.find((o) => o.id === latestId) ?? null);
    const id = setTimeout(() => setExplained(null), EXPLANATION_MS);
    return () => clearTimeout(id);
  }, [latestId, latestSeq, scenario]);

  const dangers = dangersOf(scenario);
  const found = detectedIds.map((id) => scenario.objects.find((o) => o.id === id)).filter((o): o is JudgeObject => o !== undefined);

  return (
    <div className="fixed inset-0 cursor-none overflow-hidden bg-background">
      {rect ? <SceneCanvas scenario={scenario} rect={rect} detected={detectedIds} flashId={latestId} flashSeq={latestSeq} /> : null}
      <HUD scenarioName={scenario.name} found={state.score} total={dangers.length} secondsLeft={timeRemaining(state)} />
      <DangerLog dangers={found} />
      <ExplanationPanel danger={explained} />

      {playing && !gaze ? (
        <p role="status" className="pointer-events-none fixed inset-x-0 top-20 z-20 mx-auto w-fit rounded-full bg-surface/80 px-5 py-2 text-xs uppercase tracking-widest text-warning backdrop-blur">
          Tracking lost. Look back at the screen.
        </p>
      ) : null}

      {state.status === "expired" ? (
        <p role="alert" className="fixed inset-0 z-30 flex items-center justify-center bg-background/60 text-3xl font-light uppercase tracking-widest text-text-primary">
          Time is up
        </p>
      ) : null}

      <GazeCursor progress={activeRegionId ? (progress[activeRegionId] ?? 0) : 0} />
    </div>
  );
}