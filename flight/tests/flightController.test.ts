import { describe, expect, it } from "vitest";
import {
  DEFAULT_FLIGHT_CONFIG,
  advancePosition,
  angleDelta,
  applyDeadZone,
  approach,
  clamp,
  controlFromOffset,
  createFlightState,
  gazeToOffset,
  normalizeHeading,
  shapeResponse,
  stepFlight,
} from "../game/flightController";
import type { FlightInput, FlightState } from "../game/types";

const START = { longitude: 8, latitude: 46, altitude: 3000 };
const DT = 1 / 60;

function fly(state: FlightState, input: FlightInput, seconds: number, dt = DT): FlightState {
  let s = state;
  for (let i = 0; i < Math.round(seconds / dt); i++) s = stepFlight(s, input, dt);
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
    expect(s.yawRate).toBeGreaterThan(DEFAULT_FLIGHT_CONFIG.maxTurnRate * 0.95);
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
    expect(end.roll).toBeGreaterThan(10);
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

describe("expo response curve", () => {
  it("is linear at expo 0 and mostly cubic at expo 0.8", () => {
    expect(shapeResponse(0.5, 0)).toBeCloseTo(0.5, 6);
    expect(shapeResponse(0.5, 0.8)).toBeCloseTo(0.2 * 0.5 + 0.8 * 0.125, 6);
    expect(shapeResponse(-0.5, 0.8)).toBeCloseTo(-0.2, 6);
    expect(shapeResponse(1, 0.8)).toBe(1);
  });

  it("gives fine control for small offsets and fast turns only near full deflection", () => {
    const quarter = controlFromOffset(0.25);
    const half = controlFromOffset(0.5);
    expect(quarter).toBeLessThan(0.06);
    expect(half).toBeLessThan(0.22);
    expect(controlFromOffset(0.9)).toBeGreaterThan(0.6);
  });

  it("starts gently past the dead zone and has no step at its edge", () => {
    const edge = DEFAULT_FLIGHT_CONFIG.deadZone;
    expect(controlFromOffset(edge)).toBe(0);
    expect(controlFromOffset(edge + 0.01)).toBeGreaterThan(0);
    expect(controlFromOffset(edge + 0.01)).toBeLessThan(0.005);
  });

  it("is monotonic and reaches full control at full deflection", () => {
    let previous = 0;
    for (let i = 1; i <= 100; i++) {
      const v = controlFromOffset(i / 100);
      expect(v).toBeGreaterThanOrEqual(previous);
      previous = v;
    }
    expect(controlFromOffset(1)).toBe(1);
    expect(controlFromOffset(-1)).toBe(-1);
  });
});

describe("gentle limits", () => {
  it("turns at most 25 to 40 deg/s, climbs gently, and caps the bank at 30 to 35 deg", () => {
    expect(DEFAULT_FLIGHT_CONFIG.maxTurnRate).toBeGreaterThanOrEqual(25);
    expect(DEFAULT_FLIGHT_CONFIG.maxTurnRate).toBeLessThanOrEqual(40);
    expect(DEFAULT_FLIGHT_CONFIG.maxClimbRate).toBeLessThan(DEFAULT_FLIGHT_CONFIG.maxTurnRate);
    expect(DEFAULT_FLIGHT_CONFIG.maxBank).toBeGreaterThanOrEqual(30);
    expect(DEFAULT_FLIGHT_CONFIG.maxBank).toBeLessThanOrEqual(35);
    const s = fly(createFlightState(START, 0), tracking(1, 0), 10);
    expect(s.yawRate).toBeCloseTo(DEFAULT_FLIGHT_CONFIG.maxTurnRate, 1);
    expect(s.roll).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxBank);
  });

  it("needs a long, full deflection to turn all the way round", () => {
    const s = fly(createFlightState(START, 0), tracking(1, 0), 6);
    // At most about half a circle in 6 s, so a short look does not spin the plane round.
    expect(s.heading).toBeLessThan(180);
    const half = fly(createFlightState(START, 0), tracking(0.5, 0), 6);
    expect(half.heading).toBeLessThan(40);
  });

  it("levels out with no residual turn when the input returns to the centre", () => {
    const turning = fly(createFlightState(START, 0), tracking(1, -1), 4);
    expect(turning.yawRate).toBeGreaterThan(20);
    const centred = fly(turning, tracking(0, 0), 4);
    expect(centred.yawRate).toBe(0);
    expect(centred.pitchRate).toBe(0);
    expect(centred.roll).toBe(0);
    const later = fly(centred, tracking(0, 0), 2);
    expect(later.heading).toBe(centred.heading);
  });

  it("uses the same mapping for mouse and gaze at any screen size", () => {
    // Gaze Core reports both mouse and gaze as 0..1 of the viewport, so the pixel size drops out.
    const small = gazeToOffset({ x: 960 / 1280, y: 200 / 800 });
    const large = gazeToOffset({ x: 2880 / 3840, y: 540 / 2160 });
    expect(small.offsetX).toBeCloseTo(large.offsetX, 9);
    expect(small.offsetY).toBeCloseTo(large.offsetY, 9);
  });
});

