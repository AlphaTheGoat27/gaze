import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import {
  useCalibration,
  useDwell,
  useGaze,
  useGazeControls,
  useGazeEvents,
  useHeadPose,
  GazeTuningPanel,
  NoticeBanner,
  type CalibrationQuality,
  type DwellRegion,
  type GazePoint,
} from "@gaze/core";
import { DiagnosticsPanel } from "./Diagnostics";

// Design tokens from .kiro/steering/ui-and-design.md
const C = {
  surface: "#0f0f1a",
  border: "#1e1e30",
  text: "#f0f0ff",
  muted: "#8080a0",
  accent: "#4f6ef7",
  danger: "#f74f4f",
  success: "#4ff79a",
  warning: "#f7c94f",
} as const;

const QUALITY_COLOR: Record<CalibrationQuality, string> = { poor: C.danger, acceptable: C.warning, good: C.success };
/** Dot colours: the left eye, the right eye, and the raw fused point. The smoothed cursor stays a white ring. */
const LEFT_EYE_COLOR = C.accent;
const RIGHT_EYE_COLOR = C.success;
const REGION_ID = "dwell-test";
const REGION_SIZE = 220;
const RING = 2 * Math.PI * 54;
const DEG = 180 / Math.PI;

const panel: CSSProperties = {
  position: "fixed",
  zIndex: 20,
  background: C.surface,
  border: `1px solid ${C.border}`,
  borderRadius: 12,
  padding: "1rem 1.25rem",
};
const mono: CSSProperties = { fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: "0.85rem" };
const button: CSSProperties = {
  background: C.accent,
  color: C.text,
  border: "none",
  borderRadius: 8,
  padding: "0.6rem 1rem",
  fontSize: "0.9rem",
  cursor: "pointer",
  minHeight: 48,
};

/** Standard deviation (px, both axes combined) of the points seen over the last second. */
function useJitter(point: GazePoint | null): number | null {
  const samples = useRef<Array<{ t: number; x: number; y: number }>>([]);
  const [value, setValue] = useState<number | null>(null);
  useEffect(() => {
    const now = performance.now();
    const buf = samples.current;
    if (point) buf.push({ t: now, x: point.x * window.innerWidth, y: point.y * window.innerHeight });
    while (buf.length > 0 && now - (buf[0]?.t ?? now) > 1000) buf.shift();
    if (buf.length < 3) {
      setValue(null);
      return;
    }
    const sd = (vals: number[]): number => {
      const m = vals.reduce((a, b) => a + b, 0) / vals.length;
      return Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
    };
    setValue(Math.hypot(sd(buf.map((s) => s.x)), sd(buf.map((s) => s.y))));
  }, [point]);
  return value;
}

interface LogEntry {
  id: number;
  time: string;
  text: string;
}

function useEventLog(): LogEntry[] {
  const { on } = useGazeEvents();
  const [log, setLog] = useState<LogEntry[]>([]);
  const nextId = useRef(0);
  useEffect(() => {
    const add = (text: string): void => {
      const entry = { id: nextId.current++, time: new Date().toLocaleTimeString(), text };
      setLog((old) => [entry, ...old].slice(0, 8));
    };
    const offs = [
      on("gaze:lost", () => add("tracking lost")),
      on("gaze:restored", () => add("tracking restored")),
      on("gaze:dwell-complete", ({ regionId }) => add(`dwell complete: ${regionId}`)),
      on("gaze:fixation", ({ duration }) => add(`fixation (${Math.round(duration)} ms)`)),
    ];
    return () => {
      for (const off of offs) off();
    };
  }, [on]);
  return log;
}

