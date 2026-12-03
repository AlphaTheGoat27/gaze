"use client";

import { useEffect, type MutableRefObject } from "react";
import { followChaseCamera, snapChaseCamera, type ChaseCameraState } from "../game/chaseCamera";
import type { FrameLoop } from "../game/frameLoop";
import type { FlightState } from "../game/types";
import { MODEL_HEADING_OFFSET_DEG } from "./palette";
import { useSceneViewer } from "./ViewerContext";

interface AirplaneProps {
  loop: FrameLoop;
  stateRef: MutableRefObject<FlightState>;
  /** Changes when the plane is placed somewhere new; the camera then snaps behind it instead of swinging. */
  resetKey: string;
}

const MODEL_SCALE = 8;

/**
 * Adds the paper airplane model and the chase camera. Renders no DOM.
 * In the "pose" phase of the frame loop (after the sim step) it copies the plane pose into the model and
 * moves the camera part of the way toward its spot behind the plane (see game/chaseCamera.ts).
 */
export function Airplane({ loop, stateRef, resetKey }: AirplaneProps) {
  const scene = useSceneViewer();

  useEffect(() => {
    if (!scene) return;
    const { cesium: Cesium, viewer } = scene;
    const position = new Cesium.Cartesian3();
    const orientation = new Cesium.Quaternion();
    const hpr = new Cesium.HeadingPitchRoll();
    const offset = new Cesium.HeadingPitchRange();
    const rad = Cesium.Math.toRadians;
    let camera: ChaseCameraState = snapChaseCamera(stateRef.current);

    const pose = (dt: number): void => {
      const s = stateRef.current;
      Cesium.Cartesian3.fromDegrees(s.longitude, s.latitude, s.altitude, undefined, position);
      // Cesium's local frame has heading 0 facing east, so compass heading (0 = north) is shifted by 90 degrees.
      hpr.heading = rad(s.heading - 90 + MODEL_HEADING_OFFSET_DEG);
      hpr.pitch = rad(s.pitch);
      hpr.roll = rad(s.roll);
      Cesium.Transforms.headingPitchRollQuaternion(position, hpr, undefined, undefined, orientation);

      camera = followChaseCamera(camera, s, dt);
      offset.heading = rad(camera.heading);
      offset.pitch = rad(camera.pitch);
      offset.range = camera.range;
      viewer.camera.lookAt(position, offset);
    };

    const entity = viewer.entities.add({
      id: "paper-airplane",
      position: new Cesium.CallbackPositionProperty(() => position, false),
      orientation: new Cesium.CallbackProperty(() => orientation, false) as unknown as InstanceType<
        typeof Cesium.ConstantProperty
      >,
      model: {
        uri: "/models/paper-airplane.glb",
        scale: MODEL_SCALE,
        minimumPixelSize: 40,
        shadows: Cesium.ShadowMode.ENABLED,
      },
    });

    pose(0);
    const remove = loop.add("pose", pose);
    return () => {
      remove();
      if (!viewer.isDestroyed()) {
        viewer.entities.remove(entity);
        viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      }
    };
  }, [scene, loop, stateRef, resetKey]);

  return null;
}