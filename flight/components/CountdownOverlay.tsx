interface CountdownOverlayProps {
  count: number;
  routeName: string;
}

export function CountdownOverlay({ count, routeName }: CountdownOverlayProps) {
  return (
    <div role="status" className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-center">
      <p className="text-xs uppercase tracking-widest text-text-secondary">{routeName}</p>
      <p className="font-mono text-8xl font-light text-text-primary" data-testid="countdown">
        {count}
      </p>
      <p className="mt-4 text-sm text-text-secondary">Look left or right to turn. Look up to climb, down to descend.</p>
    </div>
  );
}