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
    <main className="enter-screen fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-background p-6">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60rem_40rem_at_50%_-10%,rgb(79_110_247/0.16),transparent_70%)]" />
      <div className="enter-sheet relative w-full max-w-[34rem]">
        <h1 className="type-display text-7xl">Judge</h1>
        <p className="mt-3 text-2xl font-medium tracking-[-0.02em] text-text-secondary">Spot the danger.</p>

        <p className="type-body mt-8">
          Scan a busy scene for hazards. Look at a danger and hold your gaze while the ring fills to confirm it. Nothing tells you
          what to look for. Your webcam follows your gaze; the video stays in this tab and is never uploaded.
        </p>
        <p className="mt-4 text-sm leading-relaxed text-text-secondary" data-testid="disclaimer">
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

        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <button type="button" onClick={() => void begin("webcam")} disabled={busy} className="btn btn-primary sm:flex-1">
            {busy ? "Starting…" : "Calibrate and play"}
          </button>
          <button type="button" onClick={() => void begin("mouse")} disabled={busy} className="btn btn-secondary sm:flex-1">
            Use the mouse
          </button>
        </div>
        <p className="mt-4 text-sm text-text-secondary">No webcam? Rest the mouse on a danger to confirm it.</p>
      </div>
      <GazeTuningPanel side="left" />
    </main>
  );
}