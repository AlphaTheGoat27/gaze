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
}

/** A 468-point mesh with only the landmarks the pose reads. Face width is twice the eye distance. */
export function mesh({ cx = 320, cy = 200, eye = 64, yawSin = 0, noseRatio = 0.5, roll = 0 }: FaceSpec = {}): number[][] {
  const pts: number[][] = Array.from({ length: 468 }, () => [0, 0, 0]);
  const half = eye / 2;
  pts[FACE_MESH.rightEyeOuter] = [cx - Math.cos(roll) * half, cy - Math.sin(roll) * half, 0];
  pts[FACE_MESH.leftEyeOuter] = [cx + Math.cos(roll) * half, cy + Math.sin(roll) * half, 0];
  pts[FACE_MESH.rightCheek] = [cx - eye, cy + eye / 2, 0];
  pts[FACE_MESH.leftCheek] = [cx + eye, cy + eye / 2, 0];
  pts[FACE_MESH.chin] = [cx, cy + 1.5 * eye, 0];
  pts[FACE_MESH.noseTip] = [cx + yawSin * eye, cy + noseRatio * 1.5 * eye, 0];
  return pts;
}
