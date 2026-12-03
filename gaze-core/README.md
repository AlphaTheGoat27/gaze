# @gaze/core

The shared eye-tracking package for GAZE. It contains camera access, WebGazer.js gaze estimation, 9-point calibration, adaptive smoothing (One Euro filter) with a user tuning panel, blink hold, tracking-loss detection, fixation, dwell and typed events, plus the React provider and hooks. FLIGHT, FIND and JUDGE import it only through `@gaze/core`.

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
- A **dwell test region** sits in the middle of the screen. Look at it for 0.8 s and its progress ring fills, a completion is counted, and the box waits for you to look away before it can fire again.
- A **status readout** shows camera status, input source, FPS, calibration status and quality, tracking found or lost, confidence, fixation and normalized gaze.
- An **event log** lists tracking lost and restored, dwell completions and fixations.
- The **Mouse fallback** toggle swaps the webcam for the pointer, so you can test the pipeline without a camera.
- The **Head compensation** checkbox turns head-movement compensation on or off, for A/B comparison.
- The **Recenter** button runs a one-point drift correction: it shows a dot in the middle of the screen, and you look at it.
- A **TUNING** button on the right edge opens `GazeTuningPanel`, the same panel apps can embed. **Steadiness** (minCutoff) and **Catch-up speed** (beta) change the smoothing live, **Hold pointer when eyes close** and **Follow head movement** switch blink hold and head compensation, and **Advanced** holds **Movement detection** (dCutoff). **Reset to defaults** goes back to the defaults. Choices are saved in this browser's localStorage under `gaze:tuning` and come back on reload.
- A **JITTER** readout (bottom centre) shows the standard deviation of the cursor over the last second, next to the same figure for the raw gaze. A small yellow dot shows the raw (unsmoothed) gaze, and the ring is the smoothed cursor.
- The **Blink hold** checkbox turns blink hold on or off (it mirrors the panel toggle). The status readout shows `eyes` (open or closed) and the live eye aspect ratio (`EAR`).
- A **notice banner** appears under the toolbar when the camera or tracker cannot start. It says what went wrong and what to try (for example "Camera permission was blocked. Click the camera icon in the address bar and allow access, then press Start camera.") with a **Try again** button.
- A collapsible **DIAGNOSTICS** panel (bottom left) lists timestamped start-up and calibration events: start requested, camera permission result, stream active, WebGazer loaded, face detected, calibration point N started and finished, and errors with their code. **Copy log** puts it on the clipboard. The log stays in this page's memory, holds no camera frames and is never sent anywhere.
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
| Dwell start, complete, reset, cooldown, per-region durations, hit padding, leave grace, owner hysteresis, `nearestRegion` | `tests/dwell-manager.test.ts` |
| Pointer hold: jitter cut, engage ease, tolerance of small movements, outlier, drift and saccade release, ease-out, snap, screen-scaled radii | `tests/gaze-lock.test.ts`, `tests/fixation-detector.test.ts` |
| Hold, 800 ms dwell, `gaze:move` unchanged, camera above the screen (look-down blink, bottom overshoot) in the engine | `tests/lock-engine.test.ts` |
| Event payloads, `off()` | `tests/event-manager.test.ts` |
| Calibration quality from sample variance, affine fit | `tests/calibration-math.test.ts`, `tests/calibration-manager.test.ts` |
| Second-order calibration fit, leave-one-dot-out guard, fallback, 8%/92% grid | `tests/calibration-fit.test.ts` |
| Camera denied and disconnected | `tests/camera-manager.test.ts` |
| Full pipeline and runtime wiring | `tests/gaze-engine.test.ts`, `tests/gaze-runtime.test.ts` |
| Estimators | `tests/mouse-source.test.ts`, `tests/webgazer-estimator.test.ts` |
| Head pose math, landmark extraction | `tests/head-pose.test.ts`, `tests/webgazer-estimator.test.ts` |
| Head compensation, gating, gain fitting, recenter | `tests/head-compensator.test.ts`, `tests/head-engine.test.ts`, `tests/head-hooks.test.tsx` |
| One Euro filter, adaptive smoothing (jitter vs raw, jumps, spikes, effect of minCutoff and beta, confidence hold, loss) | `tests/one-euro.test.ts`, `tests/gaze-stabilizer.test.ts` |
| Tuning: slider mapping and direction, ranges, clamping, defaults, localStorage save and load | `tests/tuning-settings.test.ts` |
| Tuning panel: labels, live changes, reset, restore on load, `useGazeTuning` | `tests/GazeTuningPanel.test.tsx` |
| Eye aspect ratio, blink detection, blink hold in the engine (pointer, dwell, grace, loss) | `tests/blink-detector.test.ts`, `tests/blink-engine.test.ts` |
| Smoothing and blink controls in hooks | `tests/stability-hooks.test.tsx` |
| Hooks, provider, overlays, mock provider | `tests/hooks.test.tsx`, `tests/CalibrationOverlay.test.tsx`, `tests/GazeDebugOverlay.test.tsx`, `tests/MockGazeProvider.test.tsx` |

