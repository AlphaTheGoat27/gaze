# Spec: Deployment and Integration

---

## Overview

GAZE is a pnpm monorepo containing one shared package (`@gaze/core`) and three independent Next.js applications (`@gaze/flight`, `@gaze/find`, `@gaze/judge`). Each application deploys to its own Netlify site. All three share the same GitHub repository.

---

## Monorepo Structure

```
gaze/
├── flight/           # @gaze/flight  — Next.js app
├── find/             # @gaze/find    — Next.js app
├── judge/            # @gaze/judge   — Next.js app
├── packages/
│   └── gaze-core/    # @gaze/core    — shared TypeScript package
├── docs/
├── .kiro/
├── package.json      # root workspace — dev tooling only
├── pnpm-workspace.yaml
└── pnpm-lock.yaml
```

### `pnpm-workspace.yaml`

```yaml
packages:
  - "flight"
  - "find"
  - "judge"
  - "packages/*"
```

### Root `package.json`

```json
{
  "name": "gaze",
  "private": true,
  "scripts": {
    "dev:flight":  "pnpm --filter @gaze/flight dev",
    "dev:find":    "pnpm --filter @gaze/find dev",
    "dev:judge":   "pnpm --filter @gaze/judge dev",
    "build:all":   "pnpm --filter @gaze/core build && pnpm --filter '@gaze/flight|@gaze/find|@gaze/judge' build",
    "test":        "pnpm -r test",
    "lint":        "pnpm -r lint",
    "typecheck":   "pnpm -r typecheck"
  },
  "devDependencies": {
    "typescript": "^5",
    "eslint": "^9",
    "prettier": "^3",
    "vitest": "^2",
    "@playwright/test": "^1"
  }
}
```

---

## Package Configuration

### `packages/gaze-core/package.json`

```json
{
  "name": "@gaze/core",
  "version": "0.1.0",
  "private": false,
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "types": "./dist/index.d.ts"
    }
  },
  "scripts": {
    "build": "tsc -p tsconfig.json",
    "dev": "tsc -p tsconfig.json --watch",
    "test": "vitest run",
    "typecheck": "tsc --noEmit"
  }
}
```

### Application `package.json` pattern (each of flight / find / judge)

```json
{
  "name": "@gaze/flight",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "test": "vitest run",
    "lint": "next lint",
    "typecheck": "tsc --noEmit"
  },
  "dependencies": {
    "@gaze/core": "workspace:*",
    "next": "^14",
    "react": "^18",
    "react-dom": "^18"
  },
  "devDependencies": {
    "typescript": "^5",
    "tailwindcss": "^3",
    "@types/react": "^18",
    "@types/node": "^20",
    "vitest": "^2"
  }
}
```

---

## Netlify Deployment

Three separate Netlify sites. Each is connected to the same GitHub repository with different base/build settings.

### FLIGHT

| Setting | Value |
|---|---|
| Site name | `gaze-flight` |
| Repository | GAZE GitHub repo |
| Base directory | ` ` (repo root) |
| Build command | `pnpm --filter @gaze/flight build` |
| Publish directory | `flight/.next` |
| Node version | 20 |

### FIND

| Setting | Value |
|---|---|
| Site name | `gaze-find` |
| Repository | GAZE GitHub repo |
| Base directory | ` ` (repo root) |
| Build command | `pnpm --filter @gaze/find build` |
| Publish directory | `find/.next` |
| Node version | 20 |

### JUDGE

| Setting | Value |
|---|---|
| Site name | `gaze-judge` |
| Repository | GAZE GitHub repo |
| Base directory | ` ` (repo root) |
| Build command | `pnpm --filter @gaze/judge build` |
| Publish directory | `judge/.next` |
| Node version | 20 |

### `netlify.toml` for each application

Each application folder contains its own `netlify.toml`:

**`flight/netlify.toml`**
```toml
[build]
  base    = "../"
  command = "pnpm --filter @gaze/flight build"
  publish = "flight/.next"

[build.environment]
  NODE_VERSION = "20"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

**`find/netlify.toml`** and **`judge/netlify.toml`** follow the same pattern with their respective filter names and publish directories.

---

## Environment Variables

| Variable | Application | Purpose |
|---|---|---|
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | FLIGHT | Cesium ion terrain and imagery API token |

- Configure in Netlify site settings → Environment variables.
- Never commit to the repository.
- For local development: `.env.local` in `flight/` (gitignored).

---

## TypeScript Configuration

### `packages/gaze-core/tsconfig.json`

```json
{
  "compilerOptions": {
    "target": "ES2020",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "declaration": true,
    "declarationDir": "./dist",
    "outDir": "./dist",
    "strict": true,
    "jsx": "react-jsx",
    "esModuleInterop": true,
    "skipLibCheck": true
  },
  "include": ["src"],
  "exclude": ["dist", "node_modules"]
}
```

### Application `tsconfig.json` (each app extends Next.js defaults)

```json
{
  "extends": "next/tsconfig.json",
  "compilerOptions": {
    "strict": true,
    "paths": {
      "@gaze/core": ["../packages/gaze-core/src/index.ts"]
    }
  }
}
```

The `paths` alias allows type-checking against source during development. The workspace dependency resolves to the built package at runtime.

---

## Build Order

Gaze Core must be built before any application. The recommended order:

```
1. pnpm --filter @gaze/core build
2. pnpm --filter @gaze/flight build  (or find, or judge — independent of each other)
```

---

## Testing

### Unit tests

- Framework: **Vitest**
- Each package/application has its own `vitest.config.ts`.
- Run all: `pnpm -r test`.

### End-to-end tests

- Framework: **Playwright**
- Located in each application's `tests/` folder.
- Requires a running Next.js dev server.
- Run with: `pnpm -r test:e2e`.

### CI considerations

- Because webcam and eye tracking require real hardware, E2E tests for gaze interaction are limited to mock mode (inject a fake `GazeProvider` that emits scripted gaze events).
- Unit tests for Gaze Core logic (smoothing, dwell, event emission) must run without hardware.

---

## Landing Page

The root landing page lives in a minimal `landing/` folder or is served from one of the apps as a redirect.

Preferred approach: a static `index.html` at the repo root is not suitable for Next.js monorepos. Instead, create a minimal separate Next.js app `landing/` or add a `/` route to `flight/` that is the cross-app portal.

Landing page content:
- **GAZE** heading + tagline.
- Three application cards (FLIGHT, FIND, JUDGE), each linking to its Netlify URL.
- Each card: name, one-line description, SVG preview illustration.

---

## Documentation

```
docs/
├── architecture.md    # monorepo structure, module relationships, data flow
├── api.md             # Gaze Core public API reference
└── deployment.md      # step-by-step Netlify setup guide
```

---

## Acceptance Criteria

- [ ] `pnpm install` from root installs all dependencies.
- [ ] `pnpm --filter @gaze/core build` completes without error.
- [ ] Each application builds independently with `pnpm --filter @gaze/<app> build`.
- [ ] No application contains its own eye-tracking implementation.
- [ ] No application imports from another application.
- [ ] Three Netlify sites are deployed and publicly accessible.
- [ ] Each site serves the correct application.
- [ ] Camera works on production HTTPS URLs.
- [ ] `NEXT_PUBLIC_CESIUM_ION_TOKEN` is not in the repository.
- [ ] `.kiro/` directory is committed at the repo root.
- [ ] Repository is public and has an open-source licence.
- [ ] `README.md` at root links to all three deployed URLs.
