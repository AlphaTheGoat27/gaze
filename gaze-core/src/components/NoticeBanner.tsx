import { GAZE_UI_CSS } from "./ui-styles";

export interface NoticeBannerProps {
  /** What happened, in plain language. */
  message: string;
  /** What the user can do about it. */
  hint?: string;
  /** Label of the action button, for example "Try again". The button is shown only when both label and handler are given. */
  actionLabel?: string;
  onAction?: () => void;
  /** Secondary button, for example "Cancel". */
  secondaryLabel?: string;
  onSecondary?: () => void;
  /** Default "error". Errors are announced to screen readers at once. */
  tone?: "error" | "warning" | "info";
}

const TONE_COLOR = { error: "#ff7a7a", warning: "#f7c94f", info: "#8ea2ff" } as const;
const TONE_WASH = { error: "rgba(247,79,79,.10)", warning: "rgba(247,201,79,.10)", info: "rgba(79,110,247,.12)" } as const;

/** A small message box with a suggested fix and a retry button. Used by the calibration overlay; apps can reuse it. */
export function NoticeBanner({ message, hint, actionLabel, onAction, secondaryLabel, onSecondary, tone = "error" }: NoticeBannerProps) {
  const color = TONE_COLOR[tone];
  const hasActions = Boolean((actionLabel && onAction) || (secondaryLabel && onSecondary));
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-testid="notice-banner"
      className="gz-root gz-material gz-enter"
      style={{ borderRadius: 20, padding: "1rem 1.25rem", background: `linear-gradient(${TONE_WASH[tone]}, ${TONE_WASH[tone]}), rgba(15,15,26,.86)`, textAlign: "left", maxWidth: "32rem", margin: "0 auto" }}
    >
      <style>{GAZE_UI_CSS}</style>
      <p style={{ margin: 0, color, fontSize: "1rem", fontWeight: 600, letterSpacing: "-0.01em" }}>{message}</p>
      {hint && <p style={{ margin: "0.375rem 0 0", color: "#c4c4dc", fontSize: "0.9375rem", lineHeight: 1.5 }}>{hint}</p>}
      {hasActions && (
        <div style={{ marginTop: "0.875rem", display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {actionLabel && onAction && (
            <button type="button" className="gz-btn gz-btn-primary" onClick={onAction}>
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button type="button" className="gz-btn gz-btn-secondary" onClick={onSecondary}>
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}