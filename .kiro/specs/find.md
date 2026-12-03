# Spec: FIND

**Application:** `@gaze/find`  
**Location:** `find/`  
**Tagline:** Discover what is hidden.

---

## Overview

FIND is a visual-search game. A list of target objects appears on-screen. The player locates each target within a detailed scene using their eyes, selecting objects by dwelling on them for 800 ms. It demonstrates gaze-based target selection.

---

## User Flow

1. Player opens FIND (`/`).
2. Webcam permission and calibration (Gaze Core).
3. Scene selection screen (or auto-load first scene for MVP).
4. Target list displays on the left panel.
5. Scene image displays in the main area.
6. Player scans the scene with their eyes.
7. Dwell 800 ms on an object → selection attempt.
8. Correct → object highlighted, removed from target list, score increases.
9. Incorrect → brief negative feedback, no score change.
10. All targets found or timer expires → results screen.

---

## Scene Structure

Each scene is a JSON file in `find/scenes/`.

```typescript
interface FindScene {
  id: string;
  name: string;
  description: string;
  timeLimit: number;         // seconds
  difficulty: "easy" | "medium" | "hard";
  backgroundImage: string;   // path to the PNG scene image
  objects: FindObject[];
}

interface FindObject {
  id: string;
  label: string;             // e.g. "Red umbrella"
  isTarget: boolean;         // true = player must find it
  region: {
    x: number;               // 0–1 normalized to scene width
    y: number;               // 0–1 normalized to scene height
    width: number;
    height: number;
  };
  region: { x: number; y: number; width: number; height: number }; // normalized 0..1 overlay region
  hint?: string;             // optional hint text
}
```

---

## MVP Scenes

Scenes are PNG images in `find/public/scenes/` with invisible overlay regions. The shipped scenes are Beach Day (`beach`), The Bedroom (`room`) and The Office (`office`). The office has 6 targets and 7 distractors. No external stock images are required for MVP.

---

## Interaction Mechanics

### Dwell Selection

- Default dwell duration: **800 ms** (configurable via Gaze Core `dwellDuration`).
- A circular progress ring appears around the gaze point while dwelling.
- Leaving the region before 800 ms resets the ring.
- Tracking loss pauses the timer (ring freezes, does not reset).
- Each object can only be successfully collected once.

### Correct Selection

1. Object region pulses green.
2. Object label in the target list gains a strikethrough and checkmark.
3. Score increases by `100 × (1 + timeRemainingRatio)` (time bonus).
4. Object enters a cooldown; it cannot be re-selected.

### Incorrect Selection

1. Brief red shake animation on the gaze cursor.
2. No score change.
3. No penalty.

---

## Target List Panel

- Renders on the left side of the screen, 220 px wide.
- Displays each target with an icon and label.
- Found targets: green checkmark, strikethrough label.
- Remaining targets: white label, numbered.
- Scrollable if the list exceeds panel height.

The panel must not cover any interactable scene region.

---

## Scene Canvas

- Occupies the right portion of the screen (viewport minus the target list panel).
- PNG scene image with known dimensions, with invisible overlay regions positioned from the normalized `region` values.
- Dwell regions are invisible overlays positioned using the `region` data from the scene JSON.
- Gaze cursor: small semi-transparent circle following the smoothed gaze position.
- Object highlight: when gaze enters a region, its overlay region receives a subtle colour wash CSS class.

---

## Timer

- Countdown timer displayed at the top centre.
- When time expires: freeze scene, show expired overlay, then transition to results screen after 2 s.

---

## Scoring

```
objectScore = 100 × (1 + timeRemainingRatio)
timeRemainingRatio = timeRemaining / timeLimit
finalScore = sum(objectScores)
```

---

## Results Screen

Shows:
- Scene name.
- Objects found / total.
- Incorrect attempts.
- Time taken.
- Final score.
- Optional: gaze path visualisation (render recorded smoothed gaze points as a trail overlay on a thumbnail of the scene).
- Buttons: **Play Again**, **Next Scene**, **Main Menu**.

---

## Component Structure

```
find/
├── src/
│   └── app/
│       ├── page.tsx
│       └── layout.tsx
├── components/
│   ├── FindApp.tsx             # top-level orchestrator
│   ├── SceneCanvas.tsx         # scene image + dwell overlays
│   ├── TargetList.tsx          # left panel
│   ├── DwellCursor.tsx         # gaze cursor + progress ring
│   ├── ObjectHighlight.tsx     # per-object glow/feedback
│   ├── Timer.tsx
│   ├── ResultsScreen.tsx
│   └── GazePath.tsx            # optional post-game trail
├── scenes/
│   ├── street-market.json
│   ├── library-interior.json
│   └── index.ts                # scene registry
├── hooks/
│   ├── useFindGame.ts          # game state machine
│   └── useDwellRegions.ts      # registers scene regions with Gaze Core
└── tests/
    ├── useFindGame.test.ts
    └── SceneCanvas.test.tsx
```

---

## PNG Asset Guidelines

- Each scene background is a single PNG file in `find/public/scenes/`.
- Objects of interest are invisible overlay regions defined in the scene JSON as normalized `region` values.
- Minimum object region size: 48 x 48 px at 1 280 x 800 reference resolution (to allow gaze hit).
- Distractor objects must visually resemble targets enough to require real scanning.
- Colour palette: vivid, high contrast against background.

---

## Acceptance Criteria

- [ ] At least two scenes are playable end-to-end.
- [ ] Target list updates when an object is found.
- [ ] Correct objects register on 800 ms dwell.
- [ ] Incorrect objects are rejected with feedback.
- [ ] Leaving a region resets the dwell timer.
- [ ] Tracking loss pauses the dwell timer.
- [ ] Each object can only be found once.
- [ ] Timer counts down and triggers end-of-round on expiry.
- [ ] Score calculates correctly.
- [ ] Results screen shows accurate stats.
- [ ] Gaze path visualisation renders (at least for one scene).
