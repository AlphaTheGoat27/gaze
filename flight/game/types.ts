export interface GeoPosition {
  longitude: number;
  latitude: number;
  /** Metres above the WGS84 ellipsoid. */
  altitude: number;
}

export interface Checkpoint extends GeoPosition {
  id: string;
  /** Detection sphere radius in metres. */
  radius: number;
}

export interface FlightRoute {
  id: string;
  name: string;
  description: string;
  startPosition: GeoPosition;
  /** Compass heading in degrees (0 = north, clockwise) the plane faces at the start. */
  startHeading: number;
  /** Seconds allowed before the time bonus reaches zero. */
  timeLimitSeconds: number;
  checkpoints: Checkpoint[];
}

/** Plane state. Angles in degrees, speed in m/s. */
export interface FlightState extends GeoPosition {
  /** Compass heading: 0 = north, 90 = east. Always in [0, 360). */
  heading: number;
  /** Positive = nose up. */
  pitch: number;
  /** Positive = right wing down. Purely visual, follows the yaw rate. */
  roll: number;
  speed: number;
  /** Current smoothed yaw rate in deg/s (positive = turning right). */
  yawRate: number;
  /** Current smoothed pitch rate in deg/s (positive = climbing). */
  pitchRate: number;
  /** Steering authority 0..1. Drops to 0 on tracking loss and fades back in after it returns. */
  authority: number;
}

/** Steering input. Offsets are from the calibrated neutral point, normalized to -1..1. */
export interface FlightInput {
  /** Negative = looking left of neutral. */
  offsetX: number;
  /** Negative = looking above neutral (screen y grows downward). */
  offsetY: number;
  /** False after gaze:lost until gaze:restored. The plane then holds heading and levels out. */
  tracking: boolean;
}
