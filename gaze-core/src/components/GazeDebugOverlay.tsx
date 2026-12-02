import { useGaze } from "../hooks/useGaze";

const panel = {
  position: "fixed",
  left: 8,
  bottom: 8,
  zIndex: 30,
  padding: "0.5rem 0.75rem",
  background: "rgba(15,15,26,0.85)",
  border: "1px solid #1e1e30",
  borderRadius: 8,
  color: "#f0f0ff",
  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
  fontSize: "0.75rem",
  pointerEvents: "none",
} as const;

/** Small developer overlay: cursor plus camera, calibration, confidence, fixation and dwell readout. */
export function GazeDebugOverlay() {
  const s = useGaze();
  const px = s.gaze && typeof window !== "undefined" ? { x: s.gaze.x * window.innerWidth, y: s.gaze.y * window.innerHeight } : null;
  const dwell = Object.entries(s.dwellProgress).filter(([, p]) => p > 0);
  return (
    <>
      {px && (
        <div
          data-testid="gaze-debug-cursor"
          style={{
            position: "fixed",
            left: 0,
            top: 0,
            zIndex: 30,
            width: 24,
            height: 24,
            marginLeft: -12,
            marginTop: -12,
            borderRadius: "50%",
            background: "rgba(255,255,255,0.15)",
            border: "2px solid rgba(255,255,255,0.6)",
            pointerEvents: "none",
            transform: `translate(${px.x}px, ${px.y}px)`,
          }}
        />
      )}
      <div data-testid="gaze-debug-panel" style={panel}>
        <div>camera: {s.cameraStatus}</div>
        <div>
          calibration: {s.calibrationStatus}
          {s.calibrationQuality ? ` (${s.calibrationQuality})` : ""}
        </div>
        <div>confidence: {s.confidence.toFixed(2)}</div>
        <div>fixating: {s.isFixating ? "yes" : "no"}</div>
        <div>tracking: {s.isTracking ? "yes" : "no"}</div>
        {dwell.map(([id, p]) => (
          <div key={id}>
            dwell {id}: {Math.round(p * 100)}%
          </div>
        ))}
      </div>
    </>
  );
}
