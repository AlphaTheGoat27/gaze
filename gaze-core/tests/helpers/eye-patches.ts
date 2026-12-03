import type { EyePatch } from "../../src/estimator/eye-regression";

export const SCREEN = { width: 1000, height: 600 };
export const getViewport = () => SCREEN;

/** Deterministic pseudo-random numbers in [0, 1). */
export function prng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** A 20x12 grey eye patch. With `informative`, its brightness gradient depends on the gaze target (tx, ty in -1..1). */
export function patch(tx: number, ty: number, informative: boolean, rand: () => number): EyePatch {
  const width = 20;
  const height = 12;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cx = Math.floor((x * 10) / width);
      const cy = Math.floor((y * 6) / height);
      const texture = Math.sin(cx * 12.9898 + cy * 78.233) * 40;
      const gradient = informative ? 25 * tx * ((cx - 4.5) / 4.5) + 25 * ty * ((cy - 2.5) / 2.5) : (rand() - 0.5) * 120;
      const v = 128 + texture + gradient;
      const i = (y * width + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  }
  return { patch: { data, width, height } };
}

/** Calibration targets on a 3 x 3 grid, in -1..1. */
export const GRID: Array<[number, number]> = [-0.8, 0, 0.8].flatMap((y) => [-0.8, 0, 0.8].map((x): [number, number] => [x, y]));
export const toPixels = (tx: number, ty: number): number[] => [((tx + 1) / 2) * SCREEN.width, ((ty + 1) / 2) * SCREEN.height];
