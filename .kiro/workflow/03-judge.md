# Step 03: JUDGE

**Agent:** `gaze-judge` · **Branch:** `feat/judge` (from `main` after step 02) · **Folder:** `judge/` only

**Spec:** `.kiro/specs/judge.md` · **Core API:** `docs/api.md` and the frozen API in `.kiro/workflow/README.md`

## Scenarios are PNG images

The scenarios in `judge/public/scenarios/` (`airport.png`, `road.png`, `workplace.png`) are PNG images, not SVG. Render each as an image with invisible overlay `div` regions positioned from the normalized `region` values in `judge/scenarios/*.json`. Highlight a detected danger with a CSS overlay (outline or colour wash), not by targeting SVG elements. Where `.kiro/specs/judge.md` mentions SVG scenes, `svgElementId` or SVGR, follow this file and note the difference in `judge/HANDOFF.md`.

JUDGE is an educational simulation using predefined labels. It is not a real threat-detection system, and the UI says so on the start screen.

## Build

1. **App shell.** Next.js App Router in `judge/src/app/` with `GazeProvider` from `@gaze/core`, Tailwind with the tokens from `.kiro/steering/ui-and-design.md`, a start screen (webcam explanation, calibration, mouse mode, simulation disclaimer), and a scenario selection screen.
2. **Types and registry.** Create the `JudgeScenario` and `JudgeObject` types that `judge/scenarios/index.ts` already imports from `../src/app/types`.
3. **Verify and fix every region.** Open each PNG, compare it with the regions in `airport.json`, `road.json` and `workplace.json`, and correct the coordinates so each region tightly covers its object (at least 60 by 60 px for dangers at the reference resolution). Regions were first estimated by eye and are probably off. Also review the labels: some objects marked as dangers or as safe may be debatable (for example the red alert light, the hardhat on the shelf, the worker without a hardhat). Keep clear, defensible ground truth and write a one-line explanation for each danger. Every scenario needs at least 2 dangers and 3 safe objects.
4. **Scenario canvas** (`components/SceneCanvas.tsx`) with the image, invisible overlays, and a `GazeCursor`.
5. **Progress ring** (`components/ProgressRing.tsx`). SVG arc with `stroke-dashoffset`, amber while filling, green flash at completion, never fully covers the object. Shows the two-second countdown.
6. **Game hook** (`hooks/useJudgeGame.ts`, state machine) and `hooks/useDangerRegions.ts`, which registers only danger regions for the ring and registers safe regions as non-scoring. The dwell duration is exactly 2000 ms, set through `@gaze/core` config and not changeable by the player. Leaving the region or losing tracking resets progress to zero. Each danger scores exactly one point. Safe objects never score and show no ring.
7. **On detection:** green flash, `Danger: <label>` overlay, explanation panel for 3 seconds, an entry in the danger log (bottom-left).
8. **HUD** (scenario name, found over total, countdown), no target list before detection, time bonus `max(0, floor((timeLimit - elapsedSeconds) / 5))`.
9. **Results screen** that shows found dangers with explanations, reveals missed dangers with explanations, time, final score, play again, next scenario.
10. **Mouse fallback** that feeds the same dwell logic so the 2000 ms rule applies to hovering too.

## Rules

- Write only inside `judge/`. Never edit core or other apps. Record missing core features in `judge/HANDOFF.md`.
- No gaze estimation, smoothing or dwell timers implemented in the app.

## Tests

- `useJudgeGame`: 2000 ms of dwell on a danger gives one point, a second dwell on the same danger gives none, a safe object never scores, leaving at 1999 ms resets, tracking loss resets, timer expiry ends the round, score and time bonus math.
- `ProgressRing`: correct `stroke-dashoffset` for progress 0, 0.5 and 1.
- Region data: every region is within 0 to 1 and large enough, ids are unique, every danger has an explanation.
- A Playwright flow using `MockGazeProvider`: dwell on each danger for 2000 ms or more and confirm the results; dwell on a safe object for 3000 ms and confirm no score.

## Done when

```powershell
pnpm --filter @gaze/judge typecheck
pnpm --filter @gaze/judge lint
pnpm --filter @gaze/judge test
pnpm --filter @gaze/judge build
```

All pass (game logic coverage at least 70%). Commit on `feat/judge`, then update the Status table in the README.

## Gameplay pointer (user requirement)

**Pointer only during gameplay (user requirement).** While a game is running, the only gaze visual on screen is the one pointer the player controls with their eyes: the 24 px gaze cursor, plus its 48 px dwell ring in FIND and JUDGE. FLIGHT shows the same single cursor or reticle. Do not render `GazeDebugOverlay`, a raw or unsmoothed gaze dot, head-pose, fps or confidence readouts, or a second cursor during play. `GazeTuningPanel` may appear only on the pre-game or settings screen, never over gameplay. In webcam mode, hide the system mouse cursor over the play area (`cursor-none`). In mouse fallback mode, the same single pointer follows the mouse.

