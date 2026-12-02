import type { WebGazerLike } from "./webgazer-estimator";

/** Lazy WebGazer import, kept separate so tests never need the package. Excluded from coverage. */
export async function loadWebGazer(): Promise<WebGazerLike> {
  const mod: unknown = await import("webgazer");
  const candidate = (mod as { default?: unknown }).default ?? mod;
  return candidate as WebGazerLike;
}