## Stability

**Problem.** WebGazer's output at 30 Hz has noise of tens of pixels even when the eyes rest. A plain fixed-alpha moving average followed that noise and never settled.

**Approach: a spike filter and an adaptive filter, in `src/processor/`.** This is the only smoothing. Earlier versions also offered a fixed-alpha EMA (`off`) and a fixation lock (`locked`). Real-webcam testing preferred the adaptive filter, so both were removed together with their settings (`smoothingAlpha`, `stability`, `lockRadius`, `lockReleaseRadius`, `lockDuration`, `lockReleaseSamples`, `isLocked`).

1. A rolling **median of 5 samples** drops single-frame spikes before they reach the filter. It costs about 2 samples of delay on a real jump.
2. A **One Euro filter** (Casiez, Roussel and Vogel, CHI 2012; `one-euro.ts`). Its cutoff is `minCutoff + beta * speed`. A resting gaze gets a low cutoff (heavy smoothing) and a fast move gets a high cutoff (little lag). One speed drives both axes, and x is scaled by the aspect ratio so the speed is the same in every direction.
3. **Confidence hold.** A sample between `minConfidence` (0.1) and `holdConfidence` (0.2) keeps the last position instead of moving it, but does not keep tracking alive.
4. The **fixation detector** ends a fixation at 1.5 x `fixationRadius` (default 60 px), so edge jitter does not end and restart it.

**Defaults:** `minCutoff` 0.4 Hz, `beta` 1.5, `dCutoff` 1 Hz, `medianWindow` 5. They were first tuned against simulated webcam noise (AR(1) noise, sigma 25 to 60 px per axis, plus 2 to 3 percent spikes of 300 px, 30 Hz, 1920 x 1080). One user then confirmed them as comfortable with a real webcam.

| Noise sigma | Raw jitter | Adaptive |
|---|---|---|
| 25 px | 49 px | 15 px |
| 40 px | 88 px | 29 px |
| 60 px, strongly correlated | 101 px | 58 px |

A higher beta (4) let noise speed open the filter and gave little gain. A lower beta (0.7) added about 2 samples of lag on jumps. Large jumps (700 px) reach the new target in 5 to 6 samples.

**User tuning.** `GazeTuningPanel` (and `useGazeTuning()` for apps with their own UI) lets each user move these values in plain words. **Steadiness** maps to `minCutoff` with the scale inverted, so moving right lowers the cutoff and holds the pointer stiller. **Catch-up speed** maps to `beta`. `dCutoff` sits under **Advanced** as **Movement detection**. Each slider is logarithmic and centred on its default, so the default is position 50. Values are clamped to `GAZE_CONFIG_LIMITS` in the engine and saved under the localStorage key `gaze:tuning`. See `docs/api.md` for the full mapping.

**Dwell.** FIND and JUDGE both use the 800 ms default. A steadier pointer leaves a region less often, so a higher Steadiness can make dwell complete more reliably at the cost of a slower pointer.

> **Not verified across hardware.** The table above comes from scripted noise (`tests/gaze-stabilizer.test.ts`) and an offline simulation. The defaults have been checked by one person on one webcam. Check yours in the demo: look at one spot and watch the jitter readout while you move the Steadiness slider.
## Blinks

**Problem.** When the eyes close, WebGazer keeps predicting from the closed eyelids, so the pointer jumps and any dwell resets.

**Approach (`src/blink/blink-detector.ts`, pure; `src/estimator/webgazer-estimator.ts` reads the landmarks).**

1. For every frame the estimator computes the **eye aspect ratio** (Soukupova and Cech, 2016) of both eyes from the FaceMesh eyelid landmarks (33, 160, 158, 133, 153, 144 and 362, 385, 387, 263, 373, 380), then attaches the mean as `eyeOpenness`. Open eyes give about 0.25 to 0.35. Closed eyes give under 0.15. The landmarks are read in place and never stored.
2. `BlinkDetector` marks a frame closed under `closeThreshold` (0.18). Closed eyes count as open again only above `openThreshold` (0.22). `eyesClosed` in `GazeState` turns true after `minClosedMs` (60 ms).
3. While closed, and for `reopenSkipSamples` (2) frames after reopening, the engine **holds**. The filter state is untouched, the pointer stays put, no `gaze:move` is emitted, and the loss timer is refreshed. Dwell keeps counting against the held point. Because the filter never saw the garbage frames, it resumes from where it was, without a jump.
4. **Grace period** (`graceMs`, 1000 ms; a normal blink lasts 100 to 400 ms). A closure longer than this becomes a tracking loss: `gaze:lost` fires and in-progress dwell resets. A long closure therefore never counts toward a dwell.
5. Losing the face entirely (no predictions) is unchanged: `gaze:lost` 500 ms after the last sample.

