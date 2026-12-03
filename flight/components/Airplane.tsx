"use client";

import { useEffect, type MutableRefObject } from "react";
import type { FlightState } from "../game/types";
import { MODEL_HEADING_OFFSET_DEG } from "./palette";
import { useSceneViewer } from "./ViewerContext";

interface AirplaneProps {
  stateRef: MutableRefObject<FlightState>;
}

const CAMERA_BEHIND_METRES = 150;
const CAMERA_ABOVE_METRES = 30;
const MODEL_SCALE = 8;

/**
 * Adds the paper airplane model and the third-person chase camera (150 m behind, 30 m above, locked to heading).
 * Renders no DOM. The sim writes stateRef every frame; this reads it before each Cesium render.
 */
export function Airplane({ stateRef }: AirplaneProps) {
  const scene = useSceneViewer();

  useEffect(() => {
    if (!scene) return;
    const { cesium: Cesium, viewer } = scene;
    const position = new Cesium.Cartesian3();
    const orientation = new Cesium.Quaternion();
    const hpr = new Cesium.HeadingPitchRoll();
    const rad = Cesium.Math.toRadians;
    const cameraPitch = -Math.atan2(CAMERA_ABOVE_METRES, CAMERA_BEHIND_METRES);
    const cameraRange = Math.hypot(CAMERA_BEHIND_METRES, CAMERA_ABOVE_METRES);

    const update = (): void => {
      const s = stateRef.current;
      Cesium.Cartesian3.fromDegrees(s.longitude, s.latitude, s.altitude, undefined, position);
      // Cesium's local frame has heading 0 facing east, so compass heading (0 = north) is shifted by 90 degrees.
      hpr.heading = rad(s.heading - 90 + MODEL_HEADING_OFFSET_DEG);
      hpr.pitch = rad(s.pitch);
      hpr.roll = rad(s.roll);
      Cesium.Transforms.headingPitchRollQuaternion(position, hpr, undefined, undefined, orientation);
      viewer.camera.lookAt(
        position,
        new Cesium.HeadingPitchRange(rad(s.heading), cameraPitch + rad(s.pitch) * 0.5, cameraRange),
      );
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

    update();
    const removePreRender = viewer.scene.preRender.addEventListener(update);
    return () => {
      removePreRender();
      if (!viewer.isDestroyed()) {
        viewer.entities.remove(entity);
        viewer.camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      }
    };
  }, [scene, stateRef]);

  return null;
}