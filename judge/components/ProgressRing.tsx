interface ProgressRingProps {
  /** 0 to 1. */
  progress: number;
  /** Diameter in px. Default 48. */
  size?: number;
}

export const RING_STROKE = 3;

/** Circumference of the ring for a given diameter. */
export function ringCircumference(size: number): number {
  return 2 * Math.PI * (size / 2 - RING_STROKE);
}

/** stroke-dashoffset for a progress value: full circumference at 0, 0 at 1. Clamped to 0..1. */
export function ringDashOffset(progress: number, size = 48): number {
  const p = Math.min(1, Math.max(0, progress));
  return ringCircumference(size) * (1 - p);
}

/**
 * The 800 ms countdown ring. Amber while filling, green at completion. Only the outline is drawn,
 * so it never covers the object behind it.
 */
export function ProgressRing({ progress, size = 48 }: ProgressRingProps) {
  const done = progress >= 1;
  const r = size / 2 - RING_STROKE;
  const c = ringCircumference(size);
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      width={size}
      height={size}
      role="progressbar"
      aria-label="Detection progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(1, Math.max(0, progress)) * 100)}
      className={`-rotate-90 ${done ? "animate-[dwell-complete-pulse_200ms_ease-out]" : ""}`}
    >
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={RING_STROKE} className="stroke-white/20" />
      <circle
        data-testid="progress-arc"
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={RING_STROKE}
        strokeLinecap="round"
        className={done ? "stroke-success" : "stroke-warning"}
        strokeDasharray={c}
        strokeDashoffset={ringDashOffset(progress, size)}
      />
    </svg>
  );
}