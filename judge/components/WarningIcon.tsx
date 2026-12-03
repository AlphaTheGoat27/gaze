interface WarningIconProps {
  className?: string;
}

/** Warning triangle, drawn on a 20 px grid with a 1.75 px stroke to match the other icons. */
export function WarningIcon({ className = "h-4 w-4" }: WarningIconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M8.6 3.4 2.3 14.6A1.6 1.6 0 0 0 3.7 17h12.6a1.6 1.6 0 0 0 1.4-2.4L11.4 3.4a1.6 1.6 0 0 0-2.8 0Z" />
      <path d="M10 8v3.5M10 14.2h.01" />
    </svg>
  );
}