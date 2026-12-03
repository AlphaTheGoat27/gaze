import { GAZE_CONFIG_LIMITS, isEyeMode } from "../processor/sanitize-config";
import { DEFAULT_GAZE_CONFIG, type EyeMode } from "../types";

/** The settings a user can tune. Only numbers and booleans, never any camera data. */
export interface GazeTuningSettings {
  /** Hz. Lower = steadier pointer, slower on small movements. */
  minCutoff: number;
  /** Higher = the pointer catches up faster when you look somewhere new. */
  beta: number;
  /** Hz. Advanced: how quickly the filter notices that you started or stopped moving. */
  dCutoff: number;
  /** Keep the pointer where it was while the eyes are closed. */
  blinkHold: boolean;
  /** Correct for natural head movement after calibration. */
  headCompensation: boolean;
  /** Which eye the pointer follows. "auto" uses the more reliable eye. */
  eyeMode: EyeMode;
  /** "Hold the pointer still when I stare". */
  holdPointer: boolean;
  /** "Hold strength", 0 (light) to 1 (strong). */
  holdStrength: number;
  /** "Snap to objects". */
  snapToObjects: boolean;
}

/** The values that work well in testing with a real webcam: the adaptive defaults. */
export const DEFAULT_GAZE_TUNING: Readonly<GazeTuningSettings> = {
  minCutoff: DEFAULT_GAZE_CONFIG.minCutoff,
  beta: DEFAULT_GAZE_CONFIG.beta,
  dCutoff: DEFAULT_GAZE_CONFIG.dCutoff,
  blinkHold: true,
  headCompensation: true,
  eyeMode: DEFAULT_GAZE_CONFIG.eyeMode,
  holdPointer: DEFAULT_GAZE_CONFIG.holdPointer,
  holdStrength: DEFAULT_GAZE_CONFIG.holdStrength,
  snapToObjects: DEFAULT_GAZE_CONFIG.snapToObjects,
};

/** localStorage key. The stored value is a JSON object with exactly the fields of GazeTuningSettings. */
export const GAZE_TUNING_STORAGE_KEY = "gaze:tuning";

/** The part of the Web Storage API the tuning code uses. */
export type GazeTuningStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Real-world range each slider covers. Each range is centred (on a log scale) on its default, so the
 * default sits in the middle of the slider.
 */
export const GAZE_TUNING_SLIDER_RANGES = {
  /** Hz, minCutoff */
  steadiness: { min: 0.1, max: 1.6 },
  /** beta */
  catchUp: { min: 0.15, max: 15 },
  /** Hz, dCutoff */
  movementDetection: { min: 0.2, max: 5 },
} as const;

/** Slider positions run from 0 to this. */
export const GAZE_TUNING_SLIDER_MAX = 100;

