import { advancePosition, normalizeHeading } from "./flightController";
import type { Checkpoint, FlightRoute, GeoPosition } from "./types";

export const GENERATED_LEG_METRES = 6000;
const TURNS = [0, 18, -22, 25, -18, 12];
const ALTITUDE_WAVE = [0, 120, 40, -60, 80, 0];

export interface GenerateRouteOptions {
  /** Terrain height at the drop point in metres. 0 when unknown. */
  groundHeight?: number;
  /** Starting compass heading in degrees. */
  heading?: number;
  /** Detection radius for each checkpoint, metres. */
  radius?: number;
}

/** Builds a gentle six-checkpoint route that starts at a drop location. Deterministic for the same input. */
export function generateRoute(center: { longitude: number; latitude: number }, options: GenerateRouteOptions = {}): FlightRoute {
  const { groundHeight = 0, heading = 90, radius = 600 } = options;
  const cruise = Math.max(0, groundHeight) + 700;
  const startPosition: GeoPosition = { longitude: center.longitude, latitude: center.latitude, altitude: cruise };

  const checkpoints: Checkpoint[] = [];
  let position = startPosition;
  let course = normalizeHeading(heading);
  TURNS.forEach((turn, index) => {
    course = normalizeHeading(course + turn);
    const next = advancePosition(position, course, 0, GENERATED_LEG_METRES);
    position = { ...next, altitude: cruise };
    checkpoints.push({
      id: `drop-${index + 1}`,
      longitude: position.longitude,
      latitude: position.latitude,
      altitude: cruise + (ALTITUDE_WAVE[index] ?? 0),
      radius,
    });
  });

  const legSeconds = GENERATED_LEG_METRES / 250;
  const lat = center.latitude.toFixed(2);
  const lon = center.longitude.toFixed(2);
  return {
    id: `drop-${lat}-${lon}`,
    name: `Drop at ${lat}, ${lon}`,
    description: "A route generated around the location you picked on the minimap.",
    startPosition,
    startHeading: normalizeHeading(heading),
    timeLimitSeconds: Math.round(legSeconds * checkpoints.length * 1.8),
    checkpoints,
  };
}

/** Compass heading in degrees from one position to another (flat approximation). */
export function bearingTo(from: GeoPosition, to: GeoPosition): number {
  const dLon = (to.longitude - from.longitude) * Math.cos((from.latitude * Math.PI) / 180);
  const dLat = to.latitude - from.latitude;
  return normalizeHeading((Math.atan2(dLon, dLat) * 180) / Math.PI);
}
