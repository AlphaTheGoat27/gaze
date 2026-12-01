# Steering: Testing Requirements

## Framework

| Type | Tool | Location |
|---|---|---|
| Unit tests | Vitest | `<package>/tests/*.test.ts(x)` |
| Component tests | Vitest + Testing Library | `<app>/tests/*.test.tsx` |
| End-to-end tests | Playwright | `<app>/tests/*.e2e.ts` |

Vitest is configured at the package level. Each package/app has its own `vitest.config.ts`. The root runs all suites with `pnpm -r test`.

## What must have unit tests

### `@gaze/core`

| Module | What to test |
|---|---|
| `src/processor/` | Smoothing output for known input sequences |
| `src/fixation/` | Fixation detected when gaze stays within radius; not detected during saccade |
| `src/dwell/` | Timer starts on region entry; fires `dwell-complete` at configured duration; resets on exit; does not double-fire within cooldown |
| `src/events/` | Listeners receive correct payload types; `off()` stops delivery |
| `src/calibration/` | Quality score computation from sample variance |

Gaze Core unit tests must run without a webcam. Use a mock `RawGazePoint` source that emits scripted coordinates on a tick.

### FLIGHT

| Module | What to test |
|---|---|
| `game/flightController.ts` | Gaze offset → heading delta mapping; dead zone produces zero delta; max clamp applies |
| `game/checkpointDetector.ts` | Airplane within sphere radius → detection; outside → no detection |

### FIND

| Module | What to test |
|---|---|
| `hooks/useFindGame.ts` | Correct object found → state updates, score increases; incorrect → no score change; each object collectable once |
| Region overlap | Dwell on correct region completes; leaving mid-dwell resets |

### JUDGE

| Module | What to test |
|---|---|
| `hooks/useJudgeGame.ts` | Danger dwell completes → one point, no second point; safe object → no point; leaving before 2 000 ms resets |
| `components/ProgressRing.tsx` | Renders correct `stroke-dashoffset` for given progress value |

## Mocking the webcam and gaze

Never use real webcam hardware in tests. All tests that involve Gaze Core use a `MockGazeProvider` that:

- Accepts a script of `{ x, y, regionId?, timestamp }` events.
- Emits them synchronously (Vitest fake timers) or on a configurable interval.
- Is importable from `@gaze/core/test-utils` (a separate test-only export, not part of the main build).

```typescript
// test-utils export (not in main dist)
export { MockGazeProvider, emitGazeScript } from "./src/test-utils/MockGazeProvider";
```

## Component tests

Use `@testing-library/react` for component tests. Test behaviour, not implementation:

- Does the target list update when a correct object is found?
- Does the progress ring reach 100 % after the configured dwell duration?
- Does the results screen display the correct score?

Do not assert on CSS class names or internal state. Assert on rendered text, ARIA attributes, and visible DOM changes.

## End-to-end tests (Playwright)

E2E tests run against the Next.js dev server (`next dev`). Because webcam hardware is unavailable in CI, all E2E tests inject the `MockGazeProvider` via a test fixture that wraps the app with scripted gaze.

Minimum E2E coverage per application:

**FIND**
- Full scene play-through: all targets found, results screen shows correct score.
- Timer expiry: round ends correctly when time runs out.

**JUDGE**
- Full scenario play-through: all dangers detected.
- Safe object: no point awarded when gaze dwells on a safe object for 2 000+ ms.

**FLIGHT**
- Airplane responds to left/right/up/down gaze offsets.
- Checkpoint fly-through registers.
- Tracking loss freezes heading.

## Coverage targets

| Package | Line coverage |
|---|---|
| `@gaze/core` | ≥ 80 % |
| `@gaze/flight` game logic | ≥ 70 % |
| `@gaze/find` game logic | ≥ 70 % |
| `@gaze/judge` game logic | ≥ 70 % |

Coverage is measured with Vitest's built-in `v8` provider. Reports go to `<package>/coverage/`. Coverage directories are gitignored.

## Test file conventions

- One test file per module file, named `<module>.test.ts`.
- One E2E file per major user flow.
- Group related cases with `describe`. Each `it` / `test` describes observable behaviour, not implementation (`"awards one point when a danger is detected"`, not `"calls setScore"`).
- No `test.only` or `describe.only` committed to main.
- No `console.log` in test files.

## CI requirements

The following must pass on every pull request before merge:

1. `pnpm -r typecheck`
2. `pnpm -r lint`
3. `pnpm -r test` (unit + component, no hardware required)
4. `pnpm --filter @gaze/core build` (shared package builds cleanly)
5. `pnpm --filter @gaze/flight build && pnpm --filter @gaze/find build && pnpm --filter @gaze/judge build`

E2E tests are run manually before each deployment. They are not gated on PR merge for MVP.
