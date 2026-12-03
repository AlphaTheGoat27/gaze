import { describe, expect, it } from "vitest";
import {
  DEFAULT_FLIGHT_CONFIG,
  advancePosition,
  applyDeadZone,
  clamp,
  createFlightState,
  gazeToOffset,
  normalizeHeading,
  stepFlight,
} from "../game/flightController";
import type { FlightInput, FlightState } from "../game/types";

const START = { longitude: 8, latitude: 46, altitude: 3000 };
const DT = 1 / 60;

function fly(state: FlightState, input: FlightInput, seconds: number): FlightState {
  let s = state;
  for (let i = 0; i < Math.round(seconds / DT); i++) s = stepFlight(s, input, DT);
  return s;
}

const tracking = (offsetX: number, offsetY: number): FlightInput => ({ offsetX, offsetY, tracking: true });

describe("applyDeadZone", () => {
  it("returns zero inside the dead zone", () => {
    expect(applyDeadZone(0.04, 0.05)).toBe(0);
    expect(applyDeadZone(-0.05, 0.05)).toBe(0);
  });

  it("is proportional outside the zone and reaches full deflection", () => {
    expect(applyDeadZone(0.525, 0.05)).toBeCloseTo(0.5, 5);
    expect(applyDeadZone(-1, 0.05)).toBe(-1);
    expect(applyDeadZone(3, 0.05)).toBe(1);
  });
});

describe("gazeToOffset", () => {
  it("is zero at the calibrated centre", () => {
    expect(gazeToOffset({ x: 0.5, y: 0.5 })).toEqual({ offsetX: 0, offsetY: 0 });
  });

  it("reaches full deflection before the screen edge and clamps", () => {
    expect(gazeToOffset({ x: 0.9, y: 0.1 })).toEqual({ offsetX: 1, offsetY: -1 });
    expect(gazeToOffset({ x: 1, y: 0 })).toEqual({ offsetX: 1, offsetY: -1 });
  });
});

describe("stepFlight", () => {
  it("keeps heading and pitch when gaze is inside the dead zone", () => {
    const start = createFlightState(START, 90);
    const end = fly(start, tracking(0.04, -0.04), 3);
    expect(end.heading).toBeCloseTo(90, 6);
    expect(end.pitch).toBe(0);
  });

  it("turns right when looking right and left when looking left", () => {
    const start = createFlightState(START, 0);
    expect(normalizeHeading(fly(start, tracking(1, 0), 1).heading + 180) - 180).toBeGreaterThan(5);
    const left = fly(start, tracking(-1, 0), 1).heading;
    expect(left).toBeGreaterThan(300);
  });

  it("climbs when looking above neutral and descends when looking below", () => {
    const start = createFlightState(START, 0);
    expect(fly(start, tracking(0, -1), 2).altitude).toBeGreaterThan(START.altitude + 50);
    expect(fly(start, tracking(0, 1), 2).altitude).toBeLessThan(START.altitude - 50);
  });

  it("responds in proportion to the offset", () => {
    const start = createFlightState(START, 0);
    const half = fly(start, tracking(0.5, 0), 0.5).yawRate;
    const full = fly(start, tracking(1, 0), 0.5).yawRate;
    expect(full).toBeGreaterThan(half * 1.5);
  });

  it("never exceeds the maximum turn and climb rates", () => {
    let s = createFlightState(START, 0);
    for (let i = 0; i < 600; i++) {
      s = stepFlight(s, tracking(1, -1), DT);
      expect(Math.abs(s.yawRate)).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxTurnRate + 1e-9);
      expect(Math.abs(s.pitchRate)).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxClimbRate + 1e-9);
      expect(Math.abs(s.pitch)).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxPitch);
    }
    expect(s.yawRate).toBeGreaterThan(40);
  });

  it("does not jump: one frame of full input changes the heading by a small amount", () => {
    const start = createFlightState(START, 100);
    const next = stepFlight(start, tracking(1, 0), DT);
    expect(Math.abs(next.heading - 100)).toBeLessThan(0.5);
    expect(Math.abs(next.yawRate)).toBeLessThan(DEFAULT_FLIGHT_CONFIG.maxTurnRate / 2);
  });

  it("holds the heading and levels out when tracking is lost", () => {
    const turning = fly(createFlightState(START, 0), tracking(1, -1), 2);
    const heldAt = turning.heading;
    const lost = fly({ ...turning }, { offsetX: 1, offsetY: -1, tracking: false }, 0.05);
    expect(lost.yawRate).toBeLessThan(turning.yawRate);
    const settled = fly(lost, { offsetX: 1, offsetY: -1, tracking: false }, 8);
    expect(Math.abs(settled.yawRate)).toBeLessThan(0.5);
    expect(Math.abs(settled.pitch)).toBeLessThan(1);
    expect(Math.abs(normalizeHeading(settled.heading - heldAt + 180) - 180)).toBeLessThan(30);
  });

  it("ignores gaze input entirely while tracking is lost", () => {
    const start = createFlightState(START, 45);
    const a = fly(start, { offsetX: 1, offsetY: 1, tracking: false }, 3);
    const b = fly(start, { offsetX: -1, offsetY: -1, tracking: false }, 3);
    expect(a).toEqual(b);
    expect(a.heading).toBeCloseTo(45, 6);
  });

  it("flies forward at constant speed", () => {
    const start = createFlightState(START, 90);
    const end = fly(start, tracking(0, 0), 4);
    expect(end.speed).toBe(DEFAULT_FLIGHT_CONFIG.speed);
    expect(end.longitude).toBeGreaterThan(start.longitude);
    expect(end.latitude).toBeCloseTo(start.latitude, 4);
  });

  it("banks into the turn", () => {
    const end = fly(createFlightState(START, 0), tracking(1, 0), 2);
    expect(end.roll).toBeGreaterThan(20);
    expect(end.roll).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxBank);
  });

  it("stays within the altitude limits", () => {
    const low = fly(createFlightState({ ...START, altitude: 40 }, 0), tracking(0, 1), 10);
    expect(low.altitude).toBe(DEFAULT_FLIGHT_CONFIG.minAltitude);
  });

  it("returns the same state for a zero time step", () => {
    const s = createFlightState(START, 10);
    expect(stepFlight(s, tracking(1, 1), 0)).toBe(s);
  });

  it("caps very long frames so a stalled tab does not teleport the plane", () => {
    const s = createFlightState(START, 90);
    const next = stepFlight(s, tracking(0, 0), 5);
    const moved = advancePosition(s, 90, 0, DEFAULT_FLIGHT_CONFIG.speed * 0.1);
    expect(next.longitude).toBeCloseTo(moved.longitude, 8);
  });
});

describe("helpers", () => {
  it("clamps and normalizes headings", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(normalizeHeading(-90)).toBe(270);
    expect(normalizeHeading(725)).toBe(5);
  });

  it("wraps longitude across the antimeridian", () => {
    const p = advancePosition({ longitude: 179.99, latitude: 0, altitude: 0 }, 90, 0, 5000);
    expect(p.longitude).toBeLessThan(-179);
  });
});
