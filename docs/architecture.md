# GAZE Architecture

## Repository layout

GAZE is a pnpm monorepo. Four buildable units live at the root:

```
packages/gaze-core/   @gaze/core     Shared eye-tracking library
flight/               @gaze/flight   Next.js app — FLIGHT
find/                 @gaze/find     Next.js app — FIND
judge/                @gaze/judge    Next.js app — JUDGE
```

The root `package.json` is private and holds only dev tooling. No application code lives at the root.

## Dependency graph

```
@gaze/flight ──┐
@gaze/find   ──┼──→  @gaze/core  →  WebGazer.js
@gaze/judge  ──┘                 →  MediaPipe (optional)
```

Dependencies are one-directional. Gaze Core has no dependency on any application.

## Gaze Core modules

```
packages/gaze-core/src/
├── camera/        CameraManager      — webcam stream lifecycle
├── estimator/     GazeEstimator      — WebGazer.js integration, raw coordinates
├── calibration/   CalibrationManager — calibration UI, regression mapping
├── processor/     GazeProcessor      — smoothing (EMA), coordinate output
├── fixation/      FixationDetector   — saccade vs fixation classification
├── dwell/         DwellManager       — per-region timers, dwell events
├── events/        GazeEventManager   — typed event bus
├── hooks/         useGaze, useCalibration, useDwell
├── context/       GazeProvider
└── index.ts       Public API exports
```

## Data flow

Webcam frames enter at `CameraManager`. Raw landmark data flows through `GazeEstimator` (which applies the WebGazer.js regression model after calibration). Calibrated coordinates reach `GazeProcessor` for smoothing. Smoothed coordinates feed `FixationDetector` and `DwellManager`. All observable state and events are delivered to applications through React hooks.

```
Webcam
  │
  ▼
CameraManager  ──────────────────────────────────────► cameraStatus
  │
  ▼
GazeEstimator (WebGazer.js)
  │  RawGazePoint {x, y, confidence, timestamp}
  ▼
CalibrationManager  ─────────────────────────────────► calibrationStatus, quality
  │  calibrated coordinates
  ▼
GazeProcessor  ───────────────────────────────────────► smoothed {x, y}
  │
  ├──► FixationDetector  ───────────────────────────► isFixating, gaze:fixation
  │
  └──► DwellManager  ─────────────────────────────► gaze:dwell-start/progress/complete
         │
         ▼
       GazeEventManager  ──────────────────────────► all GazeEvent types
         │
         ▼
       useGaze / useDwell / useCalibration (React hooks)
         │
         ▼
       Application components
```

## Application rendering strategies

**FLIGHT** — CesiumJS owns the full viewport canvas. React overlays (HUD, minimap, calibration) are rendered as `position: fixed` elements above the canvas. The flight controller translates `gaze:move` events into heading/pitch deltas every animation frame.

**FIND** — The scene background is an inline SVG rendered by SVGR. Dwell regions are invisible `<div>` overlays positioned with `position: absolute`. The gaze cursor and progress ring are `position: fixed` React components drawn above the scene.

**JUDGE** — Same structure as FIND. The progress ring for 2-second dwell uses a separate `ProgressRing` component with an SVG arc animation driven by dwell progress events from Gaze Core.

## Minimap (FLIGHT)

A secondary CesiumJS `Viewer` instance renders in the bottom-right corner at reduced resolution. It receives camera state from the main viewer every frame. Click events on the minimap canvas are translated to geographic coordinates and passed to the flight controller as a drop-location request.

## Deployment

Three independent Netlify sites. Each is built from the monorepo root using `pnpm --filter <app> build`. The Netlify Next.js runtime plugin handles the `.next/` output for each site.

See `docs/deployment.md` for site-specific configuration.
