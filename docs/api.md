# Gaze Core API Reference

**Package:** `@gaze/core`  
**Version:** 0.1.0

All imports go through the package entry point:

```typescript
import { useGaze, GazeProvider, ... } from "@gaze/core";
```

---

## `<GazeProvider>`

Wraps your application and initializes all Gaze Core modules. Must be an ancestor of any component that calls `useGaze`, `useCalibration`, or `useDwell`.

```typescript
interface GazeProviderProps {
  config?: Partial<GazeProcessorConfig>;
  children: React.ReactNode;
}
```

**Usage:**
```tsx
// flight/src/app/layout.tsx
import { GazeProvider } from "@gaze/core";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <GazeProvider>
      {children}
    </GazeProvider>
  );
}
```

---

## `useGaze()`

Returns the current gaze state and tracking status.

```typescript
function useGaze(): GazeState;

interface GazeState {
  cameraStatus: CameraStatus;
  calibrationStatus: CalibrationStatus;
  calibrationQuality: CalibrationQuality | null;
  gaze: { x: number; y: number } | null;  // null when tracking is lost
  confidence: number;                      // 0–1
  isFixating: boolean;
  isTracking: boolean;
}
```

**`gaze.x` and `gaze.y`** are normalized 0–1 relative to the viewport (0,0 = top-left, 1,1 = bottom-right).

---

## `useCalibration()`

Controls the calibration flow.

```typescript
function useCalibration(): CalibrationControls;

interface CalibrationControls {
  status: CalibrationStatus;
  quality: CalibrationQuality | null;
  start(): Promise<CalibrationResult>;
  reset(): void;
}

type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";

interface CalibrationResult {
  quality: CalibrationQuality;
  timestamp: number;
}
```

---

## `useDwell(regions, options?)`

Registers interaction regions and returns dwell progress.

```typescript
function useDwell(
  regions: DwellRegion[],
  options?: DwellOptions
): DwellState;

interface DwellRegion {
  id: string;
  x: number;        // pixels from left
  y: number;        // pixels from top
  width: number;
  height: number;
  dwellDuration?: number;  // ms, overrides global default
}

interface DwellOptions {
  cooldown?: number;  // ms before the same region can re-trigger, default 1000
}

interface DwellState {
  progress: Record<string, number>;   // regionId → 0–1
  activeRegionId: string | null;
  completedRegionId: string | null;   // most recently completed region
}
```

**Usage in FIND:**
```typescript
const { progress, completedRegionId } = useDwell(sceneObjects.map(obj => ({
  id: obj.id,
  ...obj.region,
  dwellDuration: 700,
})));
```

**Usage in JUDGE:**
```typescript
const { progress, completedRegionId } = useDwell(dangerObjects.map(obj => ({
  id: obj.id,
  ...obj.region,
  dwellDuration: 2000,
})));
```

---

## `useGazeEvents()`

Subscribes to raw gaze events.

```typescript
function useGazeEvents(): {
  on: <E extends GazeEvent>(event: E, handler: GazeEventHandler<E>) => () => void;
};
```

**Usage in FLIGHT:**
```typescript
const { on } = useGazeEvents();

useEffect(() => {
  const off = on("gaze:move", ({ x, y }) => {
    flightController.updateGazeInput(x, y);
  });
  return off;
}, []);
```

---

## Event types

```typescript
type GazeEvent =
  | "gaze:move"            // payload: { x, y, confidence }
  | "gaze:fixation"        // payload: { x, y, duration }
  | "gaze:dwell-start"     // payload: { regionId }
  | "gaze:dwell-progress"  // payload: { regionId, progress: 0–1 }
  | "gaze:dwell-complete"  // payload: { regionId }
  | "gaze:lost"            // payload: { timestamp }
  | "gaze:restored";       // payload: { timestamp }
```

---

## `GazeProcessorConfig`

Passed to `<GazeProvider config={...}>` to override defaults.

```typescript
interface GazeProcessorConfig {
  smoothingAlpha: number;    // EMA alpha, default 0.3 (lower = smoother, more lag)
  fixationRadius: number;    // pixels, default 40
  fixationDuration: number;  // ms, default 150
  dwellDuration: number;     // ms, default 700
}
```

---

## Type reference

```typescript
type CameraStatus =
  | "idle"
  | "requesting"
  | "active"
  | "denied"
  | "error"
  | "disconnected";

type CalibrationStatus = "idle" | "running" | "complete" | "failed";
type CalibrationQuality = "poor" | "acceptable" | "good";
```

---

## Test utilities

For use in tests only. Not included in the production build.

```typescript
import { MockGazeProvider, emitGazeScript } from "@gaze/core/test-utils";
```

```typescript
interface MockGazeScript {
  x: number;
  y: number;
  regionId?: string;
  timestamp: number;
}

function MockGazeProvider(props: {
  script: MockGazeScript[];
  children: React.ReactNode;
}): JSX.Element;

function emitGazeScript(script: MockGazeScript[]): void;
```
