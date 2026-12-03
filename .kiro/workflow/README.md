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

Frozen by step 02 at main `868a3ef`. That is the `feat/core` merge `3005eb8`, plus eye fusion `f227679` and the camera and calibration error fix `868a3ef`. `@gaze/core` is at 0.1.0. `docs/api.md` is the full reference with examples. Step 03 apps build against this surface on current main. Any change needs an app `HANDOFF.md` request and a step 04 decision.

**Entry points:** `@gaze/core` (main) and `@gaze/core/test-utils` (tests only). Never import `src/` or `dist/` paths. Apps resolve the source through the tsconfig `paths` alias (`../gaze-core/src/index.ts`) and the `workspace:*` dependency (`link:../gaze-core`).

**Provider and components**
- `GazeProvider({ config?: Partial<GazeProcessorConfig>, autoStart? = false, initialInputSource? = "webcam" | "mouse", calibrationOverlay? = true, runtimeOptions?, children })`
- `CalibrationOverlay`: the provider renders it; props are `CalibrationOverlayProps`.
- `GazeDebugOverlay`: debug views only. Never show it during gameplay.
- `GazeTuningPanel({ defaultOpen?, open?, onOpenChange?, side?: "left" | "right", persist?, storage? })`: pre-game or settings screen only. It includes the "Eye to follow" choice. `EYE_MODE_OPTIONS` holds its labels.
- `NoticeBanner({ message, hint?, actionLabel?, onAction?, secondaryLabel?, onSecondary?, tone?: "error" | "warning" | "info" })`: shows camera and calibration problems with a fix and a retry button.

**Hooks**
- `useGaze(): GazeState` returns:
  - `cameraStatus`, `calibrationStatus`, `calibrationQuality`
  - `gaze: GazePoint | null` (normalized 0 to 1; the held anchor while `isHolding`), `rawGaze`, `confidence`, `isFixating`
  - `isHolding`, `holdRadius` (pixels, 0 when not holding)
  - `eyesClosed`, `eyeOpenness`
  - `drivingEye: "left" | "right" | "both" | null`, `eyeConfidence: { left, right } | null`, `eyePoints: { left, right } | null`
  - `dwellProgress: Record<string, number>`, `isTracking`, `fps`, `inputSource`
  - `error: string | null`, `cameraError: CameraError | null`, `faceDetected`
- `useCalibration(): { status, quality, phase: CalibrationPhase, failure: CalibrationFailure | null, start(): Promise<CalibrationResult>, reset(), cancel() }`. `start` rejects with `CalibrationFailedError`.
- `useDwell(regions: DwellRegion[], options?: { cooldown?: number }): { progress, activeRegionId, completedRegionId }`. `DwellRegion = { id, x, y, width, height, dwellDuration? }` in viewport pixels. A dwell in progress tolerates `hitPadding` (16 px) outside its region and `leaveGraceMs` (250 ms) away (not counted), and a neighbour cannot take it over at the shared edge. Cooldown and no double fire are unchanged.
- `useGazeEvents(): { on(event, handler): () => void }`
- `useGazeControls(): { inputSource, error, start(), stop(), setInputSource(s), headCompensation, setHeadCompensation(b), recenter(target?, options?), blinkHold, setBlinkHold(b), config, configure(partial) }`. `start()` never throws. Check `cameraError` or listen for `gaze:error`. Pass `configure({ eyeMode })` to change the eye live.
- `useHeadPose(): HeadStatus`
- `useGazeTuning(options?): { settings, defaults, isDefault, update(partial), reset() }`. `settings` are `{ minCutoff, beta, dCutoff, blinkHold, headCompensation, eyeMode, holdPointer, holdStrength, snapToObjects }`, saved in localStorage under `gaze:tuning`.
- `useDiagnostics(): { entries: DiagnosticEntry[], text, clear() }`. The log is kept in memory only. `formatDiagnosticEntry(entry)` formats one entry.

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
| `gaze:error` | `CameraError { code: CameraErrorCode, message, hint }` |

`CameraErrorCode` is one of `permission-denied`, `no-camera`, `camera-in-use`, `constraints`, `insecure-context`, `unsupported`, `tracker-load-failed`, `tracker-start-failed`, `disconnected` or `unknown`. `CalibrationFailure` is `{ code: CalibrationFailureCode, message, hint }`, where `CalibrationFailureCode` is one of `not-ready`, `no-face`, `camera-stopped`, `too-few-samples`, `cancelled` or `error`.

