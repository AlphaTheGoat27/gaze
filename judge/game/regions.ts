import { TOP_BAR_PX } from "./judge-config";
import type { JudgeRegion } from "../src/app/types";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Reference resolution the minimum region size is judged against (spec: 1280 x 800). */
export const REFERENCE_SIZE = { width: 1280, height: 800 } as const;
/** Smallest side of a danger region in px at the reference resolution (spec). */
export const MIN_DANGER_PX = 60;
/** Smallest side of any region in px at the reference resolution (gaze hit tolerance). */
export const MIN_REGION_PX = 48;

/** The area of the viewport that holds the scenario: everything below the HUD bar. */
export function stageRect(viewportWidth: number, viewportHeight: number): Rect {
  return { left: 0, top: TOP_BAR_PX, width: Math.max(0, viewportWidth), height: Math.max(0, viewportHeight - TOP_BAR_PX) };
}

/** Where an image of the given pixel size ends up when scaled to fit inside the container and centred. */
export function fitContain(container: Rect, imageWidth: number, imageHeight: number): Rect {
  if (imageWidth <= 0 || imageHeight <= 0) return { ...container };
  const scale = Math.min(container.width / imageWidth, container.height / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return { left: container.left + (container.width - width) / 2, top: container.top + (container.height - height) / 2, width, height };
}

export interface ViewportRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Converts a normalized scenario region into whole viewport pixels, for the core dwell regions. */
export function regionToViewport(region: JudgeRegion, rect: Rect): ViewportRegion {
  return {
    x: Math.round(rect.left + region.x * rect.width),
    y: Math.round(rect.top + region.y * rect.height),
    width: Math.round(region.width * rect.width),
    height: Math.round(region.height * rect.height),
  };
}

/** Centre of a normalized region as a 0 to 1 point of the whole viewport. */
export function regionCentreInViewport(region: JudgeRegion, rect: Rect, viewportWidth: number, viewportHeight: number): { x: number; y: number } {
  const r = regionToViewport(region, rect);
  return { x: (r.x + r.width / 2) / viewportWidth, y: (r.y + r.height / 2) / viewportHeight };
}

/** Size of a region in px at the 1280 x 800 reference resolution. */
export function regionSizeAtReference(region: JudgeRegion): { width: number; height: number } {
  return { width: region.width * REFERENCE_SIZE.width, height: region.height * REFERENCE_SIZE.height };
}