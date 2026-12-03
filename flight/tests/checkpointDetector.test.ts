import { describe, expect, it } from "vitest";
import { detectCheckpoints, distanceMetres, isInsideCheckpoint } from "../game/checkpointDetector";
import { advancePosition } from "../game/flightController";
import type { Checkpoint } from "../game/types";

const CP: Checkpoint = { id: "a", longitude: 8.5, latitude: 46.5, altitude: 3000, radius: 600 };

describe("distanceMetres", () => {
  it("is zero for the same point and about 111 km per degree of latitude", () => {
    expect(distanceMetres(CP, CP)).toBeCloseTo(0, 3);
    const d = distanceMetres({ ...CP, latitude: 0, altitude: 0 }, { ...CP, latitude: 1, altitude: 0 });
    expect(d / 1000).toBeGreaterThan(110);
    expect(d / 1000).toBeLessThan(112);
  });

  it("includes altitude", () => {
    expect(distanceMetres(CP, { ...CP, altitude: 3500 })).toBeCloseTo(500, 0);
  });
});

describe("isInsideCheckpoint", () => {
  it("detects the plane inside the sphere", () => {
    expect(isInsideCheckpoint({ ...CP, altitude: 3300 }, CP)).toBe(true);
    expect(isInsideCheckpoint(advancePosition(CP, 90, 0, 400), CP)).toBe(true);
  });

  it("does not detect the plane outside the sphere", () => {
    expect(isInsideCheckpoint({ ...CP, altitude: 3700 }, CP)).toBe(false);
    expect(isInsideCheckpoint(advancePosition(CP, 90, 0, 1000), CP)).toBe(false);
  });
});

describe("detectCheckpoints", () => {
  const other: Checkpoint = { ...CP, id: "b", longitude: 9.5 };

  it("returns only checkpoints the plane is inside", () => {
    expect(detectCheckpoints(CP, [CP, other], new Set())).toEqual(["a"]);
  });

  it("counts each checkpoint once", () => {
    const collected = new Set<string>();
    const first = detectCheckpoints(CP, [CP, other], collected);
    first.forEach((id) => collected.add(id));
    expect(first).toEqual(["a"]);
    expect(detectCheckpoints(CP, [CP, other], collected)).toEqual([]);
  });
});
