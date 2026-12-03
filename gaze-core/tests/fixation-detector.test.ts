import { describe, expect, it } from "vitest";
import { FixationDetector } from "../src/fixation/fixation-detector";

describe("FixationDetector", () => {
  it("detects a fixation when gaze stays within the radius for the duration", () => {
    const d = new FixationDetector(40, 150);
    expect(d.update({ x: 500, y: 300 }, 0)).toBeNull();
    expect(d.update({ x: 510, y: 305 }, 100)).toBeNull();
    const result = d.update({ x: 505, y: 298 }, 160);
    expect(result).toEqual({ x: 500, y: 300, duration: 160 });
    expect(d.isFixating).toBe(true);
  });

  it("reports the fixation only once while it continues", () => {
    const d = new FixationDetector(40, 150);
    d.update({ x: 0, y: 0 }, 0);
    expect(d.update({ x: 1, y: 1 }, 200)).not.toBeNull();
    expect(d.update({ x: 2, y: 2 }, 400)).toBeNull();
    expect(d.isFixating).toBe(true);
  });

  it("does not detect a fixation during a saccade", () => {
    const d = new FixationDetector(40, 150);
    let time = 0;
    for (let i = 0; i < 20; i++) {
      expect(d.update({ x: i * 200, y: 0 }, time)).toBeNull();
      time += 50;
    }
    expect(d.isFixating).toBe(false);
  });

  it("ends the fixation on a jump and starts timing a new one", () => {
    const d = new FixationDetector(40, 150);
    d.update({ x: 0, y: 0 }, 0);
    d.update({ x: 0, y: 0 }, 200);
    expect(d.isFixating).toBe(true);
    expect(d.update({ x: 900, y: 600 }, 220)).toBeNull();
    expect(d.isFixating).toBe(false);
    expect(d.update({ x: 905, y: 600 }, 400)).not.toBeNull();
  });

  it("uses reconfigured values and clears on reset", () => {
    const d = new FixationDetector(40, 150);
    d.configure(5, 50);
    d.update({ x: 0, y: 0 }, 0);
    expect(d.update({ x: 10, y: 0 }, 100)).toBeNull();
    d.update({ x: 10, y: 0 }, 160);
    d.reset();
    expect(d.isFixating).toBe(false);
  });

  it("keeps a fixation while gaze stays inside the larger release radius", () => {
    const d = new FixationDetector(40, 100, 60);
    d.update({ x: 0, y: 0 }, 0);
    expect(d.update({ x: 0, y: 0 }, 150)).not.toBeNull();
    expect(d.update({ x: 50, y: 0 }, 200)).toBeNull();
    expect(d.isFixating).toBe(true);
    d.update({ x: 70, y: 0 }, 250);
    expect(d.isFixating).toBe(false);
  });

  it("starts a fixation only inside the entry radius", () => {
    const d = new FixationDetector(40, 100, 60);
    d.update({ x: 0, y: 0 }, 0);
    d.update({ x: 50, y: 0 }, 150);
    expect(d.isFixating).toBe(false);
  });
});
describe("FixationDetector centroid", () => {
  it("is the mean of the points since the stable period began and resets with it", () => {
    const d = new FixationDetector(40, 150);
    expect(d.centroid).toBeNull();
    d.update({ x: 100, y: 100 }, 0);
    d.update({ x: 110, y: 90 }, 50);
    d.update({ x: 120, y: 110 }, 100);
    expect(d.centroid).toEqual({ x: 110, y: 100 });
    d.update({ x: 400, y: 400 }, 150); // leaves the radius: a new period starts here
    expect(d.centroid).toEqual({ x: 400, y: 400 });
    d.reset();
    expect(d.centroid).toBeNull();
  });

  it("reports the start radius in use", () => {
    const d = new FixationDetector(30, 150);
    d.configure(43, 150);
    expect(d.currentRadius).toBe(43);
  });
});
