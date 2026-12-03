import { useCallback, useSyncExternalStore } from "react";
import type { DiagnosticEntry } from "../diagnostics/diagnostics-log";
import { useGazeContext } from "./useGazeContext";

export interface Diagnostics {
  /** Lifecycle events so far, oldest first. Kept in memory only. */
  entries: readonly DiagnosticEntry[];
  /** The log as plain text, one line per entry, for copy and paste into a bug report. */
  text: string;
  clear(): void;
}

/** Start-up and calibration events (camera permission, face detected, calibration points, errors). Nothing leaves the page. */
export function useDiagnostics(): Diagnostics {
  const { runtime } = useGazeContext();
  const { diagnostics } = runtime;
  const entries = useSyncExternalStore(diagnostics.subscribe, diagnostics.getEntries, diagnostics.getEntries);
  const clear = useCallback(() => diagnostics.clear(), [diagnostics]);
  return { entries, text: diagnostics.format(), clear };
}