**Config** (`GazeProcessorConfig`, `DEFAULT_GAZE_CONFIG`):

| Setting | Default |
|---|---|
| `minCutoff` | 0.4 |
| `beta` | 1.5 |
| `dCutoff` | 1 |
| `medianWindow` | 5 |
| `holdConfidence` | 0.2 |
| `fixationRadius` | 0 (automatic: max(30 px, 3% of the shorter screen side)) |
| `fixationDuration` | 150 |
| `dwellDuration` | 800 |
| `trackingTimeout` | 500 |
| `minConfidence` | 0.1 |
| `eyeMode` | `"auto"` (`EyeMode` is `"auto" \| "both" \| "left" \| "right"`) |
| `holdPointer` | true (hold the shown pointer still while staring) |
| `holdStrength` | 0.5 (0 Light to 1 Strong; hold radius 6% to 16% of the shorter screen side) |
| `snapToObjects` | true (while held, snap onto a registered region centre within 48 px) |
| `cameraPosition` | `"top"` (`CameraPosition` is `"top" \| "bottom" \| "unknown"`) |
| `hitPadding` | 16 |
| `leaveGraceMs` | 250 |

`sanitizeGazeConfig` clamps values to `GAZE_CONFIG_LIMITS`.

Dwell per app (the user decided 800 ms everywhere):
- FIND and JUDGE use the 800 ms default. They need not set `dwellDuration`; any per-region value should be 800.
- FLIGHT reads `gaze:move` and sets no dwell. `gaze:move` payloads are not affected by the pointer hold.

**Other value exports:**
- Defaults and constants: `DEFAULT_BLINK_HOLD`, `DEFAULT_HEAD_COMPENSATION`, `DEFAULT_HEAD_GAINS`, `DEFAULT_EYE_FUSION`, `DEFAULT_GAZE_TUNING`, `GAZE_TUNING_STORAGE_KEY` (`"gaze:tuning"`), `GAZE_TUNING_SLIDER_RANGES`, `EYE_MODES`.
- Eye fusion: `EyeFusion` (class), `isEyeMode`.
- Tuning slider mappings: `minCutoffFromSteadiness`, `steadinessFromMinCutoff`, `betaFromCatchUp`, `catchUpFromBeta`, `dCutoffFromMovementDetection`, `movementDetectionFromDCutoff`.
- Tuning storage: `sanitizeGazeTuning`, `loadGazeTuning`, `saveGazeTuning`, `clearGazeTuning`.
- Pointer hold: `GazeLock` (class), `DEFAULT_GAZE_LOCK`, `HOLD_RADIUS_RANGE`, `SACCADE_RELEASE_FACTOR`, `holdRadiusFor`, `autoFixationRadius`.
- Calibration fit: `fitCalibration`, `fitPolynomial`, `fitAffine`, `leaveOneOutError`, `applyMapping`, `defaultCalibrationGrid`, `POLYNOMIAL_MIN_DOTS`, `POLYNOMIAL_MIN_GAIN`.
- Dwell, blink and camera: `DEFAULT_HIT_PADDING`, `DEFAULT_LEAVE_GRACE_MS`, `lookDownThresholdScale`, `CAMERA_POSITIONS`, `isCameraPosition`.

**Other type exports:**
- Provider, hooks and components: `GazeProviderProps`, `CalibrationControls`, `GazeEventSubscriber`, `GazeControls`, `GazeTuning`, `UseGazeTuningOptions`, `GazeTuningPanelProps`, `NoticeBannerProps`, `Diagnostics`.
- Tuning and diagnostics: `GazeTuningSettings`, `GazeTuningStorage`, `DiagnosticEntry`, `DiagnosticSource`.
- Calibration: `CalibrationOverlayProps`, `CalibrationPhase`, `CalibrationUiState`, `CalibrationFailure`, `CalibrationFailureCode`, `CalibrationQuality`, `CalibrationResult`, `CalibrationStatus`.
- Camera: `CameraError`, `CameraErrorCode`, `CameraStatus`.
- Head pose and blink: `BlinkHoldConfig`, `HeadCompensationConfig`, `HeadGains`, `HeadStatus`, `HeadPose`, `HeadPoseDelta`, `RecenterOptions`, `RecenterResult`.
- Eyes: `EyeFusionConfig`, `EyeFusionResult`, `EyeMode`, `EyeSample`, `EyeSide`, `DrivingEye`.
- Pointer hold and calibration fit: `GazeLockConfig`, `GazeLockInput`, `GazeLockOutput`, `CameraPosition`, `CalibrationFit`, `CalibrationMapping`, `AffineMapping`, `PolynomialMapping`, `CalibrationPointData`.
- Gaze data, dwell and events: `DwellOptions`, `DwellRegion`, `DwellState`, `GazeEvent`, `GazeEventHandler`, `GazeEventPayload`, `GazeInputSource`, `GazePoint`, `GazeProcessorConfig`, `GazeState`, `RawGazePoint` (optional `pose`, `eyeOpenness`, `leftEye`, `rightEye`).

