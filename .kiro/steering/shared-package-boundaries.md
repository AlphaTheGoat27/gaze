# Steering: Shared Package Boundaries

## The rule in one sentence

If it touches the webcam, landmarks, gaze coordinates, calibration, smoothing, dwell, or events — it belongs in `@gaze/core`. Everything else belongs in the application that needs it.

## What lives in `@gaze/core`

| Capability | Module |
|---|---|
| Webcam stream lifecycle | `src/camera/` |
| Gaze estimation (WebGazer.js integration) | `src/estimator/` |
| Calibration UI logic and mapping | `src/calibration/` |
| Coordinate smoothing | `src/processor/` |
| Fixation detection | `src/fixation/` |
| Dwell timing and region management | `src/dwell/` |
| Standardized event emission | `src/events/` |
| `useGaze`, `useCalibration`, `useDwell` React hooks | `src/hooks/` |
| `GazeProvider` React context | `src/context/` |
| All public TypeScript types | `src/index.ts` exports |

## What does NOT live in `@gaze/core`

- Flight controller logic (turning, climbing, checkpoint detection).
- Scene definitions, object regions, target lists.
- Scenario definitions, danger labels, explanations.
- CesiumJS integration.
- Scene rendering (PNG scenes and overlay regions).
- Application scoring logic.
- Application UI components.
- Application routing.

If you find yourself writing application-specific logic inside `gaze-core/`, stop. That code belongs in the application's `hooks/` or domain folder.

## Extending Gaze Core

When an application needs a capability that Gaze Core does not yet provide:

1. Add the capability to the appropriate Gaze Core module.
2. Export the new types and hooks from `src/index.ts`.
3. Import from `@gaze/core` in the application.
4. Never copy-paste gaze logic into an application as a workaround.

## The `dwellDuration` configuration point

Each application configures its dwell duration through Gaze Core's `GazeProcessorConfig.dwellDuration` or per-region overrides on `DwellRegion.dwellDuration`. The values are:

| Application | Duration |
|---|---|
| FIND | 800 ms (default) |
| JUDGE | 800 ms (default; the user decided 800 ms for every app) |
| FLIGHT | N/A — uses continuous gaze direction, not dwell |

FLIGHT does not use dwell selection. It reads `gaze:move` events to derive heading offsets. It must not set a dwell duration that could accidentally interfere with its flight controller.

## Gaze Core has no UI opinions

`@gaze/core` provides hooks and events. It does not render any UI except the calibration overlay, which it owns entirely (since calibration is a core concern, not an application concern). Every other visual — cursors, progress rings, highlights — is rendered by the application.

## Versioning

`@gaze/core` is at `0.1.0` for the entire MVP phase. Breaking API changes require updating all three applications in the same PR. The `workspace:*` version range in application `package.json` files ensures they always use the local source.
