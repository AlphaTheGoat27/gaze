"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { FrameLoop } from "../game/frameLoop";
import { createBaseViewer, type CesiumModule } from "../hooks/useCesium";
import { ViewerContext, type CesiumViewerInstance, type SceneViewer } from "./ViewerContext";

interface CesiumViewerProps {
  cesium: CesiumModule;
  /** Cesium ion token from NEXT_PUBLIC_CESIUM_ION_TOKEN. Empty falls back to the ellipsoid and bundled imagery. */
  token: string;
  /** The app's single frame loop. The viewer renders in its last phase instead of running its own loop. */
  loop: FrameLoop;
  onViewerChange?: (viewer: CesiumViewerInstance | null) => void;
  /** Rendered inside the viewer context once the viewer exists (airplane, checkpoint rings). */
  children?: ReactNode;
}

/** Full-viewport CesiumJS canvas. */
export function CesiumViewer({ cesium, token, loop, onViewerChange, children }: CesiumViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<SceneViewer | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const changeRef = useRef(onViewerChange);

  useEffect(() => {
    changeRef.current = onViewerChange;
  }, [onViewerChange]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let viewer: CesiumViewerInstance | null = null;
    let removeRender: (() => void) | null = null;
    try {
      // Cesium's own render loop is off: the frame loop renders once per frame, after the sim and the camera.
      viewer = createBaseViewer(cesium, container, token, { useDefaultRenderLoop: false });
      const v = viewer;
      v.scene.globe.depthTestAgainstTerrain = true;
      if (v.scene.skyAtmosphere) v.scene.skyAtmosphere.show = true;
      removeRender = loop.add("render", () => {
        if (v.isDestroyed()) return;
        v.resize();
        v.render();
      });
      setScene({ cesium, viewer: v });
      changeRef.current?.(v);
    } catch (err: unknown) {
      setFailure(err instanceof Error ? err.message : "The 3D view could not start.");
    }
    return () => {
      removeRender?.();
      changeRef.current?.(null);
      setScene(null);
      if (viewer && !viewer.isDestroyed()) viewer.destroy();
    };
  }, [cesium, token, loop]);

  return (
    <div className="absolute inset-0 z-10 bg-background">
      <div ref={containerRef} className="h-full w-full" data-testid="cesium-container" />
      {failure ? (
        <p role="alert" className="absolute inset-x-0 top-24 mx-auto max-w-md rounded-xl bg-surface p-4 text-center text-sm text-danger">
          The 3D globe could not start: {failure} Check that your browser supports WebGL.
        </p>
      ) : null}
      {scene ? <ViewerContext.Provider value={scene}>{children}</ViewerContext.Provider> : null}
    </div>
  );
}