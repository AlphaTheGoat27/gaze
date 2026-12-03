"use client";

import { createContext, useContext } from "react";
import type { CesiumModule } from "../hooks/useCesium";

export type CesiumViewerInstance = InstanceType<CesiumModule["Viewer"]>;

export interface SceneViewer {
  cesium: CesiumModule;
  viewer: CesiumViewerInstance;
}

export const ViewerContext = createContext<SceneViewer | null>(null);

export function useSceneViewer(): SceneViewer | null {
  return useContext(ViewerContext);
}