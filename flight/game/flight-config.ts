import type { GazeProcessorConfig } from "@gaze/core";

/**
 * Every FLIGHT feel setting in one place. Change a number here and reload.
 * Angles are degrees, times are seconds, distances are metres.
 */
export interface FlightConfig {
  /** Gaze within this fraction of full deflection does nothing. Bigger = less drift, but a larger look is needed to start a turn. */
  deadZone: number;
  /**
   * Shape of the response past the dead zone. 0 = straight line. 1 = smooth S-curve (smoothstep): small looks
   * give very gentle corrections and the turn builds up with no sudden step at the dead-zone edge.
   */
  responseCurve: number;
  /** Gaze distance from screen centre (as a fraction of the screen) that counts as full deflection. */
  gazeRange: number;

  /** Fastest turn, deg/s. */
  maxTurnRate: number;
  /** Fastest climb or descent (nose pitch change), deg/s. */
  maxClimbRate: number;
  /** How quickly the turn rate follows your eyes, s. Larger = heavier, smoother plane. 0.3 to 0.6 feels good. */
  turnResponseTime: number;
  /** Same for climbing and descending, s. */
  climbResponseTime: number;
  /** Most the turn rate can change per second, deg/s^2. Stops sudden yanks. */
  maxTurnAccel: number;
  /** Most the climb rate can change per second, deg/s^2. */
  maxClimbAccel: number;
  /** Nose is kept within +/- this many degrees. */
  maxPitch: number;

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
  responseCurve: 1,
  gazeRange: 0.4,

  maxTurnRate: 45,
  maxClimbRate: 30,
  turnResponseTime: 0.45,
  climbResponseTime: 0.5,
  maxTurnAccel: 90,
  maxClimbAccel: 60,
  maxPitch: 30,

  maxBank: 35,
  bankResponseTime: 0.3,

  restoreTime: 0.6,
  levelOffTime: 1.2,

  speed: 250,
  minAltitude: 30,
  maxAltitude: 20000,
};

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