function useRegion(ref: RefObject<HTMLDivElement | null>): DwellRegion[] {
  const [region, setRegion] = useState<DwellRegion | null>(null);
  useLayoutEffect(() => {
    const measure = (): void => {
      const r = ref.current?.getBoundingClientRect();
      if (r) setRegion({ id: REGION_ID, x: r.left, y: r.top, width: r.width, height: r.height });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [ref]);
  return region ? [region] : [];
}

interface EyeDotProps {
  point: { x: number; y: number };
  color: string;
  label: string;
}

/** One eye's own point, so you can see where the two eyes disagree. */
function EyeDot({ point, color, label }: EyeDotProps) {
  return (
    <div
      aria-hidden="true"
      data-eye-dot={label}
      style={{
        position: "fixed",
        zIndex: 30,
        left: 0,
        top: 0,
        width: 12,
        height: 12,
        marginLeft: -6,
        marginTop: -6,
        borderRadius: "50%",
        background: color,
        opacity: 0.85,
        pointerEvents: "none",
        transform: `translate(${point.x}px, ${point.y}px)`,
      }}
    />
  );
}

export function App() {
  const gaze = useGaze();
  const controls = useGazeControls();
  const calibration = useCalibration();
  const log = useEventLog();
  const head = useHeadPose();
  const [recentering, setRecentering] = useState(false);
  const [recenterMessage, setRecenterMessage] = useState<string | null>(null);
  const regionRef = useRef<HTMLDivElement>(null);
  const regions = useRegion(regionRef);
  const { progress, completedRegionId } = useDwell(regions, { cooldown: 1000 });
  const [completions, setCompletions] = useState(0);
  const [calibrationError, setCalibrationError] = useState<string | null>(null);
  const [showEyeDots, setShowEyeDots] = useState(true);
  const { on } = useGazeEvents();

  useEffect(() => on("gaze:dwell-complete", ({ regionId }) => regionId === REGION_ID && setCompletions((n) => n + 1)), [on]);

  const p = progress[REGION_ID] ?? 0;
  const mouse = controls.inputSource === "mouse";
  const running = gaze.cameraStatus === "active" || (mouse && gaze.fps > 0);

  const calibrate = useCallback(async (): Promise<void> => {
    setCalibrationError(null);
    try {
      await calibration.start();
    } catch (err: unknown) {
      setCalibrationError(err instanceof Error ? err.message : String(err));
    }
  }, [calibration]);

  const recenter = useCallback(async (): Promise<void> => {
    setRecenterMessage(null);
    setRecentering(true);
    try {
      const result = await controls.recenter({ x: 0.5, y: 0.5 });
      setRecenterMessage(`recentered: offset ${result.offset.x.toFixed(3)}, ${result.offset.y.toFixed(3)} from ${result.samples} samples`);
    } catch (err: unknown) {
      setRecenterMessage(err instanceof Error ? err.message : String(err));
    } finally {
      setRecentering(false);
    }
  }, [controls]);

  const cursor = gaze.gaze ? { x: gaze.gaze.x * window.innerWidth, y: gaze.gaze.y * window.innerHeight } : null;
  const toPixels = (p: GazePoint | null | undefined): { x: number; y: number } | null => (p ? { x: p.x * window.innerWidth, y: p.y * window.innerHeight } : null);
  const leftEyeDot = toPixels(gaze.eyePoints?.left);
  const rightEyeDot = toPixels(gaze.eyePoints?.right);
  const rawDot = gaze.rawGaze ? { x: gaze.rawGaze.x * window.innerWidth, y: gaze.rawGaze.y * window.innerHeight } : null;
  const outputJitter = useJitter(gaze.gaze);
  const rawJitter = useJitter(gaze.rawGaze);

  return (
    <>
      {gaze.cameraError && (
        <div style={{ position: "fixed", zIndex: 25, top: 110, left: "50%", transform: "translateX(-50%)", width: "min(32rem, calc(100vw - 600px))", minWidth: 280 }}>
          <NoticeBanner message={gaze.cameraError.message} hint={gaze.cameraError.hint} actionLabel="Try again" onAction={() => void controls.start()} />
        </div>
      )}
      <DiagnosticsPanel />
      <div style={{ ...panel, top: 24, left: 24, display: "flex", gap: "0.75rem", alignItems: "center", flexWrap: "wrap", maxWidth: "calc(100vw - 220px)" }}>
        <strong style={{ letterSpacing: "0.2em", fontWeight: 300, marginRight: "0.5rem" }}>GAZE CORE LIVE TEST</strong>
        <button type="button" style={button} onClick={() => void controls.start()}>
          {mouse ? "Start mouse input" : "Start camera"}
        </button>
        <button type="button" style={button} onClick={() => void calibrate()}>
          {calibration.status === "complete" ? "Recalibrate" : "Calibrate"}
        </button>
        <button type="button" style={{ ...button, background: C.border }} onClick={() => controls.stop()}>
          Stop
        </button>
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: 48, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={mouse}
            onChange={(e) => void controls.setInputSource(e.target.checked ? "mouse" : "webcam")}
            style={{ width: 20, height: 20 }}
          />
          Mouse fallback
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: 48, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={controls.headCompensation}
            onChange={(e) => controls.setHeadCompensation(e.target.checked)}
            style={{ width: 20, height: 20 }}
          />
          Head compensation
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: 48, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={controls.blinkHold}
            onChange={(e) => controls.setBlinkHold(e.target.checked)}
            style={{ width: 20, height: 20 }}
          />
          Blink hold
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: "0.5rem", minHeight: 48, cursor: "pointer" }}>
          <input type="checkbox" checked={showEyeDots} onChange={(e) => setShowEyeDots(e.target.checked)} style={{ width: 20, height: 20 }} />
          Eye dots
        </label>
        <button type="button" style={{ ...button, background: C.border }} onClick={() => void recenter()} disabled={recentering}>
          Recenter
        </button>
      </div>

      <div style={{ ...panel, ...mono, top: 120, left: 24, minWidth: 260, lineHeight: 1.7 }} aria-live="polite">
        <div>camera: {gaze.cameraStatus}</div>
        <div>input: {gaze.inputSource}</div>
        <div>fps: {gaze.fps}</div>
        <div>
          calibration: {gaze.calibrationStatus}
          {gaze.calibrationQuality && (
            <span style={{ color: QUALITY_COLOR[gaze.calibrationQuality] }}> ({gaze.calibrationQuality})</span>
          )}
        </div>
        <div>
          tracking:{" "}
          <span style={{ color: gaze.isTracking ? C.success : C.danger }}>{gaze.isTracking ? "found" : "lost"}</span>
        </div>
        <div>confidence: {gaze.confidence.toFixed(2)}</div>
        <div>fixating: {gaze.isFixating ? "yes" : "no"}</div>
        <div aria-live="polite">
          pointer:{" "}
          <span style={{ color: gaze.isHolding ? C.success : C.muted }}>{gaze.isHolding ? `Holding (radius ${Math.round(gaze.holdRadius)} px)` : "following"}</span>
          {!controls.config.holdPointer && <span style={{ color: C.muted }}> hold off</span>}
        </div>
        <div>
          eyes: <span style={{ color: gaze.eyesClosed ? C.warning : C.text }}>{gaze.eyesClosed ? "closed (holding)" : "open"}</span>
          {gaze.eyesClosed && !controls.blinkHold && <span style={{ color: C.muted }}> hold off</span>}
        </div>
        <div>EAR: {gaze.eyeOpenness === null ? "n/a" : gaze.eyeOpenness.toFixed(3)}</div>
        <div>
          eye mode: {controls.config.eyeMode}
          {gaze.drivingEye && (
            <>
              {" "}
              (following <span style={{ color: C.text }}>{gaze.drivingEye === "both" ? "both eyes" : `${gaze.drivingEye} eye`}</span>)
            </>
          )}
        </div>
        {gaze.eyeConfidence ? (
          <>
            <div>
              <span style={{ color: LEFT_EYE_COLOR }}>left eye</span> confidence: {gaze.eyeConfidence.left.toFixed(2)}
            </div>
            <div>
              <span style={{ color: RIGHT_EYE_COLOR }}>right eye</span> confidence: {gaze.eyeConfidence.right.toFixed(2)}
            </div>
          </>
        ) : (
          <div style={{ color: C.muted }}>per-eye: n/a (camera needed)</div>
        )}
        <div>gaze: {gaze.gaze ? `${gaze.gaze.x.toFixed(3)}, ${gaze.gaze.y.toFixed(3)}` : "none"}</div>
        {(gaze.error ?? calibrationError) && <div style={{ color: C.danger, maxWidth: 260 }}>error: {gaze.error ?? calibrationError}</div>}
        {!running && <div style={{ color: C.muted }}>Press start to begin.</div>}
      </div>

      <div style={{ ...panel, ...mono, top: 120, right: 24, minWidth: 300, lineHeight: 1.7 }} aria-live="off">
        <div style={{ color: C.muted, marginBottom: "0.5rem" }}>HEAD POSE</div>
        <div>
          compensation:{" "}
          <span style={{ color: head.enabled ? C.success : C.warning }}>{head.enabled ? "on" : "off"}</span>
        </div>
        <div>reference: {head.calibrated ? "set (calibrated)" : "none, calibrate first"}</div>
        {head.pose ? (
          <>
            <div>yaw: {(head.pose.yaw * DEG).toFixed(1)} deg</div>
            <div>pitch: {(head.pose.pitch * DEG).toFixed(1)} deg</div>
            <div>roll: {(head.pose.roll * DEG).toFixed(1)} deg</div>
            <div>
              position: {head.pose.x.toFixed(3)}, {head.pose.y.toFixed(3)}
            </div>
            <div>scale: {head.pose.scale.toFixed(3)}</div>
          </>
        ) : (
          <div style={{ color: C.muted }}>no pose (needs the webcam and a face)</div>
        )}
        {head.delta && (
          <>
            <div>
              moved: {head.delta.dx.toFixed(2)}, {head.delta.dy.toFixed(2)} eye widths
            </div>
            <div>
              turned: {(head.delta.dYaw * DEG).toFixed(1)} / {(head.delta.dPitch * DEG).toFixed(1)} / {(head.delta.dRoll * DEG).toFixed(1)} deg
            </div>
          </>
        )}
        <div>
          correction: {head.correction.x.toFixed(3)}, {head.correction.y.toFixed(3)}
        </div>
        <div>
          recenter offset: {head.bias.x.toFixed(3)}, {head.bias.y.toFixed(3)}
        </div>
        <div>
          gains learned: x {head.learned.x ? "yes" : "default"}, y {head.learned.y ? "yes" : "default"}
        </div>
        <div style={{ color: head.confidenceFactor < 1 ? C.warning : C.text }}>head confidence: {head.confidenceFactor.toFixed(2)}</div>
        {recenterMessage && <div style={{ color: C.muted, maxWidth: 300 }}>{recenterMessage}</div>}
      </div>

      <div style={{ ...panel, ...mono, bottom: 24, left: "50%", transform: "translateX(-50%)", width: 320, lineHeight: 1.7 }} aria-label="Jitter readout">
        <div style={{ color: C.muted, marginBottom: "0.5rem" }}>JITTER</div>
        <div>
          jitter (1 s): <span style={{ color: C.success }}>{outputJitter === null ? "n/a" : `${outputJitter.toFixed(1)} px`}</span> cursor,{" "}
          <span style={{ color: C.muted }}>{rawJitter === null ? "n/a" : `${rawJitter.toFixed(1)} px`} raw</span>
        </div>
        <div style={{ color: C.muted }}>
          yellow dot = raw gaze, ring = smoothed cursor, <span style={{ color: LEFT_EYE_COLOR }}>blue</span> = left eye, <span style={{ color: RIGHT_EYE_COLOR }}>green</span> = right
          eye
        </div>
      </div>

      <div style={{ ...panel, ...mono, bottom: 24, left: 24, minWidth: 260 }}>
        <div style={{ color: C.muted, marginBottom: "0.5rem" }}>EVENTS</div>
        {log.length === 0 && <div style={{ color: C.muted }}>none yet</div>}
        {log.map((e) => (
          <div key={e.id}>
            {e.time} {e.text}
          </div>
        ))}
      </div>

      <div style={{ ...panel, bottom: 24, right: 24, maxWidth: 340, color: C.muted, fontSize: "0.85rem", lineHeight: 1.6 }}>
        Look at the box in the middle for 0.8 s to complete a dwell. While you stare, the pointer settles and shows Holding; the faint circle is how far your eyes can wander before it lets go. To compare head compensation, calibrate, then
        move your head while watching the box with the checkbox on and off. Recenter fixes remaining drift. Open TUNING on the right to change Steadiness and Catch-up speed live: hold your eyes on one spot and watch the jitter readout, then look between targets to feel the lag. Your choices are saved in this browser. Blink a few times with Blink hold on and off. If the pointer only lands when both eyes agree, open TUNING and try Eye to follow: the blue and green dots show where each eye points, and the status panel shows which eye is driving the cursor. Accuracy
        depends on your camera, lighting and calibration. It has not been verified automatically: check it yourself with a real webcam.
      </div>

      <div
        ref={regionRef}
        style={{
          position: "fixed",
          zIndex: 10,
          left: "50%",
          top: "50%",
          width: REGION_SIZE,
          height: REGION_SIZE,
          marginLeft: -REGION_SIZE / 2,
          marginTop: -REGION_SIZE / 2,
          borderRadius: 16,
          border: `2px solid ${completedRegionId === REGION_ID && p === 0 ? C.success : C.border}`,
          background: C.surface,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          animation: completions > 0 ? "dwell-complete-pulse 200ms ease-out" : undefined,
        }}
      >
        <svg width={128} height={128} viewBox="0 0 128 128" aria-label={`Dwell progress ${Math.round(p * 100)}%`} role="img">
          <circle cx={64} cy={64} r={54} fill="none" stroke={C.border} strokeWidth={6} />
          <circle
            cx={64}
            cy={64}
            r={54}
            fill="none"
            stroke={p >= 1 ? C.success : C.accent}
            strokeWidth={6}
            strokeDasharray={RING}
            strokeDashoffset={RING * (1 - p)}
            strokeLinecap="round"
            transform="rotate(-90 64 64)"
          />
          <text x={64} y={70} textAnchor="middle" fill={C.text} fontSize={20} fontFamily="monospace">
            {Math.round(p * 100)}%
          </text>
        </svg>
        <div style={{ ...mono, color: C.muted, marginTop: "0.5rem" }}>completed: {completions}</div>
      </div>

      <GazeTuningPanel side="right" />

      {recentering && (
        <div
          role="status"
          aria-label="Look at the dot to recenter"
          style={{ position: "fixed", zIndex: 40, inset: 0, background: "rgba(8,8,16,0.6)", pointerEvents: "none" }}
        >
          <p style={{ position: "absolute", top: "4rem", width: "100%", textAlign: "center", margin: 0, letterSpacing: "0.1em" }}>
            Look at the dot and keep your head where it is
          </p>
          <div style={{ position: "absolute", left: "50%", top: "50%", width: 16, height: 16, marginLeft: -8, marginTop: -8, borderRadius: "50%", background: "#fff" }} />
        </div>
      )}

      {showEyeDots && leftEyeDot && <EyeDot point={leftEyeDot} color={LEFT_EYE_COLOR} label="left eye" />}
      {showEyeDots && rightEyeDot && <EyeDot point={rightEyeDot} color={RIGHT_EYE_COLOR} label="right eye" />}

      {rawDot && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            zIndex: 30,
            left: 0,
            top: 0,
            width: 6,
            height: 6,
            marginLeft: -3,
            marginTop: -3,
            borderRadius: "50%",
            background: C.warning,
            opacity: 0.7,
            pointerEvents: "none",
            transform: `translate(${rawDot.x}px, ${rawDot.y}px)`,
          }}
        />
      )}

      {cursor && gaze.isHolding && gaze.holdRadius > 0 && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            zIndex: 30,
            left: 0,
            top: 0,
            width: gaze.holdRadius * 2,
            height: gaze.holdRadius * 2,
            marginLeft: -gaze.holdRadius,
            marginTop: -gaze.holdRadius,
            borderRadius: "50%",
            border: "1px dashed rgba(255,255,255,0.18)",
            pointerEvents: "none",
            transform: `translate(${cursor.x}px, ${cursor.y}px)`,
          }}
        />
      )}

      {cursor && gaze.isHolding && (
        <div
          aria-hidden="true"
          style={{
            ...mono,
            position: "fixed",
            zIndex: 30,
            left: 0,
            top: 0,
            marginLeft: 16,
            marginTop: -28,
            fontSize: "0.7rem",
            letterSpacing: "0.15em",
            color: C.success,
            pointerEvents: "none",
            transform: `translate(${cursor.x}px, ${cursor.y}px)`,
          }}
        >
          HOLDING
        </div>
      )}

      {cursor && (
        <div
          aria-hidden="true"
          style={{
            position: "fixed",
            zIndex: 30,
            left: 0,
            top: 0,
            width: 24,
            height: 24,
            marginLeft: -12,
            marginTop: -12,
            borderRadius: "50%",
            background: "rgba(255,255,255,0.15)",
            border: "2px solid rgba(255,255,255,0.6)",
            pointerEvents: "none",
            transition: "transform 50ms linear",
            transform: `translate(${cursor.x}px, ${cursor.y}px)`,
          }}
        />
      )}
    </>
  );
}