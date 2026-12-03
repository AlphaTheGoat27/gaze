"use client";

import dynamic from "next/dynamic";
import { MockGazeProvider, type MockGazeScript } from "@gaze/core/test-utils";
import { JUDGE_GAZE_CONFIG } from "../game/judge-config";
import { fitContain, regionCentreInViewport, stageRect } from "../game/regions";
import { getScenario } from "../scenarios";

const JudgeApp = dynamic(() => import("./JudgeApp").then((m) => m.JudgeApp), { ssr: false });

const STEP_MS = 100;
/** Playwright runs this page at 1280 x 800. */
const VIEWPORT = { width: 1280, height: 800 };

function hold(x: number, y: number, from: number, ms: number): MockGazeScript[] {
  return Array.from({ length: Math.round(ms / STEP_MS) }, (_, i) => ({ x, y, timestamp: from + i * STEP_MS }));
}

/**
 * Scripts:
 * - all: dwell 1200 ms on every danger in turn.
 * - safe: dwell 3000 ms on one safe object, then look at the HUD.
 * - idle: look at the HUD for the whole run (timer expiry).
 */
export function scriptFor(script: string, scenarioId: string): MockGazeScript[] {
  const scenario = getScenario(scenarioId) ?? getScenario("airport");
  if (!scenario) return [];
  const rect = fitContain(stageRect(VIEWPORT.width, VIEWPORT.height), scenario.backgroundSize.width, scenario.backgroundSize.height);
  const centre = (id: string): { x: number; y: number } => {
    const o = scenario.objects.find((obj) => obj.id === id);
    return o ? regionCentreInViewport(o.region, rect, VIEWPORT.width, VIEWPORT.height) : away;
  };
  const away = { x: 0.5, y: 0.02 };
  const safe = scenario.objects.find((o) => !o.isDanger);

  if (script === "idle") return hold(away.x, away.y, 0, 30_000);
  if (script === "safe" && safe) return [...hold(centre(safe.id).x, centre(safe.id).y, 0, 3000), ...hold(away.x, away.y, 3000, 30_000)];
  let t = 0;
  const out: MockGazeScript[] = [];
  for (const danger of scenario.objects.filter((o) => o.isDanger)) {
    const c = centre(danger.id);
    out.push(...hold(away.x, away.y, t, 400));
    t += 400;
    out.push(...hold(c.x, c.y, t, 1200));
    t += 1200;
  }
  out.push(...hold(away.x, away.y, t, 30_000));
  return out;
}

interface E2EJudgeProps {
  script: string;
  scenarioId: string;
  timeLimit?: number;
}

export function E2EJudge({ script, scenarioId, timeLimit }: E2EJudgeProps) {
  return (
    <MockGazeProvider script={scriptFor(script, scenarioId)} intervalMs={STEP_MS} config={JUDGE_GAZE_CONFIG}>
      <JudgeApp autoStartScenarioId={scenarioId} timeLimit={timeLimit} exposeDebug />
    </MockGazeProvider>
  );
}