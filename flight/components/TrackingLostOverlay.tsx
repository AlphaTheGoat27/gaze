/** Shown between gaze:lost and gaze:restored. The plane holds its heading and flies level meanwhile. */
export function TrackingLostOverlay() {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-24 z-20 flex justify-center">
      <p className="material-thin enter-sheet rounded-full px-5 py-2.5 text-sm font-medium text-warning">
        Tracking lost. Holding course until your eyes are back.
      </p>
    </div>
  );
}