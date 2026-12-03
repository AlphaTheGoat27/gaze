/** Shown between gaze:lost and gaze:restored. The plane holds its heading and flies level meanwhile. */
export function TrackingLostOverlay() {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-20 z-20 flex justify-center">
      <p className="rounded-full bg-surface/80 px-5 py-2 text-xs uppercase tracking-widest text-warning backdrop-blur">
        Tracking lost. Holding course until your eyes are back.
      </p>
    </div>
  );
}