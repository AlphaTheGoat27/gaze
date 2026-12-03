import type { CSSProperties } from "react";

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

const TONE_COLOR = { error: "#f74f4f", warning: "#f7c94f", info: "#4f6ef7" } as const;

const button: CSSProperties = {
  background: "#4f6ef7",
  color: "#f0f0ff",
  border: "none",
  borderRadius: 8,
  padding: "0.6rem 1.25rem",
  fontSize: "1rem",
  cursor: "pointer",
  margin: "0.25rem 0.5rem 0",
};

/** A small message box with a suggested fix and a retry button. Used by the calibration overlay; apps can reuse it. */
export function NoticeBanner({ message, hint, actionLabel, onAction, secondaryLabel, onSecondary, tone = "error" }: NoticeBannerProps) {
  const color = TONE_COLOR[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-testid="notice-banner"
      style={{
        border: `1px solid ${color}`,
        borderRadius: 10,
        padding: "0.9rem 1.1rem",
        background: "rgba(15,15,26,0.95)",
        color: "#f0f0ff",
        fontFamily: "Inter, system-ui, sans-serif",
        textAlign: "center",
        maxWidth: "32rem",
        margin: "0 auto",
      }}
    >
      <p style={{ margin: 0, color, fontSize: "1.05rem" }}>{message}</p>
      {hint && <p style={{ margin: "0.5rem 0 0", color: "#c0c0d8", fontSize: "0.95rem" }}>{hint}</p>}
      {((actionLabel && onAction) || (secondaryLabel && onSecondary)) && (
        <div style={{ marginTop: "0.75rem" }}>
          {actionLabel && onAction && (
            <button type="button" style={button} onClick={onAction}>
              {actionLabel}
            </button>
          )}
          {secondaryLabel && onSecondary && (
            <button type="button" style={{ ...button, background: "#1e1e30" }} onClick={onSecondary}>
              {secondaryLabel}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
