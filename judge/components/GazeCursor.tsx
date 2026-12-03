"use client";

import { useGaze } from "@gaze/core";
import { ProgressRing } from "./ProgressRing";

interface GazeCursorProps {
  /** Dwell progress 0 to 1 of the danger being looked at, 0 when none. */
  progress: number;
}

/** The single gaze pointer: a 24 px cursor, with the 48 px countdown ring while looking at a danger. */
export function GazeCursor({ progress }: GazeCursorProps) {
  const { gaze } = useGaze();
  if (!gaze) return null;
  const x = gaze.x * window.innerWidth;
  const y = gaze.y * window.innerHeight;
  return (
    <div
      aria-hidden="true"
      data-testid="gaze-pointer"
      className="pointer-events-none fixed left-0 top-0 z-30 h-12 w-12 transition-transform duration-[50ms] ease-linear"
      style={{ transform: `translate(${x - 24}px, ${y - 24}px)` }}
    >
      {progress > 0 ? (
        <div className="absolute inset-0">
          <ProgressRing progress={progress} />
        </div>
      ) : null}
      <div className={`absolute left-3 top-3 h-6 w-6 rounded-full border-2 border-white/60 bg-white/15 ${progress > 0 ? "opacity-50" : "opacity-100"}`} />
    </div>
  );
}