Closed-eye frames are not passed to calibration. Mouse input and mock scripts without `eyeOpenness` never trigger the hold. Turn it off with `useGazeControls().setBlinkHold(false)` or `runtimeOptions={{ blinkHold: { enabled: false } }}`.

**Limits.** The EAR thresholds are population values. Narrow eyes, glasses glare or a camera looking up from below can push an open eye's EAR toward 0.2. Watch the `EAR` readout in the demo. If an open eye reads close to 0.18, lower `closeThreshold` and `openThreshold`. A partly closed eye (squinting) that stays above the threshold is not held.

> **Not verified on hardware.** The tests drive the detector with scripted eye openness and a synthetic landmark mesh. Whether the real FaceMesh eyelid landmarks cross the threshold on your face has to be checked in the demo.

## Eye selection

**Problem.** With a real webcam the pointer only landed on the point the user was looking at when both eyes pointed at it, which is hard to do. Likely causes: the eyes converge on a near screen so each eye looks at a slightly different place than the other, or one eye is simply a worse measurement (partly closed, glare, off-axis).

**What WebGazer does (investigated in webgazer 2.1.2, `src/util.mjs`, `src/ridgeReg.mjs`, `src/facemesh.mjs`).** The FaceMesh tracker returns two eye image patches per frame. `util.getEyeFeats` turns each patch into a 10x6 grey thumbnail, equalises it, and concatenates the left and right thumbnails into one 120-number feature vector. `RidgeReg` fits one regression on that vector. So the model cannot weight one eye: whatever one eye does is mixed into every prediction, and an eye that disagrees drags the whole estimate. The installed tracker is `@tensorflow-models/facemesh` with 468 landmarks and no iris landmarks, so a pupil-relative-to-eye-corner feature is not available without changing WebGazer's tracker.

**Approach.**

1. **Per-eye regression** (`src/estimator/eye-regression.ts`, `ridge.ts`). WebGazer lets you register extra regression modules (`addRegressionModule` and `addRegression`) and then feeds every module the same calibration samples and the same eye patches as its own. Core registers one module per eye. Each reduces one patch to 61 numbers (10x6 grey thumbnail, shifted to mean 0 and scaled to unit spread, plus a constant) and fits its own ridge regression. The same 9-point calibration trains both, so the user has no extra step. WebGazer's own combined regression keeps running as a fallback. The code lives only in `src/estimator/`, next to the other WebGazer code. Why not call WebGazer's `RidgeReg` for one eye: its feature function always reads both patches, and a duplicated eye would double its weight and triple the CPU of the per-frame solve. Why a thumbnail and not landmark geometry: no iris landmarks (above), and the eye corners alone say nothing about where the iris is.
2. **Eye quality.** Each model estimates how well it predicts places it was not trained on, by blocked cross-validation over its calibration samples (consecutive blocks hold out whole calibration dots). The error, as a fraction of the screen diagonal, becomes a 0 to 1 quality (0.5 at 10 % of the diagonal). It is recomputed only after 25 new samples, so it costs nothing per frame.
3. **Fusion** (`src/fusion/eye-fusion.ts`, pure, no camera). An eye's reliability is quality x openness x range x stability. Openness is the eye's own aspect ratio from the landmarks (a closed eye counts for nothing). Range drops an estimate that is far off screen. Stability drops an eye whose estimate jumps from frame to frame. While the eyes agree (within 8 % of the screen) the output is a reliability-weighted blend. As they disagree the weighting sharpens toward the more reliable eye (full at 16 %), so the output follows that eye and never drops out. `auto` adds a favourite: the eye in use counts 1.3x, and it only changes when the other is better by that factor for at least 600 ms, which stops flip-flopping between two near-equal eyes. Weights ease over about 150 ms, so a switch does not make the pointer jump. `both` is the same without a favourite. `left` and `right` follow one eye only.
4. **Where it sits.** The engine fuses first, then applies the calibration mapping, head compensation, blink hold, smoothing, fixation and dwell to the fused point. Blink hold, head compensation, recenter and the tuning panel are unchanged. Switching the mode needs no recalibration.

