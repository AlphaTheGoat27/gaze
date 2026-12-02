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
  /** EMA alpha, default 0.3 (lower = smoother, more lag) */
  smoothingAlpha: number;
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
  fixationRadius: 40,
  fixationDuration: 150,
  dwellDuration: 700,
  trackingTimeout: 500,
  minConfidence: 0.1,
};
