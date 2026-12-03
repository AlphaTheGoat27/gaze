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

- Font stack: **Inter**, then the platform system font (SF Pro, Segoe UI Variable). No web-font download is required to build.
- Monospace (**JetBrains Mono**, SF Mono) only for numbers that change: scores, timers, counts. Always `tabular-nums`.
- Headings are **sentence case**, `font-semibold`, with tracking that tightens as size grows (`.type-display`: `-0.035em`, leading `1.02`; `.type-title`: `-0.02em`). No all-caps `tracking-widest` labels and no eyebrow text above headings.
- Small labels use `.type-label` (13 px, medium, secondary colour). Body uses `.type-body` (`leading-relaxed`, 65 to 75 characters per line).
- Never set font sizes in `px` in markup. Use Tailwind's scale or `rem`.

## Design layer (every app and the landing page)

Each app's `globals.css` carries the same "GAZE design layer" block, and core's `ui-styles.ts` mirrors it for the calibration overlay, notice banner and tuning panel.

- **Buttons:** `.btn` plus `.btn-primary` (accent, one per screen), `.btn-secondary` (quiet glass) or `.btn-quiet` (text). Pill shaped, at least 48 px tall, `scale(0.97)` on press.
- **Materials:** `.material` for sheets and dialogs that float over the scene, `.material-thin` for HUD chips and status pills. Use them only over a scene or globe; on plain background use `.surface-raised`.
- **Tiles:** `.tile` for selectable routes, scenes and scenarios. `data-selected="true"` draws the accent ring.
- **Motion:** `.enter-sheet` (rise, sharpen, settle, 460 ms ease-out) for sheets and `.enter-screen` (fade) for full screens. One entrance per screen. Reduced motion falls back to a fade; reduced transparency makes materials solid.
- **Icons:** drawn SVG with a 1.75 px stroke. No emoji or Unicode symbols as icons.
## Layout principles

- Full-viewport experiences. No scrolling during gameplay.
- Overlays use `position: fixed` with `z-index` layering:
  - `z-10`: scene canvas / CesiumJS
  - `z-20`: game HUD (score, timer)
  - `z-30`: gaze cursor and dwell rings
  - `z-40`: modals, results screen
  - `z-50`: calibration overlay
- Interactive regions must be at least **48 × 48 px** (gaze hit tolerance). JUDGE danger regions at least 60 × 60 px.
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

## Scene assets (FIND and JUDGE)

- All scenes are PNG images in `public/scenes/` (FIND) and `public/scenarios/` (JUDGE), with invisible overlay regions on top. Overlay regions come from the normalized `region` values in the scene/scenario JSON.
- Aspect ratio follows the PNG; region coordinates are normalized 0..1 of the image, so any display size works.
- Highlights are CSS colour washes on the overlay regions.
- Keep each PNG reasonably small (target < 1 MB).

## Application-specific design notes

**FLIGHT**
- CesiumJS fills the full viewport. All React overlays are absolutely positioned on top.
- HUD: minimal — altitude (bottom left), score (top right), checkpoint count (top left).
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
