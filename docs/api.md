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
| `GazeDebugOverlay` | component | Developer overlay: cursor, status, dwell readout |
| `CalibrationOverlay` | component | The calibration UI (`GazeProvider` already renders it) |
| `CalibrationFailedError` | class | Rejection type of `useCalibration().start()` |
| `DEFAULT_GAZE_CONFIG` | const | Default `GazeProcessorConfig` |
| `DEFAULT_HEAD_COMPENSATION` | const | Default `HeadCompensationConfig` |
| `DEFAULT_HEAD_GAINS` | const | Default pose-to-gaze gains, used until calibration learns its own |
| Types | | `GazeState`, `GazeEvent`, `GazeEventPayload`, `GazeEventHandler`, `GazePoint`, `RawGazePoint`, `GazeInputSource`, `GazeProcessorConfig`, `DwellRegion`, `DwellOptions`, `DwellState`, `CalibrationResult`, `CalibrationQuality`, `CalibrationStatus`, `CalibrationUiState`, `CameraStatus`, `CalibrationControls`, `GazeControls`, `GazeEventSubscriber`, `GazeProviderProps`, `CalibrationOverlayProps`, `HeadPose`, `HeadPoseDelta`, `HeadStatus`, `HeadCompensationConfig`, `HeadGains`, `RecenterOptions`, `RecenterResult` |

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
  return <GazeProvider config={{ dwellDuration: 700 }}>{children}</GazeProvider>;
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
  dwellProgress: Record<string, number>; // regionId -> 0-1
  isTracking: boolean;
  fps: number;                           // raw samples in the last second
  inputSource: GazeInputSource;          // "webcam" | "mouse"
  error: string | null;                  // last start-up error, e.g. "Camera permission was denied"
}
```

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
  /** Opens the calibration overlay and resolves when all points are done. Rejects with CalibrationFailedError. */
  start(): Promise<CalibrationResult>;
  reset(): void;
}

type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";

interface CalibrationResult {
  quality: CalibrationQuality;
  timestamp: number;
  /** Lower is better: mean fit error plus mean sample spread, in normalized units. */
  score?: number;
}
```

`start()` starts the camera if needed. Each point settles for 500 ms, then samples for 1 500 ms. A poor fit is reported but not applied. In mouse mode `start()` resolves with `"good"` right away and shows no overlay. `reset()` cancels a running calibration, and its `start()` promise rejects with `CalibrationFailedError("Calibration cancelled")`.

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

Behaviour: progress resets when gaze leaves a region. A completed region does not fire again until gaze leaves and re-enters and the cooldown has passed. When regions overlap, the smallest one wins. Progress pauses while tracking is lost.

**Usage in FIND:**
```typescript
const { progress, completedRegionId } = useDwell(sceneObjects.map((obj) => ({ id: obj.id, ...obj.region, dwellDuration: 700 })));
```

**Usage in JUDGE:**
```typescript
const { progress, completedRegionId } = useDwell(dangerObjects.map((obj) => ({ id: obj.id, ...obj.region, dwellDuration: 2000 })));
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
  | "gaze:move"            // payload: { x, y, confidence }   smoothed, normalized
  | "gaze:fixation"        // payload: { x, y, duration }     normalized, ms
  | "gaze:dwell-start"     // payload: { regionId }
  | "gaze:dwell-progress"  // payload: { regionId, progress } 0-1
  | "gaze:dwell-complete"  // payload: { regionId }
  | "gaze:lost"            // payload: { timestamp }  within trackingTimeout (500 ms) of the last valid sample, or at once on camera disconnect
  | "gaze:restored";       // payload: { timestamp }

type GazeEventPayload<E extends GazeEvent>; // payload type for event E
type GazeEventHandler<E extends GazeEvent> = (payload: GazeEventPayload<E>) => void;
```

---

## `GazeProcessorConfig`

Passed to `<GazeProvider config={...}>` to override defaults. `DEFAULT_GAZE_CONFIG` holds the defaults.

```typescript
interface GazeProcessorConfig {
  smoothingAlpha: number;    // EMA alpha, default 0.3 (lower = smoother, more lag)
  fixationRadius: number;    // pixels, default 40
  fixationDuration: number;  // ms, default 150
  dwellDuration: number;     // ms, default 700
  trackingTimeout: number;   // ms without a valid sample before gaze:lost, default 500
  minConfidence: number;     // samples below this confidence are ignored, default 0.1
}
```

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
  /** Hint to move the head a little between dots, which lets calibration learn head compensation. Default true. */
  headMovementHint?: boolean;
}

interface CalibrationUiState {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  point: GazePoint | null;   // current target, normalized
  pointIndex: number;
  totalPoints: number;
  result: CalibrationResult | null;
}
```

`GazeProvider` renders this automatically. Export it only if you set `calibrationOverlay={false}` and need to place it yourself.

---

## Type reference

```typescript
interface GazePoint { x: number; y: number }
interface RawGazePoint { x: number; y: number; confidence: number; timestamp: number; pose?: HeadPose }
type GazeInputSource = "webcam" | "mouse";
type CameraStatus = "idle" | "requesting" | "active" | "denied" | "error" | "disconnected";
type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";
class CalibrationFailedError extends Error {}
```

---

## Test utilities (`@gaze/core/test-utils`)

For tests only. The main entry does not export these.

```typescript
import { MockGazeProvider, MockGazeEstimator, emitGazeScript } from "@gaze/core/test-utils";

interface MockGazeScript {
  x: number;            // normalized 0-1
  y: number;
  regionId?: string;    // label only, documents the intended target
  timestamp: number;    // ms; also drives the engine clock
  confidence?: number;  // default 1
  pose?: HeadPose;      // head pose for this step, to test head compensation without a camera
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

`MockGazeProvider` reports `cameraStatus: "active"` and `calibrationStatus: "complete"` with quality `"good"`. It never touches a camera.

```tsx
render(
  <MockGazeProvider script={[{ x: 0.1, y: 0.5, timestamp: 0 }, { x: 0.1, y: 0.5, timestamp: 800 }]}>
    <MyGame />
  </MockGazeProvider>,
);
```
