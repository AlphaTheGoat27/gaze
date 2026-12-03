import { describe, expect, it, vi } from "vitest";
import { DwellManager } from "../src/dwell/dwell-manager";
import { GazeEventManager } from "../src/events/event-manager";

const REGION = { id: "a", x: 100, y: 100, width: 100, height: 100 };
const INSIDE = { x: 150, y: 150 };
const OUTSIDE = { x: 500, y: 500 };

function setup(options: Partial<ConstructorParameters<typeof DwellManager>[1]> = {}) {
  const events = new GazeEventManager();
  const log: string[] = [];
  const complete = vi.fn();
  events.on("gaze:dwell-start", (p) => log.push(`start:${p.regionId}`));
  events.on("gaze:dwell-progress", (p) => log.push(`progress:${p.regionId}:${p.progress.toFixed(2)}`));
  events.on("gaze:dwell-complete", (p) => {
    log.push(`complete:${p.regionId}`);
    complete(p);
  });
  const dwell = new DwellManager(events, { defaultDuration: 700, cooldown: 1000, trackingLoss: "pause", ...options });
  dwell.registerRegion(REGION);
  return { dwell, log, complete };
}

/** Feed `point` every 50 ms from `from` up to and including `to`. */
function hold(dwell: DwellManager, point: { x: number; y: number } | null, from: number, to: number, tracking = true) {
  for (let t = from; t <= to; t += 50) dwell.update(point, t, tracking);
}

