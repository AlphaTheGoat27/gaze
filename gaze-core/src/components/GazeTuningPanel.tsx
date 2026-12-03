import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { useGazeTuning } from "../hooks/useGazeTuning";
import type { EyeMode } from "../types";
import type { GazeTuningStorage } from "../tuning/tuning-settings";
import {
  betaFromCatchUp,
  catchUpFromBeta,
  dCutoffFromMovementDetection,
  GAZE_TUNING_SLIDER_MAX,
  minCutoffFromSteadiness,
  movementDetectionFromDCutoff,
  steadinessFromMinCutoff,
} from "../tuning/tuning-settings";

export interface GazeTuningPanelProps {
  /** Start expanded. Default false. Ignored when `open` is given. */
  defaultOpen?: boolean;
  /** Controlled open state. */
  open?: boolean;
  /** Called when the user opens or closes the panel. */
  onOpenChange?: (open: boolean) => void;
  /** Which screen edge the panel sits on. Default "right". */
  side?: "left" | "right";
  /** Save changes and restore them on load. Default true. */
  persist?: boolean;
  /** Where to save. Default `window.localStorage`. */
  storage?: GazeTuningStorage | null;
}

const C = {
  surface: "#0f0f1a",
  border: "#1e1e30",
  text: "#f0f0ff",
  muted: "#8080a0",
  accent: "#4f6ef7",
} as const;

/** Keyboard focus ring and slider accent. Inline styles cannot express :focus-visible. */
const STYLES = `.gaze-tuning :focus-visible{outline:2px solid ${C.accent};outline-offset:2px}.gaze-tuning input[type=range]{accent-color:${C.accent}}`;

const MIN_TARGET = "3rem";

const root = (side: "left" | "right"): CSSProperties => ({
  position: "fixed",
  top: 0,
  bottom: 0,
  [side]: 0,
  zIndex: 40,
  display: "flex",
  flexDirection: side === "right" ? "row-reverse" : "row",
  alignItems: "flex-start",
  fontFamily: "Inter, system-ui, sans-serif",
  color: C.text,
  pointerEvents: "none",
});

const toggle = (side: "left" | "right"): CSSProperties => ({
  pointerEvents: "auto",
  marginTop: "1rem",
  minWidth: MIN_TARGET,
  minHeight: MIN_TARGET,
  padding: "0 1rem",
  background: C.surface,
  color: C.text,
  border: `1px solid ${C.border}`,
  [side === "right" ? "borderRight" : "borderLeft"]: "none",
  borderRadius: side === "right" ? "0.75rem 0 0 0.75rem" : "0 0.75rem 0.75rem 0",
  cursor: "pointer",
  letterSpacing: "0.15em",
  fontSize: "0.8rem",
});

const body: CSSProperties = {
  pointerEvents: "auto",
  boxSizing: "border-box",
  width: "20rem",
  maxWidth: "calc(100vw - 4rem)",
  height: "100%",
  overflowY: "auto",
  background: C.surface,
  borderLeft: `1px solid ${C.border}`,
  borderRight: `1px solid ${C.border}`,
  padding: "1.25rem",
  display: "flex",
  flexDirection: "column",
  gap: "1.25rem",
};

const helper: CSSProperties = { margin: 0, color: C.muted, fontSize: "0.8rem", lineHeight: 1.5 };
const technical: CSSProperties = { color: C.muted, fontSize: "0.7rem", fontFamily: "'JetBrains Mono', ui-monospace, monospace" };

interface SliderRowProps {
  label: string;
  /** Technical name and value, shown small and as a tooltip. */
  technicalText: string;
  helperText: string;
  lowLabel: string;
  highLabel: string;
  /** 0 to 100 */
  position: number;
  onPosition: (position: number) => void;
}

