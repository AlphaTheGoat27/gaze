# GAZE Cloud Workflow

Staged build of GAZE: engine first, then three app agents in parallel, then integration.

> Format note: the Kiro docs do not define a `.kiro/workflow/` format. This is a plain-Markdown layout. Each step names the custom agent in `.kiro/agents/` that runs it. If cloud sessions expect another format, keep the step content and adapt the wrapper.

## Flow

```
01 engine (feat/core)
   -> 02 engine review gate (merge core to main, freeze API)
      -> 03 flight (feat/flight) --\
      -> 03 find   (feat/find)   ---+-> 04 merge and fix (main)
      -> 03 judge  (feat/judge)  --/
```

| Step | File | Agent | Branch | Starts when |
|---|---|---|---|---|
| 01 | `01-engine.md` | `gaze-engine` | `feat/core` | Immediately |
| 02 | `02-engine-review.md` | `gaze-integrator` | merges `feat/core` into `main` | Step 01 is done |
| 03 | `03-flight.md` | `gaze-flight` | `feat/flight` from `main` | Step 02 passed |
| 03 | `03-find.md` | `gaze-find` | `feat/find` from `main` | Step 02 passed |
| 03 | `03-judge.md` | `gaze-judge` | `feat/judge` from `main` | Step 02 passed |
| 04 | `04-merge-and-fix.md` | `gaze-integrator` | merges all three into `main` | All three step 03 branches are done |

The three step 03 steps are independent and run in parallel. Each owns exactly one folder.

## How to run a step

1. Start a session with the agent named in the table (`.kiro/agents/<name>.json`).
2. Give it the prompt: `Run the workflow step in .kiro/workflow/<file>.`
3. The step is finished only when its "Done when" checks pass. Record the result in the Status section below.

## Shared rules (every step)

- Apps import gaze functionality only from `@gaze/core` (public entry point). Never from `@gaze/core/src/...`.
- No app imports from another app. No gaze logic (camera, estimation, calibration, smoothing, dwell, events) inside an app.
- An app agent writes only inside its own folder. A missing core capability goes into `<app>/HANDOFF.md`, not into core.
- Every app has a mouse fallback so it works without a webcam.
- **Pointer only during gameplay (user requirement).** While a game is running, the only gaze visual on screen is the one pointer the player controls with their eyes: the 24 px gaze cursor, plus its 48 px dwell ring in FIND and JUDGE. FLIGHT shows the same single cursor or reticle. Do not render `GazeDebugOverlay`, a raw or unsmoothed gaze dot, head-pose, fps or confidence readouts, or a second cursor during play. `GazeTuningPanel` may appear only on the pre-game or settings screen, never over gameplay. In webcam mode, hide the system mouse cursor over the play area (`cursor-none`). In mouse fallback mode, the same single pointer follows the mouse.
- No secrets in the repo. `NEXT_PUBLIC_CESIUM_ION_TOKEN` lives in `.env.local` and Netlify settings only.
- Scenes and scenarios are PNG images with invisible overlay regions, not SVG.
- Commands are PowerShell-safe: use `;`, not `&&`.
- Tests never need a webcam. Use `MockGazeProvider` from `@gaze/core/test-utils`.
- `.kiro/` stays at the repo root and is never removed or restructured.
- Cap retries at 3 per issue. After that, record the blocker below and move on.

## Frozen core API

Frozen by step 02 at main `3005eb8` (feat/core tip `73771d8` plus `bf40556`). `@gaze/core` 0.1.0. Full reference with examples: `docs/api.md`. Step 03 apps build against exactly this surface. Changes need an app `HANDOFF.md` request and a step 04 decision.

**Entry points:** `@gaze/core` (main) and `@gaze/core/test-utils` (tests only). Never `src/` or `dist/` paths. Apps resolve the source through the tsconfig `paths` alias (`../gaze-core/src/index.ts`) and the `workspace:*` dependency (`link:../gaze-core`).

