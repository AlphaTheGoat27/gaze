# FIND hand-off

## Core requests

None. FIND uses only the public API: `GazeProvider` (`config={{ dwellDuration: 800 }}`), `useGaze`, `useDwell`, `useGazeEvents`, `useGazeControls`, `useCalibration`, `CalibrationFailedError`, `GazeTuningPanel`, `NoticeBanner`, and `MockGazeProvider` from `@gaze/core/test-utils`. Calibration uses the core defaults (no face gate, 2000 ms per dot).

## Things the integrator or user must do

- **Lockfile and install.** `package.json` gained devDependencies (`eslint`, `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks`, `@vitest/coverage-v8`, `jsdom`). The sandbox had no network. Run `pnpm install --no-frozen-lockfile` at the repo root (with `$env:NODE_USE_SYSTEM_CA="1"`) and commit `pnpm-lock.yaml`.
- **Scene regions were checked by eye** against the PNGs (beach 1536x1024, room 1672x941, office 1672x941) and tightened. The office has 6 targets and 7 distractors. Verify in the browser that the highlight boxes sit on the objects. Set `NEXT_PUBLIC_E2E=1` and look at the glow while hovering with the mouse.
- **webgazer in Next.** `next.config.mjs` aliases `webgazer` to its prebuilt CommonJS bundle, same as FLIGHT.

## Spec wording that changed

`.kiro/specs/find.md` still talks about SVG scenes, `svgElementId`, SVGR and the scenes Street Market and Library Interior. FIND uses PNG scenes (`public/scenes/*.png`) with invisible `div` overlays positioned from the normalized `region` values, and the scenes Beach Day, The Bedroom and The Office. Highlights are CSS colour washes on the overlay, not SVG classes. `steering/ui-and-design.md` also says SVG for FIND.

## Dwell time

The user set FIND's dwell to 800 ms (was 700 ms). It is `FIND_DWELL_MS` in `game/find-config.ts`, passed to core through `GazeProvider config={{ dwellDuration }}`. `.kiro/specs/find.md`, `.kiro/steering/shared-package-boundaries.md`, `docs/api.md`, `.kiro/workflow/README.md` and the hook text still say 700 ms. The merge step should update them.

## Behaviour notes

- **Mouse fallback.** "Use mouse instead" switches `@gaze/core` to its mouse input source. Hovering feeds the same smoothing and dwell pipeline, so no FIND-side pointer code exists.
- **Tracking loss.** Core pauses dwell progress while tracking is lost. FIND shows "Tracking lost. Your progress is paused." The round timer keeps running.
- **Gaze path overlay** (optional in the step file) is not built.
- **Next scene** cycles through the playable scenes. **Scenes** returns to the picker without recalibrating.

## Not run in the sandbox

Vitest, `next build` and eslint hang or have no installed dependencies here. `tsc --noEmit` passes. The Playwright flow (`tests/find.e2e.ts`, page `/e2e`, returns 404 unless `NEXT_PUBLIC_E2E=1`) has not been run and is excluded from `tsc`.