function SliderRow({ label, technicalText, helperText, lowLabel, highLabel, position, onPosition }: SliderRowProps) {
  const id = useId();
  const shown = Math.round(position);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.25rem" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: "0.5rem" }}>
        <label htmlFor={id} style={{ fontSize: "0.95rem" }}>
          {label}
        </label>
        <output htmlFor={id} style={{ fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontSize: "0.9rem" }}>
          {shown}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={GAZE_TUNING_SLIDER_MAX}
        step={1}
        value={shown}
        aria-describedby={`${id}-help`}
        aria-valuetext={`${shown} out of ${GAZE_TUNING_SLIDER_MAX}, from ${lowLabel} to ${highLabel}`}
        title={technicalText}
        onChange={(e) => onPosition(Number(e.target.value))}
        style={{ width: "100%", minHeight: MIN_TARGET, margin: 0, cursor: "pointer" }}
      />
      <div aria-hidden="true" style={{ display: "flex", justifyContent: "space-between", color: C.muted, fontSize: "0.75rem" }}>
        <span>{lowLabel}</span>
        <span>{highLabel}</span>
      </div>
      <p id={`${id}-help`} style={helper}>
        {helperText}
      </p>
      <span style={technical}>{technicalText}</span>
    </div>
  );
}

interface ToggleRowProps {
  label: string;
  helperText: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

function ToggleRow({ label, helperText, checked, onChange }: ToggleRowProps) {
  const id = useId();
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "0.15rem" }}>
      <label htmlFor={id} style={{ display: "flex", alignItems: "center", gap: "0.75rem", minHeight: MIN_TARGET, cursor: "pointer", fontSize: "0.95rem" }}>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          aria-describedby={`${id}-help`}
          onChange={(e) => onChange(e.target.checked)}
          style={{ width: "1.5rem", height: "1.5rem", margin: 0 }}
        />
        {label}
      </label>
      <p id={`${id}-help`} style={{ ...helper, paddingLeft: "2.25rem" }}>
        {helperText}
      </p>
    </div>
  );
}

/** The eye choices, in plain language. */
export const EYE_MODE_OPTIONS: ReadonlyArray<{ value: EyeMode; label: string }> = [
  { value: "auto", label: "Automatic (best eye)" },
  { value: "both", label: "Both eyes" },
  { value: "left", label: "Left eye only" },
  { value: "right", label: "Right eye only" },
];

interface EyeChoiceProps {
  value: EyeMode;
  onChange: (value: EyeMode) => void;
}

function EyeChoice({ value, onChange }: EyeChoiceProps) {
  const name = useId();
  const helpId = `${name}-help`;
  return (
    <fieldset aria-describedby={helpId} style={{ border: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: "0.1rem" }}>
      <legend style={{ fontSize: "0.95rem", padding: 0, marginBottom: "0.25rem" }}>Eye to follow</legend>
      {EYE_MODE_OPTIONS.map((option) => (
        <label key={option.value} style={{ display: "flex", alignItems: "center", gap: "0.75rem", minHeight: MIN_TARGET, cursor: "pointer", fontSize: "0.95rem" }}>
          <input
            type="radio"
            name={name}
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            style={{ width: "1.25rem", height: "1.25rem", margin: 0 }}
          />
          {option.label}
        </label>
      ))}
      <p id={helpId} style={helper}>
        If the pointer is hard to control, try following just one eye. Changes apply right away, no need to calibrate again.
      </p>
    </fieldset>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <h3 style={{ margin: 0, fontWeight: 300, fontSize: "0.75rem", letterSpacing: "0.2em", color: C.muted, textTransform: "uppercase" }}>{title}</h3>
      {children}
    </section>
  );
}

const hz = (v: number): string => v.toFixed(2);

/**
 * Collapsible side panel for tuning how the pointer behaves. Plain-language labels, live changes (no
 * recalibration), saved in localStorage under "gaze:tuning". Render it anywhere inside `GazeProvider`.
 * It is z-index 40, above the gaze cursor (30) and below the calibration overlay (50).
 */
