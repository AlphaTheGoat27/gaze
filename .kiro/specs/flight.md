# Spec: FLIGHT

**Application:** `@gaze/flight`  
**Location:** `flight/`  
**Tagline:** Explore the real world.

---

## Overview

FLIGHT is a gaze-controlled paper airplane experience over a realistic 3D Earth rendered with CesiumJS. The player pilots the airplane by moving their eyes. A minimap in the bottom-right corner lets the player click any location on the globe and drop directly to it.

---

## User Flow

1. Player opens FLIGHT (`/`).
2. Webcam permission is requested and granted.
3. Calibration overlay runs (from Gaze Core).
4. Earth environment loads; airplane appears at the selected or default start position.
5. Countdown begins; airplane starts flying.
6. Player steers with gaze.
7. Checkpoints appear along the route.
8. Flying through a checkpoint registers the score.
9. All checkpoints collected → results screen.
10. Player can replay or change location via the minimap.

---

## Minimap

A compact globe thumbnail rendered in the **bottom-right corner** of the screen (default size: `220 × 165 px`, expandable to `360 × 270 px` on hover).

**Behaviour:**
- Renders a live CesiumJS secondary viewer at reduced resolution.
- Displays the current airplane position as a glowing dot.
- Displays active route checkpoints as small markers.
- Player can **click any point** on the minimap to select a drop location.
- Selecting a location:
  1. Shows a confirmation label (location name from reverse geocode or coordinate display).
  2. After 1 500 ms or a second click to confirm, repositions the airplane to that point.
  3. Regenerates the checkpoint route around the new location.
- The minimap is always visible during flight; it does not steal gaze focus.

**Implementation notes:**
- Use a second `Viewer` instance with `timeline: false`, `animation: false`, `fullscreenButton: false`.
- Sync camera heading/pitch/roll from the main viewer to the minimap viewer every frame.
- Use a pointer cursor on the minimap to signal clickability.

---

## Controls

| Gaze position relative to neutral | Flight action |
|---|---|
| Left of centre | Yaw left |
| Right of centre | Yaw right |
| Above centre | Climb |
| Below centre | Descend |
| Near neutral (dead zone ±5 %) | Maintain heading |

- Neutral position is the calibrated centre point from Gaze Core.
- Dead zone prevents drift from minor inaccuracies.
- Input is proportional: further from neutral = larger correction.
- Maximum turn rate: **45 °/s**. Maximum climb/descent rate: **30 °/s**.
- Airplane maintains constant forward speed (default **250 m/s simulated**).

---

## Tracking-Loss Behaviour

When `gaze:lost` fires:
- Airplane locks to its current heading and maintains level flight.
- A subtle "tracking lost" overlay appears.
- No steering input is applied until `gaze:restored`.
- This prevents uncontrolled spiralling.

---

## Earth Rendering

**Library:** CesiumJS  
**Terrain:** Cesium World Terrain (requires Cesium ion token stored in environment variable `NEXT_PUBLIC_CESIUM_ION_TOKEN`).  
**Imagery:** Bing Maps Aerial or Cesium ion default imagery.

Required visual elements:
- Realistic satellite imagery.
- 3D terrain (mountains, valleys).
- Atmospheric sky gradient.
- Clouds layer (optional for MVP).
- City labels at high altitude.

The main CesiumJS viewer occupies the full viewport. The camera follows the airplane from a third-person perspective: 150 m behind and 30 m above, locked to airplane heading.

---

## Paper Airplane

- **Asset format:** GLTF/GLB.
- **Source:** A hand-crafted or CC-licensed paper airplane model.
- Loaded via CesiumJS `Model` entity or Three.js overlay if CesiumJS model support is insufficient.
- Idle wing-flex animation (looping).
- Banking animation tied to yaw rate.
- Paper texture, white/off-white.
- Visible shadow on terrain when flying low.

---

## Checkpoints

- Rendered as glowing rings (SVG-based CSS overlay or CesiumJS entity).
- Positioned along the predefined geographic route.
- Minimum 5 checkpoints per route.
- Checkpoint size scales with altitude (closer = larger visual).
- On fly-through: ring flashes, score increments, checkpoint disappears.
- Missed checkpoints remain until the route ends.

---

## Routes

Each route is a JSON file in `flight/game/routes/`.

```typescript
interface FlightRoute {
  id: string;
  name: string;
  description: string;
  startPosition: { longitude: number; latitude: number; altitude: number };
  checkpoints: Array<{
    id: string;
    longitude: number;
    latitude: number;
    altitude: number;
    radius: number; // metres, detection sphere
  }>;
}
```

**MVP routes (minimum 2):**
1. **Alpine Pass** — Swiss Alps traverse.
2. **Coastal Descent** — Pacific coastline glide.

---

## Scoring

```
score = checkpointsCollected × 100 + timeBonus
timeBonus = max(0, (routeTimeLimit − elapsedSeconds) × 2)
```

Results screen shows:
- Checkpoints collected / total.
- Flight time.
- Final score.
- Replay and "Change Location" buttons.

---

## Component Structure

```
flight/
├── src/
│   └── app/
│       ├── page.tsx           # entry, renders FlightApp
│       └── layout.tsx
├── components/
│   ├── FlightApp.tsx          # top-level orchestrator
│   ├── CesiumViewer.tsx       # full-screen CesiumJS canvas
│   ├── Minimap.tsx            # bottom-right globe thumbnail
│   ├── Airplane.tsx           # GLTF model + animation controller
│   ├── Checkpoint.tsx         # individual checkpoint ring
│   ├── HUD.tsx                # checkpoints, score, altitude overlay
│   ├── TrackingLostOverlay.tsx
│   └── ResultsScreen.tsx
├── game/
│   ├── flightController.ts    # gaze → heading/pitch translation
│   ├── routes/
│   │   ├── alpine-pass.json
│   │   └── coastal-descent.json
│   └── checkpointDetector.ts
├── hooks/
│   ├── useFlightController.ts
│   └── useCesium.ts
└── tests/
    ├── flightController.test.ts
    └── checkpointDetector.test.ts
```

---

## Environment Variables

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | Cesium ion access token for terrain and imagery |

Must not be committed. Stored in `.env.local` locally and as a Netlify environment variable in production.

---

## Acceptance Criteria

- [ ] Earth renders with satellite imagery and 3D terrain.
- [ ] Paper airplane is visible and animated.
- [ ] Gaze left/right/up/down steers the airplane correctly.
- [ ] Dead zone prevents drift at neutral gaze.
- [ ] Tracking loss freezes heading (no spiralling).
- [ ] Checkpoints register on fly-through.
- [ ] Score increments correctly.
- [ ] Minimap renders in bottom-right corner.
- [ ] Clicking the minimap selects a drop location.
- [ ] Airplane repositions to the clicked location.
- [ ] Results screen appears on route completion.
- [ ] Cesium ion token is not committed to the repository.
