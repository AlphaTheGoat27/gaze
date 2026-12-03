import type { CSSProperties } from "react";
import { NoticeBanner } from "../components/NoticeBanner";
import type { CalibrationUiState } from "./calibration-manager";

export interface CalibrationOverlayProps {
  state: CalibrationUiState;
  onRecalibrate: () => void;
  onClose: () => void;
  /** Called by the Cancel button (while running and after a failure). Defaults to `onClose`. */
  onCancel?: () => void;
  /** Show a hint to move the head slightly between dots, which lets calibration learn head compensation. Default true. */
  headMovementHint?: boolean;
}

const QUALITY_COLOR = { poor: "#f74f4f", acceptable: "#f7c94f", good: "#4ff79a" } as const;

/** Countdown ring around the dot: radius and circumference of its SVG circle. */
const RING_RADIUS = 18;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const KEYFRAMES =
  `@keyframes gaze-calibration-pulse{0%{transform:translate(-50%,-50%) scale(1);opacity:.8}100%{transform:translate(-50%,-50%) scale(2.6);opacity:0}}` +
  `@keyframes gaze-calibration-countdown{from{stroke-dashoffset:0}to{stroke-dashoffset:${RING_LENGTH.toFixed(2)}}}`;

const PREPARING_TEXT: Partial<Record<CalibrationUiState["phase"], string>> = {
  "starting-camera": "Starting camera...",
  "loading-model": "Loading face tracking model...",
  "waiting-for-face": "Looking for your face...",
};

const backdrop: CSSProperties = {
  position: "fixed",
  inset: 0,
  zIndex: 50,
  background: "rgba(0,0,0,0.9)",
  color: "#f0f0ff",
  fontFamily: "Inter, system-ui, sans-serif",
};

const button: CSSProperties = {
  background: "#4f6ef7",
  color: "#f0f0ff",
  border: "none",
  borderRadius: 8,
  padding: "0.75rem 1.5rem",
  fontSize: "1rem",
  cursor: "pointer",
  margin: "0 0.5rem",
};

/** Full-screen calibration UI. Owned by @gaze/core; rendered by GazeProvider. */
export function CalibrationOverlay({ state, onRecalibrate, onClose, onCancel, headMovementHint = true }: CalibrationOverlayProps) {
  const { status, point, result, failure, message, phase } = state;
  const cancel = onCancel ?? onClose;
  const showResult = status === "complete" && result !== null;
  const preparing = status === "running" && !point;
  return (
    <div role="dialog" aria-modal="true" aria-label="Gaze calibration" style={backdrop}>
      <style>{KEYFRAMES}</style>
      <p style={{ position: "absolute", top: "2rem", width: "100%", textAlign: "center", fontSize: "1.25rem", letterSpacing: "0.1em", margin: 0 }}>
        Look at each dot as it appears
      </p>
      {preparing && (
        <div style={{ position: "absolute", top: "40%", width: "100%", textAlign: "center" }}>
          <p role="status" data-testid="calibration-message" style={{ fontSize: "1.25rem", margin: "0 0 1.5rem" }}>
            {message ?? PREPARING_TEXT[phase] ?? "Starting camera..."}
          </p>
          <button type="button" style={{ ...button, background: "#1e1e30" }} onClick={cancel}>
            Cancel
          </button>
        </div>
      )}
      {status === "running" && point && (
        <>
          <p style={{ position: "absolute", top: "4rem", width: "100%", textAlign: "center", color: "#8080a0", margin: 0 }}>
            Point {state.pointIndex + 1} of {state.totalPoints}
          </p>
          {headMovementHint && (
            <p data-testid="calibration-head-hint" style={{ position: "absolute", top: "6rem", width: "100%", textAlign: "center", color: "#8080a0", fontSize: "0.9rem", margin: 0 }}>
              Keep your eyes on the dot and move your head a little between dots
            </p>
          )}
          {phase === "paused" && message && (
            <div style={{ position: "absolute", top: "8.5rem", width: "100%" }}>
              <NoticeBanner tone="warning" message={message} />
            </div>
          )}
          {phase === "collecting" && message && (
            <p role="status" data-testid="calibration-note" style={{ position: "absolute", top: "8.5rem", width: "100%", textAlign: "center", color: "#f7c94f", fontSize: "0.95rem", margin: 0 }}>
              {message}
            </p>
          )}
          <button type="button" style={{ ...button, background: "#1e1e30", position: "absolute", bottom: "1.5rem", left: "50%", transform: "translateX(-50%)" }} onClick={cancel}>
            Cancel
          </button>
          <div data-testid="calibration-dot" style={{ position: "absolute", left: `${point.x * 100}%`, top: `${point.y * 100}%`, opacity: phase === "paused" ? 0.4 : 1 }}>
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 16,
                height: 16,
                borderRadius: "50%",
                background: "#fff",
                transform: "translate(-50%,-50%)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 16,
                height: 16,
                borderRadius: "50%",
                border: "2px solid #fff",
                animation: "gaze-calibration-pulse 1s ease-out infinite",
              }}
            />
            {state.pointDurationMs !== undefined && state.pointDurationMs > 0 && (
              // Shrinking ring: time left on this dot. Keyed by the dot so it restarts for each one.
              <svg
                key={state.pointIndex}
                data-testid="calibration-countdown"
                width={RING_RADIUS * 2 + 4}
                height={RING_RADIUS * 2 + 4}
                aria-hidden="true"
                style={{ position: "absolute", left: 0, top: 0, transform: "translate(-50%,-50%) rotate(-90deg)", overflow: "visible" }}
              >
                <circle
                  cx={RING_RADIUS + 2}
                  cy={RING_RADIUS + 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#4f6ef7"
                  strokeWidth={3}
                  strokeDasharray={RING_LENGTH}
                  style={{
                    animation: `gaze-calibration-countdown ${state.pointDurationMs}ms linear forwards`,
                    animationPlayState: phase === "paused" ? "paused" : "running",
                  }}
                />
              </svg>
            )}
          </div>
        </>
      )}
      {status === "failed" && (
        <div style={{ position: "absolute", top: "35%", width: "100%", padding: "0 1rem", boxSizing: "border-box" }}>
          <NoticeBanner
            message={failure?.message ?? "Calibration failed. Check that the camera can see your face and try again."}
            hint={failure?.hint}
            actionLabel="Retry"
            onAction={onRecalibrate}
            secondaryLabel="Cancel"
            onSecondary={cancel}
          />
        </div>
      )}
      {showResult && (
        <div style={{ position: "absolute", top: "40%", width: "100%", textAlign: "center" }}>
          <p data-testid="calibration-quality" style={{ color: QUALITY_COLOR[result.quality], fontSize: "1.5rem", margin: "0 0 1.5rem" }}>
            Calibration quality: {result.quality}
          </p>
          <button type="button" style={button} onClick={onRecalibrate}>
            Recalibrate
          </button>
          <button type="button" style={{ ...button, background: "#1e1e30" }} onClick={onClose}>
            Continue
          </button>
        </div>
      )}
    </div>
  );
}
