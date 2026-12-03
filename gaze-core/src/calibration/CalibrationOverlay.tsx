import type { CSSProperties } from "react";
import { NoticeBanner } from "../components/NoticeBanner";
import { GAZE_UI_CSS } from "../components/ui-styles";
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

const QUALITY_COLOR = { poor: "#ff7a7a", acceptable: "#f7c94f", good: "#4ff79a" } as const;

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
  background: "radial-gradient(70rem 45rem at 50% 0%, rgba(79,110,247,0.10), transparent 70%), rgba(0,0,0,0.9)",
};

const centred: CSSProperties = { position: "absolute", left: 0, right: 0, textAlign: "center", margin: 0 };
const secondaryText: CSSProperties = { color: "#9a9ab8", fontSize: "0.9375rem", lineHeight: 1.5 };
const card: CSSProperties = { borderRadius: 28, padding: "2rem 2.25rem", width: "min(26rem, calc(100% - 2rem))", margin: "0 auto", textAlign: "center" };
const row: CSSProperties = { display: "flex", gap: "0.5rem", justifyContent: "center", flexWrap: "wrap" };
/** Full-screen calibration UI. Owned by @gaze/core; rendered by GazeProvider. */
export function CalibrationOverlay({ state, onRecalibrate, onClose, onCancel, headMovementHint = true }: CalibrationOverlayProps) {
  const { status, point, result, failure, message, phase } = state;
  const cancel = onCancel ?? onClose;
  const showResult = status === "complete" && result !== null;
  const preparing = status === "running" && !point;
  return (
    <div role="dialog" aria-modal="true" aria-label="Gaze calibration" className="gz-root" style={backdrop}>
      <style>{GAZE_UI_CSS + KEYFRAMES}</style>
      <p style={{ ...centred, top: "2.25rem", fontSize: "1.5rem", fontWeight: 600, letterSpacing: "-0.02em" }}>Look at each dot as it appears</p>
      {preparing && (
        <div className="gz-enter" style={{ ...centred, top: "40%" }}>
          <p role="status" data-testid="calibration-message" style={{ fontSize: "1.125rem", margin: "0 0 1.5rem", color: "#d8d8ec" }}>
            {message ?? PREPARING_TEXT[phase] ?? "Starting camera..."}
          </p>
          <button type="button" className="gz-btn gz-btn-secondary" onClick={cancel}>
            Cancel
          </button>
        </div>
      )}
      {status === "running" && point && (
        <>
          <p style={{ ...centred, ...secondaryText, top: "4.75rem", fontVariantNumeric: "tabular-nums" }}>
            Point {state.pointIndex + 1} of {state.totalPoints}
          </p>
          {headMovementHint && (
            <p data-testid="calibration-head-hint" style={{ ...centred, ...secondaryText, top: "6.5rem", fontSize: "0.875rem" }}>
              Keep your eyes on the dot and move your head a little between dots
            </p>
          )}
          {phase === "paused" && message && (
            <div style={{ position: "absolute", top: "9rem", width: "100%", padding: "0 1rem" }}>
              <NoticeBanner tone="warning" message={message} />
            </div>
          )}
          {phase === "collecting" && message && (
            <p role="status" data-testid="calibration-note" style={{ ...centred, top: "9rem", color: "#f7c94f", fontSize: "0.9375rem" }}>
              {message}
            </p>
          )}
          <div style={{ position: "absolute", bottom: "1.75rem", left: 0, right: 0, textAlign: "center" }}>
            <button type="button" className="gz-btn gz-btn-secondary" onClick={cancel}>
              Cancel
            </button>
          </div>
          <div
            data-testid="calibration-dot"
            style={{
              position: "absolute",
              left: `${point.x * 100}%`,
              top: `${point.y * 100}%`,
              opacity: phase === "paused" ? 0.4 : 1,
              transition: "left 420ms cubic-bezier(0.22,1,0.36,1), top 420ms cubic-bezier(0.22,1,0.36,1), opacity 200ms ease",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: 0,
                top: 0,
                width: 16,
                height: 16,
                borderRadius: "50%",
                background: "#fff",
                boxShadow: "0 0 0 4px rgba(255,255,255,0.12), 0 0 24px rgba(255,255,255,0.35)",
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
                animation: "gaze-calibration-pulse 1.2s cubic-bezier(0.22,1,0.36,1) infinite",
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
                <circle cx={RING_RADIUS + 2} cy={RING_RADIUS + 2} r={RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.12)" strokeWidth={3} />
                <circle
                  cx={RING_RADIUS + 2}
                  cy={RING_RADIUS + 2}
                  r={RING_RADIUS}
                  fill="none"
                  stroke="#4f6ef7"
                  strokeWidth={3}
                  strokeLinecap="round"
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
        <div style={{ position: "absolute", top: "35%", width: "100%", padding: "0 1rem" }}>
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
        <div style={{ position: "absolute", top: "50%", left: 0, right: 0, transform: "translateY(-50%)" }}>
          <div className="gz-material gz-enter" style={card}>
            <p data-testid="calibration-quality" style={{ color: QUALITY_COLOR[result.quality], fontSize: "1.375rem", fontWeight: 600, letterSpacing: "-0.02em", margin: "0 0 0.5rem" }}>
              Calibration quality: {result.quality}
            </p>
            <p style={{ ...secondaryText, margin: "0 0 1.5rem" }}>
              {result.quality === "good" ? "You are ready to play." : "Recalibrating in better light usually helps."}
            </p>
            <div style={row}>
              <button type="button" className="gz-btn gz-btn-primary" onClick={onClose}>
                Continue
              </button>
              <button type="button" className="gz-btn gz-btn-secondary" onClick={onRecalibrate}>
                Recalibrate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}