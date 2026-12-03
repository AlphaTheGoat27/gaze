# Gaze Core API Reference

**Package:** `@gaze/core`  
**Version:** 0.1.0  
**Source of truth:** `gaze-core/src/index.ts` (main entry) and `gaze-core/src/test-utils/index.ts` (`@gaze/core/test-utils`).

All imports go through the package entry points:

```typescript
import { useGaze, GazeProvider } from "@gaze/core";
import { MockGazeProvider, emitGazeScript } from "@gaze/core/test-utils"; // tests only
```

Never import from `@gaze/core/src/...` or `@gaze/core/dist/...`.

> **Changes from the first draft of this document (step 01).** The implementation adds to the draft API and does not remove anything from it:
> - `GazeProvider` takes `autoStart`, `initialInputSource`, `calibrationOverlay` and `runtimeOptions` in addition to `config`.
> - `GazeState` adds `dwellProgress`, `fps`, `inputSource` and `error`.
> - `GazeProcessorConfig` adds `trackingTimeout` (default 500 ms) and `minConfidence` (default 0.1).
> - `CalibrationResult` adds an optional `score`.
> - New exports: `useGazeControls` (start/stop the camera, switch to the mouse fallback), `GazeDebugOverlay`, `CalibrationOverlay`, `CalibrationFailedError`, `DEFAULT_GAZE_CONFIG`, and the types `GazePoint`, `RawGazePoint`, `GazeInputSource`, `GazeEventHandler`, `DwellOptions`, `DwellState`, `CalibrationUiState`, `CalibrationControls`, `GazeControls`, `GazeEventSubscriber`, `GazeProviderProps`, `CalibrationOverlayProps`.
> - `@gaze/core/test-utils` adds `MockGazeEstimator`. `MockGazeProvider` takes optional `config` and `intervalMs`. `emitGazeScript` takes an optional target estimator. `MockGazeScript` adds optional `confidence`.

> **Head-movement compensation (additions only).** `useGazeControls()` gains `headCompensation`, `setHeadCompensation` and `recenter`. New exports: `useHeadPose`, `DEFAULT_HEAD_COMPENSATION`, `DEFAULT_HEAD_GAINS`, and the types `HeadPose`, `HeadPoseDelta`, `HeadStatus`, `HeadCompensationConfig`, `HeadGains`, `RecenterOptions`, `RecenterResult`. `RawGazePoint` gains an optional `pose`. `CalibrationOverlayProps` gains an optional `headMovementHint`. `MockGazeScript` gains an optional `pose`. Nothing was removed or renamed.

> **Stability and blink hold (additions).** `GazeProcessorConfig` gains `minCutoff`, `beta`, `dCutoff`, `medianWindow` and `holdConfidence`. `GazeState` gains `rawGaze`, `eyesClosed` and `eyeOpenness`. `useGazeControls()` gains `blinkHold`, `setBlinkHold`, `config` and `configure`. `RawGazePoint` and `MockGazeScript` gain an optional `eyeOpenness`. `GazeProvider` `runtimeOptions` accepts `blinkHold`. New exports: `DEFAULT_BLINK_HOLD` and the type `BlinkHoldConfig`.

> **Eye selection (additions only, after real-webcam testing).** The pointer no longer needs both eyes to agree. The WebGazer estimator now also trains one regression per eye with the same calibration, and a pure fusion stage in core combines them (see "Eye selection" below). `GazeProcessorConfig` gains `eyeMode` (`"auto" | "both" | "left" | "right"`, default `"auto"`). `GazeState` gains `drivingEye`, `eyeConfidence` and `eyePoints`. `GazeTuningSettings` gains `eyeMode`, and `GazeTuningPanel` gains an "Eye to follow" choice (saved under the same `"gaze:tuning"` key; old saves without it load as `"auto"`). `RawGazePoint` and `MockGazeScript` gain optional `leftEye` and `rightEye`. New exports: `EyeFusion`, `DEFAULT_EYE_FUSION`, `EYE_MODES`, `isEyeMode`, `EYE_MODE_OPTIONS`, and the types `EyeMode`, `EyeSide`, `EyeSample`, `DrivingEye`, `EyeFusionConfig`, `EyeFusionResult`. Nothing was removed or renamed. Source-compatibility note: `eyeMode` is a required field of `GazeProcessorConfig` and `GazeTuningSettings`, and the three new fields are required in `GazeState`. Code that builds a complete object of one of these types by hand needs the new field. No application does.
>
> **One smoothing mode, user tuning (breaking, before the API freeze).** After real-webcam testing, adaptive smoothing (median spike filter plus One Euro filter) is the only smoothing. Removed: `GazeProcessorConfig.smoothingAlpha` (the fixed-alpha EMA had no remaining use), `stability`, `lockRadius`, `lockReleaseRadius`, `lockDuration` and `lockReleaseSamples`, `GazeState.isLocked`, and the type `GazeStabilityMode`. No application used any of them. Smoothing values passed to `config` or `configure` are now clamped to `GAZE_CONFIG_LIMITS`. New exports: `GazeTuningPanel`, `useGazeTuning`, `DEFAULT_GAZE_TUNING`, `GAZE_TUNING_STORAGE_KEY`, `GAZE_TUNING_SLIDER_RANGES`, the slider mapping functions, `sanitizeGazeTuning`, `loadGazeTuning`, `saveGazeTuning`, `clearGazeTuning`, `sanitizeGazeConfig`, `GAZE_CONFIG_LIMITS` and the types `GazeTuningSettings`, `GazeTuningStorage`, `GazeTuning`, `UseGazeTuningOptions`, `GazeTuningPanelProps`. `@gaze/core/test-utils` adds `FAST_SMOOTHING_CONFIG`.

> **Calibration without a face gate (behaviour change, additive API).** The first calibration dot now shows as soon as the camera stream is active. The face check that showed "We can't see your face" is off by default and only runs with `GazeRuntimeOptions.requireFace: true`. Calibration trains the estimator on a timer while a dot has no samples, so the first run works (before, WebGazer made no predictions until something trained it, so the first run got no samples and only a second run worked). A dot with too few samples gets more time and is then skipped instead of failing the run. `CalibrationOptions` gains `pointDurationMs`, `maxExtraMsPerPoint` and `trainWithoutSamples`; the defaults are now 400 ms settle and 1 600 ms sampling (2 000 ms per dot). `CalibrationUiState` gains an optional `pointDurationMs`, and the overlay shows a countdown ring. `CalibrationPhase` gains `"loading-model"` (only with `requireFace`). `GazeState.faceDetected` now follows FaceMesh landmarks as well as predictions. Off-screen gaze (more than 0.1 screen widths outside) holds the pointer instead of pinning it to the edge. Nothing was removed or renamed.

