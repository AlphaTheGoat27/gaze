import { EYE_LANDMARKS } from "../../src/blink/blink-detector";
import { FACE_MESH } from "../../src/head/head-pose";

export interface FaceSpec {
  cx?: number;
  cy?: number;
  /** eye-corner distance in px */
  eye?: number;
  /** sin(yaw): nose offset from the face centre in half face widths */
  yawSin?: number;
  /** nose position between eyes (0) and chin (1) */
  noseRatio?: number;
  roll?: number;
  /** eye aspect ratio of both eyes, default 0.3 (open). 0.05 is closed. */
  ear?: number;
}

/**
 * A 468-point mesh with only the landmarks the pose and the eye aspect ratio read. Face width is
 * twice the eye distance. Each eye's inner corner sits 30% of the half eye distance from the centre.
 */
export function mesh({ cx = 320, cy = 200, eye = 64, yawSin = 0, noseRatio = 0.5, roll = 0, ear = 0.3 }: FaceSpec = {}): number[][] {
  const pts: number[][] = Array.from({ length: 468 }, () => [0, 0, 0]);
  const half = eye / 2;
  // Offsets (u along the eye line, v perpendicular) rotated by roll around the face centre.
  const at = (u: number, v: number): number[] => [cx + Math.cos(roll) * u - Math.sin(roll) * v, cy + Math.sin(roll) * u + Math.cos(roll) * v, 0];
  pts[FACE_MESH.rightEyeOuter] = at(-half, 0);
  pts[FACE_MESH.leftEyeOuter] = at(half, 0);
  pts[FACE_MESH.rightCheek] = [cx - eye, cy + eye / 2, 0];
  pts[FACE_MESH.leftCheek] = [cx + eye, cy + eye / 2, 0];
  pts[FACE_MESH.chin] = [cx, cy + 1.5 * eye, 0];
  pts[FACE_MESH.noseTip] = [cx + yawSin * eye, cy + noseRatio * 1.5 * eye, 0];

  const inner = half * 0.3;
  const width = half - inner;
  const lid = (ear * width) / 2;
  for (const [side, e] of [[-1, EYE_LANDMARKS.right] as const, [1, EYE_LANDMARKS.left] as const]) {
    const outerU = side * half;
    const innerU = side * inner;
    const u1 = outerU + (innerU - outerU) / 3;
    const u2 = outerU + ((innerU - outerU) * 2) / 3;
    pts[e.p1] = at(side === -1 ? outerU : innerU, 0);
    pts[e.p4] = at(side === -1 ? innerU : outerU, 0);
    pts[e.p2] = at(u1, -lid);
    pts[e.p6] = at(u1, lid);
    pts[e.p3] = at(u2, -lid);
    pts[e.p5] = at(u2, lid);
  }
  return pts;
}
