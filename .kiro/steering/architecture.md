# Steering: Product Architecture

## Monorepo topology

GAZE is a pnpm workspace. The root contains four buildable units:

```
gaze-core/   → @gaze/core    (shared package)
flight/               → @gaze/flight  (Next.js app)
find/                 → @gaze/find    (Next.js app)
judge/                → @gaze/judge   (Next.js app)
```

Each unit has its own `package.json`, `tsconfig.json`, and build output. Nothing at the root is imported by any application.

## Dependency rule

Applications depend on `@gaze/core`. The import must always go through the package's public entry point:

```typescript
// CORRECT
import { useGaze, GazeProvider } from "@gaze/core";

// WRONG — never import internal paths
import { something } from "@gaze/core/src/estimator/webgazer";
```

Gaze Core must not import from any application. Applications must not import from each other.

## Gaze Core is the only eye-tracking layer

No application may implement its own camera access, landmark detection, gaze estimation, calibration, smoothing, dwell detection, or event emission. All of this lives in `@gaze/core`. If a capability is missing, add it to Gaze Core and re-export it.

## Data flow

```
Webcam hardware
    ↓
CameraManager       (gaze-core: camera/)
    ↓
GazeEstimator       (gaze-core: estimator/)  ← WebGazer.js
    ↓  raw coordinates
CalibrationManager  (gaze-core: calibration/)
    ↓  calibrated coordinates
GazeProcessor       (gaze-core: processor/)  ← smoothing, fixation
    ↓  smoothed coordinates
DwellManager        (gaze-core: dwell/)
    ↓
EventManager        (gaze-core: events/)
    ↓  GazeEvent stream
Application hooks   (useGaze, useDwell, …)
    ↓
React components
```

Nothing skips a layer. Applications consume events and state; they do not touch raw frames.

## Application architecture

Each application follows the same internal shape:

- `src/app/` — Next.js App Router pages and layouts.
- `components/` — React components. No business logic.
- `game/` or `scenes/` or `scenarios/` — domain logic (pure TypeScript, no React).
- `hooks/` — React hooks that connect Gaze Core events to application state.
- `tests/` — Vitest unit tests and Playwright E2E tests.
- `public/` — static assets (PNG scenes, models, images).

## State management

No global state library for MVP. Use React context (provided by `GazeProvider` from Gaze Core) and local component state. If state needs to cross more than two component levels, lift it into a custom hook in `hooks/`.

## Rendering strategy

| Application | Rendering |
|---|---|
| FLIGHT | CesiumJS canvas (full viewport) + React overlay for HUD |
| FIND | PNG scene + invisible overlay regions + React for target list and cursor |
| JUDGE | PNG scenario + invisible overlay regions + React for HUD and progress ring |

Gaze cursor and dwell overlays are always rendered in React, positioned with CSS `position: fixed` over the canvas or scene. Never render game state inside the CesiumJS or SVG layer directly if it can be React instead.

## Networking

FLIGHT requires a Cesium ion token (`NEXT_PUBLIC_CESIUM_ION_TOKEN`). No other network calls are required for MVP. All webcam processing is local. No user data leaves the browser.
