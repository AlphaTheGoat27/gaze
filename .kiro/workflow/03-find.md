# Step 03: FIND

**Agent:** `gaze-find` · **Branch:** `feat/find` (from `main` after step 02) · **Folder:** `find/` only

**Spec:** `.kiro/specs/find.md` · **Core API:** `docs/api.md` and the frozen API in `.kiro/workflow/README.md`

## Scenes are PNG images

The scenes in `find/public/scenes/` (`beach.png`, `room.png`, `office.png`) are PNG images, not SVG. Render each as an image with invisible overlay `div` regions positioned from the normalized `region` values in `find/scenes/*.json`. Highlight with a CSS overlay (glow or colour wash), not by targeting SVG elements. Where `.kiro/specs/find.md` mentions SVG scenes, `svgElementId` or SVGR, follow this file and update the spec wording in a short note in `find/HANDOFF.md`.

## Build

1. **App shell.** Next.js App Router in `find/src/app/` with `GazeProvider` from `@gaze/core`, Tailwind with the tokens from `.kiro/steering/ui-and-design.md`, a start screen (webcam explanation, calibration, mouse mode), and a scene selection screen.
2. **Types and scene registry.** Create the `FindScene` and `FindObject` types that `find/scenes/index.ts` already imports from `../src/app/types`. Update `find/scenes/*.json` types to match (including `backgroundSize`).
3. **Verify and fix every region.** Open each PNG, compare it with the regions in `beach.json` and `room.json`, and correct the coordinates so each region tightly covers its object (at least 48 by 48 px at the reference resolution). Regions were first estimated by eye and are probably off.
4. **Annotate `office.json`.** `find/scenes/office.json` has an empty `objects` array. View `office.png`, list its objects, and write at least 5 targets and 6 distractors with hints and tight regions.
5. **Scene canvas** (`components/SceneCanvas.tsx`) with the image, invisible overlays, and a `DwellCursor` (24 px gaze cursor and 48 px progress ring).
6. **Target list panel** (220 px, left). Found targets get a check mark and strikethrough. It never covers the scene.
7. **Game hook** (`hooks/useFindGame.ts`, state machine) and `hooks/useDwellRegions.ts`, which registers regions with `@gaze/core` using a 800 ms `dwellDuration` from config (not hardcoded in components). Correct selection: highlight, mark found, score `100 x (1 + timeRemainingRatio)`. Wrong object: brief shake, no score change. Each object can be collected once. Tracking loss pauses the dwell.
8. **Timer**, round end on expiry, and a **results screen** (objects found, incorrect attempts, time, score, play again, next scene). Add the optional gaze path overlay if time allows.
9. **Mouse fallback.** Hovering stands in for gaze, and the same dwell logic applies via a local pointer source that feeds `@gaze/core`'s region API (or a click-to-select mode if core has no pointer source; note it in `HANDOFF.md`).

## Rules

- Write only inside `find/`. Never edit core or other apps. Record missing core features in `find/HANDOFF.md`.
- No gaze estimation, smoothing or dwell timers implemented in the app.
- Bundle the PNGs as they are in `public/scenes/` (consider a WebP copy only if it keeps the same names and sizes).

## Tests

- `useFindGame`: correct find updates state and score, incorrect find changes nothing, no double collection, timer expiry ends the round, score math.
- Region data: every region is within 0 to 1 and large enough, every target has a label, every scene has at least 5 targets.
- A Playwright flow using `MockGazeProvider`: dwell on each target for 800 ms or more, confirm the list updates and the results screen shows the right score; leaving early resets progress.

## Done when

```powershell
pnpm --filter @gaze/find typecheck
pnpm --filter @gaze/find lint
pnpm --filter @gaze/find test
pnpm --filter @gaze/find build
```

All pass (game logic coverage at least 70%). Commit on `feat/find`, then update the Status table in the README.

## Gameplay pointer (user requirement)

**Pointer only during gameplay (user requirement).** While a game is running, the only gaze visual on screen is the one pointer the player controls with their eyes: the 24 px gaze cursor, plus its 48 px dwell ring in FIND and JUDGE. FLIGHT shows the same single cursor or reticle. Do not render `GazeDebugOverlay`, a raw or unsmoothed gaze dot, head-pose, fps or confidence readouts, or a second cursor during play. `GazeTuningPanel` may appear only on the pre-game or settings screen, never over gameplay. In webcam mode, hide the system mouse cursor over the play area (`cursor-none`). In mouse fallback mode, the same single pointer follows the mouse.