export function GazeTuningPanel({ defaultOpen = false, open: openProp, onOpenChange, side = "right", persist, storage }: GazeTuningPanelProps) {
  const panelId = useId();
  const [openState, setOpenState] = useState(defaultOpen);
  const open = openProp ?? openState;
  const tuning = useGazeTuning({ persist, storage });
  const { settings, update, reset, isDefault } = tuning;

  const setOpen = (next: boolean): void => {
    setOpenState(next);
    onOpenChange?.(next);
  };

  return (
    <div className="gaze-tuning" style={root(side)}>
      <style>{STYLES}</style>
      <button type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)} style={toggle(side)}>
        {open ? "CLOSE TUNING" : "TUNING"}
      </button>
      <aside id={panelId} aria-label="Gaze tuning" hidden={!open} style={open ? body : undefined}>
        <Section title="Eyes">
          <EyeChoice value={settings.eyeMode} onChange={(eyeMode) => update({ eyeMode })} />
        </Section>
        <Section title="Pointer feel">
          <SliderRow
            label="Steadiness"
            technicalText={`minCutoff ${hz(settings.minCutoff)} Hz`}
            helperText="Higher holds the pointer still when you look at one spot, but reacts a little slower to small movements."
            lowLabel="More responsive"
            highLabel="More steady"
            position={steadinessFromMinCutoff(settings.minCutoff)}
            onPosition={(p) => update({ minCutoff: minCutoffFromSteadiness(p) })}
          />
          <SliderRow
            label="Catch-up speed"
            technicalText={`beta ${settings.beta.toFixed(2)}`}
            helperText="How quickly the pointer stops smoothing and catches up when you look somewhere new. Low is smooth but laggy on big moves."
            lowLabel="Smoother"
            highLabel="Quicker"
            position={catchUpFromBeta(settings.beta)}
            onPosition={(p) => update({ beta: betaFromCatchUp(p) })}
          />
        </Section>
        <Section title="Locking on">
          <ToggleRow
            label="Hold the pointer still when I stare"
            helperText="When you look at one thing, the pointer settles and stays put, even while your eyes make small movements. A quick look elsewhere frees it."
            checked={settings.holdPointer}
            onChange={(holdPointer) => update({ holdPointer })}
          />
          <SliderRow
            label="Hold strength"
            technicalText={`holdStrength ${settings.holdStrength.toFixed(2)}`}
            helperText="How far your eyes can wander around an object before the pointer lets go. Stronger holds more firmly but needs a bigger look away to move on."
            lowLabel="Light"
            highLabel="Strong"
            position={settings.holdStrength * GAZE_TUNING_SLIDER_MAX}
            onPosition={(p) => update({ holdStrength: Math.round(p) / GAZE_TUNING_SLIDER_MAX })}
          />
          <ToggleRow
            label="Snap to objects"
            helperText="While the pointer is held near something you can select, it moves onto the middle of it."
            checked={settings.snapToObjects}
            onChange={(snapToObjects) => update({ snapToObjects })}
          />
        </Section>
        <Section title="Helpers">
          <ToggleRow
            label="Hold pointer when eyes close"
            helperText="Keeps the pointer where you last looked during a blink or while your eyes are shut."
            checked={settings.blinkHold}
            onChange={(blinkHold) => update({ blinkHold })}
          />
          <ToggleRow
            label="Follow head movement"
            helperText="Corrects for small head movements after calibration."
            checked={settings.headCompensation}
            onChange={(headCompensation) => update({ headCompensation })}
          />
        </Section>
        <details>
          <summary style={{ minHeight: MIN_TARGET, display: "flex", alignItems: "center", cursor: "pointer", fontSize: "0.95rem" }}>Advanced</summary>
          <div style={{ paddingTop: "0.5rem" }}>
            <SliderRow
              label="Movement detection"
              technicalText={`dCutoff ${hz(settings.dCutoff)} Hz`}
              helperText="How fast the pointer notices that you started or stopped moving your eyes. Leave it alone unless small moves feel jumpy."
              lowLabel="Calmer"
              highLabel="Quicker"
              position={movementDetectionFromDCutoff(settings.dCutoff)}
              onPosition={(p) => update({ dCutoff: dCutoffFromMovementDetection(p) })}
            />
          </div>
        </details>
        <button
          type="button"
          onClick={reset}
          disabled={isDefault}
          style={{
            minHeight: MIN_TARGET,
            background: C.accent,
            color: C.text,
            border: "none",
            borderRadius: 8,
            fontSize: "0.9rem",
            cursor: isDefault ? "default" : "pointer",
            opacity: isDefault ? 0.5 : 1,
          }}
        >
          Reset to defaults
        </button>
      </aside>
    </div>
  );
}
