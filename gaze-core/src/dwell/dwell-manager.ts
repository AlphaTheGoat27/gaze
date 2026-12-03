import type { GazeEventManager } from "../events/event-manager";
import type { DwellRegion, GazePoint } from "../types";

export interface DwellManagerOptions {
  /** ms, used when a region has no dwellDuration */
  defaultDuration: number;
  /** ms, default 1000 */
  cooldown: number;
  /** "pause" holds progress while tracking is lost, "reset" clears it. Default "pause". */
  trackingLoss: "pause" | "reset";
  /** pixels. A dwell in progress keeps counting while gaze is this close outside its region. Default 16. */
  hitPadding?: number;
  /** ms. A dwell in progress survives this long outside its region before it resets. Default 250. */
  leaveGraceMs?: number;
}

export const DEFAULT_HIT_PADDING = 16;
export const DEFAULT_LEAVE_GRACE_MS = 250;
/** A neighbouring region cannot take over an active dwell while gaze is within this multiple of hitPadding of the owner. */
const OWNER_HYSTERESIS = 1.5;

interface RegionState {
  region: DwellRegion;
  started: boolean;
  elapsed: number;
  progress: number;
  /** completed and still inside: cannot fire again until gaze exits */
  latched: boolean;
  cooldownUntil: number;
}

/** The centre of a registered region, in pixels. */
export interface RegionCentre {
  id: string;
  x: number;
  y: number;
}

/**
 * Per-region dwell timers over pixel-space regions.
 *
 * Tolerance: once a region owns a dwell, gaze within `hitPadding` outside it still counts as inside, a
 * short excursion (up to `leaveGraceMs`, not counted as dwell time) only pauses the timer, and a
 * neighbouring region cannot take the dwell over while gaze is near the owner. A real look-away resets.
 */
export class DwellManager {
  private readonly states = new Map<string, RegionState>();
  private lastUpdate: number | null = null;
  private wasTracking = true;
  private completed: string | null = null;
  /** The region that currently owns the dwell (counting, paused in grace, or latched after completing). */
  private owner: RegionState | null = null;
  /** ms gaze has been continuously outside the owner. */
  private outsideMs = 0;

  constructor(
    private readonly events: GazeEventManager,
    private options: DwellManagerOptions,
  ) {}

  configure(options: Partial<DwellManagerOptions>): void {
    this.options = { ...this.options, ...options };
  }

  registerRegion(region: DwellRegion): void {
    const existing = this.states.get(region.id);
    this.states.set(region.id, {
      region,
      started: false,
      elapsed: 0,
      progress: 0,
      latched: false,
      cooldownUntil: 0,
    });
    if (existing && this.owner === existing) this.owner = null;
  }

  unregisterRegion(id: string): void {
    if (this.owner?.region.id === id) this.owner = null;
    this.states.delete(id);
  }

  clearRegions(): void {
    this.owner = null;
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

  /** The registered region whose centre is nearest to `point` and within `radius` pixels of it, or null. Read-only. */
  nearestRegion(point: GazePoint, radius: number): RegionCentre | null {
    let best: RegionCentre | null = null;
    let bestDist = radius;
    for (const s of this.states.values()) {
      const r = s.region;
      const cx = r.x + r.width / 2;
      const cy = r.y + r.height / 2;
      const d = Math.hypot(point.x - cx, point.y - cy);
      if (d <= bestDist) {
        best = { id: r.id, x: cx, y: cy };
        bestDist = d;
      }
    }
    return best;
  }

  /** Advance timers. Pass point=null when gaze is unavailable; tracking=false pauses (or resets) timers. */
  update(point: GazePoint | null, now: number, tracking = true): void {
    if (!tracking) {
      this.wasTracking = false;
      this.lastUpdate = now;
      if (this.options.trackingLoss === "reset") this.resetProgress();
      return;
    }
    const dt = this.wasTracking && this.lastUpdate !== null ? Math.max(0, now - this.lastUpdate) : 0;
    this.wasTracking = true;
    this.lastUpdate = now;

    if (!point) {
      this.resetProgress();
      return;
    }
    const padding = this.options.hitPadding ?? DEFAULT_HIT_PADDING;
    const grace = this.options.leaveGraceMs ?? DEFAULT_LEAVE_GRACE_MS;
    let returning = false;

    const owner = this.owner;
    if (owner) {
      if (within(owner.region, point, padding)) {
        returning = this.outsideMs > 0;
        this.outsideMs = 0;
      } else {
        const other = within(owner.region, point, padding * OWNER_HYSTERESIS) ? null : this.regionAt(point);
        if (other && other !== owner) {
          // A clear move onto another region hands the dwell over at once.
          this.resetState(owner);
          this.owner = other;
          this.outsideMs = 0;
        } else {
          this.outsideMs += dt;
          if (this.outsideMs <= grace) return; // paused: progress kept, time outside not counted
          this.resetProgress();
        }
      }
    }
    if (!this.owner) {
      const hit = this.regionAt(point);
      if (!hit) return;
      this.owner = hit;
      this.outsideMs = 0;
    }
    const s = this.owner;
    for (const other of this.states.values()) if (other !== s) this.resetState(other);
    if (s.latched || now < s.cooldownUntil) return;
    if (!s.started) {
      s.started = true;
      s.elapsed = 0;
      this.events.emit("gaze:dwell-start", { regionId: s.region.id });
    } else if (!returning) {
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

  /** Clear every in-progress dwell (used when a long eye closure ends a blink hold). */
  resetProgress(): void {
    for (const s of this.states.values()) this.resetState(s);
    this.owner = null;
    this.outsideMs = 0;
  }

  private resetState(s: RegionState): void {
    s.started = false;
    s.elapsed = 0;
    s.progress = 0;
    s.latched = false;
  }

  /** Smallest containing region wins when regions overlap. Exact bounds: padding only helps a dwell already owned. */
  private regionAt(p: GazePoint): RegionState | null {
    let best: RegionState | null = null;
    let bestArea = Infinity;
    for (const s of this.states.values()) {
      const r = s.region;
      if (within(r, p, 0)) {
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

function within(r: DwellRegion, p: GazePoint, pad: number): boolean {
  return p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;
}
