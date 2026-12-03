"use client";

import { useCallback, useState } from "react";
import { TURN_SENSITIVITY } from "../game/flight-config";

function readSaved(): number {
  try {
    const raw = window.localStorage.getItem(TURN_SENSITIVITY.storageKey);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : TURN_SENSITIVITY.defaultValue;
  } catch {
    return TURN_SENSITIVITY.defaultValue; // storage blocked (private mode): use the default
  }
}

/** "Turn sensitivity" slider value 0..100, saved in localStorage. */
export function useTurnSensitivity(): { value: number; setValue: (v: number) => void } {
  const [value, setState] = useState<number>(() => (typeof window === "undefined" ? TURN_SENSITIVITY.defaultValue : readSaved()));
  const setValue = useCallback((v: number): void => {
    const next = Math.min(100, Math.max(0, Math.round(v)));
    setState(next);
    try {
      window.localStorage.setItem(TURN_SENSITIVITY.storageKey, String(next));
    } catch {
      // not saved; the value still applies for this visit
    }
  }, []);
  return { value, setValue };
}