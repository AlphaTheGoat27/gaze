# Spec: Gaze Core

**Package:** `@gaze/core`  
**Location:** `gaze-core/`  
**Role:** Shared eye-tracking foundation consumed by all three applications.

---

## Overview

Gaze Core converts webcam input into normalized screen-gaze coordinates and standardized interaction events. Every application imports this package through its public API. No application implements its own eye-tracking logic.

---

## Modules

### 1. Camera Manager (`src/camera/`)

Handles all webcam lifecycle management.

**Responsibilities:**
- Request `getUserMedia` permission with `{ video: true }`.
- Initialize and start the webcam stream.
- Expose camera status: `idle | requesting | active | denied | error | disconnected`.
- Detect disconnection and emit `gaze:lost`.
- Stop and release the stream when the application unmounts.
- Never expose raw video frames outside this module.

**Public API:**
```typescript
interface CameraManager {
  status: CameraStatus;
  stream: MediaStream | null;
  start(): Promise<void>;
  stop(): void;
}

type CameraStatus = "idle" | "requesting" | "active" | "denied" | "error" | "disconnected";
```

---

### 2. Gaze Estimator (`src/estimator/`)

Converts webcam frames into normalized screen-gaze coordinates.

**Technology:** WebGazer.js (primary). MediaPipe Face Landmarker may supplement landmark quality but must not replace the calibrated gaze layer — landmark detection alone does not provide screen coordinates.