**Provider and components**
- `GazeProvider({ config?: Partial<GazeProcessorConfig>, autoStart? = false, initialInputSource? = "webcam" | "mouse", calibrationOverlay? = true, runtimeOptions?, children })`
- `CalibrationOverlay` (rendered by the provider; props `CalibrationOverlayProps`), `GazeDebugOverlay`, `GazeTuningPanel({ defaultOpen?, open?, onOpenChange?, side?: "left" | "right", persist?, storage? })`

**Hooks**
- `useGaze(): GazeState` with `cameraStatus`, `calibrationStatus`, `calibrationQuality`, `gaze: GazePoint | null` (normalized 0 to 1), `rawGaze`, `confidence`, `isFixating`, `eyesClosed`, `eyeOpenness`, `dwellProgress: Record<string, number>`, `isTracking`, `fps`, `inputSource`, `error`
- `useCalibration(): { status, quality, start(): Promise<CalibrationResult>, reset() }`. `start` rejects with `CalibrationFailedError`.
- `useDwell(regions: DwellRegion[], options?: { cooldown?: number }): { progress, activeRegionId, completedRegionId }`. `DwellRegion = { id, x, y, width, height, dwellDuration? }` in viewport pixels.
- `useGazeEvents(): { on(event, handler): () => void }`
- `useGazeControls(): { inputSource, error, start(), stop(), setInputSource(s), headCompensation, setHeadCompensation(b), recenter(target?, options?), blinkHold, setBlinkHold(b), config, configure(partial) }`
- `useHeadPose(): HeadStatus`
- `useGazeTuning(options?): { settings, defaults, isDefault, update(partial), reset() }`

**Events** (`GazeEvent`, `GazeEventPayload<E>`)

| Event | Payload |
|---|---|
| `gaze:move` | `{ x, y, confidence }` |
| `gaze:fixation` | `{ x, y, duration }` |
| `gaze:dwell-start` | `{ regionId }` |
| `gaze:dwell-progress` | `{ regionId, progress }` |
| `gaze:dwell-complete` | `{ regionId }` |
| `gaze:lost` | `{ timestamp }` |
| `gaze:restored` | `{ timestamp }` |

**Config** (`GazeProcessorConfig`, `DEFAULT_GAZE_CONFIG`): `minCutoff` 0.4, `beta` 1.5, `dCutoff` 1, `medianWindow` 5, `holdConfidence` 0.2, `fixationRadius` 40, `fixationDuration` 150, `dwellDuration` 700, `trackingTimeout` 500, `minConfidence` 0.1. `sanitizeGazeConfig` clamps smoothing values to `GAZE_CONFIG_LIMITS`. Dwell: FIND uses 700 ms (`config={{ dwellDuration: 700 }}` or per region), JUDGE uses 2000 ms per region (`dwellDuration: 2000`), FLIGHT reads `gaze:move` and sets no dwell.

**Other value exports:** `DEFAULT_BLINK_HOLD`, `DEFAULT_HEAD_COMPENSATION`, `DEFAULT_HEAD_GAINS`, `DEFAULT_GAZE_TUNING`, `GAZE_TUNING_STORAGE_KEY` (`"gaze:tuning"`), `GAZE_TUNING_SLIDER_RANGES`, `minCutoffFromSteadiness`, `steadinessFromMinCutoff`, `betaFromCatchUp`, `catchUpFromBeta`, `dCutoffFromMovementDetection`, `movementDetectionFromDCutoff`, `sanitizeGazeTuning`, `loadGazeTuning`, `saveGazeTuning`, `clearGazeTuning`.

**Other type exports:** `GazeProviderProps`, `CalibrationControls`, `GazeEventSubscriber`, `GazeControls`, `GazeTuning`, `UseGazeTuningOptions`, `GazeTuningPanelProps`, `GazeTuningSettings`, `GazeTuningStorage`, `CalibrationOverlayProps`, `CalibrationUiState`, `BlinkHoldConfig`, `HeadCompensationConfig`, `HeadGains`, `HeadStatus`, `HeadPose`, `HeadPoseDelta`, `RecenterOptions`, `RecenterResult`, `CalibrationQuality`, `CalibrationResult`, `CalibrationStatus`, `CameraStatus`, `DwellOptions`, `DwellRegion`, `DwellState`, `GazeEvent`, `GazeEventHandler`, `GazeEventPayload`, `GazeInputSource`, `GazePoint`, `GazeProcessorConfig`, `GazeState`, `RawGazePoint`.

