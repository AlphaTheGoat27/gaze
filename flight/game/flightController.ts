import type { FlightInput, FlightState, GeoPosition } from "./types";

export interface FlightConfig {
  /** Fraction of full deflection ignored around the neutral point. */
  deadZone: number;
  /** Maximum turn rate, deg/s. */
  maxTurnRate: number;
  /** Maximum climb or descent rate (pitch rate), deg/s. */
  maxClimbRate: number;
  /** Pitch is kept within +/- this many degrees. */
  maxPitch: number;
  /** Maximum bank angle shown at full turn rate, degrees. */
  maxBank: number;
  /** Constant forward speed, m/s. */
  speed: number;
  /** Time constant of the rate smoothing, seconds. Larger is slower to respond. */
  responseTime: number;
  /** Altitude limits, metres. */
  minAltitude: number;
  maxAltitude: number;
  /** Gaze distance from the neutral point (in screen fractions) that counts as full deflection. */
  gazeRange: number;
}

export const DEFAULT_FLIGHT_CONFIG: FlightConfig = {
  deadZone: 0.05,
  maxTurnRate: 45,
  maxClimbRate: 30,
  maxPitch: 30,
  maxBank: 35,
  speed: 250,
  responseTime: 0.25,
  minAltitude: 30,
  maxAltitude: 20000,
  gazeRange: 0.4,
};

/** Neutral point of calibrated gaze, in normalized screen coordinates. */
export const NEUTRAL_GAZE = { x: 0.5, y: 0.5 } as const;

const EARTH_RADIUS = 6_371_000;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Zero inside the dead zone, then proportional from 0 at the edge of the zone to +/-1 at full deflection. */
export function applyDeadZone(value: number, deadZone: number): number {
  const v = clamp(value, -1, 1);
  const magnitude = Math.abs(v);
  if (magnitude <= deadZone) return 0;
  return Math.sign(v) * ((magnitude - deadZone) / (1 - deadZone));
}

/** Converts a normalized gaze point (0..1) into steering offsets (-1..1) from the neutral point. */
export function gazeToOffset(
  gaze: { x: number; y: number },
  config: Pick<FlightConfig, "gazeRange"> = DEFAULT_FLIGHT_CONFIG,
): { offsetX: number; offsetY: number } {
  return {
    offsetX: clamp((gaze.x - NEUTRAL_GAZE.x) / config.gazeRange, -1, 1),
    offsetY: clamp((gaze.y - NEUTRAL_GAZE.y) / config.gazeRange, -1, 1),
  };
}

export function normalizeHeading(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}

export function createFlightState(
  start: GeoPosition,
  heading: number,
  config: Pick<FlightConfig, "speed"> = DEFAULT_FLIGHT_CONFIG,
): FlightState {
  return {
    ...start,
    heading: normalizeHeading(heading),
    pitch: 0,
    roll: 0,
    speed: config.speed,
    yawRate: 0,
    pitchRate: 0,
  };
}

/** Moves a position along a heading and pitch for `distance` metres (flat-earth step, fine for one frame). */
export function advancePosition(position: GeoPosition, headingDeg: number, pitchDeg: number, distance: number): GeoPosition {
  const h = (headingDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;
  const horizontal = distance * Math.cos(p);
  const north = horizontal * Math.cos(h);
  const east = horizontal * Math.sin(h);
  const latRad = (position.latitude * Math.PI) / 180;
  const dLat = (north / EARTH_RADIUS) * (180 / Math.PI);
  const dLon = (east / (EARTH_RADIUS * Math.max(0.01, Math.cos(latRad)))) * (180 / Math.PI);
  return {
    latitude: clamp(position.latitude + dLat, -89.9, 89.9),
    longitude: ((position.longitude + dLon + 540) % 360) - 180,
    altitude: position.altitude + distance * Math.sin(p),
  };
}

/**
 * One simulation step. Pure: returns a new state.
 * - Gaze offsets map to target turn and climb rates (dead zone, proportional, clamped).
 * - The actual rates ease toward the targets, so the plane never jumps.
 * - Without tracking, the heading is held and the plane levels out until tracking returns.
 */
export function stepFlight(
  state: FlightState,
  input: FlightInput,
  dt: number,
  config: FlightConfig = DEFAULT_FLIGHT_CONFIG,
): FlightState {
  if (dt <= 0) return state;
  const step = Math.min(dt, 0.1);

  let targetYawRate = 0;
  let targetPitchRate = 0;
  if (input.tracking) {
    targetYawRate = applyDeadZone(input.offsetX, config.deadZone) * config.maxTurnRate;
    // Screen y grows downward, so looking above neutral (negative offset) climbs.
    targetPitchRate = -applyDeadZone(input.offsetY, config.deadZone) * config.maxClimbRate;
  } else {
    // Hold heading, fly level: bring the pitch back to zero at a gentle, bounded rate.
    targetPitchRate = clamp(-state.pitch * 2, -config.maxClimbRate / 2, config.maxClimbRate / 2);
  }

  const blend = 1 - Math.exp(-step / config.responseTime);
  const yawRate = state.yawRate + (targetYawRate - state.yawRate) * blend;
  const pitchRate = state.pitchRate + (targetPitchRate - state.pitchRate) * blend;

  const heading = normalizeHeading(state.heading + yawRate * step);
  const pitch = clamp(state.pitch + pitchRate * step, -config.maxPitch, config.maxPitch);
  // At the pitch limit the rate must not keep building.
  const limitedPitchRate = pitch !== state.pitch + pitchRate * step ? 0 : pitchRate;
  const roll = clamp((yawRate / config.maxTurnRate) * config.maxBank, -config.maxBank, config.maxBank);

  const moved = advancePosition(state, heading, pitch, config.speed * step);
  const altitude = clamp(moved.altitude, config.minAltitude, config.maxAltitude);

  return {
    longitude: moved.longitude,
    latitude: moved.latitude,
    altitude,
    heading,
    pitch,
    roll,
    speed: config.speed,
    yawRate,
    pitchRate: limitedPitchRate,
  };
}
