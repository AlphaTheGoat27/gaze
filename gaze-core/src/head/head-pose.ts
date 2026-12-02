/**
 * Head pose from face landmarks. Pure math, no camera and no WebGazer.
 *
 * Landmarks are the 468-point MediaPipe FaceMesh layout in video-frame pixels, un-mirrored (the
 * subject's right side is on the image left). Only the six indices below are read.
 * Angles are approximations from 2D landmark ratios, not a calibrated 3D pose. Only their change
 * relative to a reference pose is ever used.
 */

/** Head pose for one frame. */
export interface HeadPose {
  /** Eye-midpoint x as a fraction of frame width (0 left, 1 right of the un-mirrored image). */
  x: number;
  /** Eye-midpoint y as a fraction of frame height (0 top). */
  y: number;
  /** Outer eye-corner distance as a fraction of frame width. Grows as the head moves closer. */
  scale: number;
  /** Radians, approximate. Positive when the nose moves toward the image right. */
  yaw: number;
  /** Radians, approximate. Positive when the nose moves toward the chin (head tipped down). */
  pitch: number;
  /** Radians. Positive when the head tilts so the image-right eye drops. */
  roll: number;
}

/** Pose change relative to a reference pose, in units the compensator can use directly. */
export interface HeadPoseDelta {
  /** Horizontal shift in inter-eye distances (positive = image right). */
  dx: number;
  /** Vertical shift in inter-eye distances (positive = down). */
  dy: number;
  /** ln(scale / referenceScale). Positive = closer to the camera. */
  dScale: number;
  dYaw: number;
  dPitch: number;
  dRoll: number;
}

export type FaceLandmarks = ReadonlyArray<ArrayLike<number>>;

export interface FrameSize {
  width: number;
  height: number;
}

/** MediaPipe FaceMesh indices. */
export const FACE_MESH = {
  noseTip: 1,
  chin: 152,
  rightEyeOuter: 33,
  leftEyeOuter: 263,
  rightCheek: 234,
  leftCheek: 454,
} as const;

const MIN_LANDMARKS = 455;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function pt(landmarks: FaceLandmarks, index: number): { x: number; y: number } | null {
  const p = landmarks[index];
  if (!p) return null;
  const x = p[0];
  const y = p[1];
  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/** Pose for one frame, or null when the landmarks are missing, non-finite or degenerate. */
export function estimateHeadPose(landmarks: FaceLandmarks | null | undefined, frame: FrameSize): HeadPose | null {
  if (!landmarks || landmarks.length < MIN_LANDMARKS || frame.width <= 0 || frame.height <= 0) return null;
  const re = pt(landmarks, FACE_MESH.rightEyeOuter);
  const le = pt(landmarks, FACE_MESH.leftEyeOuter);
  const nose = pt(landmarks, FACE_MESH.noseTip);
  const chin = pt(landmarks, FACE_MESH.chin);
  const rc = pt(landmarks, FACE_MESH.rightCheek);
  const lc = pt(landmarks, FACE_MESH.leftCheek);
  if (!re || !le || !nose || !chin || !rc || !lc) return null;

  const eyeDist = Math.hypot(le.x - re.x, le.y - re.y);
  const faceWidth = lc.x - rc.x;
  const mid = { x: (re.x + le.x) / 2, y: (re.y + le.y) / 2 };
  const eyeToChin = chin.y - mid.y;
  if (eyeDist <= 0 || faceWidth <= 0 || eyeToChin <= 0) return null;

  // Nose offset from the cheek midpoint, as a fraction of half the face width: about sin(yaw).
  const noseOffset = (nose.x - (rc.x + lc.x) / 2) / (faceWidth / 2);
  // Nose position between the eyes (0) and the chin (1). Neutral is about 0.5.
  const noseRatio = (nose.y - mid.y) / eyeToChin;

  return {
    x: mid.x / frame.width,
    y: mid.y / frame.height,
    scale: eyeDist / frame.width,
    yaw: Math.asin(clamp(noseOffset, -1, 1)),
    pitch: Math.asin(clamp((noseRatio - 0.5) * 2, -1, 1)),
    roll: Math.atan2(le.y - re.y, le.x - re.x),
  };
}

/** Change from `reference` to `pose`. Translation is expressed in reference inter-eye distances. */
export function poseDelta(pose: HeadPose, reference: HeadPose): HeadPoseDelta {
  const unit = reference.scale > 0 ? reference.scale : 1;
  return {
    dx: (pose.x - reference.x) / unit,
    dy: (pose.y - reference.y) / unit,
    dScale: reference.scale > 0 && pose.scale > 0 ? Math.log(pose.scale / reference.scale) : 0,
    dYaw: pose.yaw - reference.yaw,
    dPitch: pose.pitch - reference.pitch,
    dRoll: pose.roll - reference.roll,
  };
}

/** Mean of several poses, or null for an empty list. */
export function meanPose(poses: readonly HeadPose[]): HeadPose | null {
  const n = poses.length;
  if (n === 0) return null;
  const sum = poses.reduce(
    (a, p) => ({ x: a.x + p.x, y: a.y + p.y, scale: a.scale + p.scale, yaw: a.yaw + p.yaw, pitch: a.pitch + p.pitch, roll: a.roll + p.roll }),
    { x: 0, y: 0, scale: 0, yaw: 0, pitch: 0, roll: 0 },
  );
  return { x: sum.x / n, y: sum.y / n, scale: sum.scale / n, yaw: sum.yaw / n, pitch: sum.pitch / n, roll: sum.roll / n };
}

/** Move `previous` toward `next` by `alpha` (1 = no smoothing). */
export function blendPose(previous: HeadPose, next: HeadPose, alpha: number): HeadPose {
  const mix = (a: number, b: number): number => a + (b - a) * alpha;
  return {
    x: mix(previous.x, next.x),
    y: mix(previous.y, next.y),
    scale: mix(previous.scale, next.scale),
    yaw: mix(previous.yaw, next.yaw),
    pitch: mix(previous.pitch, next.pitch),
    roll: mix(previous.roll, next.roll),
  };
}
