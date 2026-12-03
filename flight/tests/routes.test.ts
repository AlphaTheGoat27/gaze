import { describe, expect, it } from "vitest";
import { distanceMetres } from "../game/checkpointDetector";
import { GENERATED_LEG_METRES, bearingTo, generateRoute } from "../game/routeGenerator";
import { ROUTES, getRoute } from "../game/routes";

describe("bundled routes", () => {
  it("has the two MVP routes, each with at least five checkpoints", () => {
    expect(ROUTES.map((r) => r.id)).toEqual(["alpine-pass", "coastal-descent"]);
    for (const route of ROUTES) {
      expect(route.checkpoints.length).toBeGreaterThanOrEqual(5);
      expect(new Set(route.checkpoints.map((c) => c.id)).size).toBe(route.checkpoints.length);
      expect(route.timeLimitSeconds).toBeGreaterThan(0);
    }
  });

  it("starts each route facing its first checkpoint", () => {
    for (const route of ROUTES) {
      const first = route.checkpoints[0];
      expect(first).toBeDefined();
      if (!first) continue;
      const diff = Math.abs(((bearingTo(route.startPosition, first) - route.startHeading + 540) % 360) - 180);
      expect(diff).toBeLessThan(25);
    }
  });

  it("falls back to the first route for an unknown id", () => {
    expect(getRoute("nope").id).toBe("alpine-pass");
    expect(getRoute("coastal-descent").name).toBe("Coastal Descent");
  });
});

describe("generateRoute", () => {
  it("builds six checkpoints starting at the drop location", () => {
    const route = generateRoute({ longitude: 2.35, latitude: 48.85 }, { groundHeight: 100, heading: 45 });
    expect(route.checkpoints).toHaveLength(6);
    expect(route.startPosition).toMatchObject({ longitude: 2.35, latitude: 48.85, altitude: 800 });
    const first = route.checkpoints[0];
    if (!first) throw new Error("expected a checkpoint");
    expect(distanceMetres(route.startPosition, { ...first, altitude: route.startPosition.altitude })).toBeGreaterThan(
      GENERATED_LEG_METRES * 0.9,
    );
  });

  it("is deterministic and names the location", () => {
    const a = generateRoute({ longitude: -10, latitude: 20 });
    const b = generateRoute({ longitude: -10, latitude: 20 });
    expect(a).toEqual(b);
    expect(a.name).toContain("20.00");
  });
});
