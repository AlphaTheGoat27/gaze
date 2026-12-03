"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { configForSensitivity } from "../game/flight-config";
import { generateRoute } from "../game/routeGenerator";
import { DEFAULT_ROUTE_ID, ROUTES, getRoute } from "../game/routes";
import type { FlightResult } from "../game/scoring";
import { useCesium } from "../hooks/useCesium";
import { useFlightGame, type FlightPhase } from "../hooks/useFlightGame";
import { useFlightInput } from "../hooks/useFlightController";
import { useFrameLoop } from "../hooks/useFrameLoop";
import { useTurnSensitivity } from "../hooks/useTurnSensitivity";
import { Airplane } from "./Airplane";
import { CheckpointRings } from "./Checkpoint";
import { CesiumViewer } from "./CesiumViewer";
import { CountdownOverlay } from "./CountdownOverlay";
import { GazePointer } from "./GazePointer";
import { HUD } from "./HUD";
import { Minimap } from "./Minimap";
import { ResultsScreen } from "./ResultsScreen";
import { StartScreen } from "./StartScreen";
import { TrackingLostOverlay } from "./TrackingLostOverlay";
import type { CesiumViewerInstance } from "./ViewerContext";

export interface FlightAppProps {
  /** Skip the start screen and calibration and begin the countdown (Playwright flow with MockGazeProvider). */
  autoStart?: boolean;
  /** Publish window.__flightDebug. Test pages only. */
  exposeDebug?: boolean;
}

const COUNTDOWN_FROM = 3;
const TOAST_MS = 1500;

export function FlightApp({ autoStart = false, exposeDebug = false }: FlightAppProps) {
  const token = process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN ?? "";
  const { cesium, error: cesiumError } = useCesium();
  const { inputRef, trackingLost } = useFlightInput();
  const loop = useFrameLoop();

  const [phase, setPhase] = useState<FlightPhase>(autoStart ? "countdown" : "start");
  const [route, setRoute] = useState(() => getRoute(DEFAULT_ROUTE_ID));
  const [runId, setRunId] = useState(0);
  const [count, setCount] = useState(COUNTDOWN_FROM);
  const [result, setResult] = useState<FlightResult | null>(null);
  const turnSensitivity = useTurnSensitivity();
  const flightConfig = useMemo(() => configForSensitivity(turnSensitivity.value), [turnSensitivity.value]);
  const [toast, setToast] = useState<string | null>(null);
  const viewerRef = useRef<CesiumViewerInstance | null>(null);

  const handleComplete = useCallback((r: FlightResult) => {
    setResult(r);
    setPhase("results");
  }, []);

  const game = useFlightGame({ loop, route, phase, runId, inputRef, config: flightConfig, onComplete: handleComplete, exposeDebug });
  const { collected, finishNow, stateRef } = game;

  // countdown 3 -> 2 -> 1 -> fly
  useEffect(() => {
    if (phase !== "countdown") return;
    setCount(COUNTDOWN_FROM);
    const timer = setInterval(() => {
      setCount((c) => {
        if (c <= 1) {
          clearInterval(timer);
          setPhase("flying");
          return 0;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [phase, runId]);

  // "+100" toast for each checkpoint
  useEffect(() => {
    if (!game.lastCollected) return;
    setToast("+100");
    const t = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(t);
  }, [game.lastCollected, collected.size]);

  // Escape ends the flight early
  useEffect(() => {
    if (phase !== "flying") return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") finishNow();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, finishNow]);

  const startRun = useCallback((): void => {
    setResult(null);
    setRunId((n) => n + 1);
    setPhase("countdown");
  }, []);
  const relocate = useCallback(
    async (longitude: number, latitude: number): Promise<void> => {
      let groundHeight = 0;
      const viewer = viewerRef.current;
      if (cesium && viewer && !viewer.isDestroyed()) {
        try {
          const [sample] = await cesium.sampleTerrainMostDetailed(viewer.terrainProvider, [
            cesium.Cartographic.fromDegrees(longitude, latitude),
          ]);
          groundHeight = sample?.height ?? 0;
        } catch {
          groundHeight = 0; // flat ellipsoid or terrain unavailable
        }
      }
      setRoute(generateRoute({ longitude, latitude }, { groundHeight, heading: stateRef.current.heading }));
      setResult(null);
      setRunId((n) => n + 1);
      setPhase("countdown");
    },
    [cesium, stateRef],
  );

  const playing = phase === "countdown" || phase === "flying";

  return (
    <div className={`fixed inset-0 overflow-hidden bg-background text-text-primary ${playing ? "cursor-none" : ""}`}>
      {cesium ? (
        <CesiumViewer
          cesium={cesium}
          token={token}
          loop={loop}
          onViewerChange={(v) => {
            viewerRef.current = v;
          }}
        >
          <Airplane loop={loop} stateRef={stateRef} resetKey={`${route.id}:${runId}`} />
          <CheckpointRings route={route} collected={collected} />
        </CesiumViewer>
      ) : null}
      {cesiumError ? (
        <p role="alert" className="fixed inset-x-0 top-6 z-40 mx-auto max-w-md text-center text-sm text-danger">
          The globe could not load: {cesiumError}
        </p>
      ) : null}

      {cesium && phase !== "start" ? (
        <Minimap cesium={cesium} token={token} route={route} stateRef={stateRef} collected={collected} onRelocate={relocate} />
      ) : null}

      {playing ? (
        <HUD
          hud={game.hud}
          score={game.score}
          collectedCount={collected.size}
          totalCheckpoints={route.checkpoints.length}
          toast={toast}
        />
      ) : null}
      {phase === "countdown" ? <CountdownOverlay count={count} routeName={route.name} /> : null}
      {phase === "flying" && trackingLost ? <TrackingLostOverlay /> : null}
      <GazePointer visible={playing} />

      {phase === "start" ? (
        <StartScreen
          routes={ROUTES}
          selectedRouteId={route.id}
          onSelectRoute={(id) => setRoute(getRoute(id))}
          onReady={startRun}
          tokenMissing={token === ""}
          globeReady={cesium !== null}
          turnSensitivity={turnSensitivity.value}
          onTurnSensitivityChange={turnSensitivity.setValue}
        />
      ) : null}

      {phase === "results" && result ? (
        <ResultsScreen
          result={result}
          routeName={route.name}
          onReplay={() => {
            setResult(null);
            setRunId((n) => n + 1);
            setPhase("countdown");
          }}
          onChangeLocation={() => {
            setResult(null);
            setPhase("start");
          }}
        />
      ) : null}
    </div>
  );
}