**`@gaze/core/test-utils`:**
- `MockGazeProvider({ script: MockGazeScript[], config?, intervalMs?, children })`, `MockGazeEstimator`, `emitGazeScript`.
- `FAST_SMOOTHING_CONFIG` = `{ medianWindow: 1, minCutoff: 3, beta: 20, dCutoff: 5, holdPointer: false }`.
- Types: `MockGazeProviderProps`, and `MockGazeScript` = `{ x, y, timestamp, regionId?, confidence?, pose?, eyeOpenness? }` with x and y normalized.

**Removed before the freeze (do not use):** `smoothingAlpha`, `stability`, `lockRadius`, `lockReleaseRadius`, `lockDuration`, `lockReleaseSamples`, `GazeState.isLocked`, `GazeStabilityMode`.

## Status

| Step | Status | Notes |
|---|---|---|
| 01 engine | passed | `@gaze/core` on `feat/core`. typecheck: pass. lint: pass. build: pass. test (run by the user in a normal terminal, because this sandbox cannot spawn piped child processes): 15 files, 131 tests pass; coverage lines 99.01%, statements 99.01%, branches 92.72%, functions 97.22%. `docs/api.md` matches the real exports. Live test page: `pnpm --filter @gaze/core demo` (webgazer is aliased to its prebuilt `dist/webgazer.commonjs2.js` in `demo/vite.config.ts`; demo start-up after that fix still needs the user to confirm). Gaze accuracy is not verified. Follow-ups on `feat/core`: head-movement compensation (17a13dd), then stabilization (One Euro filter, fixation lock, `stability` default `"locked"`) and blink hold. For the latest follow-up, typecheck, lint and build pass in the sandbox, and the 208 non-React tests pass under a local Vitest-compatible shim. The real `vitest run --coverage`, including the React tests, still has to be run by the user. Stability and blink hold have not been verified on real hardware. Next follow-up (user feedback after webcam testing): adaptive smoothing is now the only mode; the `off` (EMA) and `locked` modes and their settings (`smoothingAlpha`, `stability`, `lock*`, `isLocked`, `GazeStabilityMode`) were removed, and `GazeTuningPanel` / `useGazeTuning()` add user tuning in plain language, saved in localStorage under `gaze:tuning`. typecheck, lint and build pass in the sandbox; 225 non-React tests pass under the local shim (node:test, in-process). The React tests (including the new `GazeTuningPanel.test.tsx`) and real Vitest coverage still have to be run by the user. |
| 02 review gate | passed (Vitest gate waived by the user, unconfirmed on current main) | I reviewed `feat/core` at `73771d8`, merged it into main as `3005eb8` and re-reviewed main at `868a3ef` (adds eye fusion `f227679` and the camera and calibration error fix `868a3ef`). All checks pass on current main: exports match `docs/api.md`, and the spec `GazeEvent` union now includes `gaze:error`; core has no app logic and makes no network calls; `test-utils` is reachable only through `@gaze/core/test-utils`; webgazer is imported only in `src/estimator/webgazer-loader.ts`; the 700 ms and 2000 ms dwell examples match the real API. typecheck, lint and build pass on main. The non-React tests pass under the local shim. **Vitest is unconfirmed on current main:** it hangs in this sandbox, and the last confirmed run (131/131, 99% lines) was at `9cd1e1f`. The user told us to proceed without it. The user still has to run `pnpm --filter @gaze/core test`. The app tsconfig aliases and `workspace:*` links resolve to `gaze-core/`. `.kiro/settings/mcp.json` is kept and still committed; this sandbox cannot read that folder. The user reports that eye tracking works well in the core demo on their webcam. No agent has verified gaze accuracy. Step 03 apps branch from current main. |
| 02a eye fusion fix | done on `fix/core-eye-fusion` (user feedback: pointer only landed when both eyes agreed) | Per-eye regressions plus a pure fusion stage and an `eyeMode` setting (`auto` default, `both`, `left`, `right`) with an "Eye to follow" choice in `GazeTuningPanel`. Additive API, see Frozen core API. typecheck, lint and build pass in the sandbox. 261 non-React tests plus `gaze-engine` and `blink-engine` (16 + 13) pass under the local shim, including the new eye-fusion, eye-regression, eye-engine and webgazer-eye-models tests. Not run here: real Vitest, the React tests (`GazeTuningPanel.test.tsx`, three new eye-mode cases) and coverage. Whether it fixes tracking on real eyes is not verified. |
| 02b camera and calibration fix | done on `fix/core-camera-calibration` (user feedback: camera sometimes does not start; calibrate shows one dot then vanishes) | Root causes and fixes in the commit message and `docs/api.md`. typecheck, lint and build pass in the sandbox. Non-React tests pass under the local shim, including new `camera-lifecycle`, `webgazer-lifecycle`, `calibration-lifecycle`, `runtime-lifecycle` and `diagnostics-log` tests. Not run here: real Vitest, the React tests (`CalibrationOverlay.test.tsx`, `provider-failure.test.tsx`, `hooks.test.tsx`, `head-hooks.test.tsx`) and coverage. Not verified on hardware. |
| 03 flight | passed on `feat/flight` (`367b285` code, plus this status commit) | App shell, Cesium viewer with token fallback, generated paper-airplane GLB, one frame loop (sim, then pose and chase camera, then render), flight controller (8% dead zone, expo 0.8, 30 deg/s turn, 12 deg/s climb, 30 deg bank cap, inertia and acceleration caps, level-out with no residual turn, steering frozen on `gaze:lost`), lagged chase camera, Turn sensitivity slider, two routes, checkpoints, scoring, HUD (checkpoints, score, altitude; speed readout removed by user request), minimap drop, results, mouse and keyboard fallback, single gaze pointer during play. Results in the user's terminal: `pnpm install --no-frozen-lockfile`: lockfile already up to date. **lint: pass.** **test: pass**, 7 files and 62 tests; coverage on `game/`: lines 99.12%, statements 99.12%, branches 96.25%, functions 94.87%. **build: pass** with type checking at `2a27ec5` (routes `/`, `/_not-found`, `/e2e`; `/e2e` returns 404 unless `NEXT_PUBLIC_E2E=1`). The only change since is the HUD speed removal, which passes tsc, lint and tests. typecheck: pass. Not run: the Playwright flow. Not verified: steering and smoothness with a real webcam. Pending for step 04: adopt the core calibration `pointDuration` (about 3000 ms) from `fix/core-face-detect`; update `.kiro/specs/flight.md` and `.kiro/steering/ui-and-design.md`, which still list a speed readout. See `flight/HANDOFF.md`. |
| 03 find | passed on `feat/find` (user terminal) | App shell (start with calibration dots, scene picker), PNG scene canvas with invisible overlay regions, 220 px target list, timer, results, mouse fallback via core mouse input, dwell via core `useDwell` at 800 ms (user decision, `FIND_DWELL_MS`), single cursor with ring during play, three scenes (beach, bedroom, office; regions measured against the PNGs, office has 6 targets and 7 distractors). Results in the user's terminal: **typecheck: pass. lint: pass. test: pass**, 5 files and 46 tests; coverage on `game/` and `hooks/useFindGame.ts`: lines, statements, branches and functions all 100%. **build: pass** with type checking (routes `/`, `/_not-found`, `/e2e`; `/e2e` is 404 unless `NEXT_PUBLIC_E2E=1`). Not run: the Playwright flow (`tests/find.e2e.ts`). Not built: optional gaze path overlay. Not verified: region alignment in a browser, gaze accuracy with a real webcam. Pending for step 04: update the 700 ms text in `.kiro/specs/find.md`, steering, `docs/api.md` and hooks; update spec wording from SVG to PNG scenes. See `find/HANDOFF.md`. |
| 03 judge | passed | Built in the orchestrator session (agent sandbox denied access 3 times). feat/judge from main 018968b. typecheck and lint pass; user terminal: test 47/47 (100% lines on game logic and useJudgeGame), lint pass, build pass (type-checked). Dwell 800 ms. Regions re-measured on all three PNGs (judge/HANDOFF.md). Not run: Playwright. Not verified: real webcam. |
| 04 merge and fix | Part A passed (main stable with core + FLIGHT + FIND; JUDGE not built yet, so the full step 04 is still open) | main has core c0a649a, core fixes 747ea49 and cd41c64 (a calibration run now ends at once on cancel or camera stop, and a timer exception still ends as failure error), eat/flight and eat/find merged with no force or rebase, and docs moved to 800 ms dwell everywhere, PNG scenes and no FLIGHT speed readout. FLIGHT keeps the core 2 s dots. Ran in the sandbox: typecheck pass for core, flight and find; lint pass for core and find. Run by the user on main cd41c64 or its predecessor 9e1e671: core test 481/481 pass (41 files), coverage lines 99.39%, statements 99.39%, branches 89.94%, functions 98.94%; flight test 62/62 (99.12% lines), lint pass, build pass; find test 46/46 (100% lines), build pass; lockfile unchanged. Not run: Playwright flows. Not verified: gaze accuracy with a real webcam, FIND region alignment in a browser, FLIGHT with a Cesium token. Not pushed. |
ext build (hang in the sandbox). Awaiting the user's run of install, core/flight/find tests and flight/find builds on main. Gaze accuracy is not verified. |

