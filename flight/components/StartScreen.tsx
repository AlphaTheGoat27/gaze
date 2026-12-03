"use client";

import { useState } from "react";
import { CalibrationFailedError, GazeTuningPanel, NoticeBanner, useCalibration, useGaze, useGazeControls, type GazeInputSource } from "@gaze/core";
import type { FlightRoute } from "../game/types";
import { TurnSensitivitySlider } from "./TurnSensitivitySlider";

interface Notice {
  message: string;
  hint?: string;
}

interface StartScreenProps {
  routes: FlightRoute[];
  selectedRouteId: string;
  onSelectRoute: (id: string) => void;
  /** Called once tracking (webcam after calibration, or mouse) is running. */
  onReady: () => void;
  tokenMissing: boolean;
  globeReady: boolean;
  turnSensitivity: number;
  onTurnSensitivityChange: (value: number) => void;
}

/**
 * Pre-game screen. It owns the Gaze Core state hooks (controls, calibration, camera errors). They update on
 * every gaze sample, and this screen is not mounted during play, so the flight view does not re-render per sample.
 */
export function StartScreen({
  routes,
  selectedRouteId,
  onSelectRoute,
  onReady,
  tokenMissing,
  globeReady,
  turnSensitivity,
  onTurnSensitivityChange,
}: StartScreenProps) {
  const controls = useGazeControls();
  const calibration = useCalibration();
  const { cameraError } = useGaze();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dismissedCameraError, setDismissedCameraError] = useState(false);

  const begin = async (source: GazeInputSource): Promise<void> => {
    setNotice(null);
    setDismissedCameraError(false);
    setBusy(true);
    try {
      await controls.setInputSource(source);
      await controls.start();
      await calibration.start();
      onReady();
    } catch (err: unknown) {
      const message = err instanceof CalibrationFailedError ? err.message : "Could not start eye tracking.";
      setNotice({
        message,
        hint: "Check that the camera is allowed and free, face it in good light, then try again. You can also use the mouse.",
      });
    } finally {
      setBusy(false);
    }
  };

  const shown = notice ?? (cameraError && !dismissedCameraError ? { message: cameraError.message, hint: cameraError.hint } : null);

  return (
    <main className="enter-screen fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-gradient-to-b from-background/40 via-background/60 to-background/90 p-6">
      <div className="material enter-sheet w-full max-w-[34rem] rounded-[28px] p-8 sm:p-10">
        <h1 className="type-display text-6xl">Flight</h1>
        <p className="mt-3 text-xl font-medium tracking-[-0.015em] text-text-secondary">Explore the real world.</p>

        <p className="type-body mt-6">
          Fly a paper airplane with your eyes. Look left or right to turn, up to climb, down to descend. Your webcam follows your
          gaze; the video stays in this tab and is never uploaded.
        </p>

        {shown ? (
          <div className="mt-6">
            <NoticeBanner
              message={shown.message}
              hint={shown.hint}
              actionLabel="Try again"
              onAction={() => void begin("webcam")}
              secondaryLabel="Dismiss"
              onSecondary={() => {
                setNotice(null);
                setDismissedCameraError(true);
              }}
            />
          </div>
        ) : null}

        <fieldset className="mt-8">
          <legend className="type-label mb-3">Where do you want to fly?</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {routes.map((route) => (
              <label key={route.id} data-selected={route.id === selectedRouteId} className="tile flex min-h-12 cursor-pointer flex-col p-4">
                <input
                  type="radio"
                  name="route"
                  value={route.id}
                  checked={route.id === selectedRouteId}
                  onChange={() => onSelectRoute(route.id)}
                  className="sr-only"
                />
                <span className="type-headline">{route.name}</span>
                <span className="mt-1 text-sm leading-snug text-text-secondary">{route.description}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <TurnSensitivitySlider value={turnSensitivity} onChange={onTurnSensitivityChange} />

        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => void begin("webcam")} disabled={busy || !globeReady} className="btn btn-primary sm:flex-1">
            {busy ? "Starting…" : globeReady ? "Calibrate and fly" : "Loading the globe…"}
          </button>
          <button type="button" onClick={() => void begin("mouse")} disabled={busy || !globeReady} className="btn btn-secondary sm:flex-1">
            Use the mouse
          </button>
        </div>
        <p className="mt-4 text-sm text-text-secondary">No webcam? Steer with the mouse, the arrow keys or W A S D.</p>

        {tokenMissing ? (
          <p role="note" className="mt-6 rounded-2xl bg-warning/10 px-4 py-3 text-sm leading-relaxed text-warning">
            No Cesium token found, so the globe has no terrain. Set NEXT_PUBLIC_CESIUM_ION_TOKEN in flight/.env.local for satellite
            imagery and 3D mountains.
          </p>
        ) : null}
      </div>
      <GazeTuningPanel side="left" />
    </main>
  );
}