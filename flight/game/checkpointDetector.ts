import type { Checkpoint, GeoPosition } from "./types";

const EARTH_RADIUS = 6_371_000;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/** Straight-line (chord) distance in metres between two positions, including altitude. */
export function distanceMetres(a: GeoPosition, b: GeoPosition): number {
  const toXyz = (p: GeoPosition): [number, number, number] => {
    const r = EARTH_RADIUS + p.altitude;
    const lat = toRad(p.latitude);
    const lon = toRad(p.longitude);
    return [r * Math.cos(lat) * Math.cos(lon), r * Math.cos(lat) * Math.sin(lon), r * Math.sin(lat)];
  };
  const [ax, ay, az] = toXyz(a);
  const [bx, by, bz] = toXyz(b);
  return Math.hypot(ax - bx, ay - by, az - bz);
}

export function isInsideCheckpoint(plane: GeoPosition, checkpoint: Checkpoint): boolean {
  return distanceMetres(plane, checkpoint) <= checkpoint.radius;
}

/**
 * Returns the ids of checkpoints the plane is inside that are not collected yet.
 * Each checkpoint can be returned once: pass the ids already collected.
 */
export function detectCheckpoints(
  plane: GeoPosition,
  checkpoints: readonly Checkpoint[],
  collected: ReadonlySet<string>,
): string[] {
  return checkpoints.filter((c) => !collected.has(c.id) && isInsideCheckpoint(plane, c)).map((c) => c.id);
}
