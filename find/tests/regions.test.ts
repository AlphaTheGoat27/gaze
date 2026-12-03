import { describe, expect, it } from "vitest";
import { fitContain, regionCentreInViewport, regionSizeAtReference, regionToViewport, stageRect, viewportToScene, MIN_REGION_PX } from "../game/regions";
import { scenes, beach, room, office } from "../scenes";

describe("region geometry", () => {
  it("places the stage right of the list and below the top bar", () => {
    expect(stageRect(1280, 800)).toEqual({ left: 220, top: 56, width: 1060, height: 744 });
  });

  it("centres an image inside the stage without cropping", () => {
    const r = fitContain({ left: 0, top: 0, width: 1000, height: 1000 }, 200, 100);
    expect(r).toEqual({ left: 0, top: 250, width: 1000, height: 500 });
  });

  it("falls back to the container for an empty image size", () => {
    const c = { left: 1, top: 2, width: 3, height: 4 };
    expect(fitContain(c, 0, 0)).toEqual(c);
  });

  it("maps a normalized region to viewport pixels", () => {
    const r = regionToViewport({ x: 0.5, y: 0.5, width: 0.1, height: 0.2 }, { left: 100, top: 50, width: 1000, height: 500 });
    expect(r).toEqual({ x: 600, y: 300, width: 100, height: 100 });
  });

  it("gives the region centre as a point of the viewport", () => {
    const c = regionCentreInViewport({ x: 0, y: 0, width: 1, height: 1 }, { left: 0, top: 0, width: 1000, height: 500 }, 1000, 500);
    expect(c).toEqual({ x: 0.5, y: 0.5 });
  });

  it("maps gaze into scene space and returns null outside the image", () => {
    const rect = { left: 100, top: 100, width: 800, height: 400 };
    expect(viewportToScene(0.5, 0.4, rect, 1000, 1000)).toEqual({ x: 0.5, y: 0.75 });
    expect(viewportToScene(0.01, 0.5, rect, 1000, 1000)).toBeNull();
    expect(viewportToScene(0.5, 0.5, { left: 0, top: 0, width: 0, height: 0 }, 1000, 1000)).toBeNull();
  });
});

describe("scene data", () => {
  it("offers beach, bedroom and office as playable scenes", () => {
    expect(scenes.map((s) => s.id)).toEqual(["beach", "room", "office"]);
  });

  for (const scene of [beach, room, office]) {
    describe(scene.name, () => {
      it("has at least 5 targets and 5 distractors", () => {
        expect(scene.objects.filter((o) => o.isTarget).length).toBeGreaterThanOrEqual(5);
        expect(scene.objects.filter((o) => !o.isTarget).length).toBeGreaterThanOrEqual(5);
      });
      it("gives every object a unique id and a label", () => {
        const ids = scene.objects.map((o) => o.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const o of scene.objects) expect(o.label.length).toBeGreaterThan(0);
      });
      it("keeps every region inside the image", () => {
        for (const o of scene.objects) {
          const { x, y, width, height } = o.region;
          expect(x).toBeGreaterThanOrEqual(0);
          expect(y).toBeGreaterThanOrEqual(0);
          expect(x + width).toBeLessThanOrEqual(1);
          expect(y + height).toBeLessThanOrEqual(1);
        }
      });
      it("keeps every region at least 48 x 48 px at the reference size", () => {
        for (const o of scene.objects) {
          const s = regionSizeAtReference(o.region);
          expect(s.width, o.id).toBeGreaterThanOrEqual(MIN_REGION_PX);
          expect(s.height, o.id).toBeGreaterThanOrEqual(MIN_REGION_PX);
        }
      });
    });
  }
});