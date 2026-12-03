export { GazeProvider } from "./context/GazeProvider";
export type { GazeProviderProps } from "./context/GazeProvider";
export { useGaze } from "./hooks/useGaze";
export { useCalibration } from "./hooks/useCalibration";
export type { CalibrationControls } from "./hooks/useCalibration";
export { useDwell } from "./hooks/useDwell";
export { useGazeEvents } from "./hooks/useGazeEvents";
export type { GazeEventSubscriber } from "./hooks/useGazeEvents";
export { useGazeControls } from "./hooks/useGazeControls";
export type { GazeControls } from "./hooks/useGazeControls";
export { useHeadPose } from "./hooks/useHeadPose";
export { useGazeTuning } from "./hooks/useGazeTuning";
export type { GazeTuning, UseGazeTuningOptions } from "./hooks/useGazeTuning";
export { GazeTuningPanel, EYE_MODE_OPTIONS } from "./components/GazeTuningPanel";
export type { GazeTuningPanelProps } from "./components/GazeTuningPanel";
export {
  DEFAULT_GAZE_TUNING,
  GAZE_TUNING_STORAGE_KEY,
  GAZE_TUNING_SLIDER_RANGES,
  minCutoffFromSteadiness,
  steadinessFromMinCutoff,
  betaFromCatchUp,
  catchUpFromBeta,
  dCutoffFromMovementDetection,
  movementDetectionFromDCutoff,
  sanitizeGazeTuning,
  loadGazeTuning,
  saveGazeTuning,
  clearGazeTuning,
} from "./tuning/tuning-settings";
export type { GazeTuningSettings, GazeTuningStorage } from "./tuning/tuning-settings";
export { sanitizeGazeConfig, GAZE_CONFIG_LIMITS, EYE_MODES, isEyeMode, CAMERA_POSITIONS, isCameraPosition } from "./processor/sanitize-config";
export { GazeLock, DEFAULT_GAZE_LOCK, HOLD_RADIUS_RANGE, SACCADE_RELEASE_FACTOR, holdRadiusFor, autoFixationRadius } from "./lock/gaze-lock";
export type { GazeLockConfig, GazeLockInput, GazeLockOutput } from "./lock/gaze-lock";
export { fitPolynomial, fitCalibration, leaveOneOutError, POLYNOMIAL_MIN_DOTS, POLYNOMIAL_MIN_GAIN } from "./calibration/calibration-fit";
export type { CalibrationFit } from "./calibration/calibration-fit";
export { applyMapping, fitAffine, defaultCalibrationGrid } from "./calibration/calibration-math";
export type { AffineMapping, PolynomialMapping, CalibrationMapping, CalibrationPointData } from "./calibration/calibration-math";
export { DEFAULT_HIT_PADDING, DEFAULT_LEAVE_GRACE_MS } from "./dwell/dwell-manager";
export { EyeFusion, DEFAULT_EYE_FUSION } from "./fusion/eye-fusion";
export type { EyeFusionConfig, EyeFusionResult } from "./fusion/eye-fusion";
export { GazeDebugOverlay } from "./components/GazeDebugOverlay";
export { CalibrationOverlay } from "./calibration/CalibrationOverlay";
export type { CalibrationOverlayProps } from "./calibration/CalibrationOverlay";
export { CalibrationFailedError } from "./calibration/calibration-manager";
export type { CalibrationPhase, CalibrationUiState } from "./calibration/calibration-manager";
export { NoticeBanner } from "./components/NoticeBanner";
export type { NoticeBannerProps } from "./components/NoticeBanner";
export { useDiagnostics } from "./hooks/useDiagnostics";
export type { Diagnostics } from "./hooks/useDiagnostics";
export { formatDiagnosticEntry } from "./diagnostics/diagnostics-log";
export type { DiagnosticEntry, DiagnosticSource } from "./diagnostics/diagnostics-log";
export { DEFAULT_GAZE_CONFIG } from "./types";
export { DEFAULT_BLINK_HOLD, lookDownThresholdScale } from "./blink/blink-detector";
export type { BlinkHoldConfig } from "./blink/blink-detector";
export { DEFAULT_HEAD_COMPENSATION, DEFAULT_HEAD_GAINS } from "./head/head-compensator";
export type { HeadCompensationConfig, HeadGains, HeadStatus } from "./head/head-compensator";
export type { HeadPose, HeadPoseDelta } from "./head/head-pose";
export type { RecenterOptions, RecenterResult } from "./engine/gaze-runtime";
export type {
  CalibrationFailure,
  CalibrationFailureCode,
  CameraError,
  CameraErrorCode,
  CameraPosition,
  CalibrationQuality,
  CalibrationResult,
  CalibrationStatus,
  CameraStatus,
  DwellOptions,
  DwellRegion,
  DrivingEye,
  DwellState,
  EyeMode,
  EyeSample,
  EyeSide,
  GazeEvent,
  GazeEventHandler,
  GazeEventPayload,
  GazeInputSource,
  GazePoint,
  GazeProcessorConfig,
  GazeState,
  RawGazePoint,
} from "./types";
