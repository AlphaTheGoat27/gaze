interface CountdownOverlayProps {
  count: number;
  routeName: string;
}

export function CountdownOverlay({ count, routeName }: CountdownOverlayProps) {
  return (
    <div role="status" className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
      <p className="text-lg font-medium tracking-[-0.01em] text-text-secondary">{routeName}</p>
      <p key={count} className="type-numeric enter-sheet text-[9rem] font-semibold leading-none text-text-primary" data-testid="countdown">
        {count}
      </p>
      <p className="material-thin mt-6 rounded-full px-5 py-2 text-sm text-text-primary/85">Look left or right to turn. Look up to climb, down to descend.</p>
    </div>
  );
}