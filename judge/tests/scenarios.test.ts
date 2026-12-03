import { describe, expect, it } from "vitest";
import { fitContain, MIN_DANGER_PX, MIN_REGION_PX, regionCentreInViewport, regionSizeAtReference, regionToViewport, stageRect } from "../game/regions";
import { airport, getScenario, road, scenarios, workplace } from "../scenarios";
import type { JudgeRegion, JudgeScenario } from "../src/app/types";

function overlaps(a: JudgeRegion, b: JudgeRegion): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

describe("region geometry", () => {
  it("places the stage below the HUD bar across the full width", () => {
    expect(stageRect(1280, 800)).toEqual({ left: 0, top: 56, width: 1280, height: 744 });
  });

  it("centres an image inside the stage without cropping", () => {
    expect(fitContain({ left: 0, top: 0, width: 1000, height: 1000 }, 200, 100)).toEqual({ left: 0, top: 250, width: 1000, height: 500 });
  });

  it("falls back to the container for an empty image size", () => {
    const c = { left: 1, top: 2, width: 3, height: 4 };
    expect(fitContain(c, 0, 0)).toEqual(c);
  });

  it("maps a normalized region to viewport pixels and its centre to a viewport point", () => {
    const rect = { left: 100, top: 50, width: 1000, height: 500 };
    expect(regionToViewport({ x: 0.5, y: 0.5, width: 0.1, height: 0.2 }, rect)).toEqual({ x: 600, y: 300, width: 100, height: 100 });
    expect(regionCentreInViewport({ x: 0, y: 0, width: 1, height: 1 }, { left: 0, top: 0, width: 1000, height: 500 }, 1000, 500)).toEqual({ x: 0.5, y: 0.5 });
  });
});

describe("scenario data", () => {
  it("offers airport, road and workplace", () => {
    expect(scenarios.map((s) => s.id)).toEqual(["airport", "road", "workplace"]);
    expect(getScenario("road")?.name).toBe("City Crossing");
    expect(getScenario("nope")).toBeUndefined();
  });

  for (const scenario of [airport, road, workplace] as JudgeScenario[]) {
    describe(scenario.name, () => {
      it("has at least 2 dangers and 3 safe objects", () => {
        expect(scenario.objects.filter((o) => o.isDanger).length).toBeGreaterThanOrEqual(2);
        expect(scenario.objects.filter((o) => !o.isDanger).length).toBeGreaterThanOrEqual(3);
      });

      it("gives every object a unique id and a label, and every danger an explanation", () => {
        const ids = scenario.objects.map((o) => o.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const o of scenario.objects) {
          expect(o.label.length, o.id).toBeGreaterThan(0);
          if (o.isDanger) expect(o.explanation?.length ?? 0, o.id).toBeGreaterThan(10);
        }
      });

      it("keeps every region inside the image", () => {
        for (const o of scenario.objects) {
          const { x, y, width, height } = o.region;
          expect(x, o.id).toBeGreaterThanOrEqual(0);
          expect(y, o.id).toBeGreaterThanOrEqual(0);
          expect(x + width, o.id).toBeLessThanOrEqual(1.0001);
          expect(y + height, o.id).toBeLessThanOrEqual(1.0001);
        }
      });

      it("makes dangers at least 60 x 60 px and every region at least 48 x 48 px at 1280 x 800", () => {
        for (const o of scenario.objects) {
          const s = regionSizeAtReference(o.region);
          const min = o.isDanger ? MIN_DANGER_PX : MIN_REGION_PX;
          expect(s.width, o.id).toBeGreaterThanOrEqual(min);
          expect(s.height, o.id).toBeGreaterThanOrEqual(min);
        }
      });

      it("keeps danger regions clear of every other region", () => {
        for (const d of scenario.objects.filter((o) => o.isDanger)) {
          for (const o of scenario.objects) {
            if (o.id !== d.id) expect(overlaps(d.region, o.region), `${d.id} overlaps ${o.id}`).toBe(false);
          }
        }
      });
    });
  }
});