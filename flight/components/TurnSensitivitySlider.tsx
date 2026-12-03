interface TurnSensitivitySliderProps {
  value: number;
  onChange: (value: number) => void;
}

/** Plain-language control for how sharply the plane turns and climbs. */
export function TurnSensitivitySlider({ value, onChange }: TurnSensitivitySliderProps) {
  return (
    <div className="mt-8 rounded-xl border border-border bg-background/60 p-4 text-left">
      <label htmlFor="turn-sensitivity" className="text-xs uppercase tracking-widest text-text-secondary">
        Turn sensitivity
      </label>
      <p className="mt-1 text-xs leading-relaxed text-text-secondary">
        How sharply the plane turns and climbs when you look or point away from the centre.
      </p>
      <input
        id="turn-sensitivity"
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-3 h-12 w-full cursor-pointer accent-accent"
      />
      <div className="flex justify-between text-xs text-text-secondary">
        <span>Gentle</span>
        <span>Sharp</span>
      </div>
    </div>
  );
}