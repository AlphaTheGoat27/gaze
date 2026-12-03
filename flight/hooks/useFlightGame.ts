"use client";

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { detectCheckpoints } from "../game/checkpointDetector";
import { DEFAULT_FLIGHT_CONFIG, type FlightConfig } from "../game/flight-config";
import { createFlightState, stepFlight } from "../game/flightController";
import type { FrameLoop } from "../game/frameLoop";
import { computeResult, runningScore, type FlightResult } from "../game/scoring";
import type { FlightInput, FlightRoute, FlightState } from "../game/types";

export type FlightPhase = "start" | "countdown" | "flying" | "results";

export interface HudSnapshot {
  altitude: number;
  speed: number;
  heading: number;
  elapsed: number;
}

export interface FlightDebug {
  getState: () => FlightState;
  getCollected: () => string[];
}

declare global {
  interface Window {
    __flightDebug?: FlightDebug;
  }
}

interface Options {
  loop: FrameLoop;
  route: FlightRoute;
  phase: FlightPhase;
  /** Changing this resets the run on the same route (replay). */
  runId: number;
  inputRef: MutableRefObject<FlightInput>;
  /** Flight feel, including the turn sensitivity. Read every frame, so a change applies at once. */
  config?: FlightConfig;
  onComplete: (result: FlightResult) => void;
  /** Publishes window.__flightDebug for the Playwright flow. */
  exposeDebug?: boolean;
}

export interface FlightGame {
  /** The plane pose. Written by the sim every frame; read by the airplane, camera and minimap. Never React state. */
  stateRef: MutableRefObject<FlightState>;
  collected: ReadonlySet<string>;
  score: number;
  /** HUD numbers, refreshed a few times a second (not every frame). */
  hud: HudSnapshot;
  /** Id of the checkpoint collected most recently, for a short toast. */
  lastCollected: string | null;
  finishNow: () => void;
}

const HUD_INTERVAL_MS = 150;
/** The run ends on its own at this multiple of the route time limit. */
const TIMEOUT_FACTOR = 2;

function snapshot(state: FlightState, elapsed: number): HudSnapshot {
  return { altitude: state.altitude, speed: state.speed, heading: state.heading, elapsed };
}

export function useFlightGame({ loop, route, phase, runId, inputRef, config = DEFAULT_FLIGHT_CONFIG, onComplete, exposeDebug = false }: Options): FlightGame {
  const configRef = useRef(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);
  const stateRef = useRef<FlightState>(createFlightState(route.startPosition, route.startHeading, configRef.current));
  const collectedRef = useRef<Set<string>>(new Set());
  const elapsedRef = useRef(0);
  const [collected, setCollected] = useState<ReadonlySet<string>>(new Set());
  const [lastCollected, setLastCollected] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(() => snapshot(stateRef.current, 0));
  const onCompleteRef = useRef(onComplete);
  const routeRef = useRef(route);
  const finishedRef = useRef(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  // New route or replay: back to the start line.
  useEffect(() => {
    routeRef.current = route;
    stateRef.current = createFlightState(route.startPosition, route.startHeading, configRef.current);
    collectedRef.current = new Set();
    elapsedRef.current = 0;
    finishedRef.current = false;
    setCollected(new Set());
    setLastCollected(null);
    setHud(snapshot(stateRef.current, 0));
  }, [route, runId]);

  useEffect(() => {
    if (!exposeDebug) return;
    window.__flightDebug = {
      getState: () => stateRef.current,
      getCollected: () => Array.from(collectedRef.current),
    };
    return () => {
      delete window.__flightDebug;
    };
  }, [exposeDebug]);

  const finish = useCallback((): void => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const r = routeRef.current;
    onCompleteRef.current(computeResult(collectedRef.current.size, r.checkpoints.length, elapsedRef.current, r.timeLimitSeconds));
  }, []);

  useEffect(() => {
    if (phase !== "flying") return;
    let lastHud = 0;
    return loop.add("simulate", (dt, now) => {
      if (finishedRef.current || dt <= 0) return;
      const r = routeRef.current;
      stateRef.current = stepFlight(stateRef.current, inputRef.current, dt, configRef.current);
      elapsedRef.current += dt;

      const hits = detectCheckpoints(stateRef.current, r.checkpoints, collectedRef.current);
      if (hits.length > 0) {
        hits.forEach((id) => collectedRef.current.add(id));
        setCollected(new Set(collectedRef.current));
        setLastCollected(hits[hits.length - 1] ?? null);
      }

      if (now - lastHud >= HUD_INTERVAL_MS) {
        lastHud = now;
        setHud(snapshot(stateRef.current, elapsedRef.current));
      }

      if (collectedRef.current.size >= r.checkpoints.length || elapsedRef.current >= r.timeLimitSeconds * TIMEOUT_FACTOR) {
        setHud(snapshot(stateRef.current, elapsedRef.current));
        finish();
      }
    });
  }, [phase, loop, inputRef, finish]);

  return { stateRef, collected, score: runningScore(collected.size), hud, lastCollected, finishNow: finish };
}