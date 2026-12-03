import { DEFAULT_CHASE_CAMERA, type ChaseCameraConfig } from "./flight-config";
import { angleDelta, approachFactor, normalizeHeading } from "./flightController";
import type { FlightState } from "./types";

/** Camera orientation around the plane. Degrees, metres. */
export interface ChaseCameraState {
  heading: number;
  pitch: number;
  range: number;
}

function basePitch(config: ChaseCameraConfig): number {
  return -(Math.atan2(config.above, config.behind) * 180) / Math.PI;
}

/** Camera straight behind the plane, no lag. Used on start and after a reposition. */
export function snapChaseCamera(plane: FlightState, config: ChaseCameraConfig = DEFAULT_CHASE_CAMERA): ChaseCameraState {
  return {
    heading: normalizeHeading(plane.heading),
    pitch: basePitch(config) + plane.pitch * config.pitchFollow,
    range: Math.hypot(config.behind, config.above),
  };
}

/**
 * Moves the camera part of the way toward its spot behind the plane. The heading takes the short way round.
 * The camera always looks at the plane, so its position follows from this orientation and range.
 */
export function followChaseCamera(
  camera: ChaseCameraState,
  plane: FlightState,
  dt: number,
  config: ChaseCameraConfig = DEFAULT_CHASE_CAMERA,
): ChaseCameraState {
  if (dt <= 0) return camera;
  const target = snapChaseCamera(plane, config);
  return {
    heading: normalizeHeading(camera.heading + angleDelta(camera.heading, target.heading) * approachFactor(dt, config.headingLag)),
    pitch: camera.pitch + (target.pitch - camera.pitch) * approachFactor(dt, config.pitchLag),
    range: target.range,
  };
}