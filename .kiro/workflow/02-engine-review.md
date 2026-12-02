# Step 02: Engine review gate

**Agent:** `gaze-integrator` · **Input:** `feat/core` · **Output:** core merged into `main`, frozen API recorded

The three app agents start only after this step passes, so they all build against the same API.

## Checks

1. Compare the exports of `gaze-core/src/index.ts` with `docs/api.md` and the `GazeEvent` union in `.kiro/specs/gaze-core.md`. Fix mismatches in the code or the doc.
2. No app-specific logic in core (no flight, find, judge, scoring, scenes, scenarios).
3. No internal paths exported. `test-utils` is reachable only through `@gaze/core/test-utils`.
4. WebGazer is imported only inside `src/estimator/`.
5. No network calls with frame or landmark data.
6. `docs/api.md` examples for FIND (700 ms) and JUDGE (2000 ms) dwell configuration work against the real API.

## Run

```powershell
pnpm install
pnpm --filter @gaze/core typecheck
pnpm --filter @gaze/core test
pnpm --filter @gaze/core build
```

## Then

1. Merge `feat/core` into `main` (normal merge, no force-push).
2. Write the frozen API (exports, hooks, event payloads) into the "Frozen core API" section of `.kiro/workflow/README.md`.
3. Make sure each app's `tsconfig.json` path alias and `workspace:*` dependency still resolve against the built core.
4. Update the Status table. Step 03 agents branch from this `main`.

## Done when

The core builds and passes its tests on `main`, the frozen API is recorded, and no checks above are open. If a check cannot be fixed in 3 attempts, record the blocker in the README and tell the user before step 03 starts.
