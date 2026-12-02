# @gaze/core

The shared eye-tracking package for GAZE. It contains camera access, WebGazer.js gaze estimation, 9-point calibration, EMA smoothing, tracking-loss detection, fixation, dwell and typed events, plus the React provider and hooks. FLIGHT, FIND and JUDGE import it only through `@gaze/core`.

The API reference is in [`docs/api.md`](../docs/api.md).

## Scripts

Run these from the repo root with pnpm. In PowerShell use `pnpm.cmd` if `pnpm.ps1` is blocked by the execution policy.

```powershell
pnpm --filter @gaze/core typecheck   # tsc --noEmit (src, tests, demo)
pnpm --filter @gaze/core lint        # eslint
pnpm --filter @gaze/core test        # vitest run --coverage, fails under 80% line coverage
pnpm --filter @gaze/core build       # tsc -> dist/ (src only)
pnpm --filter @gaze/core demo        # live eye-tracking test page (Vite dev server)
```

## Live test page (your own eyes)

`demo/` holds a dev-only page for trying the engine with a real webcam. It is not part of `dist/` and is never published. It uses only the public `@gaze/core` API, which the Vite config aliases to `src/index.ts`.

```powershell
pnpm --filter @gaze/core demo
```

Then open the URL Vite prints (normally http://localhost:5173). `localhost` counts as a secure context, so the browser allows camera access there.

What the page shows:

- **Start camera** asks for webcam permission and starts WebGazer. The frames stay in the browser.
- **Calibrate** runs the 9-point calibration overlay. Look at each dot until it moves. When it finishes, the quality result appears (poor in red, acceptable in yellow, good in green) with a Recalibrate button.
- A **gaze cursor** follows the smoothed gaze position.
- A **dwell test region** sits in the middle of the screen. Look at it for 1.5 s and its progress ring fills, a completion is counted, and the box waits for you to look away before it can fire again.
- A **status readout** shows camera status, input source, FPS, calibration status and quality, tracking found or lost, confidence, fixation and normalized gaze.
- An **event log** lists tracking lost and restored, dwell completions and fixations.
- The **Mouse fallback** toggle swaps the webcam for the pointer, so you can test the pipeline without a camera.

If the dev server reports `Could not resolve ./params` (or similar) from `webgazer/src/index.mjs`, the webgazer alias in `demo/vite.config.ts` is missing or was bypassed. That alias points `webgazer` at the prebuilt `webgazer/dist/webgazer.commonjs2.js`. Restart with a clean dependency cache: `pnpm --filter @gaze/core demo -- --force`.

Tips for a useful test: sit about an arm's length from the screen, light your face evenly, and keep your head still during calibration. Recalibrate after moving.

> **Gaze accuracy is not verified by any automated test.** The automated tests check the pipeline logic with scripted gaze. Whether the cursor lands where you look depends on your camera, lighting and calibration, and you have to check it yourself with a real webcam on this page.

## Tests

The tests never use a webcam. They drive the engine with scripted gaze from `MockGazeProvider`, `MockGazeEstimator` and `emitGazeScript` (exported from `@gaze/core/test-utils`), with a mocked `getUserMedia` and a fake WebGazer.

| Area | File |
|---|---|
| Smoothing, 0-1 clamping, loss and restore | `tests/gaze-processor.test.ts` |
| Fixation inside radius, none during a jump | `tests/fixation-detector.test.ts` |
| Dwell start, complete, reset, cooldown, per-region durations | `tests/dwell-manager.test.ts` |
| Event payloads, `off()` | `tests/event-manager.test.ts` |
| Calibration quality from sample variance, affine fit | `tests/calibration-math.test.ts`, `tests/calibration-manager.test.ts` |
| Camera denied and disconnected | `tests/camera-manager.test.ts` |
| Full pipeline and runtime wiring | `tests/gaze-engine.test.ts`, `tests/gaze-runtime.test.ts` |
| Estimators | `tests/mouse-source.test.ts`, `tests/webgazer-estimator.test.ts` |
| Hooks, provider, overlays, mock provider | `tests/hooks.test.tsx`, `tests/CalibrationOverlay.test.tsx`, `tests/GazeDebugOverlay.test.tsx`, `tests/MockGazeProvider.test.tsx` |

## Privacy

Webcam frames and landmarks are processed in the browser and are never stored or sent over the network. WebGazer's cross-session storage is turned off. Only the in-memory calibration mapping is kept for the session.