**Trade-offs and limits.**

- Two more regressions per frame. Each solve is 61 features (WebGazer's is 120) and is cached until a new sample arrives, so the per-frame cost is two dot products. The cross-validation costs a few milliseconds every 25 calibration samples.
- The calibration mapping (the affine correction) is fitted to the fused point of the mode in use while calibrating. Each eye's regression is already trained on the same targets, so switching mode afterwards is close, but not exact. If the pointer sits off after a switch, press Recenter.
- Per-eye training uses calibration (and mouse click) samples only. WebGazer's own regression also learns from mouse movement. Per-eye models do not, because the mouse is not always where the user looks.
- Left and right are the user's own eyes. The camera image is not mirrored, so WebGazer's `right` patch (landmarks 463, 359, 255, ...) is the user's left eye, and the eye aspect ratio uses the matching landmarks (362 to 263 for the left eye). This mapping is covered by a test with synthetic patches, not by a face.
- A grey thumbnail is a crude feature. If the two eye models are both poor, fusion cannot help. The quality readout in the demo shows that.
- Frames and landmarks stay local and are never stored. Each training sample is reduced to 61 numbers and the eye image is dropped (`getData()` returns nothing, so WebGazer has nothing of ours to persist).

> **Not verified on hardware.** Tests use scripted per-eye estimates, synthetic eye patches and a synthetic landmark mesh. Whether this fixes the problem on your face and camera has to be checked by you. In the demo, look at the centre box with "Eye dots" on: the blue dot is your left eye, the green dot your right eye, the yellow dot the fused raw point and the ring the cursor. The status panel shows the eye mode, which eye is driving and each eye's confidence. Open TUNING and try "Left eye only", "Right eye only" and "Both eyes". If the two dots are far apart but the ring sits on the better one, fusion is doing its job.

## Privacy

Webcam frames and landmarks are processed in the browser and are never stored or sent over the network. WebGazer's cross-session storage is turned off. Only the in-memory calibration mapping is kept for the session. The tuning panel stores six values (`minCutoff`, `beta`, `dCutoff`, `blinkHold`, `headCompensation` and the `eyeMode` choice) in localStorage under `gaze:tuning`, and nothing else.

## Lock-on: pointer hold, dwell tolerance, camera above the screen

**Problem.** Users reported that looking at an object without moving did not make the pointer stay still or lock on. The code explained it: the fixation detector only reported fixations and never changed the pointer, and dwell reset on the first sample outside a region (one bad frame in about 24 at 800 ms and 30 fps).

**Pointer hold (`src/lock/gaze-lock.ts`).** While the fixation detector says you are staring, the shown pointer eases (120 ms) onto an anchor and stays there through the small movements eyes make while looking at one object. The hold radius scales with the screen: 6% to 16% of the shorter side ("Hold strength" Light to Strong, default 11%, 88 px at 1280x800). One outlier sample never releases it. Two samples beyond 1.5 hold radii (a saccade) release at once, and a slow drift outside the radius releases after 120 ms. The pointer then eases back to the live point in 80 ms. With "Snap to objects" the held pointer moves onto the centre of a registered dwell region within 48 px. An earlier `locked` smoothing mode was removed after webcam testing. This hold is different: it runs after the adaptive filter instead of replacing it, scales with the screen, eases in and out instead of jumping, and is a plain toggle ("Hold the pointer still when I stare") that is saved with the other tuning.

**Dwell tolerance (`src/dwell/dwell-manager.ts`).** A dwell starts on the exact bounds. Once started it tolerates 16 px outside the region, pauses for up to 250 ms when gaze leaves (time outside is not counted), and a neighbour cannot take it over at the shared edge. A real look-away still resets it. Cooldown and "no double fire" are unchanged. Default dwell is 800 ms for every app.

**Camera above the screen.** `cameraPosition: "top"` is the default. Calibration may use a second-order fit (`src/calibration/calibration-fit.ts`) when it beats the affine fit on leave-one-dot-out error; the outer calibration dots sit at 8% and 92%; looking at the bottom of the screen is not read as closed eyes; and a bottom overshoot of up to 0.2 screen heights still moves the pointer. Calibration dots still take 2 s each.

**Screen-scaled fixation radius.** `fixationRadius: 0` (default) means max(30 px, 3% of the shorter side).

**What is verified.** The tests drive all of this with scripted, seeded noise and no webcam. With webcam-like noise (40 px, spikes of 300 px) the held pointer's jitter is under 20% of the input. None of it has been verified on hardware. Try it in the demo: stare at the box; the status panel should switch to "Holding", a faint circle shows the hold radius, and the ring should fill in 0.8 s.
