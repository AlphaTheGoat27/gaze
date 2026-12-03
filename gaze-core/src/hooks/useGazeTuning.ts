import { useCallback, useEffect, useMemo } from "react";
import {
  clearGazeTuning,
  defaultTuningStorage,
  DEFAULT_GAZE_TUNING,
  isDefaultGazeTuning,
  loadGazeTuning,
  sanitizeGazeTuning,
  saveGazeTuning,
  type GazeTuningSettings,
  type GazeTuningStorage,
} from "../tuning/tuning-settings";
import { useGazeContext } from "./useGazeContext";
import { useGazeControls } from "./useGazeControls";

export interface UseGazeTuningOptions {
  /** Save changes and restore them on load. Default true. */
  persist?: boolean;
  /** Where to save. Default `window.localStorage`. Pass null to disable saving. */
  storage?: GazeTuningStorage | null;
}

export interface GazeTuning {
  /** The settings in effect right now. */
  settings: GazeTuningSettings;
  /** The built-in defaults. */
  defaults: Readonly<GazeTuningSettings>;
  /** True when every setting equals its default. */
  isDefault: boolean;
  /** Change some settings. Out-of-range numbers are clamped. Applies live and does not need a recalibration. */
  update(partial: Partial<GazeTuningSettings>): void;
  /** Back to the defaults. Also clears the saved copy. */
  reset(): void;
}

/** Runtimes whose saved tuning has already been restored, so a remounted panel does not undo later changes. */
const restored = new WeakSet<object>();

/**
 * Live smoothing tuning with persistence. Call it once near the top of an app (or just render
 * `GazeTuningPanel`) and the user's saved settings are restored on load. Several components can use
 * the hook at once: they all read the same running state.
 */
export function useGazeTuning(options: UseGazeTuningOptions = {}): GazeTuning {
  const { persist = true, storage } = options;
  const { runtime } = useGazeContext();
  const controls = useGazeControls();
  const { config, blinkHold, headCompensation, configure, setBlinkHold, setHeadCompensation } = controls;

  const settings = useMemo<GazeTuningSettings>(
    () => ({
      minCutoff: config.minCutoff,
      beta: config.beta,
      dCutoff: config.dCutoff,
      blinkHold,
      headCompensation,
      eyeMode: config.eyeMode,
      holdPointer: config.holdPointer,
      holdStrength: config.holdStrength,
      snapToObjects: config.snapToObjects,
    }),
    [config.minCutoff, config.beta, config.dCutoff, blinkHold, headCompensation, config.eyeMode, config.holdPointer, config.holdStrength, config.snapToObjects],
  );

  const store = useCallback((): GazeTuningStorage | null => (storage === undefined ? defaultTuningStorage() : storage), [storage]);

  const apply = useCallback(
    (next: GazeTuningSettings): void => {
      configure({
        minCutoff: next.minCutoff,
        beta: next.beta,
        dCutoff: next.dCutoff,
        eyeMode: next.eyeMode,
        holdPointer: next.holdPointer,
        holdStrength: next.holdStrength,
        snapToObjects: next.snapToObjects,
      });
      setBlinkHold(next.blinkHold);
      setHeadCompensation(next.headCompensation);
    },
    [configure, setBlinkHold, setHeadCompensation],
  );

  useEffect(() => {
    if (!persist || restored.has(runtime)) return;
    restored.add(runtime);
    const saved = loadGazeTuning(store());
    if (saved) apply(saved);
  }, [persist, runtime, store, apply]);

  const update = useCallback(
    (partial: Partial<GazeTuningSettings>): void => {
      const next = sanitizeGazeTuning({ ...settings, ...partial });
      apply(next);
      if (persist) saveGazeTuning(next, store());
    },
    [settings, apply, persist, store],
  );

  const reset = useCallback((): void => {
    apply({ ...DEFAULT_GAZE_TUNING });
    if (persist) clearGazeTuning(store());
  }, [apply, persist, store]);

  return useMemo(
    () => ({ settings, defaults: DEFAULT_GAZE_TUNING, isDefault: isDefaultGazeTuning(settings), update, reset }),
    [settings, update, reset],
  );
}