**`@gaze/core/test-utils`:** `MockGazeProvider({ script: MockGazeScript[], config?, intervalMs?, children })`, `MockGazeEstimator`, `emitGazeScript`, `FAST_SMOOTHING_CONFIG` (`{ medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5 }`), and the types `MockGazeProviderProps` and `MockGazeScript` (`{ x, y, timestamp, regionId?, confidence?, pose?, eyeOpenness? }`, x and y normalized).

**Eye selection (additive, branch `fix/core-eye-fusion`).** Added after real-webcam testing, because the pointer only landed when both eyes pointed at the target. Apps are not affected unless they opt in.
- `GazeProcessorConfig.eyeMode: "auto" | "both" | "left" | "right"` (default `auto`, `DEFAULT_GAZE_CONFIG.eyeMode`). Change live with `useGazeControls().configure({ eyeMode })` or the new `Eye to follow` choice in `GazeTuningPanel` (saved in the existing `gaze:tuning` key; old saves load as `auto`).
- `GazeState` adds `drivingEye: "left" | "right" | "both" | null`, `eyeConfidence: { left, right } | null` and `eyePoints: { left, right } | null`.
- `GazeTuningSettings` adds `eyeMode`. `RawGazePoint` and `MockGazeScript` add optional `leftEye` and `rightEye` (`EyeSample = { x, y, openness?, quality? }`).
- New value exports: `EyeFusion`, `DEFAULT_EYE_FUSION`, `EYE_MODES`, `isEyeMode`, `EYE_MODE_OPTIONS`. New types: `EyeMode`, `EyeSide`, `EyeSample`, `DrivingEye`, `EyeFusionConfig`, `EyeFusionResult`.
- Source-compat note: `eyeMode` is required in `GazeProcessorConfig` and `GazeTuningSettings`, and the three new fields are required in `GazeState`. Only code that builds a whole object of those types by hand needs them. No app does. Nothing was removed or renamed.

**Camera and calibration reliability (additive, branch `fix/core-camera-calibration`).** Added after real-webcam testing: the camera sometimes did not start, and calibration showed one dot and vanished with no message. Details and examples: `docs/api.md`.
- `GazeState` adds `cameraError: CameraError | null` (`{ code, message, hint }`) and `faceDetected: boolean`. New event `gaze:error` (payload `CameraError`). `GazeState.error` keeps its meaning but its text is now plain language.
- `useCalibration()` adds `phase`, `failure: CalibrationFailure | null` and `cancel()`. `CalibrationUiState` adds `phase`, `message`, `failure`. A failed run keeps the overlay open with the reason, **Retry** and **Cancel** (the failed-state button "Recalibrate" is now "Retry"; the completed-state "Recalibrate" and "Continue" are unchanged). `CalibrationFailedError` adds `code`. `CalibrationOverlayProps` adds optional `onCancel`.
- New exports: `useDiagnostics`, `NoticeBanner`, `formatDiagnosticEntry`; types `CameraError`, `CameraErrorCode`, `CalibrationFailure`, `CalibrationFailureCode`, `CalibrationPhase`, `DiagnosticEntry`, `DiagnosticSource`, `Diagnostics`, `NoticeBannerProps`. `GazeRuntimeOptions` adds `onDiagnostic` and `requireFace`.
- `CameraStatus` is unchanged. Behaviour change: `runtime.start()` is idempotent, serialised with `stop()`, and safe under React StrictMode.
- Source-compat note: `cameraError` and `faceDetected` are required in `GazeState`, and `phase`, `message`, `failure` are required in `CalibrationUiState` and `CalibrationControls`. Only code that builds those objects by hand needs them. No app does.

Removed before the freeze (do not use): `smoothingAlpha`, `stability`, `lockRadius`, `lockReleaseRadius`, `lockDuration`, `lockReleaseSamples`, `GazeState.isLocked`, `GazeStabilityMode`.

