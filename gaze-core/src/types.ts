import type { HeadPose } from "./head/head-pose";

export interface GazePoint {
  x: number;
  y: number;
}

/** Estimator output before calibration mapping and smoothing. x and y are 0 to 1. */
export interface RawGazePoint {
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

/**
 * How the processor smooths gaze.
 * - "off": the fixed-alpha EMA only (`smoothingAlpha`), the behaviour before stabilization existed.
 * - "adaptive": spike-rejecting median plus a One Euro filter. Steady when the eyes rest, quick when they move.
 * - "locked": adaptive, plus the pointer is held at a fixed anchor while gaze rests inside `lockRadius`.
 */
export type GazeStabilityMode = "off" | "adaptive" | "locked";

export interface GazeProcessorConfig {
  /** EMA alpha used when `stability` is "off", default 0.3 (lower = smoother, more lag) */
  smoothingAlpha: number;
  /** Smoothing mode, default "locked". */
  stability: GazeStabilityMode;
  /** Hz. One Euro cutoff while gaze is still, default 0.4 (lower = steadier, laggier). Ignored when stability is "off". */
  minCutoff: number;
  /** One Euro cutoff gain per viewport-height per second of speed, default 1.5 (higher = less lag on fast moves). */
  beta: number;
  /** Hz. One Euro cutoff for the speed estimate, default 1. */
  dCutoff: number;
  /** Samples in the spike-rejecting median, default 5 (1 turns it off). */
  medianWindow: number;
  /** Lock engages when the mean distance of recent samples from their centre is under this. Fraction of viewport height, default 0.05. */
  lockRadius: number;
  /** A lock ends when gaze stays farther than this from the anchor. Fraction of viewport height, default 0.1 (larger than lockRadius). */
  lockReleaseRadius: number;
  /** ms of tight gaze needed before a lock engages, default 300. */
  lockDuration: number;
  /** Samples in a row outside lockReleaseRadius that end a lock, default 2. */
  lockReleaseSamples: number;
  /** In adaptive and locked modes, samples under this confidence (but over minConfidence) hold the last position, default 0.2. */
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
  /** The pointer is held at a lock anchor (stability "locked"). */
  isLocked: boolean;
  /** The eyes have been closed for at least blinkHold.minClosedMs (face still visible). */
  eyesClosed: boolean;
  /** Latest eye aspect ratio, null when the estimator gives none (mouse input, no face). */
  eyeOpenness: number | null;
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
  smoothingAlpha: 0.3,
  stability: "locked",
  minCutoff: 0.4,
  beta: 1.5,
  dCutoff: 1,
  medianWindow: 5,
  lockRadius: 0.05,
  lockReleaseRadius: 0.1,
  lockDuration: 300,
  lockReleaseSamples: 2,
  holdConfidence: 0.2,
  fixationRadius: 40,
  fixationDuration: 150,
  dwellDuration: 700,
  trackingTimeout: 500,
  minConfidence: 0.1,
};
