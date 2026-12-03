"use client";

import dynamic from "next/dynamic";
import { MockGazeProvider, type MockGazeScript } from "@gaze/core/test-utils";

const FlightApp = dynamic(() => import("./FlightApp").then((m) => m.FlightApp), { ssr: false });

const STEP_MS = 100;
const DURATION_MS = 12_000;

/** Looks at one point for the whole run. Offsets from the centre: 0.35 is about 90 percent deflection. */
function hold(x: number, y: number, ms: number): MockGazeScript[] {
  return Array.from({ length: Math.round(ms / STEP_MS) }, (_, i) => ({ x, y, timestamp: i * STEP_MS }));
}

export function scriptFor(scenario: string): MockGazeScript[] {
  switch (scenario) {
    case "right":
      return hold(0.85, 0.5, DURATION_MS);
    case "up":
      return hold(0.5, 0.15, DURATION_MS);
    case "down":
      return hold(0.5, 0.85, DURATION_MS);
    case "lost":
      // Steer right for four seconds, then the samples stop and Gaze Core reports gaze:lost.
      return hold(0.85, 0.5, 4000);
    case "left":
    default:
      return hold(0.15, 0.5, DURATION_MS);
  }
}

export function E2EFlight({ scenario }: { scenario: string }) {
  return (
    <MockGazeProvider script={scriptFor(scenario)} intervalMs={STEP_MS}>
      <FlightApp autoStart exposeDebug />
    </MockGazeProvider>
  );
}