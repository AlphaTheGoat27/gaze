import { describe, expect, it } from "vitest";
import { followChaseCamera, snapChaseCamera } from "../game/chaseCamera";
import { DEFAULT_CHASE_CAMERA } from "../game/flight-config";
import { createFlightState } from "../game/flightController";

const START = { longitude: 8, latitude: 46, altitude: 3000 };

describe("chase camera", () => {
  it("snaps straight behind and above the plane", () => {
    const cam = snapChaseCamera(createFlightState(START, 90));
    expect(cam.heading).toBe(90);
    expect(cam.pitch).toBeLessThan(0);
    expect(cam.range).toBeCloseTo(Math.hypot(DEFAULT_CHASE_CAMERA.behind, DEFAULT_CHASE_CAMERA.above), 6);
  });

  it("follows a heading change with a lag instead of jumping", () => {
    const cam = snapChaseCamera(createFlightState(START, 0));
    const plane = createFlightState(START, 30);
    const next = followChaseCamera(cam, plane, 1 / 60);
    expect(next.heading).toBeGreaterThan(0);
    expect(next.heading).toBeLessThan(2);
    let c = cam;
    for (let i = 0; i < 300; i++) c = followChaseCamera(c, plane, 1 / 60);
    expect(c.heading).toBeCloseTo(30, 1);
  });

  it("takes the short way round across north", () => {
    const cam = snapChaseCamera(createFlightState(START, 350));
    const next = followChaseCamera(cam, createFlightState(START, 10), 0.1);
    expect(next.heading).toBeGreaterThan(350);
  });

  it("follows only part of the plane's pitch", () => {
    const plane = { ...createFlightState(START, 0), pitch: 20 };
    const level = snapChaseCamera(createFlightState(START, 0));
    const snapped = snapChaseCamera(plane);
    expect(snapped.pitch - level.pitch).toBeCloseTo(20 * DEFAULT_CHASE_CAMERA.pitchFollow, 6);
  });

  it("does nothing for a zero time step", () => {
    const cam = snapChaseCamera(createFlightState(START, 0));
    expect(followChaseCamera(cam, createFlightState(START, 90), 0)).toBe(cam);
  });
});