"use client";

import { useEffect, useState } from "react";

export type CesiumModule = typeof import("cesium");
type ViewerOptions = NonNullable<ConstructorParameters<CesiumModule["Viewer"]>[1]>;

declare global {
  interface Window {
    CESIUM_BASE_URL?: string;
  }
}

let pending: Promise<CesiumModule> | null = null;

/** Loads CesiumJS in the browser only. The runtime assets are served from /cesium (see scripts/copy-cesium-assets.mjs). */
export function loadCesium(): Promise<CesiumModule> {
  if (!pending) {
    window.CESIUM_BASE_URL = "/cesium";
    pending = import("cesium");
  }
  return pending;
}

export function useCesium(): { cesium: CesiumModule | null; error: string | null } {
  const [cesium, setCesium] = useState<CesiumModule | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    loadCesium().then(
      (mod) => {
        if (!cancelled) setCesium(mod);
      },
      (err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "CesiumJS failed to load.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return { cesium, error };
}

/**
 * Creates a Cesium viewer with all default widgets switched off.
 * With a token: Cesium World Terrain and ion satellite imagery. Without one: the flat ellipsoid
 * and the Natural Earth imagery that ships with Cesium, so the app still runs offline.
 */
export function createBaseViewer(
  Cesium: CesiumModule,
  container: HTMLElement,
  token: string,
  overrides: ViewerOptions = {},
): InstanceType<CesiumModule["Viewer"]> {
  const options: ViewerOptions = {
    animation: false,
    timeline: false,
    fullscreenButton: false,
    baseLayerPicker: false,
    geocoder: false,
    homeButton: false,
    infoBox: false,
    sceneModePicker: false,
    selectionIndicator: false,
    navigationHelpButton: false,
    vrButton: false,
    ...overrides,
  };
  if (token) {
    Cesium.Ion.defaultAccessToken = token;
    options.terrain = Cesium.Terrain.fromWorldTerrain();
  } else {
    options.baseLayer = Cesium.ImageryLayer.fromProviderAsync(
      Cesium.TileMapServiceImageryProvider.fromUrl(Cesium.buildModuleUrl("Assets/Textures/NaturalEarthII")),
    );
  }
  const viewer = new Cesium.Viewer(container, options);
  viewer.scene.screenSpaceCameraController.enableInputs = false;
  return viewer;
}