## Status

| Step | Status | Notes |
|---|---|---|
| 01 engine | passed | `@gaze/core` on `feat/core`. typecheck: pass. lint: pass. build: pass. test (run by the user in a normal terminal, because this sandbox cannot spawn piped child processes): 15 files, 131 tests pass; coverage lines 99.01%, statements 99.01%, branches 92.72%, functions 97.22%. `docs/api.md` matches the real exports. Live test page: `pnpm --filter @gaze/core demo` (webgazer is aliased to its prebuilt `dist/webgazer.commonjs2.js` in `demo/vite.config.ts`; demo start-up after that fix still needs the user to confirm). Gaze accuracy is not verified. Follow-ups on `feat/core`: head-movement compensation (17a13dd), then stabilization (One Euro filter, fixation lock, `stability` default `"locked"`) and blink hold. For the latest follow-up, typecheck, lint and build pass in the sandbox, and the 208 non-React tests pass under a local Vitest-compatible shim. The real `vitest run --coverage`, including the React tests, still has to be run by the user. Stability and blink hold have not been verified on real hardware. Next follow-up (user feedback after webcam testing): adaptive smoothing is now the only mode; the `off` (EMA) and `locked` modes and their settings (`smoothingAlpha`, `stability`, `lock*`, `isLocked`, `GazeStabilityMode`) were removed, and `GazeTuningPanel` / `useGazeTuning()` add user tuning in plain language, saved in localStorage under `gaze:tuning`. typecheck, lint and build pass in the sandbox; 225 non-React tests pass under the local shim (node:test, in-process). The React tests (including the new `GazeTuningPanel.test.tsx`) and real Vitest coverage still have to be run by the user. |
| 02 review gate | passed (Vitest pending user run) | Reviewed feat/core tip `73771d8`. I committed the gaze-core/ path updates as `bf40556` and merged with `--no-ff` into main as `3005eb8`. Review checks: exports match `docs/api.md` and the spec `GazeEvent` union; there is no app logic in core; `test-utils` is reachable only through `@gaze/core/test-utils`; webgazer is imported only in `src/estimator/webgazer-loader.ts`; core makes no network calls; the 700 ms and 2000 ms dwell examples match the real `useDwell` and `DwellRegion` API. On main: typecheck pass, lint pass, build pass (`dist/` includes `test-utils/`). The app tsconfig aliases and `workspace:*` links resolve to `gaze-core/`. Vitest hangs in this sandbox (attempt timed out at 150 s), so the user must run `pnpm --filter @gaze/core test` on main; it was last run (131/131) before commits 17a13dd, 78c94ca and 73771d8. `.kiro/settings/mcp.json` is kept and is still committed on main; the "deleted" entry in `git status` happens because this sandbox cannot read `.kiro/settings/`, and the file is still on disk. The user reports that eye tracking works well in the core demo on their own webcam. No agent has verified gaze accuracy. |
| 02a eye fusion fix | done on `fix/core-eye-fusion` (user feedback: pointer only landed when both eyes agreed) | Per-eye regressions plus a pure fusion stage and an `eyeMode` setting (`auto` default, `both`, `left`, `right`) with an "Eye to follow" choice in `GazeTuningPanel`. Additive API, see Frozen core API. typecheck, lint and build pass in the sandbox. 261 non-React tests plus `gaze-engine` and `blink-engine` (16 + 13) pass under the local shim, including the new eye-fusion, eye-regression, eye-engine and webgazer-eye-models tests. Not run here: real Vitest, the React tests (`GazeTuningPanel.test.tsx`, three new eye-mode cases) and coverage. Whether it fixes tracking on real eyes is not verified. |
| 02b camera and calibration fix | done on `fix/core-camera-calibration` (user feedback: camera sometimes does not start; calibrate shows one dot then vanishes) | Root causes and fixes in the commit message and `docs/api.md`. typecheck, lint and build pass in the sandbox. Non-React tests pass under the local shim, including new `camera-lifecycle`, `webgazer-lifecycle`, `calibration-lifecycle`, `runtime-lifecycle` and `diagnostics-log` tests. Not run here: real Vitest, the React tests (`CalibrationOverlay.test.tsx`, `provider-failure.test.tsx`, `hooks.test.tsx`, `head-hooks.test.tsx`) and coverage. Not verified on hardware. |
| 03 flight | not started | |
| 03 find | not started | |
| 03 judge | not started | |
| 04 merge and fix | not started | |

