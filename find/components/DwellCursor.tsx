"use client";

import { useGaze } from "@gaze/core";

interface DwellCursorProps {
  /** Dwell progress 0 to 1 of the object being looked at. */
  progress: number;
  /** True while the pointer is over an object. The cursor then fades so it does not hide it. */
  overObject: boolean;
  /** Changes on every wrong selection and restarts the shake. */
  shakeKey: number;
}

const RING_RADIUS = 22;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/** The single gaze pointer: a 24 px cursor with a 48 px dwell ring, drawn in React over the scene. */
export function DwellCursor({ progress, overObject, shakeKey }: DwellCursorProps) {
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
      <div key={shakeKey} className={shakeKey > 0 ? "h-full w-full animate-[cursor-shake_300ms_ease-in-out]" : "h-full w-full"}>
        {progress > 0 ? (
          <svg viewBox="0 0 48 48" className="absolute inset-0 h-12 w-12 -rotate-90">
            <circle
              cx="24"
              cy="24"
              r={RING_RADIUS}
              fill="none"
              strokeWidth="3"
              className="stroke-accent"
              strokeDasharray={RING_LENGTH}
              strokeDashoffset={RING_LENGTH * (1 - Math.min(1, progress))}
              data-testid="dwell-ring"
            />
          </svg>
        ) : null}
        <div
          className={`absolute left-3 top-3 h-6 w-6 rounded-full border-2 border-white/60 bg-white/15 ${overObject ? "opacity-50" : "opacity-100"}`}
        />
      </div>
    </div>
  );
}