> **Lock-on, dwell tolerance and camera above the screen (additions only).** Built on the existing pipeline; nothing was removed or renamed.
> - The default `dwellDuration` is now **800 ms** (was 700), for every app.
> - **Pointer hold.** While you stare, the shown pointer (`GazeState.gaze`) eases onto a stable anchor and stays there through small eye movements; a clear look away frees it with an 80 ms ease. Near a registered dwell region it snaps onto the region centre. See "Pointer hold" below. `gaze:move` payloads are unchanged, so FLIGHT steering is not affected.
> - **Dwell tolerance.** A dwell in progress survives gaze up to `hitPadding` (16 px) outside its region and excursions up to `leaveGraceMs` (250 ms); time outside is not counted. A neighbouring region cannot take an active dwell over at the shared edge. Cooldown and "no double fire" are unchanged.
> - **Camera above the screen.** `cameraPosition` (default `"top"`): calibration may use a second-order fit that bends along y, kept only when it beats the affine fit on leave-one-dot-out error; the grid's outer dots move to 8 % and 92 %; looking at the bottom of the screen is not read as closed eyes; a bottom overshoot up to 0.2 screen heights still moves the pointer.
> - **Screen-scaled fixation radius.** `fixationRadius` now defaults to 0, meaning max(30 px, 3 % of the shorter screen side).
> - `GazeProcessorConfig` gains `holdPointer`, `holdStrength`, `snapToObjects`, `cameraPosition`, `hitPadding`, `leaveGraceMs`. `GazeState` gains `isHolding`, `holdRadius`. `GazeTuningSettings` gains `holdPointer`, `holdStrength`, `snapToObjects` (same `"gaze:tuning"` key; old saves load with the defaults). `BlinkHoldConfig` gains optional `lookDownScale`. `CalibrationOptions` gains optional `cameraPosition`. `GAZE_CONFIG_LIMITS` gains `holdStrength`, `fixationRadius`, `hitPadding`, `leaveGraceMs`. `FAST_SMOOTHING_CONFIG` (test-utils) adds `holdPointer: false`.
> - New exports: `GazeLock`, `DEFAULT_GAZE_LOCK`, `HOLD_RADIUS_RANGE`, `SACCADE_RELEASE_FACTOR`, `holdRadiusFor`, `autoFixationRadius`, `fitPolynomial`, `fitCalibration`, `leaveOneOutError`, `POLYNOMIAL_MIN_DOTS`, `POLYNOMIAL_MIN_GAIN`, `applyMapping`, `fitAffine`, `defaultCalibrationGrid`, `DEFAULT_HIT_PADDING`, `DEFAULT_LEAVE_GRACE_MS`, `lookDownThresholdScale`, `CAMERA_POSITIONS`, `isCameraPosition`, and the types `CameraPosition`, `GazeLockConfig`, `GazeLockInput`, `GazeLockOutput`, `CalibrationFit`, `AffineMapping`, `PolynomialMapping`, `CalibrationMapping`, `CalibrationPointData`.
> - Source-compatibility note: the new `GazeProcessorConfig`, `GazeState` and `GazeTuningSettings` fields are required. Code that builds a complete object of one of these types by hand needs them. No application does.

---

## Exports at a glance

| Export | Kind | Purpose |
|---|---|---|
| `GazeProvider` | component | Creates the gaze runtime and renders the calibration overlay |
| `useGaze` | hook | Current `GazeState` |
| `useCalibration` | hook | Start or reset calibration |
| `useDwell` | hook | Register dwell regions, read their progress |
| `useGazeEvents` | hook | Subscribe to `GazeEvent`s |
| `useGazeControls` | hook | Start or stop tracking, switch webcam or mouse input, turn head compensation on or off, recenter |
| `useHeadPose` | hook | Live head pose, its change since calibration and the correction being applied |
| `useGazeTuning` | hook | Read and change the user tuning (eye to follow, steadiness, catch-up speed, blink hold, head compensation) with localStorage persistence |
| `GazeTuningPanel` | component | Collapsible side panel for the user tuning, plain-language labels |
| `GazeDebugOverlay` | component | Developer overlay: cursor, status, dwell readout |
| `CalibrationOverlay` | component | The calibration UI (`GazeProvider` already renders it) |
| `CalibrationFailedError` | class | Rejection type of `useCalibration().start()`. Has a `code` (`CalibrationFailureCode`) |
| `useDiagnostics` | hook | In-memory log of start-up and calibration events, with a copy-ready text form |
| `NoticeBanner` | component | Message box with a suggested fix and a retry button. The calibration overlay uses it; apps can too |
| `formatDiagnosticEntry` | function | One `DiagnosticEntry` as a text line |
| `DEFAULT_GAZE_CONFIG` | const | Default `GazeProcessorConfig` |
| `DEFAULT_HEAD_COMPENSATION` | const | Default `HeadCompensationConfig` |
| `DEFAULT_HEAD_GAINS` | const | Default pose-to-gaze gains, used until calibration learns its own |
| `DEFAULT_BLINK_HOLD` | const | Default `BlinkHoldConfig` |
| `DEFAULT_GAZE_TUNING` | const | Default `GazeTuningSettings` (the adaptive defaults) |
| `GAZE_TUNING_STORAGE_KEY` | const | `"gaze:tuning"`, the localStorage key |
| `GAZE_TUNING_SLIDER_RANGES` | const | Value range covered by each tuning slider |
| `minCutoffFromSteadiness`, `steadinessFromMinCutoff`, `betaFromCatchUp`, `catchUpFromBeta`, `dCutoffFromMovementDetection`, `movementDetectionFromDCutoff` | functions | Slider position (0 to 100) to value and back |
| `sanitizeGazeTuning`, `loadGazeTuning`, `saveGazeTuning`, `clearGazeTuning` | functions | Validate and persist tuning settings |
| `sanitizeGazeConfig`, `GAZE_CONFIG_LIMITS` | function, const | Clamp smoothing values into their valid ranges and reject an unknown `eyeMode` |
| `EyeFusion`, `DEFAULT_EYE_FUSION` | class, const | The pure fusion stage that turns the two eye estimates into one point. Usable on its own and in tests |
| `EYE_MODES`, `isEyeMode`, `EYE_MODE_OPTIONS` | const, function, const | The four eye modes, a type guard, and the panel's labels |
| `GazeLock`, `DEFAULT_GAZE_LOCK`, `HOLD_RADIUS_RANGE`, `SACCADE_RELEASE_FACTOR`, `holdRadiusFor`, `autoFixationRadius` | class, consts, functions | The pure pointer-hold stage the engine uses, and the screen-scaled radii. Usable on its own and in tests |
| `fitCalibration`, `fitPolynomial`, `leaveOneOutError`, `POLYNOMIAL_MIN_DOTS`, `POLYNOMIAL_MIN_GAIN` | functions, consts | Calibration fit selection: affine or second-order, guarded by leave-one-dot-out error |
| `applyMapping`, `fitAffine`, `defaultCalibrationGrid` | functions | Apply a calibration mapping, the affine least-squares fit, and the 9-dot grid |
| `DEFAULT_HIT_PADDING`, `DEFAULT_LEAVE_GRACE_MS` | consts | Dwell tolerance defaults (16 px, 250 ms) |
| `lookDownThresholdScale` | function | Closed-eye threshold scale for a pointer height with the camera above the screen |
| `CAMERA_POSITIONS`, `isCameraPosition` | const, function | The three camera positions and a type guard |
| Types | | `GazeState`, `GazeEvent`, `GazeEventPayload`, `GazeEventHandler`, `GazePoint`, `RawGazePoint`, `GazeInputSource`, `GazeProcessorConfig`, `EyeMode`, `EyeSide`, `EyeSample`, `DrivingEye`, `EyeFusionConfig`, `EyeFusionResult`, `BlinkHoldConfig`, `GazeTuningSettings`, `GazeTuningStorage`, `GazeTuning`, `UseGazeTuningOptions`, `GazeTuningPanelProps`, `CameraPosition`, `GazeLockConfig`, `GazeLockInput`, `GazeLockOutput`, `CalibrationFit`, `AffineMapping`, `PolynomialMapping`, `CalibrationMapping`, `CalibrationPointData`, `DwellRegion`, `DwellOptions`, `DwellState`, `CalibrationResult`, `CalibrationQuality`, `CalibrationStatus`, `CalibrationUiState`, `CalibrationPhase`, `CalibrationFailure`, `CalibrationFailureCode`, `CameraError`, `CameraErrorCode`, `DiagnosticEntry`, `DiagnosticSource`, `Diagnostics`, `NoticeBannerProps`, `CameraStatus`, `CalibrationControls`, `GazeControls`, `GazeEventSubscriber`, `GazeProviderProps`, `CalibrationOverlayProps`, `HeadPose`, `HeadPoseDelta`, `HeadStatus`, `HeadCompensationConfig`, `HeadGains`, `RecenterOptions`, `RecenterResult` |

