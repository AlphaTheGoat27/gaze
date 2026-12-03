import type { GazeProcessorConfig } from "@gaze/core";

/**
 * Every FLIGHT feel setting in one place. Change a number here and reload.
 * Angles are degrees, times are seconds, distances are metres.
 */
export interface FlightConfig {
  /** Steering within this fraction of full deflection does nothing. Bigger = less drift, but a larger look is needed to start a turn. */
  deadZone: number;
  /**
   * Expo, 0..1: how much of the response past the dead zone is cubic. 0 = straight line. 0.8 = small offsets
   * give fine, slow corrections and only large offsets give fast turns (like "expo" on an RC transmitter).
   */
  expo: number;
  /**
   * Distance from screen centre that counts as full deflection, as a fraction of the screen width (x) or height (y).
   * The same for gaze and mouse, because Gaze Core reports both as 0..1 of the viewport, so it does not depend on screen size.
   */
  gazeRange: number;

  /** Fastest turn at full deflection, deg/s. 30 deg/s = a full circle in 12 s. */
  maxTurnRate: number;
  /** Fastest change of nose angle at full deflection, deg/s. */
  maxClimbRate: number;
  /** How quickly the turn rate follows your input, s. Larger = heavier, calmer plane. */
  turnResponseTime: number;
  /** Same for climbing and descending, s. */
  climbResponseTime: number;
  /** When the input moves back toward the centre, turn and climb rates fall off with this shorter time, s, so the plane levels out promptly. */
  releaseResponseTime: number;
  /** Most the turn rate can change per second, deg/s^2. Stops sudden yanks. */
  maxTurnAccel: number;
  /** Most the climb rate can change per second, deg/s^2. */
  maxClimbAccel: number;
  /** Nose is kept within +/- this many degrees. */
  maxPitch: number;
  /** Rates smaller than this snap to exactly 0 once the input is centred, so no slow residual turn is left, deg/s. */
  settleRate: number;

  /** Bank angle at the fastest turn, degrees. */
  maxBank: number;
  /** How quickly the wings follow the turn, s. */
  bankResponseTime: number;

  /** After tracking returns, steering fades back in over about this long, s. */
  restoreTime: number;
  /** While tracking is lost, how quickly the nose levels out, s. */
  levelOffTime: number;

  /** Constant forward speed, m/s. */
  speed: number;
  minAltitude: number;
  maxAltitude: number;
}

export const DEFAULT_FLIGHT_CONFIG: FlightConfig = {
  deadZone: 0.08,
  expo: 0.8,
  gazeRange: 0.4,

  maxTurnRate: 30,
  maxClimbRate: 12,
  turnResponseTime: 0.6,
  climbResponseTime: 0.7,
  releaseResponseTime: 0.4,
  maxTurnAccel: 40,
  maxClimbAccel: 20,
  maxPitch: 20,
  settleRate: 0.2,

  maxBank: 30,
  bankResponseTime: 0.5,

  restoreTime: 0.6,
  levelOffTime: 1.2,

  speed: 250,
  minAltitude: 30,
  maxAltitude: 20000,
};

/** "Turn sensitivity" slider in the start screen: 0 = gentle, 100 = sharp. Saved in localStorage. */
export const TURN_SENSITIVITY = {
  /** Slider position used until the player changes it. */
  defaultValue: 50,
  /** Multiplier on maxTurnRate and maxClimbRate at slider 0 (gentle) and 100 (sharp). 50 = 1x = the values above. */
  minScale: 0.5,
  maxScale: 1.5,
  storageKey: "flight:turn-sensitivity",
} as const;

/** Slider position (0..100) to a rate multiplier. Linear on each side of the midpoint, so 50 is exactly 1. */
export function sensitivityScale(position: number): number {
  const p = Math.min(100, Math.max(0, Number.isFinite(position) ? position : TURN_SENSITIVITY.defaultValue));
  if (p <= 50) return TURN_SENSITIVITY.minScale + ((1 - TURN_SENSITIVITY.minScale) * p) / 50;
  return 1 + ((TURN_SENSITIVITY.maxScale - 1) * (p - 50)) / 50;
}

/** Flight config for a sensitivity slider position: scales the turn and climb rates and their acceleration caps. */
export function configForSensitivity(position: number, base: FlightConfig = DEFAULT_FLIGHT_CONFIG): FlightConfig {
  const k = sensitivityScale(position);
  return {
    ...base,
    maxTurnRate: base.maxTurnRate * k,
    maxClimbRate: base.maxClimbRate * k,
    maxTurnAccel: base.maxTurnAccel * k,
    maxClimbAccel: base.maxClimbAccel * k,
  };
}
/** Chase camera. It sits behind and above the plane and follows its heading and pitch with a lag. */
export interface ChaseCameraConfig {
  behind: number;
  above: number;
  /** How quickly the camera swings round after the plane turns, s. Larger = calmer camera. */
  headingLag: number;
  /** How quickly the camera follows the nose up and down, s. */
  pitchLag: number;
  /** Share of the plane's pitch the camera copies (0 = stays level, 1 = fully). */
  pitchFollow: number;
}

export const DEFAULT_CHASE_CAMERA: ChaseCameraConfig = {
  behind: 150,
  above: 30,
  headingLag: 0.5,
  pitchLag: 0.6,
  pitchFollow: 0.5,
};

/**
 * FLIGHT's starting point for Gaze Core's own smoothing (One Euro filter). Steering wants a steadier
 * gaze than clicking does, so FLIGHT starts a little steadier than the core default (minCutoff 0.4, beta 1.5).
 * The user's choices in the tuning panel (Steadiness, Catch-up speed) replace these and are saved.
 * Smoothing itself stays in @gaze/core; the app only passes settings.
 */
export const FLIGHT_GAZE_CONFIG: Partial<GazeProcessorConfig> = {
  minCutoff: 0.3,
  beta: 1.0,
};