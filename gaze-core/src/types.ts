import type { HeadPose } from "./head/head-pose";

export interface GazePoint {
  x: number;
  y: number;
}

/** Which eye the user wants the pointer to follow. "auto" picks and weights the more reliable eye. */
export type EyeMode = "auto" | "both" | "left" | "right";

/** The user's own left and right eye (not the left and right of the camera image). */
export type EyeSide = "left" | "right";

/** Which eye is driving the pointer right now. "both" means a blend of the two. */
export type DrivingEye = EyeSide | "both";

/** One eye's own gaze estimate for one frame. */
export interface EyeSample {
  /** 0 to 1 (may stray a little outside while the estimate is poor) */
  x: number;
  y: number;
  /** This eye's aspect ratio (about 0.3 open, under 0.15 closed), when the estimator can supply it. */
  openness?: number;
  /** 0 to 1, how well this eye's model fitted the calibration targets. Omitted while unknown. */
  quality?: number;
}

/** Estimator output before calibration mapping and smoothing. x and y are 0 to 1. */
export interface RawGazePoint {
  /** The estimator's single best point. When `leftEye` or `rightEye` is present, the engine replaces it by the fused point. */
  x: number;
  y: number;
  /** 0 to 1 */
  confidence: number;
  /** milliseconds, same clock for every sample (performance.now()) */
  timestamp: number;
  /** Head pose of the same frame, when the estimator can supply one. Used for head compensation. */
  pose?: HeadPose;
  /** Mean eye aspect ratio of the same frame (about 0.3 open, under 0.15 closed), when the estimator can supply one. Used for blink hold. */
  eyeOpenness?: number;
  /** The user's left eye estimate of the same frame, when the estimator can supply per-eye estimates. */
  leftEye?: EyeSample;
  /** The user's right eye estimate of the same frame. */
  rightEye?: EyeSample;
}

export type CameraStatus =
  | "idle"
  | "requesting"
  | "active"
  | "denied"
  | "error"
  | "disconnected";

export type CalibrationStatus = "idle" | "running" | "complete" | "failed";
export type CalibrationQuality = "poor" | "acceptable" | "good";

export interface CalibrationResult {
  quality: CalibrationQuality;
  timestamp: number;
  /** Lower is better. Mean fit error plus mean sample spread, in normalized units. */
  score?: number;
}

/** "webcam" uses WebGazer. "mouse" is the no-camera fallback. */
export type GazeInputSource = "webcam" | "mouse";

export interface GazeProcessorConfig {
  /**
   * Hz. One Euro cutoff while gaze is still, default 0.4. Lower = steadier pointer but slower to follow
   * small movements. Range 0.05 to 3 (values outside are clamped by `sanitizeGazeConfig`).
   */
  minCutoff: number;
  /** One Euro cutoff gain per viewport-height per second of speed, default 1.5. Higher = quicker catch-up on fast moves. Range 0 to 10. */
  beta: number;
  /** Hz. One Euro cutoff for the speed estimate, default 1. Advanced. Range 0.1 to 5. */
  dCutoff: number;
  /** Samples in the spike-rejecting median, default 5 (1 turns it off). */
  medianWindow: number;
  /** Samples under this confidence (but over minConfidence) hold the last position, default 0.2. */
  holdConfidence: number;
  /** pixels, default 40 */
  fixationRadius: number;
  /** ms, default 150 */
  fixationDuration: number;
  /** ms, default 700 */
  dwellDuration: number;
  /** ms without a valid sample before gaze:lost fires, default 500 */
  trackingTimeout: number;
  /** samples below this confidence are ignored, default 0.1 */
  minConfidence: number;
  /** Which eye drives the pointer, default "auto". Changes apply live and do not need a recalibration. */
  eyeMode: EyeMode;
}
export interface GazeState {
  cameraStatus: CameraStatus;
  calibrationStatus: CalibrationStatus;
  calibrationQuality: CalibrationQuality | null;
  /** normalized 0 to 1, null when tracking is lost */
  gaze: GazePoint | null;
  confidence: number;
  isFixating: boolean;
  /** Calibrated, head-compensated gaze before smoothing (normalized). For debug views. null when tracking is lost. */
  rawGaze: GazePoint | null;
  /** The eyes have been closed for at least blinkHold.minClosedMs (face still visible). */
  eyesClosed: boolean;
  /** Latest eye aspect ratio, null when the estimator gives none (mouse input, no face). */
  eyeOpenness: number | null;
  /** Which eye is driving the pointer. null when the estimator gives no per-eye estimates (mouse input) or tracking is lost. */
  drivingEye: DrivingEye | null;
  /** How much each eye is trusted, 0 to 1. null when there are no per-eye estimates. */
  eyeConfidence: { left: number; right: number } | null;
  /** Each eye's own point after calibration and head compensation (normalized), for debug views. null when there are no per-eye estimates. */
  eyePoints: { left: GazePoint | null; right: GazePoint | null } | null;
  /** regionId to 0..1 */
  dwellProgress: Record<string, number>;
  isTracking: boolean;
  /** raw samples per second over the last second */
  fps: number;
  inputSource: GazeInputSource;
  /** last start-up error message, null when none */
  error: string | null;
}

export interface DwellRegion {
  id: string;
  /** pixels from left */
  x: number;
  /** pixels from top */
  y: number;
  width: number;
  height: number;
  /** ms, overrides the global default */
  dwellDuration?: number;
}

export interface DwellOptions {
  /** ms before the same region can re-trigger, default 1000 */
  cooldown?: number;
}

export interface DwellState {
  progress: Record<string, number>;
  activeRegionId: string | null;
  completedRegionId: string | null;
}

export interface GazeEventPayloadMap {
  "gaze:move": { x: number; y: number; confidence: number };
  "gaze:fixation": { x: number; y: number; duration: number };
  "gaze:dwell-start": { regionId: string };
  "gaze:dwell-progress": { regionId: string; progress: number };
  "gaze:dwell-complete": { regionId: string };
  "gaze:lost": { timestamp: number };
  "gaze:restored": { timestamp: number };
}

export type GazeEvent = keyof GazeEventPayloadMap;
export type GazeEventPayload<E extends GazeEvent> = GazeEventPayloadMap[E];
export type GazeEventHandler<E extends GazeEvent> = (payload: GazeEventPayload<E>) => void;

export const DEFAULT_GAZE_CONFIG: GazeProcessorConfig = {
  minCutoff: 0.4,
  beta: 1.5,
  dCutoff: 1,
  medianWindow: 5,
  holdConfidence: 0.2,
  fixationRadius: 40,
  fixationDuration: 150,
  dwellDuration: 700,
  trackingTimeout: 500,
  minConfidence: 0.1,
  eyeMode: "auto",
};