## Blockers

- **03 judge (feat/judge):** blocked by the agent OS sandbox after 3 attempts (parallel worktree, retry, sequential step). Each JUDGE session could list the repo root but got 'Access is denied' on judge/ and .kiro/, and git said 'not a git repository'. The repo folder ACL grants Modify only to 4 specific sandbox AppContainer SIDs; sessions that land in another sandbox slot have no access. No JUDGE files were written. main is stable at 018968b (core, FLIGHT, FIND merged; all checks pass).

- **01 engine (feat/core):** `pnpm add` (online and `--offline`) timed out; `Invoke-WebRequest https://registry.npmjs.org/webgazer` fails with "remote name could not be resolved". Without webgazer, react, vitest and @testing-library, typecheck/test/build cannot run, so the step cannot meet its Done-when checks. Also, git needs `$env:GIT_CONFIG_GLOBAL` pointed at a temp file because C:/Users/User/.gitconfig is unreadable. Branch `feat/core` exists locally; only `gaze-core/package.json` scripts were changed (uncommitted). Retry on a machine with network access.
  - Retry 2: `pnpm.ps1` is blocked by PowerShell execution policy (use `pnpm.cmd`, v10.17.0). `pnpm.cmd add webgazer` timed out after 180 s; `Invoke-WebRequest https://registry.npmjs.org/webgazer` still fails with "The remote name could not be resolved: 'registry.npmjs.org'". The sandbox has no DNS/network, so the user's working pnpm does not apply here. Run this step from the user's own terminal or a networked session.