describe("DwellManager", () => {
  it("starts the timer when gaze enters a region", () => {
    const { dwell, log } = setup();
    dwell.update(INSIDE, 0);
    expect(log).toEqual(["start:a", "progress:a:0.00"]);
  });

  it("reports progress as a fraction of the configured duration", () => {
    const { dwell } = setup();
    hold(dwell, INSIDE, 0, 350);
    expect(dwell.progress.a).toBeCloseTo(0.5);
  });

  it("fires dwell-complete at the configured duration, not before", () => {
    const { dwell, complete } = setup();
    hold(dwell, INSIDE, 0, 650);
    expect(complete).not.toHaveBeenCalled();
    dwell.update(INSIDE, 700);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(complete).toHaveBeenCalledWith({ regionId: "a" });
    expect(dwell.completedRegionId).toBe("a");
    expect(dwell.progress.a).toBe(1);
  });

  it("resets progress when gaze leaves mid-dwell and restarts from zero on re-entry", () => {
    const { dwell, complete } = setup();
    hold(dwell, INSIDE, 0, 400);
    hold(dwell, OUTSIDE, 450, 750); // 300 ms away: longer than the 250 ms leave grace
    expect(dwell.progress.a).toBe(0);
    hold(dwell, INSIDE, 800, 1300);
    expect(complete).not.toHaveBeenCalled();
    hold(dwell, INSIDE, 1350, 1500);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("does not fire twice while gaze stays in the region", () => {
    const { dwell, complete } = setup();
    hold(dwell, INSIDE, 0, 5000);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("does not fire again on re-entry inside the cooldown", () => {
    const { dwell, complete } = setup();
    hold(dwell, INSIDE, 0, 700);
    expect(complete).toHaveBeenCalledTimes(1);
    dwell.update(OUTSIDE, 750);
    hold(dwell, INSIDE, 800, 1650); // cooldown ends at 1700
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("fires again after exit, re-entry and the cooldown has passed", () => {
    const { dwell, complete } = setup();
    hold(dwell, INSIDE, 0, 700);
    hold(dwell, OUTSIDE, 750, 1050);
    hold(dwell, INSIDE, 1100, 1750); // waits out the cooldown (ends at 1700), then dwells
    hold(dwell, INSIDE, 1800, 2500);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("uses a per-region dwell duration over the default", () => {
    const { dwell, log } = setup();
    dwell.registerRegion({ id: "slow", x: 300, y: 300, width: 50, height: 50, dwellDuration: 2000 });
    hold(dwell, { x: 310, y: 310 }, 0, 1900);
    expect(log).not.toContain("complete:slow");
    hold(dwell, { x: 310, y: 310 }, 1950, 2000);
    expect(log).toContain("complete:slow");
  });

  it("completes immediately for a zero duration", () => {
    const { dwell, complete } = setup({ defaultDuration: 0 });
    dwell.update(INSIDE, 0);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("picks the smallest region when regions overlap", () => {
    const { dwell, log } = setup();
    dwell.registerRegion({ id: "inner", x: 140, y: 140, width: 20, height: 20 });
    dwell.update(INSIDE, 0);
    expect(log[0]).toBe("start:inner");
    expect(dwell.progress.a).toBe(0);
  });

  it("pauses progress while tracking is lost, then continues", () => {
    const { dwell, complete } = setup();
    hold(dwell, INSIDE, 0, 300);
    dwell.update(null, 350, false);
    dwell.update(null, 5000, false);
    dwell.update(INSIDE, 5050);
    expect(dwell.progress.a).toBeCloseTo(300 / 700);
    hold(dwell, INSIDE, 5100, 5500);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("resets progress on tracking loss when configured to reset", () => {
    const { dwell } = setup({ trackingLoss: "reset" });
    hold(dwell, INSIDE, 0, 300);
    dwell.update(null, 350, false);
    expect(dwell.progress.a).toBe(0);
  });

  it("treats a null point as outside every region", () => {
    const { dwell } = setup();
    hold(dwell, INSIDE, 0, 300);
    dwell.update(null, 350);
    expect(dwell.progress.a).toBe(0);
  });

  it("stops tracking unregistered regions and clears all on clearRegions", () => {
    const { dwell, log } = setup();
    dwell.unregisterRegion("a");
    dwell.update(INSIDE, 0);
    expect(log).toEqual([]);
    dwell.registerRegion(REGION);
    dwell.clearRegions();
    expect(dwell.progress).toEqual({});
  });

  it("honours a changed cooldown from configure()", () => {
    const { dwell, complete } = setup();
    dwell.configure({ cooldown: 0 });
    hold(dwell, INSIDE, 0, 700);
    hold(dwell, OUTSIDE, 750, 1050);
    hold(dwell, INSIDE, 1100, 1900);
    expect(complete).toHaveBeenCalledTimes(2);
  });
});

describe("DwellManager tolerance", () => {
  const NEIGHBOUR = { id: "b", x: 200, y: 100, width: 100, height: 100 };

  it("survives a 150 ms exit and completes after 800 ms of time inside", () => {
    const { dwell, complete } = setup({ defaultDuration: 800 });
    hold(dwell, INSIDE, 0, 400);
    hold(dwell, OUTSIDE, 450, 550); // 150 ms away
    expect(dwell.progress.a).toBeCloseTo(0.5);
    hold(dwell, INSIDE, 600, 950);
    expect(complete).not.toHaveBeenCalled();
    dwell.update(INSIDE, 1000);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("resets after a 300 ms exit", () => {
    const { dwell, log } = setup({ defaultDuration: 800 });
    hold(dwell, INSIDE, 0, 400);
    hold(dwell, OUTSIDE, 450, 750);
    expect(dwell.progress.a).toBe(0);
    dwell.update(INSIDE, 800);
    expect(log.filter((l) => l === "start:a")).toHaveLength(2);
  });

  it("keeps counting while gaze is 10 px outside an owned region", () => {
    const { dwell, complete } = setup({ defaultDuration: 800 });
    hold(dwell, INSIDE, 0, 400);
    hold(dwell, { x: 210, y: 150 }, 450, 800);
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("does not start a dwell from a point outside the exact bounds", () => {
    const { dwell, log } = setup();
    hold(dwell, { x: 210, y: 150 }, 0, 500);
    expect(log).toEqual([]);
  });

  it("does not hand an active dwell to a neighbour on the shared edge", () => {
    const { dwell, log } = setup({ defaultDuration: 800 });
    dwell.registerRegion(NEIGHBOUR);
    hold(dwell, INSIDE, 0, 300);
    hold(dwell, { x: 210, y: 150 }, 350, 450); // inside b, within a's padding
    hold(dwell, { x: 222, y: 150 }, 500, 550); // inside b, within a's hysteresis band
    expect(log).not.toContain("start:b");
    expect(dwell.progress.a).toBeGreaterThan(0.5);
    expect(dwell.progress.b).toBe(0);
  });

  it("hands over at once on a clear move into another region", () => {
    const { dwell, log } = setup({ defaultDuration: 800 });
    dwell.registerRegion(NEIGHBOUR);
    hold(dwell, INSIDE, 0, 300);
    dwell.update({ x: 270, y: 150 }, 350);
    expect(log).toContain("start:b");
    expect(dwell.progress.a).toBe(0);
  });

  it("keeps the owner when gaze moves into a smaller overlapping region", () => {
    const { dwell, log } = setup({ defaultDuration: 800 });
    dwell.registerRegion({ id: "inner", x: 140, y: 140, width: 20, height: 20 });
    hold(dwell, { x: 110, y: 110 }, 0, 300);
    hold(dwell, INSIDE, 350, 500);
    expect(log).not.toContain("start:inner");
    expect(dwell.progress.a).toBeCloseTo(500 / 800);
  });

  it("fires once, stays latched through a short exit, and fires again only after a real exit and the cooldown", () => {
    const { dwell, complete } = setup({ defaultDuration: 800 });
    hold(dwell, INSIDE, 0, 800);
    expect(complete).toHaveBeenCalledTimes(1);
    hold(dwell, OUTSIDE, 850, 950); // short: still latched
    hold(dwell, INSIDE, 1000, 3000);
    expect(complete).toHaveBeenCalledTimes(1);
    hold(dwell, OUTSIDE, 3050, 3400); // real exit
    hold(dwell, INSIDE, 3450, 4250);
    expect(complete).toHaveBeenCalledTimes(2);
  });

  it("honours hitPadding and leaveGraceMs from configure()", () => {
    const { dwell } = setup({ defaultDuration: 800 });
    dwell.configure({ hitPadding: 0, leaveGraceMs: 0 });
    hold(dwell, INSIDE, 0, 400);
    dwell.update({ x: 205, y: 150 }, 450);
    expect(dwell.progress.a).toBe(0);
  });

  it("finds the nearest region centre within a radius", () => {
    const { dwell } = setup();
    dwell.registerRegion(NEIGHBOUR);
    expect(dwell.nearestRegion({ x: 160, y: 150 }, 48)).toEqual({ id: "a", x: 150, y: 150 });
    expect(dwell.nearestRegion({ x: 240, y: 150 }, 48)).toEqual({ id: "b", x: 250, y: 150 });
    expect(dwell.nearestRegion({ x: 200, y: 300 }, 48)).toBeNull();
  });

  it("drops the owner when its region is removed or replaced", () => {
    const { dwell, log } = setup({ defaultDuration: 800 });
    hold(dwell, INSIDE, 0, 300);
    dwell.registerRegion(REGION);
    dwell.update(INSIDE, 350);
    expect(log.filter((l) => l === "start:a")).toHaveLength(2);
    dwell.unregisterRegion("a");
    dwell.update(INSIDE, 400);
    expect(dwell.progress).toEqual({});
  });
});
