# Steering: Monorepo Structure

## Package naming

| Folder | Package name | Type |
|---|---|---|
| `packages/gaze-core/` | `@gaze/core` | Shared library |
| `flight/` | `@gaze/flight` | Next.js application |
| `find/` | `@gaze/find` | Next.js application |
| `judge/` | `@gaze/judge` | Next.js application |

## Workspace root

The root `package.json` is `private: true`. It holds only dev tooling (TypeScript, ESLint, Prettier, Vitest, Playwright). No application code lives at the root.

The root is never a build target. `pnpm --filter <name> build` is the correct build command.

## Adding a new dependency

- Shared dev tooling → root: `pnpm add -Dw <pkg>`
- Application-specific → that app: `pnpm --filter @gaze/flight add <pkg>`
- Cross-app shared runtime code → `@gaze/core`, never duplicated in apps

Do not install the same runtime dependency in multiple applications. If two apps need the same library, evaluate whether it belongs in Gaze Core, or whether it is coincidental overlap that is fine to duplicate.

## File placement rules

| What | Where |
|---|---|
| Eye-tracking logic | `packages/gaze-core/src/` |
| React hooks for gaze | `packages/gaze-core/src/hooks/` |
| App game/scene/scenario data | `<app>/game/`, `<app>/scenes/`, `<app>/scenarios/` |
| App React components | `<app>/components/` |
| App hooks | `<app>/hooks/` |
| App pages | `<app>/src/app/` |
| App static assets | `<app>/public/` |
| Shared documentation | `docs/` |
| Kiro configuration | `.kiro/` (repo root, committed) |

Nothing in `packages/gaze-core/` may reference a path in `flight/`, `find/`, or `judge/`.

## `pnpm-workspace.yaml`

```yaml
packages:
  - "flight"
  - "find"
  - "judge"
  - "packages/*"
```

Do not add entries outside these four groups without updating this steering document.

## Lock file

`pnpm-lock.yaml` is committed. Never delete it. Never run `npm install` or `yarn` in this repo.

## Scripts convention

Each package exposes the same script names so root-level `-r` commands work uniformly:

```
dev        start local development server
build      production build
test       vitest unit tests
lint       eslint
typecheck  tsc --noEmit
```

The root `package.json` provides convenience aliases (`dev:flight`, `dev:find`, `dev:judge`) and an aggregate `build:all` that builds core first, then all apps in parallel.

## `.gitignore` minimum

```
node_modules/
.next/
dist/
.env.local
*.env.local
.DS_Store
```

Each application may add its own `.gitignore` for app-specific build artifacts, but the root `.gitignore` covers node_modules and build outputs for the whole repo.
