export type DiagnosticSource = "runtime" | "camera" | "estimator" | "calibration";

/** One lifecycle event in the diagnostics log. */
export interface DiagnosticEntry {
  /** Milliseconds since the epoch. */
  time: number;
  source: DiagnosticSource;
  /** Short description, for example "stream active". */
  event: string;
  detail?: string;
  /** Error code when the entry reports a problem. */
  code?: string;
}

/** What managers call to record an event. */
export type DiagnosticSink = (source: DiagnosticSource, event: string, detail?: string, code?: string) => void;

export interface DiagnosticsLogOptions {
  /** Entries kept; the oldest are dropped. Default 300. */
  max?: number;
  now?: () => number;
  /** Called for each new entry, for apps that want to forward entries somewhere they choose. */
  onEntry?: (entry: DiagnosticEntry) => void;
}

const pad = (n: number, width = 2): string => String(n).padStart(width, "0");

/** Formats one entry as `[HH:MM:SS.mmm] source: event (code) - detail`, in local time. */
export function formatDiagnosticEntry(entry: DiagnosticEntry): string {
  const d = new Date(entry.time);
  const stamp = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  const code = entry.code ? ` (${entry.code})` : "";
  const detail = entry.detail ? ` - ${entry.detail}` : "";
  return `[${stamp}] ${entry.source}: ${entry.event}${code}${detail}`;
}

/**
 * In-memory log of start-up and calibration events. It never leaves the page unless the app copies it,
 * and it never holds camera frames or gaze coordinates.
 */
export class DiagnosticsLog {
  private items: readonly DiagnosticEntry[] = [];
  private readonly listeners = new Set<() => void>();
  private readonly max: number;
  private readonly now: () => number;
  private readonly onEntry: ((entry: DiagnosticEntry) => void) | undefined;

  constructor(options: DiagnosticsLogOptions = {}) {
    this.max = Math.max(1, options.max ?? 300);
    this.now = options.now ?? (() => Date.now());
    this.onEntry = options.onEntry;
  }

  /** Records an event. Bound so it can be passed around as a `DiagnosticSink`. */
  log: DiagnosticSink = (source, event, detail, code) => {
    const entry: DiagnosticEntry = { time: this.now(), source, event, ...(detail ? { detail } : {}), ...(code ? { code } : {}) };
    this.items = [...this.items, entry].slice(-this.max);
    for (const l of [...this.listeners]) l();
    this.onEntry?.(entry);
  };

  /** Snapshot for `useSyncExternalStore`: the same array until something is logged. */
  getEntries = (): readonly DiagnosticEntry[] => this.items;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  /** The whole log as plain text, one line per entry, ready to paste into a bug report. */
  format(): string {
    return this.items.map(formatDiagnosticEntry).join("\n");
  }

  clear(): void {
    this.items = [];
    for (const l of [...this.listeners]) l();
  }
}