describe("rate limiting", () => {
  it("caps the change in turn rate per step at maxTurnAccel * dt", () => {
    for (const dt of [1 / 30, 1 / 60, 1 / 144]) {
      const next = stepFlight(createFlightState(START, 0), tracking(1, -1), dt);
      expect(Math.abs(next.yawRate)).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxTurnAccel * dt + 1e-9);
      expect(Math.abs(next.pitchRate)).toBeLessThanOrEqual(DEFAULT_FLIGHT_CONFIG.maxClimbAccel * dt + 1e-9);
    }
  });

  it("takes at least maxTurnRate / maxTurnAccel seconds to reach the full turn rate", () => {
    const minSeconds = DEFAULT_FLIGHT_CONFIG.maxTurnRate / DEFAULT_FLIGHT_CONFIG.maxTurnAccel;
    const early = fly(createFlightState(START, 0), tracking(1, 0), minSeconds * 0.8);
    expect(early.yawRate).toBeLessThan(DEFAULT_FLIGHT_CONFIG.maxTurnRate * 0.8 + 1e-6);
  });

  it("gives about the same flight at 30, 60 and 144 frames per second", () => {
    const start = createFlightState(START, 0);
    const headings = [1 / 30, 1 / 60, 1 / 144].map((dt) => fly(start, tracking(0.7, -0.4), 3, dt).heading);
    const [a = 0, b = 0, c = 0] = headings;
    expect(Math.abs(angleDelta(a, b))).toBeLessThan(2);
    expect(Math.abs(angleDelta(b, c))).toBeLessThan(2);
  });

  it("does not react to small gaze jitter around the centre", () => {
    let s = createFlightState(START, 0);
    for (let i = 0; i < 300; i++) s = stepFlight(s, tracking(i % 2 === 0 ? 0.07 : -0.07, i % 3 === 0 ? 0.06 : -0.06), DT);
    expect(s.yawRate).toBe(0);
    expect(s.heading).toBe(0);
  });

  it("bank follows the turn rate with a lag", () => {
    const first = stepFlight(createFlightState(START, 0), tracking(1, 0), DT);
    const target = (first.yawRate / DEFAULT_FLIGHT_CONFIG.maxTurnRate) * DEFAULT_FLIGHT_CONFIG.maxBank;
    expect(first.roll).toBeGreaterThan(0);
    expect(first.roll).toBeLessThan(target);
  });

  it("approach() is capped and frame-rate independent", () => {
    expect(approach(0, 10, 0.1, 0.0001, 5)).toBeCloseTo(0.5, 6);
    expect(approach(0, 10, 0.1, 0)).toBe(10);
  });
});

describe("tracking restored", () => {
  it("eases steering back in instead of snapping", () => {
    const lost = fly(createFlightState(START, 0), { offsetX: 1, offsetY: 0, tracking: false }, 1);
    expect(lost.authority).toBe(0);
    const firstFrame = stepFlight(lost, tracking(1, 0), DT);
    expect(firstFrame.authority).toBeGreaterThan(0);
    expect(firstFrame.authority).toBeLessThan(0.2);
    expect(firstFrame.yawRate).toBeLessThan(1);
    const later = fly(firstFrame, tracking(1, 0), DEFAULT_FLIGHT_CONFIG.restoreTime);
    expect(later.authority).toBeGreaterThan(0.9);
  });
});