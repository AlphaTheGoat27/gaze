"use client";

import { useEffect, useRef } from "react";
import { bearingTo } from "../game/routeGenerator";
import type { Checkpoint as CheckpointData, FlightRoute } from "../game/types";
import { PALETTE } from "./palette";
import { useSceneViewer } from "./ViewerContext";

interface CheckpointRingsProps {
  route: FlightRoute;
  collected: ReadonlySet<string>;
}

const RING_SEGMENTS = 64;

/** A checkpoint ring needs its own heading so the ring faces the incoming plane. */
export function ringHeading(route: FlightRoute, checkpoint: CheckpointData): number {
  const index = route.checkpoints.findIndex((c) => c.id === checkpoint.id);
  const previous = index > 0 ? route.checkpoints[index - 1] : undefined;
  return bearingTo(previous ?? route.startPosition, checkpoint);
}

/**
 * Glowing rings as Cesium polyline entities, one per checkpoint. Collected rings disappear and the
 * next one in the route is highlighted. Renders no DOM.
 */
export function CheckpointRings({ route, collected }: CheckpointRingsProps) {
  const scene = useSceneViewer();
  const entitiesRef = useRef<Map<string, unknown>>(new Map());

  useEffect(() => {
    if (!scene) return;
    const { cesium: Cesium, viewer } = scene;
    const entities = new Map<string, ReturnType<typeof viewer.entities.add>>();
    for (const cp of route.checkpoints) {
      const center = Cesium.Cartesian3.fromDegrees(cp.longitude, cp.latitude, cp.altitude);
      const enu = Cesium.Transforms.eastNorthUpToFixedFrame(center);
      const h = Cesium.Math.toRadians(ringHeading(route, cp));
      const radius = cp.radius * 0.9;
      const positions = Array.from({ length: RING_SEGMENTS + 1 }, (_, i) => {
        const t = (2 * Math.PI * i) / RING_SEGMENTS;
        // East, north, up. The ring lies in the plane perpendicular to the direction of travel.
        const local = new Cesium.Cartesian3(radius * Math.cos(t) * Math.cos(h), -radius * Math.cos(t) * Math.sin(h), radius * Math.sin(t));
        return Cesium.Matrix4.multiplyByPoint(enu, local, new Cesium.Cartesian3());
      });
      entities.set(
        cp.id,
        viewer.entities.add({
          id: `checkpoint-${cp.id}`,
          polyline: {
            positions,
            width: 8,
            arcType: Cesium.ArcType.NONE,
            material: new Cesium.PolylineGlowMaterialProperty({ glowPower: 0.3, color: Cesium.Color.fromCssColorString(PALETTE.accent) }),
          },
        }),
      );
    }
    entitiesRef.current = entities;
    return () => {
      if (!viewer.isDestroyed()) entities.forEach((e) => viewer.entities.remove(e));
      entitiesRef.current = new Map();
    };
  }, [scene, route]);

  useEffect(() => {
    if (!scene) return;
    const { cesium: Cesium } = scene;
    const next = route.checkpoints.find((c) => !collected.has(c.id));
    route.checkpoints.forEach((cp) => {
      const entity = entitiesRef.current.get(cp.id) as { show: boolean; polyline?: { material: unknown } } | undefined;
      if (!entity?.polyline) return;
      entity.show = !collected.has(cp.id);
      const color = Cesium.Color.fromCssColorString(cp.id === next?.id ? PALETTE.success : PALETTE.accent);
      entity.polyline.material = new Cesium.PolylineGlowMaterialProperty({ glowPower: cp.id === next?.id ? 0.5 : 0.25, color });
    });
  }, [scene, route, collected]);

  return null;
}