- **01 engine, test run (feat/core), resolved:** the user ran the tests outside the sandbox and they pass (see Status). Original note: Dependencies are now installed and the registry blocker above no longer applies. A first `vitest run --coverage` worked once (67/74 passed; the 7 calibration-test failures were then fixed in the tests). After that, every Node `child_process.spawn`/`spawnSync` with piped stdio hung in this sandbox, including `spawn("cmd.exe", ["/c","exit 0"])`; `stdio: "ignore"` still worked. Vite needs esbuild (a piped child process) and rollup's `native.js` uses `spawnSync`, so `vitest` hangs before printing anything. Tried 4 times over the session, in foreground and background shells, with no change. typecheck, lint and build use only `tsc`/`eslint` in-process and pass. Next: run `pnpm --filter @gaze/core test` in a normal terminal; it must pass with at least 80% line coverage.

- **02 review gate, core Vitest unconfirmed (gate waived by the user):** on current main (`868a3ef`), typecheck, lint and build pass, and the non-React tests pass under the local shim. Real Vitest still hangs in this sandbox: `vitest run` timed out after 150 s with no output, the same piped-child-process hang as step 01. The last confirmed full run (131/131, lines 99%) was at `9cd1e1f`. It came before head compensation, stabilization, tuning, eye fusion and the camera/calibration fix, so it does not cover them. **The user must still run `pnpm --filter @gaze/core test` on main.** It must pass with at least 80% line coverage.

- **03 flight (feat/flight), resolved:** the user ran `pnpm install`, lint, test and build in a normal terminal, and all pass (see Status).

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

