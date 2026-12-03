# Step 03: FLIGHT

**Agent:** `gaze-flight` · **Branch:** `feat/flight` (from `main` after step 02) · **Folder:** `flight/` only

**Spec:** `.kiro/specs/flight.md` · **Core API:** `docs/api.md` and the frozen API in `.kiro/workflow/README.md`

## Build

1. **App shell.** Next.js App Router in `flight/src/app/` with `GazeProvider` from `@gaze/core`, Tailwind with the tokens from `.kiro/steering/ui-and-design.md`, and a start screen that explains webcam use and offers the calibration flow and a mouse mode.
2. **Cesium viewer** (`components/CesiumViewer.tsx`). Full-viewport CesiumJS with world terrain and satellite imagery. Read the token only from `NEXT_PUBLIC_CESIUM_ION_TOKEN`. If it is missing, show a clear message and fall back to the default ellipsoid and imagery so the app still runs. Load Cesium assets so the Next.js build works (static copy of the Cesium `Build` assets or a client-only dynamic import).
3. **Paper airplane.** A GLB in `public/models/`. If no model exists, generate a simple low-poly paper airplane GLB (document how) and use it. Add banking tied to yaw rate.
4. **Flight controller** (`game/flightController.ts`, pure TypeScript). Input is gaze offset from the calibrated neutral point. Dead zone of 5 percent, proportional steering, max turn 45 deg/s, max climb or descent 30 deg/s, constant forward speed, smoothed changes so the plane never teleports. On `gaze:lost`, hold the heading and fly level until `gaze:restored`. Read gaze only through `@gaze/core` hooks and events.
5. **Checkpoints and routes.** `game/checkpointDetector.ts` and two route files in `game/routes/`: `alpine-pass.json` and `coastal-descent.json`, each with at least 5 checkpoints. Rings render as Cesium entities or a React overlay. Collecting a checkpoint scores 100, and a time bonus applies (see spec).
6. **HUD** (altitude, speed, score, checkpoint count) and a **tracking-lost overlay**.
7. **Minimap** (`components/Minimap.tsx`). Bottom-right, 220 by 165 px, expands on hover. Second Cesium viewer with no timeline, animation or fullscreen button. Shows the plane position and checkpoints. Clicking sets a drop location, shows a confirmation label, and after confirm repositions the plane and regenerates the route. It must not steal gaze focus.
8. **Results screen** (checkpoints, time, score, replay, change location).
9. **Mouse and keyboard fallback** for steering so the app is usable without a webcam.

## Rules

- Write only inside `flight/`. Never edit core or other apps. Record missing core features in `flight/HANDOFF.md`.
- No gaze estimation, smoothing or event logic in the app.
- Fix any spec wording that assumes SVG scenes only if it appears in `flight/` files.
- No secrets in the repo. Add `flight/.env.example` with the variable name and no value.

## Tests

- `flightController`: dead zone gives zero change, proportional response, clamps at the max rates, level hold on tracking loss, no instant jumps.
- `checkpointDetector`: inside the radius counts, outside does not, each checkpoint counts once.
- Scoring and results math.
- One Playwright flow using `MockGazeProvider`: steer left, right, up and down and confirm the heading and altitude change; tracking loss freezes the heading.

## Done when

```powershell
pnpm --filter @gaze/flight typecheck
pnpm --filter @gaze/flight lint
pnpm --filter @gaze/flight test
pnpm --filter @gaze/flight build
```

All pass (game logic coverage at least 70%). Commit on `feat/flight`, then update the Status table in the README.

## Gameplay pointer (user requirement)

**Pointer only during gameplay (user requirement).** While a game is running, the only gaze visual on screen is the one pointer the player controls with their eyes: the 24 px gaze cursor, plus its 48 px dwell ring in FIND and JUDGE. FLIGHT shows the same single cursor or reticle. Do not render `GazeDebugOverlay`, a raw or unsmoothed gaze dot, head-pose, fps or confidence readouts, or a second cursor during play. `GazeTuningPanel` may appear only on the pre-game or settings screen, never over gameplay. In webcam mode, hide the system mouse cursor over the play area (`cursor-none`). In mouse fallback mode, the same single pointer follows the mouse.

