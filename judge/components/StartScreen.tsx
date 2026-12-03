"use client";

import { useState } from "react";
import { CalibrationFailedError, GazeTuningPanel, NoticeBanner, useCalibration, useGaze, useGazeControls, type GazeInputSource } from "@gaze/core";

interface Notice {
  message: string;
  hint?: string;
}

interface StartScreenProps {
  /** Called once tracking (webcam after calibration, or mouse) is running. */
  onReady: () => void;
}

/**
 * Pre-game screen. It owns the Gaze Core state hooks (controls, calibration, camera errors) because it is
 * not mounted during play. Calibration starts straight away with the dots.
 */
export function StartScreen({ onReady }: StartScreenProps) {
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
      setNotice({ message, hint: "Check that the camera is allowed and free, then try again. You can also use the mouse." });
    } finally {
      setBusy(false);
    }
  };

  const shown = notice ?? (cameraError && !dismissedCameraError ? { message: cameraError.message, hint: cameraError.hint } : null);

  return (
    <main className="fixed inset-0 z-40 flex animate-[page-fade-in_200ms_ease-out] items-center justify-center overflow-y-auto bg-background p-6">
      <div className="w-full max-w-xl text-center">
        <h1 className="text-5xl font-light uppercase tracking-widest text-text-primary">Judge</h1>
        <p className="mt-2 text-sm uppercase tracking-widest text-text-secondary">Spot the danger.</p>

        <p className="mt-8 text-base leading-relaxed text-text-primary">
          Scan a busy scene for hazards. When you look at a danger, a ring fills; hold your gaze for a moment to confirm it.
          Nothing tells you what to look for. Your webcam follows your gaze. Video stays in this browser tab and is never uploaded.
        </p>
        <p className="mt-4 text-xs leading-relaxed text-text-secondary" data-testid="disclaimer">
          JUDGE is an educational simulation with predefined labels. It is not a real threat-detection system.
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

        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <button
            type="button"
            onClick={() => void begin("webcam")}
            disabled={busy}
            className="min-h-12 rounded-xl bg-accent px-8 text-sm uppercase tracking-widest text-text-primary disabled:opacity-50"
          >
            {busy ? "Starting..." : "Calibrate and play"}
          </button>
          <button
            type="button"
            onClick={() => void begin("mouse")}
            disabled={busy}
            className="min-h-12 rounded-xl border border-border px-8 text-sm uppercase tracking-widest text-text-primary disabled:opacity-50"
          >
            Use mouse instead
          </button>
        </div>
        <p className="mt-4 text-xs text-text-secondary">No webcam? Hover the mouse over a danger and hold it there to confirm.</p>
      </div>
      <GazeTuningPanel side="left" />
    </main>
  );
}