---

## `<GazeProvider>`

Wraps your application and creates the camera, estimator, calibration, processor, fixation, dwell and event modules. It must be an ancestor of any component that calls a gaze hook. Using a hook outside it throws `Gaze hooks must be used inside <GazeProvider>`.

```typescript
interface GazeProviderProps {
  config?: Partial<GazeProcessorConfig>;
  /** Start camera and tracking on mount. Default false: call useGazeControls().start() from a user action. */
  autoStart?: boolean;
  /** "mouse" starts in the no-camera fallback. Default "webcam". */
  initialInputSource?: "webcam" | "mouse";
  /** Show the calibration overlay while calibration runs. Default true. */
  calibrationOverlay?: boolean;
  /** Advanced: override runtime wiring (custom estimators, tests). Apps normally leave this unset. */
  runtimeOptions?: Omit<GazeRuntimeOptions, "config" | "inputSource">;
  children: React.ReactNode;
}
```

The camera is not requested on mount unless `autoStart` is true, because browsers expect a user gesture before a permission prompt.

**Usage:**
```tsx
"use client";
import { GazeProvider } from "@gaze/core";

export function Providers({ children }: { children: React.ReactNode }) {
  return <GazeProvider config={{ dwellDuration: 800 }}>{children}</GazeProvider>;
}
```

---

## `useGaze()`

Returns the current gaze state. Re-renders on every update.

```typescript
function useGaze(): GazeState;

interface GazeState {
  cameraStatus: CameraStatus;
  calibrationStatus: CalibrationStatus;
  calibrationQuality: CalibrationQuality | null;
  gaze: { x: number; y: number } | null; // normalized 0-1, null when tracking is lost
  confidence: number;                    // 0-1
  isFixating: boolean;
  isHolding: boolean;                    // the pointer is held on a fixation anchor (gaze is the anchor, or a snapped region centre). false when holdPointer is off
  holdRadius: number;                    // pixels the eyes may wander before the hold lets go; 0 when not holding (debug views)
  rawGaze: { x: number; y: number } | null; // calibrated, head-compensated gaze before smoothing (debug views)
  eyesClosed: boolean;                   // eyes closed for at least blinkHold.minClosedMs, face still visible
  eyeOpenness: number | null;            // latest eye aspect ratio, null without a face mesh (mouse, mock)
  drivingEye: "left" | "right" | "both" | null; // which eye the pointer follows now. null without per-eye estimates or while tracking is lost
  eyeConfidence: { left: number; right: number } | null; // trust in each eye, 0-1. null without per-eye estimates
  eyePoints: { left: GazePoint | null; right: GazePoint | null } | null; // each eye's own point after calibration and head compensation (debug views)
  dwellProgress: Record<string, number>; // regionId -> 0-1
  isTracking: boolean;
  fps: number;                           // raw samples in the last second
  inputSource: GazeInputSource;          // "webcam" | "mouse"
  error: string | null;                  // last start-up error message, e.g. "Camera permission was blocked."
  cameraError: CameraError | null;       // the same problem with a code and a suggested fix. null when there is none
  faceDetected: boolean;                 // webcam: FaceMesh landmarks changed in the last 1.5 s, or gaze predictions arrived recently. true while mouse input runs. Informational only: nothing blocks on it
}

interface CameraError {
  code: CameraErrorCode;
  message: string;                       // plain language, safe to show
  hint: string;                          // what the user can try
}
type CameraErrorCode =
  | "permission-denied" | "no-camera" | "camera-in-use" | "constraints" | "insecure-context"
  | "unsupported" | "tracker-load-failed" | "tracker-start-failed" | "disconnected" | "unknown";
```

| `cameraError.code` | Cause | `cameraStatus` |
|---|---|---|
| `permission-denied` | `NotAllowedError`: the user or browser blocked the camera | `denied` |
| `insecure-context` | `SecurityError` or a page that is not https or localhost | `denied` |
| `no-camera` | `NotFoundError`: no webcam | `error` |
| `camera-in-use` | `NotReadableError` or `AbortError`: another app or tab holds the camera | `error` |
| `constraints` | `OverconstrainedError`: the camera cannot meet the video settings | `error` |
| `unsupported` | The browser has no `getUserMedia` | `error` |
| `tracker-load-failed` | The WebGazer code could not be loaded | `error` |
| `tracker-start-failed` | WebGazer failed to begin for another reason | `error` |
| `disconnected` | The camera was unplugged or its track ended while running | `disconnected` |
| `unknown` | Anything else; the browser text is added to the message | `error` |

A start-up problem also fires the `gaze:error` event (payload `CameraError`). `start()` never throws.

`gaze.x` and `gaze.y` are normalized 0 to 1 relative to the viewport (0,0 is top-left, 1,1 is bottom-right).

---

## `useGazeControls()`

Starts and stops tracking and switches between the webcam and the mouse fallback.

```typescript
function useGazeControls(): GazeControls;

interface GazeControls {
  inputSource: GazeInputSource;
  error: string | null;
  /** Starts camera + estimator (or the mouse fallback). Never throws; check `error` and cameraStatus. */
  start(): Promise<void>;
  stop(): void;
  /** Stops, switches, resets calibration, and restarts if tracking was running. */
  setInputSource(source: GazeInputSource): Promise<void>;
  /** Whether head-movement compensation is on (default true). */
  headCompensation: boolean;
  setHeadCompensation(enabled: boolean): void;
  /**
   * One-point drift correction. Show a dot at `target` (default screen centre, 0.5 / 0.5), call this, and
   * the user looks at the dot. Rejects when tracking is not running or too few samples arrive.
   */
  recenter(target?: GazePoint, options?: RecenterOptions): Promise<RecenterResult>;
  /** Whether blink hold is on (default true). */
  blinkHold: boolean;
  setBlinkHold(enabled: boolean): void;
  /** Current processor settings, including the smoothing tuning values. */
  config: GazeProcessorConfig;
  /** Change processor settings while running, e.g. configure({ minCutoff: 0.6 }). Smoothing values are clamped. */
  configure(config: Partial<GazeProcessorConfig>): void;
}

interface RecenterOptions {
  settleMs?: number;   // ms to find the target before samples count, default 600
  sampleMs?: number;   // ms of sampling, default 1000
  minSamples?: number; // fewer than this rejects, default 5
}

interface RecenterResult {
  offset: GazePoint;   // offset now added to gaze: target minus the mean calibrated gaze, normalized
  samples: number;
}
```

In mouse mode the pointer position stands in for gaze, and the whole pipeline (smoothing, fixation, dwell, events) runs unchanged. Every app uses this for its mouse fallback. In mouse mode `recenter()` resolves at once with a zero offset.

---

## `useHeadPose()`

WebGazer reads only the eyes, so a head move after calibration moves the pointer. `@gaze/core` reads the head pose from the face landmarks, subtracts the estimated effect of the move, and lowers confidence when the head is too far from where it was at calibration. It is on by default and needs no code in an app. `useHeadPose()` exposes its state for debug panels and re-renders every frame.

