"use client";

import { useEffect, useRef } from "react";

/**
 * The page's one authored moment: a soft blue "gaze" glow that follows the pointer across the hero,
 * the way the games follow your eyes. It eases toward the pointer instead of jumping. Static with reduced motion.
 */
export function GazeSpotlight() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const target = { x: window.innerWidth * 0.5, y: window.innerHeight * 0.35 };
    const pos = { ...target };
    let frame = 0;
    const onMove = (e: PointerEvent): void => {
      target.x = e.clientX;
      target.y = e.clientY;
    };
    const tick = (): void => {
      // Critically damped follow, framerate independent enough at 60-120 Hz.
      pos.x += (target.x - pos.x) * 0.08;
      pos.y += (target.y - pos.y) * 0.08;
      el.style.transform = `translate3d(${pos.x - 360}px, ${pos.y - 360}px, 0)`;
      frame = requestAnimationFrame(tick);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    frame = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        ref={ref}
        className="absolute left-0 top-0 h-[720px] w-[720px] rounded-full opacity-80 blur-3xl"
        style={{
          background: "radial-gradient(closest-side, rgb(79 110 247 / 0.32), rgb(79 110 247 / 0.08) 55%, transparent)",
          transform: "translate3d(calc(50vw - 360px), calc(35vh - 360px), 0)",
        }}
      />
    </div>
  );
}