import { DEFAULT_FLIGHT_CONFIG, type FlightConfig } from "./flight-config";
import type { FlightInput, FlightState, GeoPosition } from "./types";

export { DEFAULT_FLIGHT_CONFIG, type FlightConfig } from "./flight-config";

/** Neutral point of calibrated gaze, in normalized screen coordinates. */
export const NEUTRAL_GAZE = { x: 0.5, y: 0.5 } as const;

/** Longest time step the sim integrates at once. A stalled tab must not teleport the plane. */
export const MAX_STEP_SECONDS = 0.1;

const EARTH_RADIUS = 6_371_000;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Zero inside the dead zone, then linear from 0 at the edge of the zone to +/-1 at full deflection. */
export function applyDeadZone(value: number, deadZone: number): number {
  const v = clamp(value, -1, 1);
  const magnitude = Math.abs(v);
  if (magnitude <= deadZone) return 0;
  return Math.sign(v) * ((magnitude - deadZone) / (1 - deadZone));
}

/**
 * Expo curve on a dead-zoned value (-1..1): (1 - expo) * t + expo * t^3. expo 0 is linear. Higher expo gives
 * finer control near the centre (slope 1 - expo) while full deflection still reaches 1.
 */
export function shapeResponse(value: number, expo: number): number {
  const t = clamp(Math.abs(value), 0, 1);
  const k = clamp(expo, 0, 1);
  return Math.sign(value) * ((1 - k) * t + k * t * t * t);
}

/** Dead zone and then the expo curve: steering offset (-1..1) to a control fraction (-1..1). */
export function controlFromOffset(offset: number, config: Pick<FlightConfig, "deadZone" | "expo"> = DEFAULT_FLIGHT_CONFIG): number {
  return shapeResponse(applyDeadZone(offset, config.deadZone), config.expo);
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

/** Smallest signed angle from `from` to `to`, -180..180. */
export function angleDelta(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/** Share of the remaining gap to close this step for an exponential approach with time constant `tau`. Frame-rate independent. */
export function approachFactor(dt: number, tau: number): number {
  if (tau <= 0) return 1;
  return 1 - Math.exp(-dt / tau);
}

/** Exponential approach toward `target`, with the change per step capped at `maxRate * dt`. */
export function approach(current: number, target: number, dt: number, tau: number, maxRate = Infinity): number {
  const step = (target - current) * approachFactor(dt, tau);
  const cap = maxRate * dt;
  return current + clamp(step, -cap, cap);
}

/** Snaps a rate to its target once it is within `epsilon`, so an exponential approach ends instead of creeping forever. */
export function settle(value: number, target: number, epsilon: number): number {
  // "+ 0" turns -0 into 0, so a centred plane reports exactly 0.
  return (Math.abs(value - target) < epsilon ? target : value) + 0;
}

/** Shorter time constant while a rate is easing back toward zero (input released toward the centre). */
function responseTime(current: number, target: number, engage: number, config: Pick<FlightConfig, "releaseResponseTime">): number {
  // Same direction (or zero) but smaller: the player is easing off. A reversal uses the normal time.
  const releasing = Math.abs(target) < Math.abs(current) && target * current >= 0;
  return releasing ? Math.min(engage, config.releaseResponseTime) : engage;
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
    authority: 1,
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
 * One simulation step with real `dt` seconds. Pure: returns a new state.
 * - Gaze offsets pass a dead zone and an S-curve, then set a target turn and climb rate.
 * - The actual rates follow the targets with inertia (time constant) and an angular-acceleration cap.
 * - Bank follows the turn rate with its own lag.
 * - Without tracking, steering authority drops to zero: the heading holds and the nose levels out.
 *   When tracking returns, authority fades back in over `restoreTime`, so nothing snaps.
 */
export function stepFlight(
  state: FlightState,
  input: FlightInput,
  dt: number,
  config: FlightConfig = DEFAULT_FLIGHT_CONFIG,
): FlightState {
  if (dt <= 0) return state;
  const step = Math.min(dt, MAX_STEP_SECONDS);

  const authority = input.tracking ? approach(state.authority, 1, step, config.restoreTime / 3) : 0;

  const targetYawRate = controlFromOffset(input.offsetX, config) * config.maxTurnRate * authority;
  // Screen y grows downward, so looking above neutral (negative offset) climbs.
  let targetPitchRate = -controlFromOffset(input.offsetY, config) * config.maxClimbRate * authority;
  if (!input.tracking) {
    // Fly level: bring the nose back to zero, gently.
    targetPitchRate = clamp(-state.pitch / config.levelOffTime, -config.maxClimbRate / 2, config.maxClimbRate / 2);
  }

  const yawRate = settle(
    clamp(approach(state.yawRate, targetYawRate, step, responseTime(state.yawRate, targetYawRate, config.turnResponseTime, config), config.maxTurnAccel), -config.maxTurnRate, config.maxTurnRate),
    targetYawRate,
    config.settleRate,
  );
  let pitchRate = settle(
    clamp(approach(state.pitchRate, targetPitchRate, step, responseTime(state.pitchRate, targetPitchRate, config.climbResponseTime, config), config.maxClimbAccel), -config.maxClimbRate, config.maxClimbRate),
    targetPitchRate,
    config.settleRate,
  );

  const heading = normalizeHeading(state.heading + yawRate * step);
  const rawPitch = state.pitch + pitchRate * step;
  const pitch = clamp(rawPitch, -config.maxPitch, config.maxPitch);
  // At the pitch limit the rate must not keep building.
  if (pitch !== rawPitch) pitchRate = 0;

  const targetRoll = (yawRate / config.maxTurnRate) * config.maxBank;
  const roll = settle(clamp(approach(state.roll, targetRoll, step, config.bankResponseTime), -config.maxBank, config.maxBank), targetRoll, config.settleRate);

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
    pitchRate,
    authority,
  };
}