```typescript
function useHeadPose(): HeadStatus;

interface HeadStatus {
  enabled: boolean;
  calibrated: boolean;             // a reference pose exists
  pose: HeadPose | null;           // smoothed current pose, null without a webcam face
  reference: HeadPose | null;      // mean pose during calibration, or at the last recenter
  delta: HeadPoseDelta | null;     // change from the reference
  correction: GazePoint;           // shift added to gaze this frame (pose part plus recenter offset)
  bias: GazePoint;                 // offset from the last recenter
  learned: { x: boolean; y: boolean }; // gains learned in calibration (false = defaults)
  confidenceFactor: number;        // 1 near the reference pose, 0 at the limits
}

interface HeadPose {
  x: number; y: number;  // eye midpoint as a fraction of the camera frame
  scale: number;         // eye-corner distance as a fraction of frame width (grows when closer)
  yaw: number; pitch: number; roll: number; // radians, approximate
}

interface HeadPoseDelta {
  dx: number; dy: number;  // shift in inter-eye distances
  dScale: number;          // ln(scale / reference scale)
  dYaw: number; dPitch: number; dRoll: number;
}

/** Pass partial values through GazeProvider runtimeOptions={{ headCompensation: { ... } }}. */
interface HeadCompensationConfig {
  enabled: boolean;         // default true
  poseSmoothing: number;    // EMA alpha on the pose, default 0.4
  maxCorrection: number;    // largest pose correction per axis, default 0.3
  hardLimits: { translation: number; scale: number; rotation: number }; // default 2 eye widths, 0.35 (ln), 0.6 rad
  softFraction: number;     // confidence starts falling at this fraction of a limit, default 0.5
  defaultGains: HeadGains;  // used where calibration saw too little head movement
  minImprovement: number;   // a fitted axis must cut error by this fraction, default 0.1
}

interface HeadGains { x: readonly number[]; y: readonly number[] } // six gains: dx, dy, dScale, dYaw, dPitch, dRoll
```

Behaviour: past the hard limits the confidence factor is 0, samples are dropped, and `gaze:lost` fires after `trackingTimeout`, so an app that freezes on loss (FLIGHT) freezes. Mouse input and the mock provider give no pose, so compensation does nothing there. Landmarks and pose stay in the browser and are never stored or sent. The automated tests check the math with scripted poses only. Whether the pointer stays on target when a real head moves has to be checked with a real webcam (see `gaze-core/README.md`, section Head movement).

---

## `useCalibration()`

Controls the 9-point (3x3) calibration flow.

```typescript
function useCalibration(): CalibrationControls;

interface CalibrationControls {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  /** Finer than `status`: "starting-camera", "collecting", "complete", "failed", "idle". With requireFace also "loading-model", "waiting-for-face" and "paused" (face lost). */
  phase: CalibrationPhase;
  /** Why the last run failed. null unless `status` is "failed". */
  failure: CalibrationFailure | null;
  /** Opens the calibration overlay and resolves when all points are done. Rejects with CalibrationFailedError. */
  start(): Promise<CalibrationResult>;
  reset(): void;
  /** Cancels a running calibration. It ends as "failed" with code "cancelled" and the overlay closes. */
  cancel(): void;
}

interface CalibrationFailure {
  code: CalibrationFailureCode;
  message: string;   // for example "We can't see your face. Check lighting and that your camera isn't covered."
  hint: string;
}
type CalibrationFailureCode = "not-ready" | "no-face" | "camera-stopped" | "too-few-samples" | "cancelled" | "error";

type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";

interface CalibrationResult {
  quality: CalibrationQuality;
  timestamp: number;
  /** Lower is better: mean fit error plus mean sample spread, in normalized units. */
  score?: number;
}
```

`start()` starts the camera if needed and waits for it. The overlay says "Starting camera...", and the first dot appears as soon as the camera stream is active. There is no face check by default: calibration never fails with `no-face` unless an app opts in with `runtimeOptions={{ requireFace: true }}` (then the overlay shows "Loading face tracking model...", then "Looking for your face...", and pauses a dot while the face is lost). Each dot stays on screen for `pointDurationMs` (default 2 000 ms, of which the first `settleMs`, default 400 ms, lets the eyes land before samples count), so 9 dots take about 18 s. A shrinking ring on the dot shows the time left. While a dot has no gaze samples, calibration trains the estimator on that dot every 100 ms, because WebGazer predicts nothing until it has training data. A dot that still has too few samples stays up to 10 s longer (after 3 s a short "Still collecting at this dot" note appears) and is then skipped. If fewer than 3 dots got samples, the run still completes as `"poor"` without a correction. Real problems still end as `status: "failed"` with a `failure` (no camera, camera stopped, cancelled, unexpected error), and the overlay stays open with Retry and Cancel. `start()` then rejects with `CalibrationFailedError`, which has the same `code`. A poor fit is reported but not applied. When a run completes, the diagnostics log records "calibration applied" with the sample count per dot.

Set the timings through the provider:

```tsx
<GazeProvider runtimeOptions={{ calibration: { pointDurationMs: 3000, settleMs: 600 } }}>
```

