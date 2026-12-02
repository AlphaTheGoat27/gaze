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
- The **Head compensation** checkbox turns head-movement compensation on or off, for A/B comparison.
- The **Recenter** button runs a one-point drift correction: it shows a dot in the middle of the screen, and you look at it.
- A **HEAD POSE** panel shows yaw, pitch and roll in degrees, face position and scale, how far the head has moved since calibration, the correction being applied, the recenter offset, whether the gains were learned in calibration, and a head confidence value.

If the dev server reports `Could not resolve ./params` (or similar) from `webgazer/src/index.mjs`, the webgazer alias in `demo/vite.config.ts` is missing or was bypassed. That alias points `webgazer` at the prebuilt `webgazer/dist/webgazer.commonjs2.js`. Restart with a clean dependency cache: `pnpm --filter @gaze/core demo -- --force`.

Tips for a useful test: sit about an arm's length from the screen and light your face evenly. During calibration, keep your eyes on each dot and move your head a little between dots (the overlay says so). Recalibrate after you change seats or the screen position.

> **Gaze accuracy is not verified by any automated test.** The automated tests check the pipeline logic with scripted gaze. Whether the cursor lands where you look depends on your camera, lighting and calibration, and you have to check it yourself with a real webcam on this page.

## Head movement

**Problem.** WebGazer is appearance-based. Its ridge regression takes only two 10 x 6 grayscale eye patches (`util.getEyeFeats`) and learns a map from patch pixels to screen position. It has no head-pose input. After calibration, a head move changes the patches while the user still looks at the same screen point, so the pointer drifts.

**What WebGazer 2.1.2 exposes** (checked in `webgazer/src/facemesh.mjs` and `index.mjs`):

- `getTracker().getPositions()` returns the 468 FaceMesh landmarks `[x, y, z]` of the latest frame, in pixels of the video canvas. It is set in the same step that produces the gaze prediction, so it matches the sample passed to the gaze listener.
- `getVideoElementCanvas()` gives that canvas, so its size is the landmark coordinate space.
- There is no head-pose, face-box or distance output. The regression cannot take extra features without patching WebGazer.

**Approach chosen: head-pose delta correction on top of WebGazer, plus pose gating and a one-point recenter.**

1. `src/estimator/webgazer-estimator.ts` reads the landmarks per sample and passes them to `estimateHeadPose` (`src/head/head-pose.ts`, pure). It uses six landmarks to get face position, scale (inter-eye distance), yaw, pitch and roll. The landmarks are used in place and are never stored or sent. This is the only WebGazer-specific part.
2. Calibration records the pose of every sample. When it ends, the mean pose becomes the reference pose, and `HeadCompensator.fit` (`src/head/head-compensator.ts`, pure) fits a ridge regression from the pose change to the error left after the affine mapping. A fitted axis is kept only if it cuts that error by at least 10 percent. Otherwise geometric default gains apply.
3. For every later sample, `compensate` computes the change from the reference pose (smoothed with an EMA) and shifts the gaze by `gains . change`, clamped to 0.3 of the screen.
4. If the head is far from the reference pose (more than 2 inter-eye distances, a 35 percent scale change or 0.6 rad of rotation), confidence falls linearly from half that distance and reaches 0 at the limit. The engine then drops the samples, so `gaze:lost` fires after `trackingTimeout` and apps such as FLIGHT freeze instead of steering wrongly.
5. `recenter()` is a one-point drift correction. It averages the calibrated gaze while the user looks at a known point, stores the offset, and takes the current pose as the new reference.
6. The calibration overlay asks the user to move their head a little between dots, so step 2 sees pose variation.

**Why this and not the alternatives.**

| Option | Verdict |
|---|---|
| Pose as extra regression inputs | Needs patching WebGazer's feature vector, which is a prebuilt bundle here. The ridge model would also need many head poses in the training set. Not done. |
| Calibrating across head poses only | Alone it makes the model see variation but still has no pose input, so it blurs the mapping instead of correcting it. Used only as the prompt that lets step 2 learn gains. |
| Pose-delta correction on the output (chosen) | Works on any estimator that supplies a pose. The math is pure and tested without a webcam. Costs: it is linear, and it only helps for small to moderate movements. |
| Online learning from clicks and mouse moves | WebGazer already does this by itself while the user clicks or moves the mouse. It is not a substitute for compensation because gaze apps have no pointer input. |
| Pose gating | Included. It limits the damage when the correction is no longer trustworthy. |
| Slow automatic drift correction | Not built. It needs a ground-truth signal during play, and FLIGHT, FIND and JUDGE have none. `recenter()` covers the manual case. |

**Limits you should know about.**

- Default gains are rough geometry: a 63 mm inter-eye distance against a 340 x 200 mm screen. They are right in sign and order of magnitude for a laptop, not for every screen. Calibration replaces them only when you actually moved your head enough (at least 0.05 eye widths of translation or about 1 degree of rotation) and the fit explains the error.
- Yaw and pitch are approximations from 2D landmark ratios. Only their change is used. Large turns, where the eyes leave the camera's view, are handled by gating, not correction.
- Mouse input and the mock estimator supply no pose, so compensation does nothing there.
- Head compensation is on by default. Turn it off with `useGazeControls().setHeadCompensation(false)` or `runtimeOptions={{ headCompensation: { enabled: false } }}`.

> **Not verified.** The automated tests check the math with scripted poses (a synthetic landmark mesh, known gains, drops at the limits). Nobody has measured whether the pointer stays on target when a real head moves. Use the demo to check that yourself.

### Comparing compensation on and off

1. `pnpm --filter @gaze/core demo`, open the printed URL, press **Start camera**, then **Calibrate**. Keep your eyes on each dot and move your head a little between dots.
2. Look at the centre box with **Head compensation** on. Note where the cursor sits.
3. Without moving your eyes off the box, move your head about 5 cm to the left, right, up and down, and lean closer and further. Watch how far the cursor moves away from the box.
4. Untick **Head compensation**, repeat the same movements, and compare. The HEAD POSE panel shows the pose change and the correction applied. The correction stays at 0 with the box unticked.
5. After a big move, press **Recenter** and look at the dot. The cursor should return to the box.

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
| Head pose math, landmark extraction | 	ests/head-pose.test.ts, 	ests/webgazer-estimator.test.ts |
| Head compensation, gating, gain fitting, recenter | 	ests/head-compensator.test.ts, 	ests/head-engine.test.ts, 	ests/head-hooks.test.tsx |
| Hooks, provider, overlays, mock provider | `tests/hooks.test.tsx`, `tests/CalibrationOverlay.test.tsx`, `tests/GazeDebugOverlay.test.tsx`, `tests/MockGazeProvider.test.tsx` |

## Privacy

Webcam frames and landmarks are processed in the browser and are never stored or sent over the network. WebGazer's cross-session storage is turned off. Only the in-memory calibration mapping is kept for the session.
