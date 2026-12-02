import type { GazeEventManager } from "../events/event-manager";
import type { DwellRegion, GazePoint } from "../types";

export interface DwellManagerOptions {
  /** ms, used when a region has no dwellDuration */
  defaultDuration: number;
  /** ms, default 1000 */
  cooldown: number;
  /** "pause" holds progress while tracking is lost, "reset" clears it. Default "pause". */
  trackingLoss: "pause" | "reset";
}

interface RegionState {
  region: DwellRegion;
  started: boolean;
  elapsed: number;
  progress: number;
  /** completed and still inside: cannot fire again until gaze exits */
  latched: boolean;
  cooldownUntil: number;
}

/** Per-region dwell timers over pixel-space regions. */
export class DwellManager {
  private readonly states = new Map<string, RegionState>();
  private lastUpdate: number | null = null;
  private wasTracking = true;
  private completed: string | null = null;

  constructor(
    private readonly events: GazeEventManager,
    private options: DwellManagerOptions,
  ) {}

  configure(options: Partial<DwellManagerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  registerRegion(region: DwellRegion): void {
    this.states.set(region.id, {
      region,
      started: false,
      elapsed: 0,
      progress: 0,
      latched: false,
      cooldownUntil: 0,
    });
  }

  unregisterRegion(id: string): void {
    this.states.delete(id);
  }

  clearRegions(): void {
    this.states.clear();
  }

  get progress(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, s] of this.states) out[id] = s.progress;
    return out;
  }

  get completedRegionId(): string | null {
    return this.completed;
  }

  /** Advance timers. Pass point=null when gaze is unavailable; tracking=false pauses (or resets) timers. */
  update(point: GazePoint | null, now: number, tracking = true): void {
    if (!tracking) {
      this.wasTracking = false;
      this.lastUpdate = now;
      if (this.options.trackingLoss === "reset") {
        for (const s of this.states.values()) this.resetState(s);
      }
      return;
    }
    const dt = this.wasTracking && this.lastUpdate !== null ? Math.max(0, now - this.lastUpdate) : 0;
    this.wasTracking = true;
    this.lastUpdate = now;

    const target = point ? this.regionAt(point) : null;
    for (const s of this.states.values()) {
      if (s !== target) {
        this.resetState(s);
        continue;
      }
      if (s.latched || now < s.cooldownUntil) continue;
      if (!s.started) {
        s.started = true;
        s.elapsed = 0;
        this.events.emit("gaze:dwell-start", { regionId: s.region.id });
      } else {
        s.elapsed += dt;
      }
      const duration = s.region.dwellDuration ?? this.options.defaultDuration;
      s.progress = duration <= 0 ? 1 : Math.min(1, s.elapsed / duration);
      this.events.emit("gaze:dwell-progress", { regionId: s.region.id, progress: s.progress });
      if (s.progress >= 1) {
        s.latched = true;
        s.started = false;
        s.cooldownUntil = now + this.options.cooldown;
        this.completed = s.region.id;
        this.events.emit("gaze:dwell-complete", { regionId: s.region.id });
      }
    }
  }

  /** Clear every in-progress dwell (used when a long eye closure ends a blink hold). */
  resetProgress(): void {
    for (const s of this.states.values()) this.resetState(s);
  }

  private resetState(s: RegionState): void {
    s.started = false;
    s.elapsed = 0;
    s.progress = 0;
    s.latched = false;
  }

  /** Smallest containing region wins when regions overlap. */
  private regionAt(p: GazePoint): RegionState | null {
    let best: RegionState | null = null;
    let bestArea = Infinity;
    for (const s of this.states.values()) {
      const r = s.region;
      if (p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height) {
        const area = r.width * r.height;
        if (area < bestArea) {
          best = s;
          bestArea = area;
        }
      }
    }
    return best;
  }
}
