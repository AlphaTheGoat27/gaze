interface TurnSensitivitySliderProps {
  value: number;
  onChange: (value: number) => void;
}

/** Plain-language control for how sharply the plane turns and climbs. */
export function TurnSensitivitySlider({ value, onChange }: TurnSensitivitySliderProps) {
  return (
    <div className="surface-raised mt-6 rounded-2xl p-4">
      <div className="flex items-baseline justify-between gap-4">
        <label htmlFor="turn-sensitivity" className="type-headline">
          Turn sensitivity
        </label>
        <span className="type-numeric text-sm text-text-secondary">{value}</span>
      </div>
      <p className="mt-1 text-sm leading-snug text-text-secondary">How sharply the plane responds when you look away from the centre.</p>
      <input
        id="turn-sensitivity"
        type="range"
        min={0}
        max={100}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-12 w-full cursor-pointer"
      />
      <div className="flex justify-between text-xs text-text-secondary">
        <span>Gentle</span>
        <span>Sharp</span>
      </div>
    </div>
  );
}