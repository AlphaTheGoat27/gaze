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
    <main className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-background/70 p-6 backdrop-blur-sm">
      <div className="w-full max-w-xl text-center">
        <h1 className="text-5xl font-light uppercase tracking-widest text-text-primary">Flight</h1>
        <p className="mt-2 text-sm uppercase tracking-widest text-text-secondary">Explore the real world.</p>

        <p className="mt-8 text-base leading-relaxed text-text-primary">
          Fly a paper airplane with your eyes. Look left or right to turn, up to climb and down to descend. Your webcam is used to
          follow your gaze. Video stays in this browser tab and is never uploaded.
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
          <legend className="mb-3 text-xs uppercase tracking-widest text-text-secondary">Route</legend>
          <div className="flex flex-col gap-3 sm:flex-row">
            {routes.map((route) => (
              <label
                key={route.id}
                className={`flex min-h-12 flex-1 cursor-pointer flex-col rounded-xl border p-4 text-left ${
                  route.id === selectedRouteId ? "border-accent bg-surface" : "border-border bg-background/60"
                }`}
              >
                <input
                  type="radio"
                  name="route"
                  value={route.id}
                  checked={route.id === selectedRouteId}
                  onChange={() => onSelectRoute(route.id)}
                  className="sr-only"
                />
                <span className="text-sm uppercase tracking-widest text-text-primary">{route.name}</span>
                <span className="mt-1 text-xs text-text-secondary">{route.description}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <TurnSensitivitySlider value={turnSensitivity} onChange={onTurnSensitivityChange} />

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => void begin("webcam")}
            disabled={busy || !globeReady}
            className="min-h-12 rounded-xl bg-accent px-8 text-sm uppercase tracking-widest text-text-primary disabled:opacity-50"
          >
            {busy ? "Starting..." : globeReady ? "Calibrate and fly" : "Loading globe..."}
          </button>
          <button
            type="button"
            onClick={() => void begin("mouse")}
            disabled={busy || !globeReady}
            className="min-h-12 rounded-xl border border-border px-8 text-sm uppercase tracking-widest text-text-primary disabled:opacity-50"
          >
            Use mouse instead
          </button>
        </div>
        <p className="mt-4 text-xs text-text-secondary">No webcam? Use the mouse, or steer with the arrow keys or W A S D.</p>

        {tokenMissing ? (
          <p role="note" className="mt-6 text-xs text-warning">
            No Cesium token found. Showing a basic globe without terrain. Set NEXT_PUBLIC_CESIUM_ION_TOKEN in flight/.env.local for
            satellite imagery and 3D mountains.
          </p>
        ) : null}
      </div>
      <GazeTuningPanel side="left" />
    </main>
  );
}