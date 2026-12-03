"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { formatCoordinates } from "../game/scoring";
import type { FlightRoute, FlightState } from "../game/types";
import { createBaseViewer, type CesiumModule } from "../hooks/useCesium";
import { PALETTE } from "./palette";
import type { CesiumViewerInstance } from "./ViewerContext";

interface MinimapProps {
  cesium: CesiumModule;
  token: string;
  route: FlightRoute;
  stateRef: MutableRefObject<FlightState>;
  collected: ReadonlySet<string>;
  /** Called after the player confirms a drop location. */
  onRelocate: (longitude: number, latitude: number) => void;
}

interface PendingDrop {
  longitude: number;
  latitude: number;
}

const CONFIRM_DELAY_MS = 1500;
const MIN_HEIGHT_METRES = 50_000;
const MAX_HEIGHT_METRES = 15_000_000;
const DEFAULT_HEIGHT_METRES = 400_000;

/**
 * Bottom-right map: 220 x 165 px, 360 x 270 px on hover. A second Cesium viewer looks straight down
 * at the plane (heading up). Click to pick a drop location, then confirm with a second click or wait 1.5 s.
 * The wheel zooms the map. It never takes keyboard focus, so it does not compete with the gaze pointer.
 */
export function Minimap({ cesium, token, route, stateRef, collected, onRelocate }: MinimapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [viewer, setViewer] = useState<CesiumViewerInstance | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState<PendingDrop | null>(null);
  const pendingRef = useRef<PendingDrop | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const relocateRef = useRef(onRelocate);
  const heightRef = useRef(DEFAULT_HEIGHT_METRES);

  useEffect(() => {
    relocateRef.current = onRelocate;
  }, [onRelocate]);

  const confirm = (): void => {
    const drop = pendingRef.current;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    pendingRef.current = null;
    setPending(null);
    if (drop) relocateRef.current(drop.longitude, drop.latitude);
  };

  // viewer + camera follow + click handling
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let created: CesiumViewerInstance | null = null;
    try {
      created = createBaseViewer(cesium, container, token, { requestRenderMode: false });
    } catch {
      return;
    }
    const v = created;
    const rad = cesium.Math.toRadians;
    const plane = new cesium.Cartesian3();

    v.entities.add({
      id: "minimap-plane",
      position: new cesium.CallbackPositionProperty(() => plane, false),
      point: {
        pixelSize: 12,
        color: cesium.Color.fromCssColorString(PALETTE.white),
        outlineColor: cesium.Color.fromCssColorString(PALETTE.accent),
        outlineWidth: 4,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      },
    });

    const follow = (): void => {
      const s = stateRef.current;
      cesium.Cartesian3.fromDegrees(s.longitude, s.latitude, 0, undefined, plane);
      v.camera.setView({
        destination: cesium.Cartesian3.fromDegrees(s.longitude, s.latitude, heightRef.current),
        orientation: { heading: rad(s.heading), pitch: -Math.PI / 2, roll: 0 },
      });
    };
    follow();
    const removePreRender = v.scene.preRender.addEventListener(follow);

    const handler = new cesium.ScreenSpaceEventHandler(v.canvas);
    handler.setInputAction((movement: { position: InstanceType<typeof cesium.Cartesian2> }) => {
      if (pendingRef.current) {
        confirm();
        return;
      }
      const hit = v.camera.pickEllipsoid(movement.position, v.scene.globe.ellipsoid);
      if (!hit) return;
      const c = cesium.Cartographic.fromCartesian(hit);
      const drop = { longitude: cesium.Math.toDegrees(c.longitude), latitude: cesium.Math.toDegrees(c.latitude) };
      pendingRef.current = drop;
      setPending(drop);
      timerRef.current = setTimeout(confirm, CONFIRM_DELAY_MS);
    }, cesium.ScreenSpaceEventType.LEFT_CLICK);

    const onWheel = (e: WheelEvent): void => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 1.2 : 1 / 1.2;
      heightRef.current = Math.min(MAX_HEIGHT_METRES, Math.max(MIN_HEIGHT_METRES, heightRef.current * factor));
    };
    container.addEventListener("wheel", onWheel, { passive: false });

    setViewer(v);
    return () => {
      container.removeEventListener("wheel", onWheel);
      handler.destroy();
      removePreRender();
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = null;
      setViewer(null);
      if (!v.isDestroyed()) v.destroy();
    };
  }, [cesium, token, stateRef]);

  // checkpoint markers and the pending drop marker
  useEffect(() => {
    if (!viewer || viewer.isDestroyed()) return;
    const next = route.checkpoints.find((c) => !collected.has(c.id));
    const added = route.checkpoints
      .filter((c) => !collected.has(c.id))
      .map((cp) =>
        viewer.entities.add({
          position: cesium.Cartesian3.fromDegrees(cp.longitude, cp.latitude, 0),
          point: {
            pixelSize: cp.id === next?.id ? 9 : 6,
            color: cesium.Color.fromCssColorString(cp.id === next?.id ? PALETTE.success : PALETTE.accent),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }),
      );
    if (pending) {
      added.push(
        viewer.entities.add({
          position: cesium.Cartesian3.fromDegrees(pending.longitude, pending.latitude, 0),
          point: {
            pixelSize: 14,
            color: cesium.Color.fromCssColorString(PALETTE.warning),
            disableDepthTestDistance: Number.POSITIVE_INFINITY,
          },
        }),
      );
    }
    return () => {
      if (!viewer.isDestroyed()) added.forEach((e) => viewer.entities.remove(e));
    };
  }, [viewer, cesium, route, collected, pending]);

  return (
    <div
      data-testid="minimap"
      aria-label="Minimap. Click a spot to drop the plane there."
      onMouseEnter={() => setExpanded(true)}
      onMouseLeave={() => setExpanded(false)}
      onTransitionEnd={() => viewer && !viewer.isDestroyed() && viewer.resize()}
      className={`fixed bottom-6 right-6 z-20 cursor-pointer overflow-hidden rounded-xl ring-1 ring-white/20 backdrop-blur transition-all duration-200 ${
        expanded ? "h-[270px] w-[360px]" : "h-[165px] w-[220px]"
      }`}
    >
      <div ref={containerRef} className="h-full w-full" />
      {pending ? (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-2 bottom-2 rounded-lg bg-surface/90 px-3 py-2 text-center font-mono text-xs text-text-primary"
        >
          Drop at {formatCoordinates(pending.longitude, pending.latitude)}. Click again to go now.
        </p>
      ) : (
        <p className="pointer-events-none absolute left-2 top-2 rounded bg-surface/70 px-2 py-1 text-xs uppercase tracking-widest text-text-secondary">
          Click to drop
        </p>
      )}
    </div>
  );
}