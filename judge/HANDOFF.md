# JUDGE handoff

Built in the orchestrator session (the gaze-judge agent sandbox could not open `judge/`, `.kiro/` or `.git`; see `.kiro/workflow/README.md`, Blockers).

## What is here

- Next.js App Router app in `judge/src/app/`, client-only `JudgeApp` inside `GazeProvider` (`components/JudgeClient.tsx`).
- Start screen with webcam explanation, calibration (core overlay, 2 s dots), mouse mode, the simulation disclaimer and `GazeTuningPanel` (pre-game only).
- Scenario select, play screen (PNG + invisible overlays, HUD, danger log, explanation panel, single gaze pointer with the countdown ring), results screen (found and missed dangers with explanations, time, time bonus, final score, play again, next scenario, main menu).
- Pure game logic in `game/` (reducer, scoring, region geometry); hooks in `hooks/`.

## Decisions that differ from `.kiro/specs/judge.md`

- **Dwell is 800 ms**, not 2 000 ms (user decision for every app). Set once in `game/judge-config.ts` as `dwellDuration` on the provider; the player cannot change it.
- **Scenarios are PNG images with invisible `div` overlays**, not SVG/SVGR. The spec's `svgElementId` and SVG asset guidelines do not apply.
- Scenario files are `airport.json`, `road.json`, `workplace.json` (not `airport-security.json` / `construction-site.json`), each with `backgroundSize` for layout math.
- **Tracking loss resets progress.** Core pauses a dwell on loss; JUDGE unregisters its danger regions between `gaze:lost` and `gaze:restored`, which clears their progress in core. No timer logic lives in the app.
- Safe objects are not registered with core at all, so they never show a ring and can never score.
- A round that runs out of time earns no time bonus (the spec formula gives 0 there anyway).

## Region review (measured against each PNG on a 5 % grid)

- **airport**: dangers = unattended red bag on the conveyor; red alert light on the scanner (region padded to meet 60 px). Safe = officer, passenger bag in tray, passenger with backpack, traveller walking away, control tower.
- **road**: dangers = pedestrian crossing on red; red walk signal. The approaching car was kept **safe**: it has a green light. Safe = car, bus, distant car, office tower, zebra markings.
- **workplace**: dangers = spill on the walkway (signed but not cleaned, worker walking into it with a box blocking his view); worker without a hardhat (hardhat visible on the shelf). The forklift was changed to **safe** ("Parked forklift"): the seat is empty and it is not moving. Safe = forklift, wet floor sign, hardhat on shelf, bollard, boxes on racking.
- Danger regions do not overlap any other region (tested).

## For the merge step (outside `judge/`)

- `.kiro/specs/judge.md` still describes SVG assets, `svgElementId` and some "two seconds" wording; update to PNG + overlays and 800 ms.
- The hook `.kiro/hooks/interaction-design-review.json` may still say 2000 ms for JUDGE; update to 800 ms.

## Not done / not verified

- Playwright flow (`tests/judge.e2e.ts`) is written but not run.
- Gaze accuracy with a real webcam is not verified.