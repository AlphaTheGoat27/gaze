# Steering: TypeScript Conventions

## Strict mode everywhere

All `tsconfig.json` files set `"strict": true`. No `any` unless it is unavoidable and explicitly commented. Use `unknown` and narrow it.

## Type exports

All public types are exported from `@gaze/core`'s index. Applications import types from the package, not from internal paths.

```typescript
// CORRECT
import type { GazeState, DwellRegion } from "@gaze/core";

// WRONG
import type { DwellRegion } from "@gaze/core/src/dwell/types";
```

## Naming

- **Types and interfaces:** PascalCase. `GazeState`, `DwellRegion`, `CalibrationResult`.
- **Enums:** PascalCase name, PascalCase members. Use `const enum` only when tree-shaking matters.
- **Functions and hooks:** camelCase. Hooks must start with `use`.
- **Files:** kebab-case for modules (`gaze-processor.ts`), PascalCase for React components (`GazeCursor.tsx`).
- **Constants:** UPPER_SNAKE_CASE for true compile-time constants; camelCase for everything else.

## Interfaces vs types

Prefer `interface` for object shapes that may be extended. Use `type` for unions, intersections, and mapped types.

```typescript
// prefer
interface GazePoint { x: number; y: number; }

// for unions
type CameraStatus = "idle" | "requesting" | "active" | "denied" | "error" | "disconnected";
```

## React component types

- Always type props explicitly with an interface or inline type.
- Use `React.FC<Props>` only if you need the `children` prop implicitly; otherwise use a plain function with a typed return.
- Event handlers typed with `React.MouseEventHandler<HTMLElement>` etc.

```typescript
interface CheckpointProps {
  id: string;
  position: { longitude: number; latitude: number; altitude: number };
  onFlyThrough: (id: string) => void;
}

export function Checkpoint({ id, position, onFlyThrough }: CheckpointProps) { … }
```

## Async

- Always use `async/await` over raw `.then` chains.
- Catch errors explicitly; never swallow them silently.
- Return `Promise<void>` for side-effect-only async functions.

## Null safety

- Never use non-null assertion (`!`) in application code. Use optional chaining and nullish coalescing.
- If a value is guaranteed non-null by the call site, assert with a typed guard function instead.

```typescript
function assertDefined<T>(val: T | null | undefined, name: string): asserts val is T {
  if (val == null) throw new Error(`Expected ${name} to be defined`);
}
```

## Imports

- Relative imports for files in the same package.
- Workspace alias for cross-package: `@gaze/core`.
- No barrel files inside `gaze-core/src/` internals (they slow TypeScript). One barrel at `src/index.ts` for the public API only.

## Formatting

Prettier with defaults. No manual formatting decisions. Run `prettier --write` before commit (enforced by the pre-commit hook).

## No `var`

Use `const` by default. `let` only when reassignment is needed.
