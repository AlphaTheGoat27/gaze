# Spec: JUDGE

**Application:** `@gaze/judge`  
**Location:** `judge/`  
**Tagline:** Spot the danger.

---

## Overview

JUDGE is a visual threat-recognition game. The player scans a detailed scene, identifies pre-labelled dangerous objects by looking at them for two continuous seconds, and scores one point per confirmed danger. It demonstrates sustained attention and gaze-based recognition.

---

## User Flow

1. Player opens JUDGE (`/`).
2. Webcam permission and calibration (Gaze Core).
3. Scenario selection screen (or auto-load first scenario for MVP).
4. Scene displays with a brief situation description.
5. Timer starts.
6. Player scans the scene.
7. Gaze enters a danger zone → progress ring appears.
8. Player holds gaze for 800 ms → danger confirmed, point awarded.
9. Gaze leaves before 800 ms → progress ring resets.
10. All dangers found or timer expires → results screen.

---

## Scenario Structure

Each scenario is a JSON file in `judge/scenarios/`.

```typescript
interface JudgeScenario {
  id: string;
  name: string;
  setting: string;           // e.g. "Airport security checkpoint"
  description: string;       // brief situation brief shown to the player
  timeLimit: number;         // seconds
  difficulty: "easy" | "medium" | "hard";
  backgroundImage: string;   // PNG scenario image path
  objects: JudgeObject[];
}

interface JudgeObject {
  id: string;
  label: string;             // e.g. "Unattended bag"
  isDanger: boolean;
  region: {
    x: number;               // 0–1 normalized
    y: number;
    width: number;
    height: number;
  };
  region: { x: number; y: number; width: number; height: number }; // normalized 0..1 overlay region
  explanation: string;       // shown after detection: why it's dangerous
}
```

---

## MVP Scenarios

All scene backgrounds are **PNG images created specifically for JUDGE**, with invisible overlay regions.

### Scenario 1: Airport Security Checkpoint

PNG: busy airport departure hall, security lane visible.

Dangers (3):
- **Unattended bag** — a bag sitting alone by a pillar with no person nearby.
- **Blocked emergency exit** — a trolley stacked with boxes in front of an exit door.
- **Restricted area entry** — a person ducking under the barrier tape.

Safe objects (6): rolling suitcase with owner, security officer, information desk, seated passengers, overhead display screen, coffee kiosk.

### Scenario 2: Workplace Safety (Construction Site Office)

PNG: a site office and adjacent work area.

Dangers (3):
- **Exposed electrical wiring** — wires hanging from an open junction box.
- **Wet floor without signage** — a puddle near a doorway with no cone.
- **Improperly stored equipment** — a ladder balanced horizontally across two filing cabinets.

Safe objects (6): filing cabinet (closed), hardhat on a hook, whiteboard with safety chart, sealed toolbox, person at desk, fire extinguisher.

---

## Detection Mechanics

### Dwell Requirement

- Required dwell: **800 ms** (the user decided 800 ms for every app; not configurable by the player).
- Configured via Gaze Core `dwellDuration: 800`.

### Progress Ring

- Appears when gaze enters a danger region.
- Circular arc fills clockwise over 800 ms.
- Ring colour: amber while filling, green flash on completion.
- Ring must not fully obscure the object behind it.
- Rendered as an SVG `<circle>` with `stroke-dashoffset` animation.

### Timer Behaviour

- Entering a region starts the timer.
- Leaving the region (or tracking loss) resets timer to zero.
- Ring resets to empty.
- Re-entering restarts from zero.

### On Detection

1. Progress ring completes (green flash, 300 ms).
2. Object label overlays the region: `"⚠ [Label]"`.
3. Brief explanation text appears in a bottom panel (3 s, then fades).
4. Score increments by 1.
5. Region enters permanent detected state; it cannot award another point.

### Safe Object Interaction

- Gaze enters a safe object region → no ring appears.
- No points, no feedback beyond the gaze cursor movement.
- Safe objects are intentional distractors; misidentifying them costs nothing.

---

## Scoring

```
score = dangersDetected   (1 point each, max = scenario danger count)
timeBonus = max(0, floor((timeLimit - elapsedSeconds) / 5))
finalScore = score + timeBonus
```

---

## HUD

Displayed at the top of the screen:
- Scenario name (left).
- Dangers found / total (centre, e.g. `2 / 3`).
- Countdown timer (right).

No list of target names is shown before detection (to preserve challenge). After detection, the found label appears in a "Identified Dangers" log at the bottom.

---

## Results Screen

Shows:
- Scenario name and setting.
- Dangers detected / total.
- Time taken.
- Final score.
- Each detected danger with its explanation.
- Each missed danger revealed with label + brief explanation.
- Buttons: **Play Again**, **Next Scenario**, **Main Menu**.

---

## Component Structure

```
judge/
├── src/
│   └── app/
│       ├── page.tsx
│       └── layout.tsx
├── components/
│   ├── JudgeApp.tsx              # top-level orchestrator
│   ├── SceneCanvas.tsx           # background PNG + region overlays
│   ├── ProgressRing.tsx          # SVG arc progress indicator
│   ├── DetectionLabel.tsx        # "⚠ label" overlay
│   ├── ExplanationPanel.tsx      # bottom explanation text
│   ├── HUD.tsx                   # score / timer / danger count
│   ├── DangerLog.tsx             # found danger list bottom-left
│   ├── ResultsScreen.tsx
│   └── GazeCursor.tsx
├── scenarios/
│   ├── airport-security.json
│   ├── construction-site.json
│   └── index.ts
├── hooks/
│   ├── useJudgeGame.ts           # game state machine
│   └── useDangerRegions.ts       # registers regions with Gaze Core
└── tests/
    ├── useJudgeGame.test.ts
    └── ProgressRing.test.tsx
```

---

## PNG Asset Guidelines

- Each scenario background is a single PNG in `judge/public/scenarios/`.
- Dangerous objects must have `id` attributes matching `svgElementId` in the JSON.
- Danger regions should be visually present but not obviously labelled in the artwork.
- Safe objects should require real scanning to dismiss.
- Scene should feel photorealistic in style (detailed line work, realistic shadows).
- Minimum danger region size: 60 × 60 px at 1 280 × 800.

---

## Acceptance Criteria

- [ ] At least two scenarios are playable end-to-end.
- [ ] Gaze entering a danger region starts the progress ring.
- [ ] Two continuous seconds are required for detection.
- [ ] Leaving the region resets the ring to zero.
- [ ] Tracking loss resets the ring to zero.
- [ ] Safe objects produce no ring and no score.
- [ ] Each danger awards exactly one point.
- [ ] Explanation text appears after detection.
- [ ] Timer counts down and ends the round on expiry.
- [ ] Results screen reveals all dangers (found and missed).
- [ ] Score calculates correctly including time bonus.
