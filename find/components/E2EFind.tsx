"use client";

import dynamic from "next/dynamic";
import { MockGazeProvider, type MockGazeScript } from "@gaze/core/test-utils";
import { FIND_GAZE_CONFIG } from "../game/find-config";
import { regionCentreInViewport, stageRect, fitContain } from "../game/regions";
import { getScene } from "../scenes";

const FindApp = dynamic(() => import("./FindApp").then((m) => m.FindApp), { ssr: false });

const STEP_MS = 100;
/** Playwright runs this page at 1280 x 800. */
const VIEWPORT = { width: 1280, height: 800 };

function hold(x: number, y: number, from: number, ms: number): MockGazeScript[] {
  return Array.from({ length: Math.round(ms / STEP_MS) }, (_, i) => ({ x, y, timestamp: from + i * STEP_MS }));
}

/**
 * Scripts:
 * - all: dwell 1000 ms on every target in turn.
 * - wrong: dwell on one distractor, then on nothing.
 * - leave: look at one target for 300 ms, then away, then back for 1000 ms.
 * - idle: look at the top bar for the whole run (timer expiry).
 */
export function scriptFor(scenario: string, sceneId: string): MockGazeScript[] {
  const scene = getScene(sceneId) ?? getScene("beach");
  if (!scene) return [];
  const rect = fitContain(stageRect(VIEWPORT.width, VIEWPORT.height), scene.backgroundSize.width, scene.backgroundSize.height);
  const centre = (id: string): { x: number; y: number } => {
    const o = scene.objects.find((obj) => obj.id === id);
    return o ? regionCentreInViewport(o.region, rect, VIEWPORT.width, VIEWPORT.height) : { x: 0.5, y: 0.02 };
  };
  const targets = scene.objects.filter((o) => o.isTarget);
  const distractor = scene.objects.find((o) => !o.isTarget);
  const away = { x: 0.5, y: 0.02 };

  if (scenario === "idle") return hold(away.x, away.y, 0, 30_000);
  if (scenario === "wrong" && distractor) return [...hold(centre(distractor.id).x, centre(distractor.id).y, 0, 1200), ...hold(away.x, away.y, 1200, 20_000)];
  if (scenario === "leave" && targets[0]) {
    const c = centre(targets[0].id);
    return [...hold(c.x, c.y, 0, 300), ...hold(away.x, away.y, 300, 600), ...hold(c.x, c.y, 900, 1200), ...hold(away.x, away.y, 2100, 20_000)];
  }
  let t = 0;
  const out: MockGazeScript[] = [];
  for (const target of targets) {
    const c = centre(target.id);
    // a short look away between targets so each dwell starts clean
    out.push(...hold(away.x, away.y, t, 300));
    t += 300;
    out.push(...hold(c.x, c.y, t, 1000));
    t += 1000;
  }
  out.push(...hold(away.x, away.y, t, 20_000));
  return out;
}

interface E2EFindProps {
  scenario: string;
  sceneId: string;
  timeLimit?: number;
}

export function E2EFind({ scenario, sceneId, timeLimit }: E2EFindProps) {
  return (
    <MockGazeProvider script={scriptFor(scenario, sceneId)} intervalMs={STEP_MS} config={FIND_GAZE_CONFIG}>
      <FindApp autoStartSceneId={sceneId} timeLimit={timeLimit} exposeDebug />
    </MockGazeProvider>
  );
}