interface Range {
  readonly min: number;
  readonly max: number;
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** Position 0..100 of `value` on a log scale over `range`. */
function logPosition(value: number, range: Range): number {
  const v = clamp(value, range.min, range.max);
  return (GAZE_TUNING_SLIDER_MAX * Math.log(v / range.min)) / Math.log(range.max / range.min);
}

/** Value at slider position `position` on a log scale over `range`, rounded to 3 decimals. */
function logValue(position: number, range: Range): number {
  const p = clamp(position, 0, GAZE_TUNING_SLIDER_MAX) / GAZE_TUNING_SLIDER_MAX;
  return Math.round(range.min * Math.pow(range.max / range.min, p) * 1000) / 1000;
}

/** Steadiness slider position for a minCutoff. The scale is inverted: a lower cutoff is a higher steadiness (right). */
export function steadinessFromMinCutoff(minCutoff: number): number {
  return GAZE_TUNING_SLIDER_MAX - logPosition(minCutoff, GAZE_TUNING_SLIDER_RANGES.steadiness);
}

/** minCutoff (Hz) for a steadiness slider position. 0 = most responsive, 100 = most steady. */
export function minCutoffFromSteadiness(position: number): number {
  return logValue(GAZE_TUNING_SLIDER_MAX - clamp(position, 0, GAZE_TUNING_SLIDER_MAX), GAZE_TUNING_SLIDER_RANGES.steadiness);
}

/** Catch-up slider position for a beta. Higher beta is further right. */
export function catchUpFromBeta(beta: number): number {
  return logPosition(beta, GAZE_TUNING_SLIDER_RANGES.catchUp);
}

/** beta for a catch-up slider position. 0 = smooth but laggy on big moves, 100 = quick to follow. */
export function betaFromCatchUp(position: number): number {
  return logValue(position, GAZE_TUNING_SLIDER_RANGES.catchUp);
}

/** Movement-detection slider position for a dCutoff. Higher dCutoff is further right. */
export function movementDetectionFromDCutoff(dCutoff: number): number {
  return logPosition(dCutoff, GAZE_TUNING_SLIDER_RANGES.movementDetection);
}

/** dCutoff (Hz) for a movement-detection slider position. */
export function dCutoffFromMovementDetection(position: number): number {
  return logValue(position, GAZE_TUNING_SLIDER_RANGES.movementDetection);
}

function numberOr(value: unknown, fallback: number, range: Range): number {
  return typeof value === "number" && Number.isFinite(value) ? clamp(value, range.min, range.max) : fallback;
}

/**
 * Turns anything (for example parsed JSON) into valid settings. Unknown keys are dropped, numbers are
 * clamped into their valid range, and anything missing or of the wrong type falls back to the default.
 */
export function sanitizeGazeTuning(input: unknown): GazeTuningSettings {
  const o: Record<string, unknown> = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const d = DEFAULT_GAZE_TUNING;
  const L = GAZE_CONFIG_LIMITS;
  return {
    minCutoff: numberOr(o.minCutoff, d.minCutoff, L.minCutoff),
    beta: numberOr(o.beta, d.beta, L.beta),
    dCutoff: numberOr(o.dCutoff, d.dCutoff, L.dCutoff),
    blinkHold: typeof o.blinkHold === "boolean" ? o.blinkHold : d.blinkHold,
    headCompensation: typeof o.headCompensation === "boolean" ? o.headCompensation : d.headCompensation,
    eyeMode: isEyeMode(o.eyeMode) ? o.eyeMode : d.eyeMode,
    holdPointer: typeof o.holdPointer === "boolean" ? o.holdPointer : d.holdPointer,
    holdStrength: numberOr(o.holdStrength, d.holdStrength, L.holdStrength),
    snapToObjects: typeof o.snapToObjects === "boolean" ? o.snapToObjects : d.snapToObjects,
  };
}

/** True when every setting equals its default. */
export function isDefaultGazeTuning(settings: GazeTuningSettings): boolean {
  const d = DEFAULT_GAZE_TUNING;
  return (
    settings.minCutoff === d.minCutoff &&
    settings.beta === d.beta &&
    settings.dCutoff === d.dCutoff &&
    settings.blinkHold === d.blinkHold &&
    settings.headCompensation === d.headCompensation &&
    settings.eyeMode === d.eyeMode &&
    settings.holdPointer === d.holdPointer &&
    settings.holdStrength === d.holdStrength &&
    settings.snapToObjects === d.snapToObjects
  );
}

/** window.localStorage, or null on the server or when the browser blocks storage. */
export function defaultTuningStorage(): GazeTuningStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Access to localStorage can throw (blocked cookies, sandboxed frame). Tuning then just is not saved.
    return null;
  }
}

/** Reads saved settings. Returns null when nothing valid is saved. Never throws. */
export function loadGazeTuning(storage: GazeTuningStorage | null = defaultTuningStorage()): GazeTuningSettings | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(GAZE_TUNING_STORAGE_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    return sanitizeGazeTuning(parsed);
  } catch {
    // Corrupt JSON or blocked storage: behave as if nothing was saved.
    return null;
  }
}

/** Saves settings (numbers and booleans only). Never throws. */
export function saveGazeTuning(settings: GazeTuningSettings, storage: GazeTuningStorage | null = defaultTuningStorage()): void {
  if (!storage) return;
  const clean = sanitizeGazeTuning(settings);
  try {
    storage.setItem(GAZE_TUNING_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Storage full or blocked: the setting still applies for this session.
  }
}

/** Deletes saved settings. Never throws. */
export function clearGazeTuning(storage: GazeTuningStorage | null = defaultTuningStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(GAZE_TUNING_STORAGE_KEY);
  } catch {
    // Nothing to do.
  }
}
