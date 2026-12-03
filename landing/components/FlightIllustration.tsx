/** Paper airplane over contour lines of terrain. Authored SVG, since FLIGHT renders live 3D and has no still. */
export function FlightIllustration() {
  const contours = [0, 1, 2, 3, 4, 5, 6, 7];
  return (
    <svg viewBox="0 0 800 500" role="img" aria-label="A paper airplane flying over terrain contour lines" className="h-full w-full">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#141a3a" />
          <stop offset="1" stopColor="#080810" />
        </linearGradient>
        <linearGradient id="wing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#c9d2ff" />
        </linearGradient>
      </defs>
      <rect width="800" height="500" fill="url(#sky)" />
      <g fill="none" stroke="#4f6ef7" strokeWidth="1.25">
        {contours.map((i) => (
          <path
            key={i}
            opacity={0.12 + i * 0.07}
            d={`M-20 ${300 + i * 26} C 120 ${250 + i * 24}, 220 ${340 + i * 20}, 360 ${290 + i * 26} S 600 ${240 + i * 30}, 820 ${300 + i * 22}`}
          />
        ))}
      </g>
      <circle cx="600" cy="150" r="7" fill="none" stroke="#4ff79a" strokeWidth="2" />
      <circle cx="600" cy="150" r="22" fill="none" stroke="#4ff79a" strokeOpacity="0.35" strokeWidth="1.5" />
      <path d="M210 250 C 320 210, 430 185, 560 162" fill="none" stroke="#f0f0ff" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="2 8" strokeLinecap="round" />
      <g transform="translate(330 205) rotate(-14)">
        <path d="M0 22 L120 0 L44 30 Z" fill="url(#wing)" />
        <path d="M0 22 L44 30 L52 48 Z" fill="#9aa8ec" />
        <path d="M44 30 L120 0 L52 48 Z" fill="#dfe5ff" />
      </g>
    </svg>
  );
}