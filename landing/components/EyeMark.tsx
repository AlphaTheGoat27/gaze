interface EyeMarkProps {
  className?: string;
}

/** GAZE wordmark glyph: an eye whose pupil is the gaze pointer. */
export function EyeMark({ className = "h-6 w-6" }: EyeMarkProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className={className}>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" />
      <circle cx="12" cy="12" r="3.25" fill="#4f6ef7" />
      <circle cx="12" cy="12" r="5.75" stroke="#4f6ef7" strokeOpacity="0.4" strokeWidth="1.25" />
    </svg>
  );
}