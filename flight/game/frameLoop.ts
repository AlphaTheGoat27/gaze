/** Frame phases run in this order inside one animation frame: simulate, then pose and camera, then render. */
export type FramePhase = "simulate" | "pose" | "render";

export type FrameHandler = (dt: number, now: number) => void;

export interface FrameScheduler {
  request(callback: (now: number) => void): number;
  cancel(id: number): void;
}

const PHASES: readonly FramePhase[] = ["simulate", "pose", "render"];

/** Longest dt handed to handlers. After a hidden tab or a breakpoint, the plane must not jump. */
export const MAX_FRAME_DT = 0.1;

/**
 * The one requestAnimationFrame loop of FLIGHT. The flight sim, the plane pose, the chase camera and the
 * Cesium render all run from it, in that order, with the same real dt. Gaze events never move the plane
 * directly: they only change the steering input that the sim reads here.
 */
export class FrameLoop {
  private readonly handlers: Record<FramePhase, Set<FrameHandler>> = { simulate: new Set(), pose: new Set(), render: new Set() };
  private id: number | null = null;
  private last: number | null = null;
  private readonly scheduler: FrameScheduler;

  constructor(scheduler?: FrameScheduler) {
    this.scheduler = scheduler ?? {
      request: (cb) => requestAnimationFrame(cb),
      cancel: (id) => cancelAnimationFrame(id),
    };
  }

  /** Adds a handler. Returns a function that removes it. */
  add(phase: FramePhase, handler: FrameHandler): () => void {
    this.handlers[phase].add(handler);
    return () => {
      this.handlers[phase].delete(handler);
    };
  }

  start(): void {
    if (this.id !== null) return;
    this.last = null;
    this.id = this.scheduler.request(this.tick);
  }

  stop(): void {
    if (this.id !== null) this.scheduler.cancel(this.id);
    this.id = null;
    this.last = null;
  }

  get running(): boolean {
    return this.id !== null;
  }

  /** Runs one frame. Public so tests can drive the loop. */
  readonly tick = (now: number): void => {
    const dt = this.last === null ? 0 : Math.min(Math.max(0, (now - this.last) / 1000), MAX_FRAME_DT);
    this.last = now;
    for (const phase of PHASES) this.handlers[phase].forEach((h) => h(dt, now));
    if (this.id !== null) this.id = this.scheduler.request(this.tick);
  };
}