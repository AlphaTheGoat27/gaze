"use client";

import { useGaze } from "@gaze/core";

interface GazePointerProps {
  /** True while a flight is running. The pointer is the only gaze visual during play. */
  visible: boolean;
}

/** The single gaze cursor: 24 px, drawn in React over the canvas. */
export function GazePointer({ visible }: GazePointerProps) {
  const { gaze } = useGaze();
  if (!visible || !gaze) return null;
  const x = gaze.x * window.innerWidth;
  const y = gaze.y * window.innerHeight;
  return (
    <div
      aria-hidden="true"
      data-testid="gaze-pointer"
      className="pointer-events-none fixed left-0 top-0 z-30 h-6 w-6 rounded-full border-2 border-white/60 bg-white/15 transition-transform duration-[50ms] ease-linear"
      style={{ transform: `translate(${x - 12}px, ${y - 12}px)` }}
    />
  );
}