**Responsibilities:**
- Process webcam frames locally in-browser; no frames leave the device.
- Detect facial and eye landmarks per frame.
- Map landmark positions to screen coordinates using the calibration mapping.
- Normalize output to `{ x: 0–1, y: 0–1 }` relative to the viewport.
- Expose a per-frame confidence score `0–1`.
- Emit raw (pre-smoothing) coordinates to the Gaze Processor.
- Estimate each eye separately as well (one regression per eye, trained by the same calibration) and attach them to the raw point as optional `leftEye` and `rightEye` (each `{ x, y, openness?, quality? }`, the user's own left and right). The engine's fusion stage (`src/fusion/`) then follows the more reliable eye, so the pointer does not need both eyes to agree. `GazeProcessorConfig.eyeMode` (`auto` | `both` | `left` | `right`, default `auto`) chooses the behaviour and changes live. See `docs/api.md` (Eye selection).

**Public API:**
```typescript
interface GazeEstimator {
  start(): void;
  stop(): void;
  onRawGaze(callback: (point: RawGazePoint) => void): () => void;
}

interface RawGazePoint {
  x: number;       // 0–1 normalized
  y: number;       // 0–1 normalized
  confidence: number; // 0–1
  timestamp: number;
}
```

---

### 3. Calibration Manager (`src/calibration/`)

Establishes the mapping between eye landmark positions and screen coordinates.

**Responsibilities:**
- Display calibration targets at a minimum of 9 screen positions (3×3 grid).
- Collect gaze samples at each target while the user fixates.
- Calculate a regression mapping from landmark space to screen space.
- Score calibration quality (poor / acceptable / good).
- Persist the mapping in memory for the session.
- Allow recalibration at any time.
- Emit calibration events: `calibration:start`, `calibration:point`, `calibration:complete`, `calibration:failed`.

**Calibration flow:**
1. Show instruction overlay.
2. For each target point, show dot → collect samples for 1 500 ms → advance.
3. Fit mapping.
4. Compute quality score.
5. If quality is poor, offer retry.
6. On success, resolve with `CalibrationResult`.

**Public API:**
```typescript
interface CalibrationManager {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  start(): Promise<CalibrationResult>;
  reset(): void;
}

type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";

interface CalibrationResult {
  quality: CalibrationQuality;
  timestamp: number;
}
```

---

### 4. Gaze Processor (`src/processor/`)

Smooths raw coordinates, detects fixations, and calculates dwell.

**Responsibilities:**
- Apply adaptive smoothing: a 5-sample rolling median that drops single-frame spikes, then a One Euro filter (`minCutoff` default 0.4 Hz, `beta` default 1.5, `dCutoff` default 1 Hz). This is the only smoothing mode; the earlier fixed-alpha EMA (`smoothingAlpha` 0.3) and fixation-lock modes were removed after real-webcam testing preferred the adaptive filter.
- Let users tune smoothing live through `GazeTuningPanel` / `useGazeTuning()` (plain-language "Steadiness" and "Catch-up speed", saved in localStorage under `gaze:tuning`). Values are clamped to valid ranges.
- Detect fixation: gaze within a configurable radius for a configurable duration.
- Detect dwell: gaze sustained over a named region for a configurable duration.
- Emit `gaze:dwell-start`, `gaze:dwell-progress`, `gaze:dwell-complete` events.
- Reset dwell when gaze leaves the region.
- Pause dwell progress when tracking is lost.
- Prevent duplicate `dwell-complete` for the same region until gaze exits and re-enters.

**Configuration:**
```typescript
interface GazeProcessorConfig {
  minCutoff: number;             // Hz, default 0.4 (lower = steadier)
  beta: number;                  // default 1.5 (higher = quicker catch-up)
  dCutoff: number;               // Hz, default 1
  medianWindow: number;          // samples, default 5
  holdConfidence: number;        // default 0.2
  fixationRadius: number;        // pixels, default 40
  fixationDuration: number;      // ms, default 150
  dwellDuration: number;         // ms, configurable per application
}
```

---

### 5. Fixation Detector (`src/fixation/`)

Identifies when gaze is stable (not saccading).

**Responsibilities:**
- Classify each smoothed gaze point as fixation or saccade.
- Emit `gaze:fixation` when fixation begins.
- Expose `isFixating: boolean` on the tracking state.

---

### 6. Dwell Manager (`src/dwell/`)

Tracks time-on-target for named interaction regions.

**Responsibilities:**
- Accept region registration: `{ id, x, y, width, height }`.
- Monitor smoothed gaze position against registered regions.
- Manage per-region timers.
- Emit dwell lifecycle events (start / progress / complete).
- Support configurable dwell durations per region.
- Cooldown period after `dwell-complete` before the same region can re-trigger (configurable, default `1 000 ms`).

**Public API:**
```typescript
interface DwellManager {
  registerRegion(region: DwellRegion): void;
  unregisterRegion(id: string): void;
  clearRegions(): void;
}

interface DwellRegion {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  dwellDuration?: number; // overrides global default
}
```

---

### 7. Event Manager (`src/events/`)

Dispatches standardized gaze events to consumers.

**Event types:**
```typescript
type GazeEvent =
  | "gaze:move"           // smoothed coordinate update
  | "gaze:fixation"       // fixation detected
  | "gaze:dwell-start"    // dwell timer started on a region
  | "gaze:dwell-progress" // dwell timer progress (0–1)
  | "gaze:dwell-complete" // dwell threshold reached
  | "gaze:lost"           // tracking lost (camera or confidence)
  | "gaze:restored"       // tracking resumed
  | "gaze:error";         // camera or tracker failed to start, or the camera was lost (payload: CameraError)
```

**Public API:**
```typescript
interface GazeEventManager {
  on<E extends GazeEvent>(event: E, handler: GazeEventHandler<E>): () => void;
  off(event: GazeEvent, handler: Function): void;
  emit<E extends GazeEvent>(event: E, payload: GazeEventPayload<E>): void;
}
```

---

### 8. Tracking State (`src/index.ts`)

The top-level `useGaze` React hook aggregates all module state.

**Exposed state:**
```typescript
interface GazeState {
  cameraStatus: CameraStatus;
  calibrationStatus: CalibrationStatus;
  calibrationQuality: CalibrationQuality | null;
  gaze: { x: number; y: number } | null;
  confidence: number;
  isFixating: boolean;
  dwellProgress: Record<string, number>; // regionId → 0–1
  isTracking: boolean;
  drivingEye: "left" | "right" | "both" | null;   // which eye the pointer follows (added after webcam testing)
  eyeConfidence: { left: number; right: number } | null;
  eyePoints: { left: GazePoint | null; right: GazePoint | null } | null;
}
```

---

## Public Package API

```typescript
// gaze-core/src/index.ts

export { useGaze } from "./hooks/useGaze";
export { useCalibration } from "./hooks/useCalibration";
export { useDwell } from "./hooks/useDwell";
export { GazeProvider } from "./context/GazeProvider";
export type {
  GazeState,
  GazeEvent,
  GazeEventPayload,
  DwellRegion,
  CalibrationResult,
  CalibrationQuality,
  GazeProcessorConfig,
  CameraStatus,
  CalibrationStatus,
};
```

Applications import only from `@gaze/core`. Internal module paths (`@gaze/core/src/...`) must not be imported by applications.

---

## Privacy Constraints

- Webcam frames must never be sent over the network.
- Raw landmark data must not be stored beyond the current frame.
- No biometric data is persisted between sessions.
- The calibration mapping (not the raw frames) may be stored in `sessionStorage` for recalibration convenience.

---

## Acceptance Criteria

- [ ] Webcam initializes and stream is active.
- [ ] Camera permission denial shows a recoverable error state.
- [ ] Calibration completes with quality score.
- [ ] Gaze coordinates are normalized `0–1`.
- [ ] Smoothing reduces jitter visibly.
- [ ] `gaze:dwell-complete` fires after the configured duration.
- [ ] `gaze:dwell-*` events reset when gaze leaves the region.
- [ ] `gaze:lost` fires within 500 ms of tracking failure.
- [ ] All three applications can import and consume the package.
- [ ] No application contains its own gaze estimation code.
