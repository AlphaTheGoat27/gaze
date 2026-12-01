# Steering: UI and Design Conventions

## Visual identity

GAZE uses a dark, immersive aesthetic. The interface steps back and lets the experience occupy the foreground.

| Token | Value |
|---|---|
| Background | `#080810` (near-black, slight blue tint) |
| Surface | `#0f0f1a` |
| Border | `#1e1e30` |
| Text primary | `#f0f0ff` |
| Text secondary | `#8080a0` |
| Accent | `#4f6ef7` (electric blue) |
| Danger | `#f74f4f` |
| Success | `#4ff79a` |
| Warning | `#f7c94f` |

Apply via Tailwind CSS custom theme in each application's `tailwind.config.ts`. Do not use magic colour hex values inline — always reference a named token.

## Typography

- Primary font: **Inter** (Google Fonts, `font-sans`).
- Monospace: **JetBrains Mono** for coordinates, debug data, scores.
- Headings: `font-light` with wide `tracking-widest` letter-spacing. All-caps for section labels.
- Body: `font-normal`, `leading-relaxed`.
- Never set font sizes in `px`. Use Tailwind's scale (`text-sm`, `text-base`, `text-2xl`, etc.).

## Layout principles

- Full-viewport experiences. No scrolling during gameplay.
- Overlays use `position: fixed` with `z-index` layering:
  - `z-10`: scene canvas / CesiumJS
  - `z-20`: game HUD (score, timer)
  - `z-30`: gaze cursor and dwell rings
  - `z-40`: modals, results screen
  - `z-50`: calibration overlay
- Interactive regions must be at least **48 × 48 px** (gaze hit tolerance).
- Avoid putting critical UI near screen edges (gaze accuracy degrades at extremes).

## Gaze cursor

A shared design used across all three applications:

- Small circle, 24 px diameter.
- Semi-transparent white fill (`rgba(255,255,255,0.15)`).
- 2 px white border (`rgba(255,255,255,0.6)`).
- Smooth CSS transition on position (`transition: transform 50ms linear`).
- Must never obstruct the object being looked at (render at reduced opacity when over interactive regions).

## Dwell progress ring

Used in FIND and JUDGE:

- SVG `<circle>` with `stroke-dasharray` / `stroke-dashoffset` animation.
- Diameter: 48 px, centred on gaze position.
- Stroke: 3 px, accent colour while filling, success colour on completion.
- Completion: brief scale-up pulse (CSS keyframe, 200 ms), then disappear.
- Must not fully cover the target object behind it.

## Calibration overlay

Owned by `@gaze/core`. Design requirements:

- Full-screen dark backdrop (`bg-black/90`).
- One calibration dot at a time, white, 16 px, with a pulsing ring animation.
- Instruction text centred at the top: `"Look at each dot as it appears"`.
- Quality result shown as coloured text: poor = red, acceptable = yellow, good = green.
- Recalibrate button always visible after first calibration completes.

## Component conventions

- Every component file exports exactly one component as a named export.
- No default exports for components.
- Props interfaces defined in the same file, directly above the component.
- CSS: Tailwind utility classes only. No inline `style` objects except for dynamic values (e.g. `style={{ transform: \`translate(${x}px, ${y}px)\` }}`).
- Animations that require keyframes go in the application's `globals.css`, named descriptively (`@keyframes dwell-complete-pulse`).

## SVG assets (FIND and JUDGE scenes)

- All scene backgrounds are SVGs in `public/scenes/` (FIND) and `public/scenarios/` (JUDGE).
- Viewbox: `0 0 1280 800` (16:10, matches the reference resolution).
- Interactive object elements carry `id` attributes matching the scene/scenario JSON.
- SVGs are rendered as inline React components using SVGR, not as `<img>` tags, so elements can receive CSS classes for highlight effects.
- Optimise with SVGO before commit. Target < 200 KB per scene.

## Application-specific design notes

**FLIGHT**
- CesiumJS fills the full viewport. All React overlays are absolutely positioned on top.
- HUD: minimal — altitude (bottom left), speed (bottom right), score (top right), checkpoint count (top left).
- Minimap: bottom-right, rounded corners (`rounded-xl`), `ring-1 ring-white/20`, slight backdrop blur.

**FIND**
- Target list panel: left side, 220 px wide, dark surface, scrollable.
- Scene canvas: fills remaining width.
- Found items use a strikethrough with a green checkmark SVG icon.

**JUDGE**
- No target list shown before detection (preserves challenge).
- Danger log appears bottom-left as items are found, fading in.
- Progress ring colour progression: white → amber → green (completion).

## Transitions and animation budget

- Page transitions: 200 ms fade (`opacity 0 → 1`).
- Results screen entrance: 300 ms slide-up.
- Object highlight pulses: 150 ms.
- Do not animate more than three elements simultaneously (performance on mid-range hardware).
- Prefer CSS transitions and keyframes over JS animation libraries for MVP.