`calibration` takes `CalibrationOptions`: `pointDurationMs` (total time per dot, including settle), `settleMs`, `sampleMs` (sampling time, ignored when `pointDurationMs` is set), `minSamplesPerPoint` (default 5), `maxExtraMsPerPoint` (extra time for a dot with too few samples, runtime default 10 000; 0 fails the run at that dot instead), `trainWithoutSamples` (runtime default: on when a camera is used), `grid`, `pollMs` and `cameraPosition` (a function returning the `CameraPosition`; the runtime passes the engine's `config.cameraPosition`). In mouse mode `start()` resolves with `"good"` right away and shows no overlay. `reset()` cancels a running calibration quietly and goes back to `"idle"`; its `start()` promise rejects with `CalibrationFailedError("Calibration cancelled")`. `cancel()` does the same but ends as `"failed"` with code `"cancelled"`.

---

## `useDwell(regions, options?)`

Registers interaction regions and returns their dwell progress.

```typescript
function useDwell(regions: DwellRegion[], options?: DwellOptions): DwellState;

interface DwellRegion {
  id: string;
  x: number;        // pixels from the viewport's left edge
  y: number;        // pixels from the viewport's top edge
  width: number;
  height: number;
  dwellDuration?: number;  // ms, overrides config.dwellDuration
}

interface DwellOptions {
  cooldown?: number;  // ms before the same region can re-trigger, default 1000
}

interface DwellState {
  progress: Record<string, number>;   // regionId -> 0-1
  activeRegionId: string | null;      // region currently filling
  completedRegionId: string | null;   // most recently completed region
}
```

Behaviour: a dwell starts when gaze enters a region's exact bounds. When regions overlap, the smallest one containing the point wins. Once a region owns a dwell it is tolerant:

- **Hit padding.** Gaze up to `hitPadding` (default 16 px) outside the owner still counts as inside.
- **Leave grace.** Gaze further out pauses the timer for up to `leaveGraceMs` (default 250 ms). Coming back resumes it; time outside is never counted, so completion still needs the full dwell duration inside. Past the grace, progress resets.
- **Owner hysteresis.** While gaze is within 1.5 x `hitPadding` (24 px) of the owner, a neighbouring or smaller overlapping region cannot take the dwell over. A clear move into another region hands over at once.

A completed region does not fire again until gaze has really left it (past the grace) and the cooldown has passed. Progress pauses while tracking is lost. While the pointer hold is active, dwell reads the hold anchor (the mean of the real gaze, never a snapped region centre) as long as the live point is inside the hold radius, so the dwell follows what the user sees.

**Usage in FIND and JUDGE (800 ms is the default for every app, so `dwellDuration` can be left out):**
```typescript
const { progress, completedRegionId } = useDwell(sceneObjects.map((obj) => ({ id: obj.id, ...obj.region })));
```

**Per-region override, if an app ever needs one:**
```typescript
const { progress } = useDwell(objects.map((obj) => ({ id: obj.id, ...obj.region, dwellDuration: 800 })));
```

---

## `useGazeEvents()`

Subscribes to gaze events. `on` returns an unsubscribe function.

```typescript
function useGazeEvents(): GazeEventSubscriber;

interface GazeEventSubscriber {
  on: <E extends GazeEvent>(event: E, handler: GazeEventHandler<E>) => () => void;
}
```

**Usage in FLIGHT:**
```typescript
const { on } = useGazeEvents();

useEffect(() => on("gaze:move", ({ x, y }) => flightController.updateGazeInput(x, y)), [on]);
```

---

## Event types

```typescript
type GazeEvent =
  | "gaze:move"            // payload: { x, y, confidence }   smoothed, normalized; not emitted for held samples (blink, low confidence)
  | "gaze:fixation"        // payload: { x, y, duration }     normalized, ms
  | "gaze:dwell-start"     // payload: { regionId }
  | "gaze:dwell-progress"  // payload: { regionId, progress } 0-1
  | "gaze:dwell-complete"  // payload: { regionId }
  | "gaze:lost"            // payload: { timestamp }  within trackingTimeout (500 ms) of the last valid sample, or at once on camera disconnect
  | "gaze:restored"       // payload: { timestamp }
  | "gaze:error";          // payload: CameraError { code, message, hint }  camera or tracker failed to start, or the camera was lost

type GazeEventPayload<E extends GazeEvent>; // payload type for event E
type GazeEventHandler<E extends GazeEvent> = (payload: GazeEventPayload<E>) => void;
```

---

## `GazeProcessorConfig`

Passed to `<GazeProvider config={...}>` to override defaults. `DEFAULT_GAZE_CONFIG` holds the defaults.

```typescript
interface GazeProcessorConfig {
  minCutoff: number;         // Hz, One Euro cutoff while gaze is still, default 0.4 (lower = steadier, slower on small moves). Clamped to 0.05..3
  beta: number;              // One Euro cutoff gain per viewport height per second, default 1.5 (higher = quicker catch-up). Clamped to 0..20
  dCutoff: number;           // Hz, cutoff of the speed estimate, default 1. Clamped to 0.1..5
  medianWindow: number;      // samples in the spike-rejecting median, default 5 (1 = off). Rounded, clamped to 1..15
  holdConfidence: number;    // samples under this (but over minConfidence) hold the position, default 0.2. Clamped to 0..1
  fixationRadius: number;    // pixels; default 0 = automatic: max(30, 3% of the shorter screen side), 30 px at 1280x800, about 43 px at 2560x1440. A started fixation ends at 1.5x this. Clamped to 0..400
  fixationDuration: number;  // ms, default 150
  dwellDuration: number;     // ms, default 800
  trackingTimeout: number;   // ms without a valid sample before gaze:lost, default 500
  minConfidence: number;     // samples below this confidence are ignored, default 0.1
  eyeMode: EyeMode;          // which eye drives the pointer, default "auto". Changes live, no recalibration. Unknown values become "auto"
  holdPointer: boolean;      // hold the shown pointer still while you stare, default true. Live
  holdStrength: number;      // 0 (light) to 1 (strong): hold radius 6% to 16% of the shorter screen side, default 0.5 (11%, 88 px at 1280x800). Clamped to 0..1
  snapToObjects: boolean;    // while held, snap the pointer onto a nearby registered dwell region's centre, default true
  cameraPosition: CameraPosition; // "top" (default) | "bottom" | "unknown". See "Camera above the screen"
  hitPadding: number;        // pixels a dwell in progress tolerates outside its region, default 16. Clamped to 0..200
  leaveGraceMs: number;      // ms a dwell in progress survives outside its region, default 250. Clamped to 0..2000
}
type CameraPosition = "top" | "bottom" | "unknown";

const GAZE_CONFIG_LIMITS: { minCutoff, beta, dCutoff, medianWindow, holdConfidence, holdStrength, fixationRadius, hitPadding, leaveGraceMs }; // each { min, max }
const CAMERA_POSITIONS: readonly CameraPosition[]; // ["top", "bottom", "unknown"]
function isCameraPosition(value: unknown): value is CameraPosition;
function sanitizeGazeConfig(config: GazeProcessorConfig): GazeProcessorConfig; // clamps; NaN/Infinity -> default; wrong booleans and unknown camera positions -> default
```

**Eye selection.** `eyeMode` chooses which eye the pointer follows: `"auto"` (default) weights the more reliable eye and sticks with it unless the other is clearly better for a while, `"both"` is a reliability-weighted blend, `"left"` and `"right"` follow that eye only (the user's own left and right, not the camera image's). Change it with `useGazeControls().configure({ eyeMode: "left" })` or, for end users, the "Eye to follow" choice in `GazeTuningPanel`. In `"auto"` and `"both"` the output never drops out when the eyes disagree: it follows the more reliable eye. With a mouse input, or a WebGazer that cannot take extra regressions, there are no per-eye estimates and `eyeMode` has no effect.

**Smoothing.** There is one smoothing behaviour. Each sample goes through a 5-sample rolling median that drops single-frame spikes, then a One Euro filter. The filter smooths heavily while gaze is slow and lightly while it moves fast, so the pointer is steady on one spot and still follows a jump within about 200 ms at the defaults. x is scaled by the aspect ratio, so the speed term is the same in every direction. `holdConfidence` samples do not refresh the loss timer, so a stream of only doubtful samples still ends in `gaze:lost`. Change values at runtime with `useGazeControls().configure({ minCutoff })` or, for end users, `GazeTuningPanel`. The engine clamps every smoothing value with `sanitizeGazeConfig`, both at construction and in `configure`. The defaults were chosen against scripted noise and then confirmed as comfortable by one user on one webcam. They are not verified across hardware.

---

## User tuning: `GazeTuningPanel` and `useGazeTuning()`

A collapsible side panel that lets each user adjust how the pointer feels. Changes apply live, with no recalibration. They are saved in `localStorage` under `"gaze:tuning"` and restored when the page loads. Only the nine numbers, booleans and eye-mode choice in `GazeTuningSettings` are stored, never camera data. Render it anywhere inside `GazeProvider`. It sits at z-index 40: above the gaze cursor (30), below the calibration overlay (50). Every control is a native `<input>` with a `<label>`, so it works with the keyboard (Tab, arrow keys, Home and End) and screen readers. Every target is at least 48 px (3rem) tall.

| Panel label | Setting | Slider direction | Helper text (shortened) |
|---|---|---|---|
| Steadiness | `minCutoff` (Hz) | left "More responsive", right "More steady". Inverted: right = lower Hz | Higher holds the pointer still on one spot, but reacts a little slower to small movements |
| Catch-up speed | `beta` | left "Smoother", right "Quicker" | How quickly the pointer catches up when you look somewhere new |
| Eye to follow | `eyeMode` | radio group: "Automatic (best eye)", "Both eyes", "Left eye only", "Right eye only" | If the pointer is hard to control, try following just one eye. Applies right away |
| Hold pointer when eyes close | `blinkHold` | checkbox | Keeps the pointer where you last looked during a blink |
| Follow head movement | `headCompensation` | checkbox | Corrects for small head movements after calibration |
| Locking on > Hold the pointer still when I stare | `holdPointer` | checkbox | When you look at one thing, the pointer settles and stays put, even while your eyes make small movements |
| Locking on > Hold strength | `holdStrength` (0 to 1) | left "Light", right "Strong". Linear: position / 100 | How far your eyes can wander around an object before the pointer lets go |
| Locking on > Snap to objects | `snapToObjects` | checkbox | While the pointer is held near something you can select, it moves onto the middle of it |
| Advanced > Movement detection | `dCutoff` (Hz) | left "Calmer", right "Quicker" | How fast the pointer notices that you started or stopped moving |

Each slider runs 0 to 100 and shows its position next to the label. The technical name and value (for example `minCutoff 0.40 Hz`) appear as small secondary text and as the slider tooltip. The scales are logarithmic and centred on the defaults, so every slider starts at 50:

| Slider | Position 0 | Position 50 (default) | Position 100 |
|---|---|---|---|
| Steadiness | `minCutoff` 1.6 Hz | 0.4 Hz | 0.1 Hz |
| Catch-up speed | `beta` 0.15 | 1.5 | 15 |
| Movement detection | `dCutoff` 0.2 Hz | 1 Hz | 5 Hz |
| Hold strength | `holdStrength` 0 (hold radius 6% of the shorter side) | 0.5 (11%) | 1 (16%) |

"Reset to defaults" restores `DEFAULT_GAZE_TUNING` and deletes the saved copy. It is disabled while everything is already at the defaults.

```typescript
interface GazeTuningPanelProps {
  defaultOpen?: boolean;                   // default false
  open?: boolean;                          // controlled open state
  onOpenChange?: (open: boolean) => void;
  side?: "left" | "right";                 // default "right"
  persist?: boolean;                       // default true
  storage?: GazeTuningStorage | null;      // default window.localStorage; null = do not save
}
function GazeTuningPanel(props: GazeTuningPanelProps): JSX.Element;

interface GazeTuningSettings {
  minCutoff: number;        // Hz
  beta: number;
  dCutoff: number;          // Hz
  blinkHold: boolean;
  headCompensation: boolean;
  eyeMode: EyeMode;         // "auto" | "both" | "left" | "right"
  holdPointer: boolean;     // "Hold the pointer still when I stare"
  holdStrength: number;     // 0 (Light) to 1 (Strong)
  snapToObjects: boolean;   // "Snap to objects"
}
const DEFAULT_GAZE_TUNING: Readonly<GazeTuningSettings>; // { minCutoff: 0.4, beta: 1.5, dCutoff: 1, blinkHold: true, headCompensation: true, eyeMode: "auto", holdPointer: true, holdStrength: 0.5, snapToObjects: true }
const GAZE_TUNING_STORAGE_KEY = "gaze:tuning";
type GazeTuningStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

interface UseGazeTuningOptions {
  persist?: boolean;                  // default true
  storage?: GazeTuningStorage | null; // default window.localStorage
}
interface GazeTuning {
  settings: GazeTuningSettings;            // what the engine uses right now
  defaults: Readonly<GazeTuningSettings>;
  isDefault: boolean;
  update(partial: Partial<GazeTuningSettings>): void; // clamps, applies live, saves
  reset(): void;                                       // defaults, deletes the saved copy
}
function useGazeTuning(options?: UseGazeTuningOptions): GazeTuning;

// Slider position (0..100) <-> value
function minCutoffFromSteadiness(position: number): number;
function steadinessFromMinCutoff(minCutoff: number): number;
function betaFromCatchUp(position: number): number;
function catchUpFromBeta(beta: number): number;
function dCutoffFromMovementDetection(position: number): number;
function movementDetectionFromDCutoff(dCutoff: number): number;
const GAZE_TUNING_SLIDER_RANGES: { steadiness, catchUp, movementDetection }; // each { min, max }

// Persistence helpers. None of them throw; blocked storage just means nothing is saved.
function sanitizeGazeTuning(input: unknown): GazeTuningSettings; // clamps, drops unknown keys, fills defaults
function loadGazeTuning(storage?: GazeTuningStorage | null): GazeTuningSettings | null;
function saveGazeTuning(settings: GazeTuningSettings, storage?: GazeTuningStorage | null): void;
function clearGazeTuning(storage?: GazeTuningStorage | null): void;
```

An app that wants its own UI can call `useGazeTuning()` and build controls from the mapping functions. Saved settings are restored once per `GazeProvider` runtime, the first time the hook mounts, so the restore cannot undo later changes. Values in `localStorage` override the app's `config` for the tuning settings. An app that must force a value should call `configure` after mount or pass `persist={false}`.

---

## Pointer hold

Smoothing removes fast jitter, but a webcam estimate also wanders slowly, and that wander passes through any low-pass filter. So a user who stares at an object sees the pointer creep around it. The pointer hold fixes what the user sees. It is on by default (`holdPointer: true`) and runs after the One Euro filter, on the same fixation detector that emits `gaze:fixation`.

- **Engage.** When a fixation is recognised (gaze within `fixationRadius` for `fixationDuration`, 150 ms), `GazeState.gaze` eases over 120 ms onto an anchor: the fixation's mean. `isHolding` turns true.
- **Hold.** The anchor is a running mean of the gaze inside the hold radius that becomes an exponential average with a 5 % floor per sample (about 0.7 s at 30 fps). It settles on where the user really looks, and small eye movements around an object (micro-saccades, scanning) do not move the pointer. The hold radius is `holdStrength` scaled to the screen: 6 % to 16 % of the shorter side, 88 px at 1280x800 with the default 0.5. Engaging needs the small fixation radius and releasing needs the larger hold radius, which gives the hysteresis.
- **Release.** Two consecutive samples beyond 1.5 hold radii (a clear saccade) release at once, and so does gaze that stays outside the hold radius for 120 ms (a slow drift). One outlier sample never releases. The pointer then eases to the live point over 80 ms, so it does not jump. A new fixation must begin before the hold engages again.
- **Snap to objects.** With `snapToObjects` (default true), while held, a registered dwell region whose centre is within 48 px of the anchor attracts the pointer to that centre (eased). The anchor itself is not moved.
- **Dwell** reads the anchor (never a snap target) while holding and the live point is inside the hold radius, and the live point otherwise.
- **Not changed:** `gaze:move` payloads (FLIGHT steers from them), `rawGaze`, smoothing, calibration timing.

```typescript
class GazeLock {
  constructor(config?: Partial<GazeLockConfig>);
  readonly settings: GazeLockConfig;
  readonly isHolding: boolean;
  configure(partial: Partial<GazeLockConfig>): void;
  reset(): void;
  update(input: GazeLockInput): GazeLockOutput;
}
interface GazeLockConfig {
  enabled: boolean;          // default true
  strength: number;          // 0..1, default 0.5
  snap: boolean;             // default true
  snapRadius: number;        // px, default 48
  releaseConfirmMs: number;  // default 120
  engageEaseMs: number;      // default 120
  releaseEaseMs: number;     // default 80
}
interface GazeLockInput {
  point: GazePoint;          // smoothed gaze, px
  fixating: boolean;
  centroid: GazePoint | null; // fixation mean, px
  now: number;
  viewport: { width: number; height: number };
  snapTarget?: (point: GazePoint, radius: number) => GazePoint | null;
}
interface GazeLockOutput { point: GazePoint; holding: boolean; anchor: GazePoint | null; holdRadius: number }
const DEFAULT_GAZE_LOCK: Readonly<GazeLockConfig>;
const HOLD_RADIUS_RANGE: { min: 0.06; max: 0.16 };   // fraction of the shorter screen side
const SACCADE_RELEASE_FACTOR: 1.5;
function holdRadiusFor(strength: number, viewport: { width: number; height: number }): number; // px, at least 24
function autoFixationRadius(viewport: { width: number; height: number }): number;              // max(30, 3% of the shorter side)
```

The engine feeds `GazeLock` for you. Apps only set `holdPointer`, `holdStrength` and `snapToObjects` (or let users change them in `GazeTuningPanel`). The values are engineering defaults tested against scripted noise. They have not been verified on hardware.

---

## Camera above the screen

`cameraPosition` defaults to `"top"`, the usual laptop webcam. It changes three things:

- **Calibration fit.** After the 9 dots, `fitCalibration` fits the usual affine map and, when at least 7 dots have samples, a second-order map (terms 1, x, y, x*y, y*y, small ridge on the curved terms) that can bend along y, where a camera above the screen is least accurate. It computes each fit's leave-one-dot-out error and keeps the polynomial only when that error is at least 10 % lower than the affine one (20 % with `"unknown"`). Otherwise, or when the polynomial system is singular, it keeps the affine fit. A `"poor"` fit is still not applied. The grid's outer dots sit at 8 % and 92 % of the screen. Each dot still takes 2 s.
- **Looking down is not closing the eyes.** Looking at the bottom of the screen lowers the upper lids, and the eye aspect ratio drops. With `"top"`, both closed-eye thresholds scale down linearly from 40 % of the screen height to `lookDownScale` (0.65) at the bottom edge, so 0.18 becomes about 0.12 there. A real blink (about 0.05) is still detected.
- **Bottom overshoot.** A calibrated point up to 0.2 screen heights below the screen still moves the pointer (clamped to the edge) instead of counting as looking away (0.1 on the other edges).

```typescript
interface PolynomialMapping { kind: "poly2"; wx: number[]; wy: number[] }   // weights for [1, x, y, x*y, y*y]
interface AffineMapping { ax: number; bx: number; cx: number; ay: number; by: number; cy: number }
type CalibrationMapping = AffineMapping | PolynomialMapping;
interface CalibrationPointData { target: GazePoint; samples: GazePoint[] }
interface CalibrationFit { mapping: CalibrationMapping; kind: "affine" | "poly2"; affineError: number; polynomialError: number }
function fitCalibration(points: CalibrationPointData[], cameraPosition?: CameraPosition): CalibrationFit | null;
function fitPolynomial(pairs: Array<{ from: GazePoint; to: GazePoint }>): PolynomialMapping | null;
function fitAffine(pairs: Array<{ from: GazePoint; to: GazePoint }>): AffineMapping | null;
function leaveOneOutError(points: CalibrationPointData[], fit: (pairs) => CalibrationMapping | null): number;
function applyMapping(m: CalibrationMapping, p: GazePoint): GazePoint; // clamped to 0..1
function defaultCalibrationGrid(): GazePoint[];                        // 3x3 at 0.08 / 0.5 / 0.92
const POLYNOMIAL_MIN_DOTS = 7;
const POLYNOMIAL_MIN_GAIN = 0.1;
```

The polynomial was checked against a synthetic camera-above bias (`y_raw = y - 0.06 sin(pi y)`), where it cut the error to below 70 % of the affine fit. Whether it helps on a given webcam has not been verified on hardware.

---

## Eye selection

Real-webcam testing showed that the pointer only landed where the user looked when both eyes pointed at it. The cause is how WebGazer builds its estimate: it glues the left and right eye image into one feature vector and fits one regression, so one eye that looks somewhere else (for example because the eyes converge on a near screen) pulls the whole estimate off. `@gaze/core` now fits one regression per eye (`src/estimator/eye-regression.ts`, trained by the same 9-point calibration, no extra step) and combines them in a pure stage (`src/fusion/eye-fusion.ts`).

Each eye gets a reliability from 0 to 1: how well its model predicted calibration places it was not trained on, times how open the eye is (eye aspect ratio, a closed eye counts for nothing), times a range check (a point far off screen is junk), times stability (an eye whose estimate jumps around counts for less).

| Mode | Behaviour |
|---|---|
| `"auto"` (default) | Weights the more reliable eye. Keeps following the same eye unless the other is clearly better (1.3x) for at least 600 ms, so near-equal eyes do not flip-flop. |
| `"both"` | Reliability-weighted blend with no favourite. |
| `"left"`, `"right"` | Follows only that eye (the user's own). Applies on the next frame. |

In `"auto"` and `"both"`, while the eyes are closer than 8 % of the screen the output is a plain reliability-weighted blend. Beyond that the weighting sharpens smoothly toward the more reliable eye (fully at 16 %). The output never drops out because the eyes disagree. If one eye has no estimate (a blink dropped it, or its model is not ready) the output follows the other, whatever the mode. Weights change gradually (about 150 ms), so switching eyes does not make the pointer jump.

```typescript
class EyeFusion {
  constructor(config?: Partial<EyeFusionConfig>);   // DEFAULT_EYE_FUSION holds the defaults
  readonly mode: EyeMode;
  setMode(mode: EyeMode): void;
  configure(partial: Partial<EyeFusionConfig>): void;
  reset(): void;
  /** left and right are the user's own eyes. null when neither has a usable estimate. timestamp in ms. */
  update(left: EyeSample | null | undefined, right: EyeSample | null | undefined, timestamp: number): EyeFusionResult | null;
}
interface EyeFusionResult {
  point: GazePoint;                              // inside 0..1
  driving: "left" | "right" | "both";
  confidence: { left: number; right: number };  // 0..1
  weights: { left: number; right: number };      // sums to 1
  disagree: boolean;                             // eyes further apart than agreeDistance
}
```

The engine runs the fusion before the calibration mapping, so calibration, head compensation, blink hold, smoothing, fixation and dwell all see the fused point. The calibration mapping is fitted to the fused point of the mode in use during calibration; switching modes later reuses it. WebGazer's own combined estimate stays as a fallback for when per-eye estimates are missing. See `gaze-core/README.md` ("Eye selection") for the reasoning and limits. Whether this fixes the problem on a given person's face and webcam has to be checked by that person: it has not been verified on hardware.

---
## Blink hold

When the eyes close, WebGazer still predicts, but from closed eyelids, so the pointer jumps. `@gaze/core` reads the eye aspect ratio (EAR) from the FaceMesh eyelid landmarks on every frame. While the eyes are closed, and for 2 frames after they reopen, it holds the pointer, emits no `gaze:move`, and keeps tracking alive so dwell keeps counting against the held position. It is on by default. Configure it through `<GazeProvider runtimeOptions={{ blinkHold: { ... } }}>`.

```typescript
interface BlinkHoldConfig {
  enabled: boolean;          // default true; detection (eyesClosed, eyeOpenness) still runs when false
  closeThreshold: number;    // EAR under this = closed, default 0.18
  openThreshold: number;     // closed eyes reopen only above this (hysteresis), default 0.22
  minClosedMs: number;       // ms of closure before GazeState.eyesClosed turns true, default 60
  reopenSkipSamples: number; // frames still held after reopening, default 2
  graceMs: number;           // longest closure the hold covers, default 1000
  lookDownScale?: number;    // camera above the screen: both thresholds scale down to this at the bottom edge, default 0.65 (1 = off)
}
function lookDownThresholdScale(y: number | null | undefined, lookDownScale?: number): number; // 1 above 40% of the height, then linear to lookDownScale at the bottom
```

Behaviour:

- **Closure up to `graceMs`.** The pointer stays still, `isTracking` stays true, and an in-progress dwell keeps counting. A 300 ms blink does not delay an 800 ms dwell.
- **Closure longer than `graceMs`.** `gaze:lost` fires and in-progress dwell progress resets to 0, whatever `dwellTrackingLoss` says. This way a long eye closure never counts toward a dwell. Reopening restores tracking at once.
- **Face lost** (no samples). Unchanged: `gaze:lost` fires `trackingTimeout` (500 ms) after the last sample, even mid-blink.
- Closed-eye frames are not passed to calibration.
- Mouse input and scripts without `eyeOpenness` never trigger the hold.

---

## Components

### `GazeDebugOverlay`

```tsx
<GazeDebugOverlay />
```

Takes no props. It renders the gaze cursor and a small panel showing camera status, calibration status and quality, confidence, fixation, tracking and per-region dwell progress. It is meant for development only.

### `CalibrationOverlay`

```typescript
interface CalibrationOverlayProps {
  state: CalibrationUiState;
  onRecalibrate: () => void;
  onClose: () => void;
  /** Cancel button (while running and after a failure). Defaults to `onClose`. */
  onCancel?: () => void;
  /** Hint to move the head a little between dots, which lets calibration learn head compensation. Default true. */
  headMovementHint?: boolean;
}

interface CalibrationUiState {
  status: CalibrationStatus;
  phase: CalibrationPhase;
  message: string | null;          // short status line (looking for the face, paused)
  failure: CalibrationFailure | null;
  quality: CalibrationQuality | null;
  point: GazePoint | null;   // current target, normalized
  pointIndex: number;
  totalPoints: number;
  result: CalibrationResult | null;
  pointDurationMs?: number;  // planned time on the current dot (settle + sampling), drives the countdown ring
}
```

Its "Recalibrate" button in the failed state is now **Retry**, and a **Cancel** button is shown while running and after a failure. `GazeProvider` renders this automatically. Export it only if you set `calibrationOverlay={false}` and need to place it yourself.

### `NoticeBanner`

```typescript
interface NoticeBannerProps {
  message: string;
  hint?: string;
  actionLabel?: string;  onAction?: () => void;        // for example "Try again"
  secondaryLabel?: string; onSecondary?: () => void;
  tone?: "error" | "warning" | "info";                 // default "error" (role="alert"); others use role="status"
}
```

```tsx
const { cameraError } = useGaze();
const { start } = useGazeControls();
{cameraError && <NoticeBanner message={cameraError.message} hint={cameraError.hint} actionLabel="Try again" onAction={() => void start()} />}
```

---

## `useDiagnostics()` and the diagnostics log

```typescript
function useDiagnostics(): Diagnostics;

interface Diagnostics {
  entries: readonly DiagnosticEntry[];  // oldest first, newest 300 kept
  text: string;                         // one line per entry, ready to paste into a bug report
  clear(): void;
}
interface DiagnosticEntry {
  time: number;                         // ms since the epoch
  source: "runtime" | "camera" | "estimator" | "calibration";
  event: string;                        // "start requested", "stream active", "WebGazer loaded", "first gaze sample, face detected", "point 3/9 started", ...
  detail?: string;
  code?: string;                        // CameraErrorCode or CalibrationFailureCode when the entry reports a problem
}
```

The log lives in the page's memory only. It holds no camera frames or gaze coordinates and is never sent anywhere. Example text:

```
[14:02:11.120] runtime: start requested - source=webcam secureContext=true
[14:02:11.124] camera: requesting camera permission
[14:02:12.870] camera: stream active - 1 track(s)
[14:02:13.500] estimator: WebGazer loaded
[14:02:14.900] runtime: first gaze sample, face detected
[14:02:20.010] calibration: point 1/9 started
```

Outside React, `GazeRuntimeOptions.onDiagnostic(entry)` receives each entry (through `GazeProvider`'s `runtimeOptions`), and `runtime.diagnostics` has `getEntries()`, `format()`, `subscribe()` and `clear()`.

---

## Type reference

```typescript
interface GazePoint { x: number; y: number }
interface RawGazePoint {
  x: number; y: number; confidence: number; timestamp: number; pose?: HeadPose; eyeOpenness?: number;
  leftEye?: EyeSample;   // the user's left eye's own estimate, when the estimator supplies per-eye estimates
  rightEye?: EyeSample;
}
interface EyeSample { x: number; y: number; openness?: number /* this eye's aspect ratio */; quality?: number /* 0-1, calibration fit */ }
type EyeMode = "auto" | "both" | "left" | "right";
type EyeSide = "left" | "right";
type DrivingEye = EyeSide | "both";
type GazeInputSource = "webcam" | "mouse";
type CameraStatus = "idle" | "requesting" | "active" | "denied" | "error" | "disconnected";
type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";
class CalibrationFailedError extends Error { readonly code: CalibrationFailureCode }
```

---

## Test utilities (`@gaze/core/test-utils`)

For tests only. The main entry does not export these.

```typescript
import { MockGazeProvider, MockGazeEstimator, emitGazeScript, FAST_SMOOTHING_CONFIG } from "@gaze/core/test-utils";

interface MockGazeScript {
  x: number;            // normalized 0-1
  y: number;
  regionId?: string;    // label only, documents the intended target
  timestamp: number;    // ms; also drives the engine clock
  confidence?: number;  // default 1
  pose?: HeadPose;      // head pose for this step, to test head compensation without a camera
  eyeOpenness?: number; // eye aspect ratio for this step (0.3 open, 0.05 closed), to test blink hold
  leftEye?: EyeSample;  // the left eye's own estimate for this step, to test eye fusion without a camera
  rightEye?: EyeSample;
}

interface MockGazeProviderProps {
  script: MockGazeScript[];
  config?: Partial<GazeProcessorConfig>;
  /** ms between steps. Omit to emit the whole script right after mount. */
  intervalMs?: number;
  children: React.ReactNode;
}
function MockGazeProvider(props: MockGazeProviderProps): JSX.Element;

/** Emit a script synchronously to one estimator, or to every started MockGazeEstimator. */
function emitGazeScript(script: MockGazeScript[], target?: MockGazeEstimator): void;

/** Scripted estimator with emit(step) and play(script, intervalMs?). */
class MockGazeEstimator { /* ... */ }
```

`MockGazeProvider` reports `cameraStatus: "active"` and `calibrationStatus: "complete"` with quality `"good"`. It never touches a camera. The default smoothing runs on scripted gaze too. A held point comes out unchanged, but a jump takes a few samples to arrive. Pass `config={FAST_SMOOTHING_CONFIG}` (from `@gaze/core/test-utils`) when a test needs each step to arrive within about one sample. It turns off the median and the pointer hold and raises the One Euro cutoffs, so the first sample after a jump covers over 90 percent of it at 30 to 100 ms steps. Assert with `toBeCloseTo`, not exact equality, unless the point is held.

```typescript
const FAST_SMOOTHING_CONFIG: { medianWindow: 1; minCutoff: 3; beta: 20; dCutoff: 5; holdPointer: false };
```

```tsx
render(
  <MockGazeProvider script={[{ x: 0.1, y: 0.5, timestamp: 0 }, { x: 0.1, y: 0.5, timestamp: 800 }]}>
    <MyGame />
  </MockGazeProvider>,
);
```
