/** Deterministic pseudo-random numbers in [0, 1) (LCG), so noisy tests are repeatable. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** Standard normal sample (Box-Muller). */
export function gauss(r: () => number): number {
  const u = Math.max(r(), 1e-9);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
}

/**
 * Webcam-like gaze noise in pixels: correlated (AR(1)) Gaussian wander with standard deviation
 * `sigma` per axis, plus occasional spikes of `spikePx` with probability `spikeP` per sample.
 */
export function gazeNoise(seed: number, sigma = 40, phi = 0.6, spikeP = 0.03, spikePx = 300): () => { x: number; y: number } {
  const r = rng(seed);
  const innov = sigma * Math.sqrt(1 - phi * phi);
  let nx = 0;
  let ny = 0;
  return () => {
    nx = phi * nx + innov * gauss(r);
    ny = phi * ny + innov * gauss(r);
    let x = nx;
    let y = ny;
    if (r() < spikeP) {
      const a = r() * 2 * Math.PI;
      x += spikePx * Math.cos(a);
      y += spikePx * Math.sin(a);
    }
    return { x, y };
  };
}

export function std(values: readonly number[]): number {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  return Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length);
}

/** Combined jitter of a point series: hypot of the per-axis standard deviations. */
export function jitter(points: ReadonlyArray<{ x: number; y: number }>): number {
  return Math.hypot(std(points.map((p) => p.x)), std(points.map((p) => p.y)));
}
