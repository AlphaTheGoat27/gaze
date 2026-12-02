import { describe, expect, it } from "vitest";
import { blendPose, estimateHeadPose, FACE_MESH, meanPose, poseDelta, type HeadPose } from "../src/head/head-pose";
import { mesh } from "./helpers/face-mesh";

const FRAME = { width: 640, height: 480 };

describe("estimateHeadPose", () => {
  it("reads position and scale of a frontal face as fractions of the frame", () => {
    const pose = estimateHeadPose(mesh(), FRAME);
    expect(pose).not.toBeNull();
    expect(pose?.x).toBeCloseTo(0.5);
    expect(pose?.y).toBeCloseTo(200 / 480);
    expect(pose?.scale).toBeCloseTo(0.1);
    expect(pose?.yaw).toBeCloseTo(0);
    expect(pose?.pitch).toBeCloseTo(0);
    expect(pose?.roll).toBeCloseTo(0);
  });

  it("reports yaw when the nose moves toward one cheek", () => {
    expect(estimateHeadPose(mesh({ yawSin: 0.5 }), FRAME)?.yaw).toBeCloseTo(Math.asin(0.5));
    expect(estimateHeadPose(mesh({ yawSin: -0.5 }), FRAME)?.yaw).toBeCloseTo(-Math.asin(0.5));
  });

  it("reports pitch when the nose moves between the eyes and the chin", () => {
    expect(estimateHeadPose(mesh({ noseRatio: 0.9 }), FRAME)?.pitch).toBeCloseTo(Math.asin(0.8));
    expect(estimateHeadPose(mesh({ noseRatio: 0.1 }), FRAME)?.pitch).toBeLessThan(0);
  });

  it("reports roll from the tilt of the eye line", () => {
    expect(estimateHeadPose(mesh({ roll: 0.2 }), FRAME)?.roll).toBeCloseTo(0.2);
  });

  it("grows scale as the face gets closer and moves x/y with the face", () => {
    const near = estimateHeadPose(mesh({ eye: 128, cx: 400, cy: 240 }), FRAME);
    expect(near?.scale).toBeCloseTo(0.2);
    expect(near?.x).toBeCloseTo(400 / 640);
    expect(near?.y).toBeCloseTo(0.5);
  });

  it("clamps an extreme nose offset instead of returning NaN", () => {
    expect(estimateHeadPose(mesh({ yawSin: 3 }), FRAME)?.yaw).toBeCloseTo(Math.PI / 2);
  });

  it("returns null for missing, short, non-finite or degenerate landmarks and bad frames", () => {
    expect(estimateHeadPose(null, FRAME)).toBeNull();
    expect(estimateHeadPose(undefined, FRAME)).toBeNull();
    expect(estimateHeadPose(mesh().slice(0, 100), FRAME)).toBeNull();
    expect(estimateHeadPose(mesh(), { width: 0, height: 480 })).toBeNull();
    const nan = mesh();
    nan[FACE_MESH.noseTip] = [Number.NaN, 0, 0];
    expect(estimateHeadPose(nan, FRAME)).toBeNull();
    const sparse = mesh() as Array<number[] | undefined>;
    sparse[FACE_MESH.chin] = undefined;
    expect(estimateHeadPose(sparse as number[][], FRAME)).toBeNull();
    const short = mesh();
    short[FACE_MESH.chin] = [];
    expect(estimateHeadPose(short, FRAME)).toBeNull();
    const flat = mesh({ eye: 0 });
    expect(estimateHeadPose(flat, FRAME)).toBeNull();
  });
});

const REF: HeadPose = { x: 0.5, y: 0.4, scale: 0.1, yaw: 0, pitch: 0, roll: 0 };

describe("poseDelta", () => {
  it("expresses translation in reference inter-eye distances", () => {
    const d = poseDelta({ ...REF, x: 0.55, y: 0.34 }, REF);
    expect(d.dx).toBeCloseTo(0.5);
    expect(d.dy).toBeCloseTo(-0.6);
  });

  it("uses the log of the scale ratio and plain angle differences", () => {
    const d = poseDelta({ ...REF, scale: 0.2, yaw: 0.1, pitch: -0.2, roll: 0.05 }, REF);
    expect(d.dScale).toBeCloseTo(Math.log(2));
    expect(d.dYaw).toBeCloseTo(0.1);
    expect(d.dPitch).toBeCloseTo(-0.2);
    expect(d.dRoll).toBeCloseTo(0.05);
  });

  it("falls back to zero scale change when a scale is not positive", () => {
    const d = poseDelta({ ...REF, scale: 0.1, x: 0.6 }, { ...REF, scale: 0 });
    expect(d.dScale).toBe(0);
    expect(d.dx).toBeCloseTo(0.1);
  });
});

describe("meanPose and blendPose", () => {
  it("averages poses and returns null for none", () => {
    expect(meanPose([])).toBeNull();
    const m = meanPose([REF, { ...REF, x: 0.7, yaw: 0.2 }]);
    expect(m?.x).toBeCloseTo(0.6);
    expect(m?.yaw).toBeCloseTo(0.1);
  });

  it("moves part of the way to the new pose", () => {
    const b = blendPose(REF, { ...REF, x: 0.7, roll: 0.4 }, 0.25);
    expect(b.x).toBeCloseTo(0.55);
    expect(b.roll).toBeCloseTo(0.1);
    expect(blendPose(REF, { ...REF, x: 0.7 }, 1).x).toBeCloseTo(0.7);
  });
});