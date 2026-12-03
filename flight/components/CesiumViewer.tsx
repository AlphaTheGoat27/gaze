"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createBaseViewer, type CesiumModule } from "../hooks/useCesium";
import { ViewerContext, type CesiumViewerInstance, type SceneViewer } from "./ViewerContext";

interface CesiumViewerProps {
  cesium: CesiumModule;
  /** Cesium ion token from NEXT_PUBLIC_CESIUM_ION_TOKEN. Empty falls back to the ellipsoid and bundled imagery. */
  token: string;
  onViewerChange?: (viewer: CesiumViewerInstance | null) => void;
  /** Rendered inside the viewer context once the viewer exists (airplane, checkpoint rings). */
  children?: ReactNode;
}

/** Full-viewport CesiumJS canvas. */
export function CesiumViewer({ cesium, token, onViewerChange, children }: CesiumViewerProps) {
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
    try {
      viewer = createBaseViewer(cesium, container, token);
      viewer.scene.globe.depthTestAgainstTerrain = true;
      if (viewer.scene.skyAtmosphere) viewer.scene.skyAtmosphere.show = true;
      setScene({ cesium, viewer });
      changeRef.current?.(viewer);
    } catch (err: unknown) {
      setFailure(err instanceof Error ? err.message : "The 3D view could not start.");
    }
    return () => {
      changeRef.current?.(null);
      setScene(null);
      if (viewer && !viewer.isDestroyed()) viewer.destroy();
    };
  }, [cesium, token]);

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