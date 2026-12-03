import { DEFAULT_GAZE_CONFIG, type CameraPosition, type EyeMode, type GazeProcessorConfig } from "../types";

/** Valid ranges of the smoothing values. `sanitizeGazeConfig` clamps into these. */
export const GAZE_CONFIG_LIMITS = {
  /** Hz */
  minCutoff: { min: 0.05, max: 3 },
  beta: { min: 0, max: 20 },
  /** Hz */
  dCutoff: { min: 0.1, max: 5 },
  /** samples */
  medianWindow: { min: 1, max: 15 },
  holdConfidence: { min: 0, max: 1 },
  /** 0 = light, 1 = strong */
  holdStrength: { min: 0, max: 1 },
  /** pixels, 0 = automatic */
  fixationRadius: { min: 0, max: 400 },
  /** pixels */
  hitPadding: { min: 0, max: 200 },
  /** ms */
  leaveGraceMs: { min: 0, max: 2000 },
} as const;

/** The valid camera positions. */
export const CAMERA_POSITIONS: readonly CameraPosition[] = ["top", "bottom", "unknown"];

/** True when `value` is one of the camera positions. */
export function isCameraPosition(value: unknown): value is CameraPosition {
  return typeof value === "string" && (CAMERA_POSITIONS as readonly string[]).includes(value);
}

/** The valid eye modes, in the order a settings UI lists them. */
export const EYE_MODES: readonly EyeMode[] = ["auto", "both", "left", "right"];

/** True when `value` is one of the four eye modes. */
export function isEyeMode(value: unknown): value is EyeMode {
  return typeof value === "string" && (EYE_MODES as readonly string[]).includes(value);
}

function clampNumber(value: number, fallback: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

/**
 * Returns `config` with the smoothing values forced into their valid ranges. NaN and Infinity fall
 * back to the defaults. Other fields are passed through unchanged. Does not mutate its input.
 */
export function sanitizeGazeConfig(config: GazeProcessorConfig): GazeProcessorConfig {
  const L = GAZE_CONFIG_LIMITS;
  const d = DEFAULT_GAZE_CONFIG;
  return {
    ...config,
    minCutoff: clampNumber(config.minCutoff, d.minCutoff, L.minCutoff.min, L.minCutoff.max),
    beta: clampNumber(config.beta, d.beta, L.beta.min, L.beta.max),
    dCutoff: clampNumber(config.dCutoff, d.dCutoff, L.dCutoff.min, L.dCutoff.max),
    medianWindow: Math.round(clampNumber(config.medianWindow, d.medianWindow, L.medianWindow.min, L.medianWindow.max)),
    holdConfidence: clampNumber(config.holdConfidence, d.holdConfidence, L.holdConfidence.min, L.holdConfidence.max),
    eyeMode: isEyeMode(config.eyeMode) ? config.eyeMode : d.eyeMode,
    holdStrength: clampNumber(config.holdStrength, d.holdStrength, L.holdStrength.min, L.holdStrength.max),
    fixationRadius: clampNumber(config.fixationRadius, d.fixationRadius, L.fixationRadius.min, L.fixationRadius.max),
    hitPadding: clampNumber(config.hitPadding, d.hitPadding, L.hitPadding.min, L.hitPadding.max),
    leaveGraceMs: clampNumber(config.leaveGraceMs, d.leaveGraceMs, L.leaveGraceMs.min, L.leaveGraceMs.max),
    holdPointer: typeof config.holdPointer === "boolean" ? config.holdPointer : d.holdPointer,
    snapToObjects: typeof config.snapToObjects === "boolean" ? config.snapToObjects : d.snapToObjects,
    cameraPosition: isCameraPosition(config.cameraPosition) ? config.cameraPosition : d.cameraPosition,
  };
}
