import { useCallback, useState, type CSSProperties } from "react";
import { useDiagnostics } from "@gaze/core";

const box: CSSProperties = {
  position: "fixed",
  zIndex: 20,
  left: 24,
  bottom: 24,
  width: 440,
  maxWidth: "calc(100vw - 48px)",
  background: "#0f0f1a",
  border: "1px solid #1e1e30",
  borderRadius: 12,
  padding: "0.5rem 1rem",
  color: "#f0f0ff",
  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
  fontSize: "0.75rem",
};

const smallButton: CSSProperties = {
  background: "#4f6ef7",
  color: "#f0f0ff",
  border: "none",
  borderRadius: 8,
  padding: "0.5rem 0.9rem",
  cursor: "pointer",
  minHeight: 48,
  marginRight: "0.5rem",
};

/** Copies text with the Clipboard API, or a hidden textarea where that API is missing (plain http). */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard permission denied: fall through to the textarea route.
  }
  const area = document.createElement("textarea");
  area.value = text;
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  return ok;
}

/**
 * Collapsible log of start-up and calibration events. It lives in this page's memory only, holds no
 * camera frames, and is never sent anywhere: copy it by hand into a bug report.
 */
export function DiagnosticsPanel() {
  const { entries, text, clear } = useDiagnostics();
  const [copied, setCopied] = useState<"idle" | "ok" | "failed">("idle");
  const copy = useCallback(async () => {
    setCopied((await copyText(text)) ? "ok" : "failed");
  }, [text]);
  return (
    <details style={box}>
      <summary style={{ cursor: "pointer", minHeight: 48, display: "flex", alignItems: "center", letterSpacing: "0.15em" }}>
        DIAGNOSTICS ({entries.length})
      </summary>
      <div style={{ paddingBottom: "0.5rem" }}>
        <button type="button" style={smallButton} onClick={() => void copy()}>
          Copy log
        </button>
        <button type="button" style={{ ...smallButton, background: "#1e1e30" }} onClick={clear}>
          Clear
        </button>
        <span role="status" style={{ color: copied === "failed" ? "#f74f4f" : "#4ff79a" }}>
          {copied === "ok" ? "Copied" : copied === "failed" ? "Copy failed: select the text and copy it by hand" : ""}
        </span>
        <textarea
          readOnly
          aria-label="Diagnostics log"
          value={text || "Nothing yet. Press Start camera."}
          onFocus={(e) => e.currentTarget.select()}
          style={{ display: "block", width: "100%", height: 200, marginTop: "0.5rem", boxSizing: "border-box", background: "#080810", color: "#f0f0ff", border: "1px solid #1e1e30", borderRadius: 8, fontFamily: "inherit", fontSize: "inherit", resize: "vertical" }}
        />
      </div>
    </details>
  );
}
