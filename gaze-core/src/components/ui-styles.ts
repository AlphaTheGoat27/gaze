/**
 * Shared look of the few UI pieces core owns (calibration overlay, notice banner, tuning panel).
 * Plain CSS injected with a <style> tag, because core ships no Tailwind. Classes are prefixed "gz-".
 * Mirrors the apps' design layer (.kiro/steering/ui-and-design.md): dark, quiet, translucent where it floats.
 */
export const GAZE_FONT = 'Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';

export const GAZE_UI_CSS = `
.gz-root{font-family:${GAZE_FONT};color:#f0f0ff;-webkit-font-smoothing:antialiased;--gz-ease:cubic-bezier(0.22,1,0.36,1)}
.gz-root *{box-sizing:border-box}
.gz-btn{display:inline-flex;align-items:center;justify-content:center;gap:.5rem;min-height:48px;padding:0 1.5rem;border:0;border-radius:999px;font:500 .9375rem/1 ${GAZE_FONT};letter-spacing:-.01em;cursor:pointer;transition:transform 120ms var(--gz-ease),background-color 160ms var(--gz-ease),box-shadow 160ms var(--gz-ease)}
.gz-btn:active{transform:scale(.97)}
.gz-btn:focus-visible{outline:2px solid #4f6ef7;outline-offset:3px}
.gz-btn-primary{background:#4f6ef7;color:#fff;box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 10px 28px -12px rgba(79,110,247,.75)}
.gz-btn-primary:hover{background:#6680ff}
.gz-btn-secondary{background:rgba(255,255,255,.07);color:#f0f0ff;box-shadow:inset 0 0 0 1px rgba(255,255,255,.1)}
.gz-btn-secondary:hover{background:rgba(255,255,255,.11)}
.gz-material{background:rgba(15,15,26,.78);-webkit-backdrop-filter:blur(28px) saturate(160%);backdrop-filter:blur(28px) saturate(160%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),inset 0 1px 0 rgba(255,255,255,.06),0 32px 80px -32px rgba(0,0,0,.8)}
.gz-enter{animation:gz-sheet-in 460ms var(--gz-ease) both}
@keyframes gz-sheet-in{from{opacity:0;transform:translateY(16px) scale(.98);filter:blur(6px)}to{opacity:1;transform:none;filter:none}}
@media (prefers-reduced-motion:reduce){.gz-enter{animation:gz-fade 200ms ease both}.gz-btn:active{transform:none}}
@keyframes gz-fade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-transparency:reduce){.gz-material{background:#0f0f1a;-webkit-backdrop-filter:none;backdrop-filter:none}}
`;