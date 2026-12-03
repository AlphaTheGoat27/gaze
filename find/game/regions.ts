import { LIST_WIDTH_PX, TOP_BAR_PX } from "./find-config";
import type { FindRegion } from "../src/app/types";

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Reference resolution the minimum region size is judged against (spec: 1280 x 800). */
export const REFERENCE_SIZE = { width: 1280, height: 800 } as const;
/** Smallest region side in px at the reference resolution (gaze hit tolerance). */
export const MIN_REGION_PX = 48;

/** The area of the viewport that holds the scene: right of the target list, below the top bar. */
export function stageRect(viewportWidth: number, viewportHeight: number): Rect {
  return {
    left: LIST_WIDTH_PX,
    top: TOP_BAR_PX,
    width: Math.max(0, viewportWidth - LIST_WIDTH_PX),
    height: Math.max(0, viewportHeight - TOP_BAR_PX),
  };
}

/** Where an image of the given pixel size ends up when scaled to fit inside the container and centred. */
export function fitContain(container: Rect, imageWidth: number, imageHeight: number): Rect {
  if (imageWidth <= 0 || imageHeight <= 0) return { ...container };
  const scale = Math.min(container.width / imageWidth, container.height / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    left: container.left + (container.width - width) / 2,
    top: container.top + (container.height - height) / 2,
    width,
    height,
  };
}

export interface ViewportRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Converts a normalized scene region into whole viewport pixels, for the core dwell regions. */
export function regionToViewport(region: FindRegion, rect: Rect): ViewportRegion {
  return {
    x: Math.round(rect.left + region.x * rect.width),
    y: Math.round(rect.top + region.y * rect.height),
    width: Math.round(region.width * rect.width),
    height: Math.round(region.height * rect.height),
  };
}

/** Centre of a normalized scene region as a 0 to 1 point of the whole viewport. */
export function regionCentreInViewport(region: FindRegion, rect: Rect, viewportWidth: number, viewportHeight: number): { x: number; y: number } {
  const r = regionToViewport(region, rect);
  return { x: (r.x + r.width / 2) / viewportWidth, y: (r.y + r.height / 2) / viewportHeight };
}

/** Converts a normalized viewport gaze point into scene space (0 to 1), or null if it is outside the image. */
export function viewportToScene(nx: number, ny: number, rect: Rect, viewportWidth: number, viewportHeight: number): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const x = (nx * viewportWidth - rect.left) / rect.width;
  const y = (ny * viewportHeight - rect.top) / rect.height;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { x, y };
}

/** Size of a region in px at the 1280 x 800 reference resolution. */
export function regionSizeAtReference(region: FindRegion): { width: number; height: number } {
  return { width: region.width * REFERENCE_SIZE.width, height: region.height * REFERENCE_SIZE.height };
}
