"use client";

import { useEffect, useRef } from "react";
import { useGaze } from "@gaze/core";
import { EXPIRED_DELAY_MS, WON_DELAY_MS } from "../game/find-config";
import type { FindGameState } from "../game/findGame";
import { useDwellRegions } from "../hooks/useDwellRegions";
import { useFindGame } from "../hooks/useFindGame";
import { useSceneRect } from "../hooks/useSceneRect";
import type { FindScene } from "../src/app/types";
import { DwellCursor } from "./DwellCursor";
import { SceneCanvas } from "./SceneCanvas";
import { TargetList } from "./TargetList";
import { Timer } from "./Timer";

interface PlayScreenProps {
  scene: FindScene;
  /** Overrides the scene time limit in seconds (E2E page). */
  timeLimit?: number;
  onFinish: (game: FindGameState) => void;
  onExposeState?: (game: FindGameState) => void;
}

/** One round. Mounted fresh for every run, so game state starts clean. */
export function PlayScreen({ scene, timeLimit, onFinish, onExposeState }: PlayScreenProps) {
  const layout = useSceneRect(scene);
  const { state, select } = useFindGame(scene, { timeLimit });
  const playing = state.status === "playing";
  const { progress, activeRegionId } = useDwellRegions(scene, layout?.rect ?? null, playing, select);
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
    const id = setTimeout(() => finish.current(state), state.status === "expired" ? EXPIRED_DELAY_MS : WON_DELAY_MS);
    return () => clearTimeout(id);
  }, [state]);

  const targets = scene.objects.filter((o) => o.isTarget);
  const wrongCount = state.incorrect;

  return (
    <div className="fixed inset-0 cursor-none overflow-hidden bg-background">
      {layout ? (
        <SceneCanvas scene={scene} rect={layout.rect} found={state.found} activeRegionId={activeRegionId} feedback={state.feedback} />
      ) : null}

      <header className="fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between border-b border-border bg-surface px-6">
        <p className="text-xs uppercase tracking-widest text-text-secondary">{scene.name}</p>
        <Timer seconds={state.timeRemaining} />
        <p className="font-mono text-lg text-text-primary" data-testid="score">
          {state.score}
        </p>
      </header>
      <TargetList targets={targets} found={state.found} />

      {playing && !gaze ? (
        <p role="status" className="pointer-events-none fixed inset-x-0 top-20 z-20 mx-auto w-fit rounded-full bg-surface/80 px-5 py-2 text-xs uppercase tracking-widest text-warning backdrop-blur">
          Tracking lost. Your progress is paused.
        </p>
      ) : null}

      {state.status === "expired" ? (
        <p role="alert" className="fixed inset-0 z-30 flex items-center justify-center bg-background/60 text-3xl font-light uppercase tracking-widest text-text-primary">
          Time is up
        </p>
      ) : null}

      <DwellCursor progress={activeRegionId ? (progress[activeRegionId] ?? 0) : 0} overObject={activeRegionId !== null} shakeKey={wrongCount} />
    </div>
  );
}