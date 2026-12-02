# Step 01: Engine (`@gaze/core`)

**Agent:** `gaze-engine` · **Branch:** `feat/core` (create from `main`) · **Folder:** `gaze-core/` only

**Spec:** `.kiro/specs/gaze-core.md` · **API reference to keep accurate:** `docs/api.md`

## Goal

Build the shared eye-tracking package that all three apps consume. Nothing else starts until this passes review.

## Build

Under `gaze-core/src/`:

1. `camera/` Camera Manager: `getUserMedia`, status (`idle | requesting | active | denied | error | disconnected`), disconnect detection, stop and release the stream.
2. `estimator/` Gaze Estimator: WebGazer.js integration. Output normalized `{x, y}` in 0 to 1 with a confidence value. Frames are processed locally and never leave the browser. Keep the WebGazer dependency inside this folder only.
3. `calibration/` Calibration Manager: 9-point (3x3) calibration, sample collection per point, regression mapping, quality score (`poor | acceptable | good`), retry and recalibration, plus the calibration overlay component (dark backdrop, one pulsing dot at a time, quality text, recalibrate button). Follow `.kiro/steering/ui-and-design.md`.
4. `processor/` Gaze Processor: exponential moving average smoothing (`smoothingAlpha`, default 0.3), tracking-loss detection within 500 ms, restoration.
5. `fixation/` Fixation Detector: radius and duration config, `isFixating`, `gaze:fixation`.
6. `dwell/` Dwell Manager: region registration, per-region timers with per-region `dwellDuration`, start/progress/complete events, reset on exit, pause or reset on tracking loss as configured, cooldown (default 1000 ms) with no double-fire.
7. `events/` Event Manager: typed `GazeEvent` union (`gaze:move`, `gaze:fixation`, `gaze:dwell-start`, `gaze:dwell-progress`, `gaze:dwell-complete`, `gaze:lost`, `gaze:restored`), `on`, `off`, `emit`.
8. `hooks/` and `context/`: `GazeProvider`, `useGaze`, `useCalibration`, `useDwell`, `useGazeEvents`.
9. `test-utils/`: `MockGazeProvider` and `emitGazeScript`, exported from `@gaze/core/test-utils` and not from the main entry.
10. A small `GazeDebugOverlay` component that shows the cursor, confidence, fixation, dwell progress and camera/calibration status.
11. `index.ts`: the only public entry. Export the hooks, provider, debug overlay and all public types listed in `docs/api.md`.

## Rules

- No application-specific logic in core: no flight steering, scoring, scenes or scenarios.
- No UI in core except the calibration overlay and the debug overlay.
- Do not touch `flight/`, `find/`, `judge/` or `landing/`.
- Add `@gaze/core` dependencies (WebGazer, types) only to `gaze-core/package.json`.
- Webcam frames and landmarks are never stored or sent over the network. Only the calibration mapping may be kept in `sessionStorage`.

## Tests (no webcam)

- Dwell: starts, completes at the configured duration, resets on exit, does not double-fire inside the cooldown, per-region durations.
- Processor: EMA output for scripted sequences, coordinates stay within 0 to 1.
- Tracking loss and restore events fire at the right times.
- Fixation: detected inside the radius, not detected during a jump.
- Calibration: quality score computed from scripted sample variance.
- Camera: denied and disconnected states (mock `getUserMedia`).
- Events: payload types, `off()` stops delivery.

## Done when

```powershell
pnpm --filter @gaze/core typecheck
pnpm --filter @gaze/core test      # at least 80% line coverage, no webcam
pnpm --filter @gaze/core build
```

All pass, and `docs/api.md` matches the real exports (update the doc where the implementation differs, and note the change). Commit on `feat/core`, then update the Status table in `.kiro/workflow/README.md`.
