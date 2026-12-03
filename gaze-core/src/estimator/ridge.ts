/** Small ridge regression with no dependencies. Used for the per-eye gaze models. */

/**
 * Solves (XtX + lambda I) B = Xt Y with a Cholesky factorisation.
 * `x` is n rows of p features, `y` is n rows of m targets. Returns p rows of m coefficients, or null
 * when the system is not solvable (no rows, or a numerically singular matrix).
 */
export function solveRidge(x: readonly (readonly number[])[], y: readonly (readonly number[])[], lambda: number): number[][] | null {
  const n = x.length;
  const first = x[0];
  const firstY = y[0];
  if (n === 0 || !first || !firstY || y.length !== n) return null;
  const p = first.length;
  const m = firstY.length;

  // Normal equations. Only the lower triangle of A is built.
  const a: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
  const b: number[][] = Array.from({ length: p }, () => new Array<number>(m).fill(0));
  for (let r = 0; r < n; r++) {
    const row = x[r];
    const target = y[r];
    if (!row || !target) return null;
    for (let i = 0; i < p; i++) {
      const xi = row[i] ?? 0;
      const ai = a[i];
      const bi = b[i];
      if (!ai || !bi) return null;
      for (let j = 0; j <= i; j++) ai[j] = (ai[j] ?? 0) + xi * (row[j] ?? 0);
      for (let k = 0; k < m; k++) bi[k] = (bi[k] ?? 0) + xi * (target[k] ?? 0);
    }
  }
  for (let i = 0; i < p; i++) {
    const ai = a[i];
    if (!ai) return null;
    ai[i] = (ai[i] ?? 0) + lambda;
  }

  // Cholesky: A = L Lt, L stored in the lower triangle of `a`.
  for (let i = 0; i < p; i++) {
    const ai = a[i];
    if (!ai) return null;
    for (let j = 0; j <= i; j++) {
      const aj = a[j];
      if (!aj) return null;
      let sum = ai[j] ?? 0;
      for (let k = 0; k < j; k++) sum -= (ai[k] ?? 0) * (aj[k] ?? 0);
      if (i === j) {
        if (!(sum > 1e-12)) return null;
        ai[i] = Math.sqrt(sum);
      } else {
        ai[j] = sum / (aj[j] ?? 1);
      }
    }
  }

  // Forward then backward substitution for every target column.
  const out: number[][] = Array.from({ length: p }, () => new Array<number>(m).fill(0));
  for (let k = 0; k < m; k++) {
    const z = new Array<number>(p).fill(0);
    for (let i = 0; i < p; i++) {
      const ai = a[i];
      let sum = b[i]?.[k] ?? 0;
      for (let j = 0; j < i; j++) sum -= (ai?.[j] ?? 0) * (z[j] ?? 0);
      z[i] = sum / (ai?.[i] ?? 1);
    }
    for (let i = p - 1; i >= 0; i--) {
      let sum = z[i] ?? 0;
      for (let j = i + 1; j < p; j++) sum -= (a[j]?.[i] ?? 0) * (out[j]?.[k] ?? 0);
      const row = out[i];
      if (row) row[k] = sum / (a[i]?.[i] ?? 1);
    }
  }
  return out;
}

/** Multiply one feature row by coefficients from `solveRidge`. */
export function applyRidge(coefficients: readonly (readonly number[])[], features: readonly number[]): number[] {
  const m = coefficients[0]?.length ?? 0;
  const out = new Array<number>(m).fill(0);
  for (let i = 0; i < features.length; i++) {
    const row = coefficients[i];
    const f = features[i] ?? 0;
    if (!row) continue;
    for (let k = 0; k < m; k++) out[k] = (out[k] ?? 0) + f * (row[k] ?? 0);
  }
  return out;
}

/**
 * Blocked cross-validation: rows are split into `folds` consecutive blocks, each block is predicted by
 * a model fitted to the others. Consecutive blocks hold out whole calibration dots, so the number is an
 * honest "how well does this model predict a place it was not trained on" and not a memory test.
 * Returns the root-mean-square Euclidean error in target units, or null when there is too little data.
 */
export function crossValidatedError(
  x: readonly (readonly number[])[],
  y: readonly (readonly number[])[],
  lambda: number,
  folds: number,
): number | null {
  const n = x.length;
  if (folds < 2 || n < folds * 3) return null;
  let sumSq = 0;
  let counted = 0;
  for (let f = 0; f < folds; f++) {
    const from = Math.floor((f * n) / folds);
    const to = Math.floor(((f + 1) * n) / folds);
    const trainX = [...x.slice(0, from), ...x.slice(to)];
    const trainY = [...y.slice(0, from), ...y.slice(to)];
    const coefficients = solveRidge(trainX, trainY, lambda);
    if (!coefficients) return null;
    for (let i = from; i < to; i++) {
      const row = x[i];
      const target = y[i];
      if (!row || !target) continue;
      const predicted = applyRidge(coefficients, row);
      let sq = 0;
      for (let k = 0; k < target.length; k++) sq += ((predicted[k] ?? 0) - (target[k] ?? 0)) ** 2;
      sumSq += sq;
      counted++;
    }
  }
  return counted === 0 ? null : Math.sqrt(sumSq / counted);
}
