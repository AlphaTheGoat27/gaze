# GAZE

**Three games you play with your eyes. No controller, no headset, just a webcam.**

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Next.js](https://img.shields.io/badge/Next.js_14-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React_18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![CesiumJS](https://img.shields.io/badge/CesiumJS-6CADDF?logo=cesium&logoColor=white)](https://cesium.com/)
[![pnpm](https://img.shields.io/badge/pnpm-F69220?logo=pnpm&logoColor=white)](https://pnpm.io/)
[![Netlify](https://img.shields.io/badge/Netlify-00C7B7?logo=netlify&logoColor=white)](https://www.netlify.com/)
[![Built with Kiro](https://img.shields.io/badge/Built_with-Kiro-8A5CF6)](https://kiro.dev/)

GAZE is one shared eye-tracking engine (`@gaze/core`) and three small browser games built on top of it: **FLIGHT**, **FIND** and **JUDGE**. Everything runs in your browser. Webcam frames never leave your machine.

**Live demo:** https://gaze-landing.netlify.app/ (the landing page, with links to the three games). You can also deploy your own copy with `scripts/deploy-netlify.ps1` (see [Deploying](#deploying)).

---

## The idea

Eye tracking in the browser usually means a research demo or a one-off hack. Each project ends up redoing the same hard parts: camera permissions, calibration, noisy gaze data, and deciding when a long look counts as a click.

GAZE does those parts once, in one package, and then asks a simple question: how different can games feel when they all use the same eyes-only input?

- **FLIGHT** uses your gaze as a joystick.
- **FIND** uses your gaze as a pointer you hold still to select.
- **JUDGE** uses your gaze as an inspector's attention. Nobody tells you what is dangerous.

It is aimed at developers who want to see how webcam gaze can be wrapped into a clean React API, and at anyone who wants to try playing with their eyes.

---

## How it works

The repo is a pnpm monorepo. Three apps depend on one shared package. Nothing depends on an app.

```mermaid
flowchart LR
    CAM["Webcam"]
    subgraph Core["@gaze/core"]
        ENG["Gaze engine<br/>camera, estimate, calibrate,<br/>smooth, dwell, events"]
        HOOKS["React provider and hooks"]
    end
    subgraph Apps["Apps"]
        FL["FLIGHT"]
        FI["FIND"]
        JU["JUDGE"]
    end
    CESIUM["Cesium ion<br/>terrain and imagery"]
    LAND["Landing page<br/>links only"]

    CAM --> ENG
    ENG --> HOOKS
    HOOKS --> FL
    HOOKS --> FI
    HOOKS --> JU
    FL -. "optional token" .-> CESIUM
    LAND -. "links to" .-> FL
    LAND -. "links to" .-> FI
    LAND -. "links to" .-> JU
```

The apps never touch camera frames. They get a stream of typed events and a few hooks. The landing page does not use `@gaze/core`. It only links to the three deployed apps. Only FLIGHT makes a network call for its game (to Cesium ion, and only for terrain and imagery).

### Package dependencies

```mermaid
flowchart TD
    FLIGHT["@gaze/flight"] --> CORE["@gaze/core"]
    FIND["@gaze/find"] --> CORE
    JUDGE["@gaze/judge"] --> CORE
    LANDING["@gaze/landing"]
    CORE --> WG["webgazer"]
    FLIGHT --> CES["cesium"]
    FLIGHT --> THREE["three"]
```

Apps import only from the package entry point (`@gaze/core`) and, in tests, from `@gaze/core/test-utils`. They never import each other. Each one builds and deploys on its own.

---

## The core engine

`@gaze/core` owns everything that touches the camera or a gaze coordinate. If an app needs a new gaze feature, it goes into core, not into the app.

```mermaid
flowchart TD
    A["Webcam frames"] --> B["CameraManager<br/>stream, permissions, errors"]
    B --> C["WebGazer estimator<br/>per-eye regression"]
    C --> D["Eye fusion<br/>auto, both, left, right"]
    D --> E["Calibration mapping<br/>9-point fit"]
    H["Head pose<br/>compensation"] --> E
    E --> F["GazeProcessor<br/>median + One Euro filter"]
    F --> G["Pointer hold<br/>keeps the pointer still while you stare"]
    G --> I["FixationDetector"]
    G --> J["DwellManager<br/>800 ms by default"]
    F --> K["Blink and tracking-loss detection"]
    I --> L["EventManager"]
    J --> L
    K --> L
    L --> M["Hooks: useGaze, useDwell,<br/>useGazeEvents, useCalibration"]
```

### What a typical interaction looks like

```mermaid
sequenceDiagram
    actor Player
    participant App as App (FIND)
    participant Core as @gaze/core
    participant Cam as Webcam

    Player->>App: Press "Start"
    App->>Core: start camera, run calibration
    Core->>Cam: getUserMedia
    Cam-->>Core: video frames
    Core-->>Player: calibration dots, then a quality score
    loop During play
        Core-->>App: gaze:move (smoothed x, y)
        App->>Core: register object regions (useDwell)
        Core-->>App: gaze:dwell-progress (0 to 1)
        Core-->>App: gaze:dwell-complete (region id)
        App-->>Player: object found, score goes up
    end
    Core-->>App: gaze:lost (face not visible)
    App-->>Player: "Tracking lost. Your progress is paused."
```

### Decisions worth knowing

- **WebGazer.js does the estimating.** It is appearance-based and has no idea about head pose, so core adds head-movement compensation and a drift "recenter" on top.
- **Smoothing is a One Euro filter.** It smooths hard when you are still and lets go when you move fast. Users can tune it in plain language (`GazeTuningPanel`). The settings are saved in `localStorage` under `gaze:tuning`.
- **Dwell is 800 ms in every app.** It is the default `dwellDuration` in core. FLIGHT does not use dwell at all.
- **Every app has a mouse fallback.** Core has a mouse input source that feeds the same pipeline, so the games work without a webcam and tests never need one.
- **Tests use a mock.** `MockGazeProvider` from `@gaze/core/test-utils` plays a scripted list of gaze points.
- **Camera access needs a secure context.** `localhost` and HTTPS both work. Plain `http://` on another host does not.

The full API is in [`docs/api.md`](docs/api.md). The module layout is in [`docs/architecture.md`](docs/architecture.md). Core also has its own [README](gaze-core/README.md) with a live demo page.

---

## The apps

| | FLIGHT | FIND | JUDGE |
|---|---|---|---|
| Idea | Fly a paper airplane over real terrain | Spot listed objects in a busy scene before time runs out | Spot hazards nobody tells you about |
| Input | Gaze direction steers | 800 ms dwell selects | 800 ms dwell selects |
| Uses dwell | No | Yes | Yes |
| Rendering | CesiumJS globe + React HUD | PNG scene + invisible overlay regions | PNG scenario + invisible overlay regions |
| Dev port | 3001 | 3002 | 3003 |
| Network | Cesium ion (optional token) | None | None |

### FLIGHT

You fly through checkpoints over real satellite terrain. Look left or right to turn, up to climb, down to descend. Blinking holds your heading.

- Two routes: `alpine-pass` and `coastal-descent`.
- The HUD shows checkpoints (top left), score (top right) and altitude (bottom left). A minimap sits bottom right.
- Steering has a dead zone, an expo curve and a turn-sensitivity slider on the start screen. All the numbers are in `flight/game/flight-config.ts`.
- When core reports `gaze:lost`, the steering target freezes.
- Keyboard fallback: arrow keys or W A S D. Esc ends a flight. The start screen needs a mouse or keyboard because FLIGHT has no dwell selection.

### FIND

A scene, a target list on the left, and a timer. Rest your eyes on an object for 0.8 seconds to pick it.

- Three PNG scenes: beach, bedroom and office. The office has 6 targets and 7 distractors.
- Wrong picks cost nothing but time. Each object can be collected once.
- The round timer keeps running if tracking is lost. Dwell progress pauses.

| Beach | Bedroom | Office |
|---|---|---|
| ![FIND beach scene](assets/find/beach.png) | ![FIND bedroom scene](assets/find/room.png) | ![FIND office scene](assets/find/office.png) |

### JUDGE

You scan a scenario with no target list. Holding your gaze on a real danger fills a ring and scores a point, then the app explains why it was dangerous. Safe objects are not registered with core, so they can never score.

- Three scenarios: airport, road crossing, workplace.
- Some objects are deliberately safe lookalikes (a parked forklift, a car with a green light).
- Losing tracking resets danger progress.
- The results screen lists found and missed dangers, with a time bonus.
- JUDGE is a simulation. The start screen says so.

| Airport | Road | Workplace |
|---|---|---|
| ![JUDGE airport scenario](assets/judge/airport.png) | ![JUDGE road scenario](assets/judge/road.png) | ![JUDGE workplace scenario](assets/judge/workplace.png) |

### Landing page

`landing/` is a plain Next.js page that links to the three apps. Locally the links go to `localhost:3001`, `3002` and `3003`. In production it reads `NEXT_PUBLIC_FLIGHT_URL`, `NEXT_PUBLIC_FIND_URL` and `NEXT_PUBLIC_JUDGE_URL`, and shows "Coming soon" for any that are empty.

---

## Project structure

```text
gaze/
├── gaze-core/            @gaze/core, the shared eye-tracking package
│   ├── src/
│   │   ├── camera/         webcam stream and error handling
│   │   ├── estimator/      WebGazer wrapper, per-eye regression, mouse source
│   │   ├── fusion/         combines left and right eye estimates
│   │   ├── head/           head pose and compensation
│   │   ├── calibration/    9-point calibration, fit, overlay UI
│   │   ├── processor/      median + One Euro smoothing
│   │   ├── lock/           pointer hold while staring
│   │   ├── blink/          blink hold
│   │   ├── fixation/       fixation detection
│   │   ├── dwell/          dwell timers and regions
│   │   ├── events/         typed event emitter
│   │   ├── engine/         wires the pipeline together
│   │   ├── hooks/          useGaze, useDwell, useCalibration, ...
│   │   ├── context/        GazeProvider
│   │   ├── components/     tuning panel, notice banner, debug overlay
│   │   └── test-utils/     MockGazeProvider (separate export)
│   ├── tests/              Vitest suites
│   └── demo/               Vite page for trying the engine with your webcam
├── flight/               @gaze/flight   (Next.js, port 3001)
│   ├── game/               flight controller, checkpoints, routes, scoring
│   ├── hooks/              connects core events to game state
│   ├── components/         Cesium viewer, HUD, minimap, screens
│   └── scripts/            copies Cesium assets, generates the plane model
├── find/                 @gaze/find     (Next.js, port 3002)
│   ├── game/  scenes/  hooks/  components/
├── judge/                @gaze/judge    (Next.js, port 3003)
│   ├── game/  scenarios/  hooks/  components/
├── landing/              @gaze/landing  (Next.js, links to the apps)
├── assets/               source PNGs for FIND scenes and JUDGE scenarios
├── docs/                 architecture.md, api.md, deployment.md
├── scripts/              deploy-netlify.ps1
└── .kiro/                specs, steering, hooks, agents, workflow, MCP config
```

Each app follows the same shape: `src/app/` for pages, `components/` for UI, `game/` for pure TypeScript logic, `hooks/` for the bridge to core, `tests/` for Vitest and Playwright. Each app also has a `HANDOFF.md` that lists what was built, what is unverified, and what it asked core for.

---

## Running locally

### Prerequisites

- **Node.js 20 or newer.** Netlify builds use 20. The checks below ran on Node 22.
- **pnpm 10.** Checked with 10.17.0. There is no `packageManager` field, so install pnpm yourself (`corepack enable` or `npm i -g pnpm`).
- **A webcam and Chrome, Edge or Firefox** if you want real eye tracking. Without a webcam, use the mouse mode.
- Do not use `npm` or `yarn`. The repo is locked with `pnpm-lock.yaml`.

On Windows PowerShell, `pnpm` can be blocked by the script execution policy. If you see that error, use `pnpm.cmd` instead of `pnpm` in every command below.

### 1. Clone and install

```powershell
git clone https://github.com/AlphaTheGoat27/what-s-the-verdict.git gaze
cd gaze
pnpm install --frozen-lockfile
```

### 2. Build the shared package

```powershell
pnpm build:core
```

The Netlify configs build core first, so this is the documented order. The apps also alias `@gaze/core` to the source through their `tsconfig` paths. I did not test running `dev` without building core first.

### 3. Set environment variables

Only FLIGHT has a variable it cares about.

| App | Variable | Required | Where |
|---|---|---|---|
| FLIGHT | `NEXT_PUBLIC_CESIUM_ION_TOKEN` | No, but without it you get a flat globe with bundled Natural Earth imagery and no terrain | `flight/.env.local` |
| FIND | none | | |
| JUDGE | none | | |
| Landing | `NEXT_PUBLIC_FLIGHT_URL`, `NEXT_PUBLIC_FIND_URL`, `NEXT_PUBLIC_JUDGE_URL` | No, locally the links default to ports 3001 to 3003 | `landing/.env.local` |

Get a free Cesium ion token at [cesium.com/ion](https://cesium.com/ion/) (Access Tokens). Then:

```powershell
Copy-Item flight\.env.example flight\.env.local
# open flight\.env.local and paste your token after NEXT_PUBLIC_CESIUM_ION_TOKEN=
```

`.env.local` is gitignored. Never commit a token. `NEXT_PUBLIC_` variables are visible in the browser bundle, so use a token you are fine exposing and restrict it in the Cesium dashboard.

### 4. Start the apps

Everything at once:

```powershell
pnpm dev:all
```

Or one at a time, each in its own terminal:

```powershell
pnpm dev:flight    # http://localhost:3001
pnpm dev:find      # http://localhost:3002
pnpm dev:judge     # http://localhost:3003
pnpm dev:landing   # Next.js default, http://localhost:3000
```

`dev:flight` first copies Cesium's static assets into `flight/public/cesium` (gitignored).

### 5. Camera permissions

- Open an app on `localhost` (a secure context) and the browser will ask for camera access when you press the start button.
- Allow it, then follow the calibration dots. Look at each dot until it moves. Sit about an arm's length from the screen, with even light on your face.
- Click "Use the mouse" on the start screen to skip the webcam entirely.
- If the camera fails, the app shows a banner with the reason and a retry button.

---

## Development commands

Run from the repo root.

| Command | What it does |
|---|---|
| `pnpm dev:all` | Starts landing, FLIGHT, FIND and JUDGE in parallel |
| `pnpm dev:flight` / `dev:find` / `dev:judge` / `dev:landing` | Starts one app |
| `pnpm build:core` | Compiles `@gaze/core` to `gaze-core/dist` with `tsc` |
| `pnpm build:all` | Builds core, then the three apps and the landing page |
| `pnpm test` | Runs `vitest` in every package (`pnpm -r test`) |
| `pnpm lint` | ESLint in every package |
| `pnpm typecheck` | `tsc --noEmit` in every package |

Package-level commands:

```powershell
pnpm --filter @gaze/core demo          # live eye-tracking test page (Vite)
pnpm --filter @gaze/flight test:e2e    # Playwright (also in find and judge)
pnpm --filter @gaze/flight start       # serve a production build on 3001
pnpm --filter @gaze/flight generate:model   # regenerate the paper-airplane .glb
```

Playwright flows use a page at `/e2e` that returns 404 unless `NEXT_PUBLIC_E2E=1` is set at build time. The Playwright config sets it for its own dev server.

---

## Deploying

Each app is its own Netlify site, built from the repo root. Every `netlify.toml` runs `pnpm --filter @gaze/core build` first, then the app build, with the `@netlify/plugin-nextjs` plugin.

```powershell
.\scripts\deploy-netlify.ps1                  # first run creates the sites
.\scripts\deploy-netlify.ps1 -Prefix mygaze   # pick a unique site-name prefix
```

It deploys FLIGHT, FIND and JUDGE, then the landing page pointing at their URLs. It reads the Cesium token from `flight/.env.local` at build time. See [`docs/deployment.md`](docs/deployment.md) for manual setup. I did not run the deploy script as part of writing this README.

---

## Technical decisions and limitations

**What is tested.** Core and the game logic are unit tested with scripted gaze and no webcam. On the day this README was written:

| Package | Result |
|---|---|
| `@gaze/flight` | typecheck, lint, 62 tests, build all pass |
| `@gaze/find` | typecheck, lint, 46 tests, build all pass |
| `@gaze/judge` | typecheck, lint, 47 tests, build all pass |
| `@gaze/landing` | typecheck and build pass |
| `@gaze/core` | lint and build pass. **1 of 481 tests fails and typecheck reports 2 errors** (see below) |

**Known failures in core.**
- `tests/CalibrationOverlay.test.tsx` expects the "poor quality" colour as `rgb(247, 79, 79)` but the overlay renders `rgb(255, 122, 122)`. Either the test or the overlay colour is out of date.
- `pnpm typecheck` fails on `tests/webgazer-lifecycle.test.ts` (lines 22 and 23, TS7022 and TS7024: an implicit `any` from a self-referencing initializer). Because `pnpm -r` stops at the first failure, root `pnpm typecheck` currently fails even though the apps pass on their own.

**What is not verified.**
- **Gaze accuracy.** No automated test can say whether the cursor lands where you look. That depends on your camera, light and calibration. Check it with `pnpm --filter @gaze/core demo`.
- **Playwright flows** exist for all three apps but were not run for this README.
- **FLIGHT with a real token**, and FIND and JUDGE hit regions against the PNGs in a browser, were checked by eye only.
- I started the FIND and JUDGE dev servers and both answered HTTP 200 on ports 3002 and 3003. I did not open any app in a browser, and I did not start FLIGHT or the landing page.

**Other limits.**
- FLIGHT has no terrain collision. The plane is kept between 30 m and 20 000 m. Checkpoint rings are a fixed size.
- The FLIGHT minimap shows coordinates, not place names.
- FIND's optional gaze-path overlay is not built.
- Webcam gaze is approximate. Targets are kept at least 48 px (60 px for JUDGE dangers) for that reason.
- `webgazer`'s ES module entry does not bundle under webpack 5, so the Next apps alias it to its prebuilt CommonJS file in `next.config.mjs`.
- `.kiro/specs/judge.md` still mentions SVG element ids. The app uses PNGs with overlay regions. The code is correct, the spec is stale.

---

## How I build this with Kiro

GAZE was built in [Kiro](https://kiro.dev/). Everything Kiro uses lives in `.kiro/` and is committed, so you can read exactly how the project was steered.

### Vibe coding, with guardrails

I describe what I want in plain language, run the result on my own webcam, and say what felt wrong. Several of the biggest changes came from that loop. "Too jittery" led to a One Euro filter and a tuning panel. "It turns too much" led to the expo curve and the turn-sensitivity slider in FLIGHT. "The pointer only lands when both eyes agree" led to per-eye fusion. Each app's `HANDOFF.md` records these rounds.

Pure vibes would have turned three games into one tangled codebase, so the rest of `.kiro/` exists to keep that conversation on rails.

### Specs

`.kiro/specs/` has one spec per unit: `gaze-core.md`, `flight.md`, `find.md`, `judge.md` and `deployment-and-integration.md`. They say what to build and how to know it is done. When I changed a decision (800 ms dwell everywhere, PNG instead of SVG scenes, no FLIGHT speed readout), the specs and docs were updated to match. One stale spot remains, listed above.

### Steering

`.kiro/steering/` holds the rules that apply to every session: `architecture.md`, `monorepo-structure.md`, `shared-package-boundaries.md`, `testing-requirements.md`, `typescript-conventions.md` and `ui-and-design.md`. The most important rule is the boundary: all gaze logic lives in `@gaze/core`, and apps only consume its public API.

### Agents

`.kiro/agents/` defines five custom agents, each limited to one folder and loaded with the spec and steering files it needs:

| Agent | Scope |
|---|---|
| `gaze-engine` | builds `gaze-core/` |
| `gaze-flight` | builds `flight/` |
| `gaze-find` | builds `find/` |
| `gaze-judge` | builds `judge/` |
| `gaze-integrator` | reviews core, merges the app branches, fixes failures, builds the landing page, syncs docs |

If an app agent needs something from core, it writes a request in its `HANDOFF.md` instead of editing core.

### Workflow

`.kiro/workflow/` is a staged build. Core first, then a review gate that freezes the core API, then the three apps in parallel on their own branches, then a merge-and-fix step.

```mermaid
flowchart LR
    S1["01 engine<br/>feat/core"] --> S2["02 review gate<br/>freeze core API"]
    S2 --> F["03 flight"]
    S2 --> D["03 find"]
    S2 --> J["03 judge"]
    F --> S4["04 merge and fix<br/>main"]
    D --> S4
    J --> S4
```

Its `README.md` keeps the shared rules, the frozen API, a status table, blockers and open risks. The Kiro docs do not define a `.kiro/workflow/` format, so this is plain Markdown that the agents are pointed at.

### Hooks

`.kiro/hooks/` automates the checks I would otherwise forget:

| Hook | Trigger | What it does |
|---|---|---|
| Project Context | session start | Reads the README and docs, then summarizes the repo |
| Architecture Guard | before a write | Blocks cross-app imports and gaze logic outside core |
| Core Test Guard | saving a file in `gaze-core/` | Runs core typecheck and tests |
| Gaze Tracking QA | saving estimator, calibration, processor, fixation, dwell or events code | Reviews the change for broken tracking or event API |
| Interaction Design Review | saving app source | Checks each app keeps its own interaction model |
| Test Companion | creating a source file | Adds a test file if one is needed |
| Documentation Sync | agent stops | Checks whether `docs/` needs updating |
| Deployment Check | agent stops | Typechecks core and the apps |
| Commit and Push | agent stops | Runs checks, then commits and pushes to `origin/main` after confirmation |

### MCP servers and Powers

`.kiro/settings/mcp.json` connects:

- **Netlify MCP** for creating and deploying sites.
- **Context7** (a Kiro Power) for current library docs.
- **Exa** (a Kiro Power) for web search. It reads `EXA_API_KEY` from your environment.

You do not need Kiro to run GAZE. You only need it if you want to extend the project the same way.

---

## License

MIT. See [LICENSE](LICENSE). Copyright (c) 2026 Alpha.
