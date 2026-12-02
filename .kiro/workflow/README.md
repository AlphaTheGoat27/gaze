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
- No secrets in the repo. `NEXT_PUBLIC_CESIUM_ION_TOKEN` lives in `.env.local` and Netlify settings only.
- Scenes and scenarios are PNG images with invisible overlay regions, not SVG.
- Commands are PowerShell-safe: use `;`, not `&&`.
- Tests never need a webcam. Use `MockGazeProvider` from `@gaze/core/test-utils`.
- `.kiro/` stays at the repo root and is never removed or restructured.
- Cap retries at 3 per issue. After that, record the blocker below and move on.

## Frozen core API

Filled in by step 02. Until then, `docs/api.md` is the intended API.

## Status

| Step | Status | Notes |
|---|---|---|
| 01 engine | passed | `@gaze/core` on `feat/core`. typecheck: pass. lint: pass. build: pass. test (run by the user in a normal terminal, because this sandbox cannot spawn piped child processes): 15 files, 131 tests pass; coverage lines 99.01%, statements 99.01%, branches 92.72%, functions 97.22%. `docs/api.md` matches the real exports. Live test page: `pnpm --filter @gaze/core demo` (webgazer is aliased to its prebuilt `dist/webgazer.commonjs2.js` in `demo/vite.config.ts`; demo start-up after that fix still needs the user to confirm). Gaze accuracy is not verified. Follow-ups on `feat/core`: head-movement compensation (17a13dd), then stabilization (One Euro filter, fixation lock, `stability` default `"locked"`) and blink hold. For the latest follow-up, typecheck, lint and build pass in the sandbox, and the 208 non-React tests pass under a local Vitest-compatible shim. The real `vitest run --coverage`, including the React tests, still has to be run by the user. Stability and blink hold have not been verified on real hardware. Next follow-up (user feedback after webcam testing): adaptive smoothing is now the only mode; the `off` (EMA) and `locked` modes and their settings (`smoothingAlpha`, `stability`, `lock*`, `isLocked`, `GazeStabilityMode`) were removed, and `GazeTuningPanel` / `useGazeTuning()` add user tuning in plain language, saved in localStorage under `gaze:tuning`. typecheck, lint and build pass in the sandbox; 225 non-React tests pass under the local shim (node:test, in-process). The React tests (including the new `GazeTuningPanel.test.tsx`) and real Vitest coverage still have to be run by the user. |
| 02 review gate | not started | |
| 03 flight | not started | |
| 03 find | not started | |
| 03 judge | not started | |
| 04 merge and fix | not started | |

## Blockers

- **01 engine (feat/core):** `pnpm add` (online and `--offline`) timed out; `Invoke-WebRequest https://registry.npmjs.org/webgazer` fails with "remote name could not be resolved". Without webgazer, react, vitest and @testing-library, typecheck/test/build cannot run, so the step cannot meet its Done-when checks. Also, git needs `$env:GIT_CONFIG_GLOBAL` pointed at a temp file because C:/Users/User/.gitconfig is unreadable. Branch `feat/core` exists locally; only `gaze-core/package.json` scripts were changed (uncommitted). Retry on a machine with network access.
  - Retry 2: `pnpm.ps1` is blocked by PowerShell execution policy (use `pnpm.cmd`, v10.17.0). `pnpm.cmd add webgazer` timed out after 180 s; `Invoke-WebRequest https://registry.npmjs.org/webgazer` still fails with "The remote name could not be resolved: 'registry.npmjs.org'". The sandbox has no DNS/network, so the user's working pnpm does not apply here. Run this step from the user's own terminal or a networked session.

- **01 engine, test run (feat/core), resolved:** the user ran the tests outside the sandbox and they pass (see Status). Original note: Dependencies are now installed and the registry blocker above no longer applies. A first `vitest run --coverage` worked once (67/74 passed; the 7 calibration-test failures were then fixed in the tests). After that, every Node `child_process.spawn`/`spawnSync` with piped stdio hung in this sandbox, including `spawn("cmd.exe", ["/c","exit 0"])`; `stdio: "ignore"` still worked. Vite needs esbuild (a piped child process) and rollup's `native.js` uses `spawnSync`, so `vitest` hangs before printing anything. Tried 4 times over the session, in foreground and background shells, with no change. typecheck, lint and build use only `tsc`/`eslint` in-process and pass. Next: run `pnpm --filter @gaze/core test` in a normal terminal; it must pass with at least 80% line coverage.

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

