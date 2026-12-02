import { BaseEstimator } from "./gaze-estimator";

export interface PointerTarget {
  addEventListener(type: "pointermove", listener: (e: { clientX: number; clientY: number }) => void): void;
  removeEventListener(type: "pointermove", listener: (e: { clientX: number; clientY: number }) => void): void;
}

export interface MouseGazeSourceOptions {
  target?: PointerTarget;
  getViewport?: () => { width: number; height: number };
  now?: () => number;
  /** Re-emits the last position so a still mouse does not look like tracking loss. Default 50 ms. */
  heartbeatMs?: number;
}

/** No-camera fallback: the pointer position stands in for gaze. */
export class MouseGazeSource extends BaseEstimator {
  private last: { x: number; y: number } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private readonly target: PointerTarget | undefined;
  private readonly getViewport: () => { width: number; height: number };
  private readonly now: () => number;
  private readonly heartbeatMs: number;

  private readonly onMove = (e: { clientX: number; clientY: number }): void => {
    const { width, height } = this.getViewport();
    if (width <= 0 || height <= 0) return;
    this.last = { x: e.clientX / width, y: e.clientY / height };
    this.emitLast();
  };

  constructor(options: MouseGazeSourceOptions = {}) {
    super();
    this.target = options.target ?? (typeof window === "undefined" ? undefined : (window as unknown as PointerTarget));
    this.getViewport =
      options.getViewport ?? (() => ({ width: window.innerWidth, height: window.innerHeight }));
    this.now = options.now ?? (() => performance.now());
    this.heartbeatMs = options.heartbeatMs ?? 50;
  }

  async start(): Promise<void> {
    if (this.timer !== null) return;
    this.target?.addEventListener("pointermove", this.onMove);
    this.timer = setInterval(() => this.emitLast(), this.heartbeatMs);
  }

  stop(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
    this.target?.removeEventListener("pointermove", this.onMove);
    this.last = null;
  }

  private emitLast(): void {
    if (this.last) this.emitRaw({ ...this.last, confidence: 1, timestamp: this.now() });
  }
}
