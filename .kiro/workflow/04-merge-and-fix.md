# Step 04: Merge to main and fix

**Agent:** `gaze-integrator` · **Input:** `feat/flight`, `feat/find`, `feat/judge` · **Output:** `main` that builds and tests clean

Start only when all three step 03 branches report done in the README Status table.

## 1. Merge, one branch at a time

Order: `feat/find`, `feat/judge`, `feat/flight` (smallest dependency footprint first, Cesium last).

For each branch:

```powershell
git checkout main
git merge --no-ff feat/<app>
pnpm install
pnpm --filter @gaze/core build
pnpm -r typecheck
pnpm -r lint
pnpm -r test
pnpm --filter @gaze/flight build
pnpm --filter @gaze/find build
pnpm --filter @gaze/judge build
```

Run the full check set after every merge, not only at the end, so a failure points at one branch. Fix conflicts and failures before merging the next branch. Because each app owns its own folder, conflicts should be limited to `pnpm-lock.yaml` (regenerate it with `pnpm install`) and the README Status table.

Never force-push, never `git reset --hard`, never delete a branch until `main` is verified.

## 2. Fix problems

Typical issues to expect and fix:

- A path alias or `workspace:*` dependency that does not resolve for a built `@gaze/core`.
- Next.js build errors from client-only code (Cesium, WebGazer) running during server rendering: use client components and dynamic imports with `ssr: false`.
- Type mismatches between `docs/api.md` and the real core exports.
- An app that duplicates gaze logic or imports an internal core path (move the logic to core, or delete the duplicate and use the public API).
- Any cross-app import. Remove it.
- Scene or scenario JSON that fails its type or region checks.

Cap each issue at 3 attempts. Then record the blocker in the README and continue.

## 3. Landing page

Build `landing/` (Next.js, Tailwind, design tokens from `.kiro/steering/ui-and-design.md`): GAZE title, tagline "Your eyes are the controller.", and three cards (FLIGHT "Explore the real world.", FIND "Discover what is hidden.", JUDGE "Spot the danger.") each with a preview image (use the existing scene PNGs, copied into `landing/public/`), a short description and a Start button linking to the app's Netlify URL. Put the three URLs in one config file with the proposed names `https://gaze-flight.netlify.app`, `https://gaze-find.netlify.app`, `https://gaze-judge.netlify.app`, and note that the names must be confirmed. `pnpm --filter @gaze/landing build` must pass.

## 4. Deployment and docs

- Verify each `netlify.toml` (base, build command, publish directory) and that `@netlify/plugin-nextjs` is installed in each app. Fix the publish setting if the plugin does not need one.
- Create the root `README.md` (what GAZE is, the three apps, how to run each, how to test, links, license, privacy note that webcam frames never leave the browser).
- Sync `docs/api.md`, `docs/architecture.md` and `docs/deployment.md` with what exists. Document only what is implemented.
- Mention in `docs/` that scenes are PNG images with overlay regions.

## 5. Final checks and push

```powershell
pnpm install
pnpm --filter @gaze/core build
pnpm -r typecheck
pnpm -r lint
pnpm -r test
pnpm build:all
git status
```

Also confirm:

- No `.env` files or tokens are committed (search the tree and the git history of this branch for `CESIUM` token values).
- `.kiro/` is intact (specs, steering, hooks, agents, workflow).
- `LICENSE` is present.

Then commit any remaining fixes and push `main` (normal push, no force). Update the Status table and the Blockers section in `.kiro/workflow/README.md`.

## Done when

All commands above pass on `main`, the landing page builds, and the README lists the remaining manual items: real-webcam testing, the Cesium ion token in Netlify, creating the Netlify sites, and the demo video. Do not claim gaze accuracy is verified.
