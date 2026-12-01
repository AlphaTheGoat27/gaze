# Deployment Guide

## Overview

Three Netlify sites, one GitHub repository. Each site builds one Next.js application from the monorepo root.

| Application | Netlify site name | URL |
|---|---|---|
| FLIGHT | `gaze-flight` | `https://gaze-flight.netlify.app` |
| FIND | `gaze-find` | `https://gaze-find.netlify.app` |
| JUDGE | `gaze-judge` | `https://gaze-judge.netlify.app` |

Actual site name availability must be confirmed in Netlify. Adjust if the preferred names are taken.

---

## Prerequisites

- Netlify account with access to the GAZE GitHub repository.
- GitHub repository connected to Netlify.
- Node.js 20 set as the Node version in each Netlify site.
- pnpm available on Netlify build machines (use the `NPM_FLAGS` or corepack approach — see below).

### Enabling pnpm on Netlify

Add this to each application's `netlify.toml`:

```toml
[build.environment]
  NODE_VERSION = "20"
  NPM_FLAGS    = "--version"  # disables npm install fallback

[build]
  command = "corepack enable && corepack prepare pnpm@latest --activate && pnpm --filter @gaze/<app> build"
```

Or, if the Netlify build image already includes pnpm via corepack, omit the corepack setup and use the build command directly.

---

## Site configuration

### FLIGHT (`gaze-flight`)

**Netlify site settings:**

| Setting | Value |
|---|---|
| Repository | GAZE GitHub repo |
| Base directory | *(leave blank — repo root)* |
| Build command | `pnpm --filter @gaze/flight build` |
| Publish directory | `flight/.next` |
| Node version | 20 |

**`flight/netlify.toml`:**

```toml
[build]
  base    = "/"
  command = "pnpm --filter @gaze/core build && pnpm --filter @gaze/flight build"
  publish = "flight/.next"

[build.environment]
  NODE_VERSION = "20"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

**Environment variables (set in Netlify dashboard):**

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_CESIUM_ION_TOKEN` | Your Cesium ion access token |

---

### FIND (`gaze-find`)

**Netlify site settings:**

| Setting | Value |
|---|---|
| Base directory | *(repo root)* |
| Build command | `pnpm --filter @gaze/find build` |
| Publish directory | `find/.next` |
| Node version | 20 |

**`find/netlify.toml`:**

```toml
[build]
  base    = "/"
  command = "pnpm --filter @gaze/core build && pnpm --filter @gaze/find build"
  publish = "find/.next"

[build.environment]
  NODE_VERSION = "20"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

No additional environment variables required.

---

### JUDGE (`gaze-judge`)

**Netlify site settings:**

| Setting | Value |
|---|---|
| Base directory | *(repo root)* |
| Build command | `pnpm --filter @gaze/judge build` |
| Publish directory | `judge/.next` |
| Node version | 20 |

**`judge/netlify.toml`:**

```toml
[build]
  base    = "/"
  command = "pnpm --filter @gaze/core build && pnpm --filter @gaze/judge build"
  publish = "judge/.next"

[build.environment]
  NODE_VERSION = "20"

[[plugins]]
  package = "@netlify/plugin-nextjs"
```

---

## Install `@netlify/plugin-nextjs`

Add the plugin to each application:

```bash
pnpm --filter @gaze/flight add -D @netlify/plugin-nextjs
pnpm --filter @gaze/find add -D @netlify/plugin-nextjs
pnpm --filter @gaze/judge add -D @netlify/plugin-nextjs
```

---

## Connecting the GitHub repository to Netlify

1. In Netlify, click **Add new site → Import an existing project**.
2. Connect to GitHub and select the GAZE repository.
3. Set build settings as above for each site.
4. Deploy.
5. Repeat for the remaining two sites.

Each site auto-deploys on push to `main`.

---

## Webcam permissions on production

Webcam access requires HTTPS. All Netlify sites use HTTPS by default.

Verify on first deployment:
1. Open the site URL in Chrome or Firefox.
2. Trigger the calibration flow.
3. Confirm the browser permission dialog appears.
4. Confirm the webcam stream initializes.

If the browser blocks the camera:
- Check that the site is served over `https://` (never `http://`).
- Check that no Content Security Policy header blocks `getUserMedia`.
- Add to `next.config.ts` headers if needed:

```typescript
async headers() {
  return [
    {
      source: "/(.*)",
      headers: [
        { key: "Permissions-Policy", value: "camera=*" },
      ],
    },
  ];
}
```

---

## Shared package changes

When `@gaze/core` changes, all three Netlify sites must rebuild. Because each site's build command runs `pnpm --filter @gaze/core build` as a first step, a push to `main` triggers a fresh core build on each site automatically.

---

## Local preview of production build

```bash
# Build and preview FLIGHT locally
pnpm --filter @gaze/core build
pnpm --filter @gaze/flight build
pnpm --filter @gaze/flight start
```

Repeat with `@gaze/find` or `@gaze/judge` for the other applications.

---

## Checklist before first deployment

- [ ] `pnpm install` from repo root completes without error.
- [ ] `pnpm --filter @gaze/core build` succeeds.
- [ ] Each application builds locally.
- [ ] `NEXT_PUBLIC_CESIUM_ION_TOKEN` is set in Netlify environment for FLIGHT.
- [ ] No secrets are committed to the repository.
- [ ] `@netlify/plugin-nextjs` is installed in each application.
- [ ] Each `netlify.toml` has the correct `publish` directory.
- [ ] Three Netlify sites created and connected to the repository.
- [ ] All three sites deploy successfully.
- [ ] Webcam permission works on each production URL.
- [ ] Landing page links point to the correct production URLs.