## Blockers

- **01 engine (feat/core):** `pnpm add` (online and `--offline`) timed out; `Invoke-WebRequest https://registry.npmjs.org/webgazer` fails with "remote name could not be resolved". Without webgazer, react, vitest and @testing-library, typecheck/test/build cannot run, so the step cannot meet its Done-when checks. Also, git needs `$env:GIT_CONFIG_GLOBAL` pointed at a temp file because C:/Users/User/.gitconfig is unreadable. Branch `feat/core` exists locally; only `gaze-core/package.json` scripts were changed (uncommitted). Retry on a machine with network access.
  - Retry 2: `pnpm.ps1` is blocked by PowerShell execution policy (use `pnpm.cmd`, v10.17.0). `pnpm.cmd add webgazer` timed out after 180 s; `Invoke-WebRequest https://registry.npmjs.org/webgazer` still fails with "The remote name could not be resolved: 'registry.npmjs.org'". The sandbox has no DNS/network, so the user's working pnpm does not apply here. Run this step from the user's own terminal or a networked session.

- **01 engine, test run (feat/core), resolved:** the user ran the tests outside the sandbox and they pass (see Status). Original note: Dependencies are now installed and the registry blocker above no longer applies. A first `vitest run --coverage` worked once (67/74 passed; the 7 calibration-test failures were then fixed in the tests). After that, every Node `child_process.spawn`/`spawnSync` with piped stdio hung in this sandbox, including `spawn("cmd.exe", ["/c","exit 0"])`; `stdio: "ignore"` still worked. Vite needs esbuild (a piped child process) and rollup's `native.js` uses `spawnSync`, so `vitest` hangs before printing anything. Tried 4 times over the session, in foreground and background shells, with no change. typecheck, lint and build use only `tsc`/`eslint` in-process and pass. Next: run `pnpm --filter @gaze/core test` in a normal terminal; it must pass with at least 80% line coverage.

- **02 review gate (main `3005eb8`):** Vitest still hangs in this sandbox. `vitest run` timed out after 150 s with no output, the same piped-child-process hang as step 01, so I did not retry it. typecheck, lint and build pass on main. Next: in a normal terminal, run `pnpm --filter @gaze/core test` on main. It must pass with at least 80% line coverage, because commits 17a13dd, 78c94ca and 73771d8 have not yet been tested under real Vitest, including the React and `GazeTuningPanel` tests.

## Manual items no cloud agent can do

- Test gaze accuracy with a real webcam on each app. For the engine alone: `pnpm --filter @gaze/core demo`.
- Create a Cesium ion token and set `NEXT_PUBLIC_CESIUM_ION_TOKEN` in `flight/.env.local` and in the Netlify site settings.
- Create the three Netlify sites (and the landing site), connect the repo, and confirm HTTPS camera permission works.
- Record the demo video.

## Open risks

- Gaze accuracy cannot be verified in cloud sessions.
- webgazer 2.1.2's `module` entry (`src/index.mjs`) uses extensionless relative imports. Vite/esbuild cannot resolve them, and webpack 5 (Next.js) rejects them in `.mjs` files. The core demo aliases `webgazer` to `webgazer/dist/webgazer.commonjs2.js`. If an app build fails on webgazer, add the same alias in that app's `next.config` (`webpack: config => { config.resolve.alias.webgazer = 'webgazer/dist/webgazer.commonjs2.js' }`) and record it in the app's HANDOFF.md.
- FLIGHT terrain does not render without the Cesium ion token.
- Cloud sessions may expect a different workflow format than this Markdown plus agent JSON layout.

